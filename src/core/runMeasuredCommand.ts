import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { parseCommandString, serializeCommand } from "./commandLine.js";
import { forceTerminateProcess, terminateProcessTree } from "./processTree.js";
import {
  buildResolvedCommandInvocation,
  resolveCommandInvocation,
  type ResolvedCommand
} from "./resolveCommand.js";

export { parseCommandString } from "./commandLine.js";

export type MeasuredCommandResult = {
  commandId: string;
  commandString: string;
  executable: string;
  args: string[];
  cwd: string;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  exitCode: number | null;
  signal?: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  stdoutPath: string;
  stderrPath: string;
  telemetryPath: string;
  ok: boolean;
  error?: string;
  resolvedCommand?: ResolvedCommand;
  /** Present only when a bounded-execution option was supplied (see MeasuredCommandBaseOptions). */
  timedOut?: boolean;
  /** Present only when a stdout/stderr byte limit was exceeded. */
  outputLimit?: { stream: "stdout" | "stderr"; limitBytes: number };
  /** Independent bounded process-tree cleanup observation, when requested. */
  processTreeCleanup?: "confirmed" | "failed" | "not-required";
};

export type MeasuredCommandInteraction = {
  onStart(pipe: { pid: number; write(bytes: Buffer): Promise<void>; end(): void }): void;
  onStdout(bytes: Buffer): void;
  onStderr(bytes: Buffer): void;
};

type MeasuredCommandBaseOptions = {
  /** Interactive stdout belongs to the caller’s bounded frame parser. */
  interaction?: MeasuredCommandInteraction;
  commandId: string;
  /** Optional redacted argv used only for the persisted telemetry. */
  telemetryArgs?: readonly string[];
  exclusiveArtifacts?: boolean;
  /** Synchronous reservation immediately before the OS spawn call. Throwing refuses the launch. */
  beforeSpawn?: () => void;
  onSpawn?: () => void;
  signal?: AbortSignal;
  onSettled?: (result: MeasuredCommandResult) => void;
  cwd: string;
  outDir: string;
  extraArgs?: string[];
  env?: NodeJS.ProcessEnv;
  resolveCommand?: boolean;
  allowPowerShellShim?: boolean;
  timeoutMs?: number;
  /**
   * Optional prompt/text payload delivered over the child process's stdin instead of argv. Never
   * recorded in the returned result, telemetry, commandString, or args -- the caller owns any
   * separate prompt artifact.
   */
  stdinText?: string;
  /**
   * Opt-in bounded execution. Every option below is inert when omitted, so existing callers keep exactly
   * their current behavior (parent environment inherited, unbounded output, single-process termination).
   *
   * Maximum bytes retained per stream. Exceeding a limit keeps the first `limit` bytes, terminates the
   * process tree, and reports `outputLimit` with `ok: false`.
   */
  stdoutMaxBytes?: number;
  stderrMaxBytes?: number;
  /** When false, the child environment is exactly `env` (no merge over `process.env`). Defaults to true. */
  inheritParentEnv?: boolean;
  /**
   * When true, a timeout or output-limit terminates the whole process tree (awaited), and on non-Windows
   * platforms the child leads its own process group so descendants can be reached.
   */
  terminateProcessTree?: boolean;
};

/**
 * Two mutually exclusive ways to name the command.
 *
 * `commandString` is the original form: a single line that is split with the
 * repository's quoting rules. `executable` + `args` is the structured form added
 * in v0.4.7: it skips command-string parsing entirely, which matters for callers
 * whose executable is an absolute path. `quoteCommandPart()` escapes backslashes
 * and `parseCommandString()` does not unescape them, so a Windows path round
 * -tripped through a command string comes back with doubled separators. A caller
 * that already holds a discrete executable and argument array should never have
 * to serialize it just to have it re-parsed.
 */
export type RunMeasuredCommandOptions =
  | (MeasuredCommandBaseOptions & { commandString: string; executable?: never; args?: never })
  | (MeasuredCommandBaseOptions & { executable: string; args?: readonly string[]; commandString?: never });

export async function runMeasuredCommand(options: RunMeasuredCommandOptions): Promise<MeasuredCommandResult> {
  if (options.interaction && options.stdinText !== undefined) throw new TypeError("Interactive and fixed stdin are mutually exclusive.");
  await mkdir(options.outDir, { recursive: true });
  const named = readCommandName(options);
  const commandString = named.commandString;
  const trailingArgs = [...named.args, ...(options.extraArgs ?? [])];
  const bounded =
    options.stdoutMaxBytes !== undefined ||
    options.stderrMaxBytes !== undefined ||
    options.inheritParentEnv === false ||
    options.terminateProcessTree === true;
  const childEnv: NodeJS.ProcessEnv =
    options.inheritParentEnv === false ? { ...options.env } : { ...process.env, ...options.env };
  // Windows .cmd/.bat/.ps1 argument assembly is owned by resolveCommand.ts so
  // that every spawn site (measured commands and managed long-running processes)
  // shares exactly one shim rule.
  const invocation =
    options.resolveCommand === false
      ? buildResolvedCommandInvocation(
          {
            originalCommand: named.executable,
            command: named.executable,
            argsPrefix: [],
            resolutionKind: "direct" as const,
            resolvedPath: named.executable,
            warnings: []
          },
          trailingArgs
        )
      : resolveCommandInvocation(named.executable, trailingArgs, {
          cwd: options.cwd,
          env: childEnv,
          allowPowerShellShim: options.allowPowerShellShim
        });
  const resolution = invocation.resolvedCommand;
  const executable = invocation.executable;
  const args = invocation.args;
  const stdoutPath = path.join(options.outDir, `${options.commandId}.stdout.txt`);
  const stderrPath = path.join(options.outDir, `${options.commandId}.stderr.txt`);
  const telemetryPath = path.join(options.outDir, `${options.commandId}.telemetry.json`);
  const startedAt = new Date().toISOString();
  const started = Date.now();

  const write = (filename: string, value: string | Buffer) =>
    writeArtifact(filename, value, options.exclusiveArtifacts);
  const telemetry = (result: MeasuredCommandResult) => JSON.stringify(
    options.telemetryArgs ? { ...result, args: options.telemetryArgs,
      commandString: serializeCommand([executable, ...options.telemetryArgs]) } : result, null, 2);
  const result = await new Promise<MeasuredCommandResult>((resolve, reject) => {
    const stdoutCollector = new OutputCollector(options.stdoutMaxBytes);
    const stderrCollector = new OutputCollector(options.stderrMaxBytes);
    let outputLimit: MeasuredCommandResult["outputLimit"];
    let spawnError: string | undefined;
    let startedProcess = false;
    let spawnFailed = false;
    let timedOut = false;
    let timeout: NodeJS.Timeout | undefined;
    let killGraceTimeout: NodeJS.Timeout | undefined;
    let terminationPromise: Promise<boolean> | undefined;
    let processTreeCleanup: "confirmed" | "failed" | "not-required" = "not-required";
    let settled = false;

    options.beforeSpawn?.();
    options.signal?.throwIfAborted();
    let child;
    try {
      child = spawn(executable, args, {
        cwd: options.cwd,
        env: childEnv,
        shell: false,
        windowsHide: true,
        stdio: options.interaction || options.stdinText !== undefined ? ["pipe", "pipe", "pipe"] : ["ignore", "pipe", "pipe"],
        // Own process group so a bounded termination can reach descendants. Windows reaches the tree
        // through `taskkill /T`, and `detached` there would open a new console, so it is not set.
        ...(options.terminateProcessTree === true && process.platform !== "win32" ? { detached: true } : {})
      });
    } catch (error) {
      const endedAt = new Date().toISOString();
      const durationMs = Date.now() - started;
      const message = error instanceof Error ? error.message : String(error);
      const measured: MeasuredCommandResult = {
        commandId: options.commandId,
        commandString,
        executable,
        args,
        cwd: options.cwd,
        startedAt,
        endedAt,
        durationMs,
        exitCode: null,
        stdout: "",
        stderr: "",
        stdoutPath,
        stderrPath,
        telemetryPath,
        ok: false,
        error: message,
        resolvedCommand: resolution
      };
      options.onSettled?.(measured);
      void Promise.all([
        write(stdoutPath, ""),
        write(stderrPath, ""),
        write(telemetryPath, telemetry(measured))
      ]).then(() => resolve(measured), reject);
      return;
    }

    // stdout/stderr are always piped in both stdio branches above.
    // The process-termination step is shared by the timeout and the opt-in output limit. Bounded callers
    // get an awaited tree termination; everyone else keeps the legacy fire-and-forget single termination.
    const KILL_GRACE_MS = 3000;
    const waitForClose = () => {
      if (settled) return;
      killGraceTimeout ??= setTimeout(() => {
        void settle(null).catch(reject);
      }, KILL_GRACE_MS);
    };
    const terminate = () => {
      if (options.terminateProcessTree === true) {
        terminationPromise ??= terminateProcessTree(child.pid, {
          rootExited: () => child.exitCode !== null || child.signalCode !== null,
        });
        void terminationPromise.then(waitForClose);
      } else {
        forceTerminateProcess(child.pid);
        waitForClose();
      }
    };
    const collect = (collector: OutputCollector, stream: "stdout" | "stderr", limit: number | undefined) => (chunk: Buffer | string) => {
      if (collector.push(chunk) && limit !== undefined && outputLimit === undefined) {
        outputLimit = { stream, limitBytes: limit };
        spawnError = `Command ${stream} exceeded ${limit} bytes.`;
        terminate();
      }
    };
    const interaction = options.interaction;
    const receive = (callback: (bytes: Buffer) => void) => (bytes: Buffer) => {
      try { callback(bytes); } catch {
        spawnError ??= "Command interactive handler failed.";
        terminate();
      }
    };
    const collectStderr = collect(stderrCollector, "stderr", options.stderrMaxBytes);
    child.stdout!.on("data", interaction ? receive(bytes => interaction.onStdout(bytes)) :
      collect(stdoutCollector, "stdout", options.stdoutMaxBytes));
    child.stderr!.on("data", interaction ? receive(bytes => {
      collectStderr(bytes);
      interaction.onStderr(bytes);
    }) : collectStderr);
    const abort = () => {
      spawnError ??= "Command cancelled.";
      terminate();
    };
    child.once("spawn", () => {
      startedProcess = true;
      try {
        options.onSpawn?.();
        if (interaction && !options.signal?.aborted) {
          const stdin = child.stdin!;
          interaction.onStart({
            pid: child.pid!,
            write: bytes => new Promise((resolve, reject) => stdin.write(bytes, error => error ? reject(error) : resolve())),
            end: () => { stdin.end(); },
          });
        }
      }
      catch (error) {
        spawnError = error instanceof Error ? error.message : String(error);
        terminate();
      }
    });
    child.on("error", (error) => {
      if (!startedProcess) spawnFailed = true;
      spawnError = error.message;
      // A failed spawn in a working directory that exists is not a missing executable; the OS may be refusing the path (for
      // example a very long cwd on Windows). Report the measured length
      // without asserting a limit of our own.
      if ((error as NodeJS.ErrnoException).code === "ENOENT" && existsSync(options.cwd)) {
        spawnError += ` (the working directory exists but the process could not be started in it; cwd length ${options.cwd.length} characters)`;
        if (process.platform === "win32") {
          spawnError += "; use a shorter output/sandbox path on this Windows host";
        }
      }
    });
    // A failed spawn can also make the OS report the never-connected stdout/stderr pipes as errors (Windows:
    // read ENOTCONN). They are stream events of this one failed process: record the first cause once and let
    // the 'close' event settle the result, instead of letting an unhandled 'error' event end the whole process.
    const recordStreamError = (stream: "stdout" | "stderr" | "stdin") => (error: Error) => {
      spawnError = spawnError ?? `Failed to read command ${stream}: ${error.message}`;
    };
    child.stdout!.on("error", recordStreamError("stdout"));
    child.stderr!.on("error", recordStreamError("stderr"));
    if (interaction) child.stdin!.on("error", recordStreamError("stdin"));
    if (options.stdinText !== undefined) {
      // A child that exits or closes stdin before we write must not crash the process (EPIPE).
      child.stdin?.on("error", (error) => {
        spawnError = spawnError ?? `Failed to write to command stdin: ${error.message}`;
      });
      child.stdin?.write(options.stdinText, "utf8");
      child.stdin?.end();
    }
    // Tree termination is awaited before a bounded result is returned. The helper has its own
    // platform-specific time bound; a failed or timed-out tree kill remains visible in `error`.
    // Non-tree callers retain the legacy kill-grace fallback below.
    const settle = async (exitCode: number | null, signal: NodeJS.Signals | null = null) => {
      if (settled) return;
      settled = true;
      options.signal?.removeEventListener("abort", abort);
      if (timeout) clearTimeout(timeout);
      if (killGraceTimeout) clearTimeout(killGraceTimeout);
      if (terminationPromise) {
        const terminated = await terminationPromise;
        processTreeCleanup = terminated ? "confirmed" : "failed";
        if (!terminated) {
          const cleanupError = "Could not confirm termination of the command process tree.";
          spawnError = spawnError ? `${spawnError} ${cleanupError}` : cleanupError;
        }
      }
      // The caller's `scripts/cli.ts` entry point sets `process.exitCode` rather than calling
      // `process.exit()`, so the process only exits once Node's event loop actually drains. A
      // still-open child stdio pipe -- the same situation the kill-grace fallback above exists for
      // -- would otherwise keep this process alive forever even though this promise has already
      // resolved. Detaching is safe to do unconditionally: once "close" has fired the streams are
      // already ended, so this is a harmless no-op on the normal (non-fallback) path.
      child.stdout?.destroy();
      child.stderr?.destroy();
      child.stdin?.destroy();
      child.removeAllListeners();
      child.unref();
      const endedAt = new Date().toISOString();
      const durationMs = Date.now() - started;
      const stdout = stdoutCollector.toString();
      const stderr = stderrCollector.toString();
      const measured: MeasuredCommandResult = {
        commandId: options.commandId,
        commandString,
        executable,
        args,
        cwd: options.cwd,
        startedAt,
        endedAt,
        durationMs,
        exitCode,
        ...(options.exclusiveArtifacts ? { signal } : {}),
        stdout,
        stderr,
        stdoutPath,
        stderrPath,
        telemetryPath,
        ok: exitCode === 0 && !spawnError && !timedOut,
        error: spawnError,
        resolvedCommand: resolution,
        ...(bounded ? { timedOut, ...(outputLimit ? { outputLimit } : {}), ...(options.terminateProcessTree === true ? { processTreeCleanup } : {}) } : {})
      };
      options.onSettled?.(measured);
      await write(stdoutPath, bounded ? stdoutCollector.toBuffer() : stdout);
      await write(stderrPath, bounded ? stderrCollector.toBuffer() : stderr);
      await write(telemetryPath, telemetry(measured));
      resolve(measured);
    };

    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) abort();
    if (options.timeoutMs !== undefined) {
      timeout = setTimeout(() => {
        timedOut = true;
        spawnError = `Command timed out after ${options.timeoutMs}ms.`;
        terminate();
      }, options.timeoutMs);
    }
    child.on("close", (exitCode, signal) => {
      // A failed spawn can emit a libuv error number as the close code.
      // There is no child exit status unless the process actually started.
      void settle(spawnFailed ? null : exitCode, spawnFailed ? null : signal).catch(reject);
    });
  });

  return result;
}

/**
 * Accumulates one output stream. Without a limit it reproduces the legacy `text += String(chunk)`
 * behavior exactly. With a limit it keeps raw bytes (so the cut is on a byte boundary), stops at the
 * limit, and reports once when more output than the limit arrived.
 */
class OutputCollector {
  private text = "";
  private readonly chunks: Buffer[] = [];
  private bytes = 0;
  private exceeded = false;

  constructor(private readonly limit?: number) {}

  /** Returns true exactly once: on the chunk that first exceeds the limit. */
  push(chunk: Buffer | string): boolean {
    if (this.limit === undefined) {
      this.text += String(chunk);
      return false;
    }
    if (this.exceeded) {
      return false;
    }
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
    const remaining = this.limit - this.bytes;
    if (buffer.length > remaining) {
      if (remaining > 0) {
        this.chunks.push(buffer.subarray(0, remaining));
      }
      this.bytes = this.limit;
      this.exceeded = true;
      return true;
    }
    this.chunks.push(buffer);
    this.bytes += buffer.length;
    return false;
  }

  toString(): string {
    return this.limit === undefined ? this.text : Buffer.concat(this.chunks).toString("utf8");
  }

  toBuffer(): Buffer { return this.limit === undefined ? Buffer.from(this.text, "utf8") : Buffer.concat(this.chunks); }
}

async function writeArtifact(filePath: string, value: string | Buffer, exclusive?: boolean): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, value, exclusive ? { flag: "wx", mode: 0o600, flush: true } : "utf8");
}

/**
 * Normalizes either input form into an executable, its arguments, and a
 * human-readable command line for the telemetry record. The serialized string is
 * for display only -- it is never parsed back into arguments.
 */
function readCommandName(options: RunMeasuredCommandOptions): {
  executable: string;
  args: string[];
  commandString: string;
} {
  if (options.commandString !== undefined) {
    const parsed = parseCommandString(options.commandString);
    return { executable: parsed.executable, args: parsed.args, commandString: options.commandString };
  }
  if (options.executable !== undefined) {
    const args = [...(options.args ?? [])];
    return {
      executable: options.executable,
      args,
      commandString: serializeCommand([options.executable, ...args])
    };
  }
  throw new Error("runMeasuredCommand requires either a commandString or an executable.");
}
