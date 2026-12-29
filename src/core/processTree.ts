import { execFile, spawn } from "node:child_process";
import path from "node:path";

export type ForceTerminateProcessOptions = {
  /**
   * Signal used on non-Windows platforms. Defaults to "SIGTERM" because that is
   * the signal the pre-existing runMeasuredCommand timeout path sent, and that
   * behavior must not change. Callers that genuinely need an unblockable kill
   * (for example the managed-process forced-cleanup escalation, which only runs
   * after a graceful SIGTERM grace period has already elapsed) pass "SIGKILL".
   */
  posixSignal?: NodeJS.Signals;
};

/**
 * Asks a process to terminate normally.
 *
 * Sends SIGTERM on every platform. On Windows Node maps SIGTERM to
 * TerminateProcess, so the named process is terminated but its descendants are
 * not; this is a best-effort "please stop" step, not a tree operation.
 *
 * Never throws: the process may already have exited between the caller's
 * liveness check and this call.
 */
export function requestProcessTermination(pid: number | undefined): void {
  if (!pid) {
    return;
  }
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // The process may have exited between the liveness check and this signal.
  }
}

export type TerminateProcessTreeOptions = {
  /** Test seam; defaults to the running platform. */
  platform?: NodeJS.Platform;
  /** Signal for the non-Windows branch. Defaults to "SIGKILL". */
  posixSignal?: NodeJS.Signals;
  /** Upper bound for taskkill. Defaults to 5000 ms. Each inventory has its own 2000 ms bound. */
  waitTimeoutMs?: number;
  /** Exit observation from the caller\x27s owned child handle. */
  rootExited?: () => boolean;
};

/**
 * Opt-in, awaitable descendant-tree termination for bounded execution
 * (see `terminateProcessTree` in `runMeasuredCommand`). The legacy
 * `forceTerminateProcess` above is intentionally unchanged: it stays
 * fire-and-forget and, off Windows, signals one pid only.
 *
 * Windows uses taskkill with the owned root still running. Independent process
 * inventories verify the observed tree, including when taskkill reports partial failure.
 *
 * Other platforms: the child must have been spawned `detached` so it leads its
 * own process group; the whole group is signalled via the negative pid. If no
 * group exists, the single pid is signalled as a fallback.
 *
 * Never throws. Returns true only when termination was confirmed (or no PID was supplied).
 */
export async function terminateProcessTree(
  pid: number | undefined,
  options: TerminateProcessTreeOptions = {}
): Promise<boolean> {
  if (!pid) {
    return true;
  }
  const platform = options.platform ?? process.platform;
  if (platform === "win32") return terminateWindowsTree(pid, options);
  const signal = options.posixSignal ?? "SIGKILL";
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    // No process group for this pid (or it already exited); fall back to the single pid.
  }
  try {
    process.kill(pid, signal);
    return true;
  } catch {
    // The process may have exited between the liveness check and this signal.
    return false;
  }
}

type WindowsProcess = { pid: number; parent: number; created: bigint };

async function terminateWindowsTree(pid: number, options: TerminateProcessTreeOptions): Promise<boolean> {
  const systemRoot = Object.entries(process.env).find(([name]) => name.toLowerCase() === "systemroot")?.[1];
  if (!systemRoot || options.rootExited?.()) return false;
  const system = path.join(systemRoot, "System32");
  const invoke = (file: string, args: string[], timeout: number) => new Promise<string | undefined>(resolve => {
    if (timeout <= 0) { resolve(undefined); return; }
    try {
      execFile(file, args, { windowsHide: true, timeout: Math.ceil(timeout), maxBuffer: 1024 * 1024 },
        (error, stdout) => resolve(error ? undefined : stdout));
    } catch {
      resolve(undefined);
    }
  });
  const snapshot = async (): Promise<WindowsProcess[] | undefined> => {
    const script = "$ErrorActionPreference='Stop'; Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate | ForEach-Object { '{0} {1} {2}' -f $_.ProcessId,$_.ParentProcessId,$_.CreationDate.ToUniversalTime().Ticks }";
    const stdout = await invoke(path.join(system, "WindowsPowerShell", "v1.0", "powershell.exe"),
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script], 2000);
    if (!stdout?.trim()) return undefined;
    const rows: WindowsProcess[] = [];
    for (const line of stdout.trim().split(/\r?\n/)) {
      if (!/^\d+ \d+ \d+$/.test(line)) return undefined;
      const [processId, parent, created] = line.split(" ");
      rows.push({ pid: Number(processId), parent: Number(parent), created: BigInt(created!) });
    }
    return rows;
  };

  const before = await snapshot();
  const root = before?.find(row => row.pid === pid);
  if (options.rootExited?.() || (before && !root)) return false;
  const owned = new Map<number, WindowsProcess>();
  if (root && before) {
    owned.set(pid, root);
    const remaining = new Set(before);
    for (let size = 0; size !== owned.size;) {
      size = owned.size;
      for (const row of remaining) {
        const parent = owned.get(row.parent);
        if (parent && row.created >= parent.created) {
          owned.set(row.pid, row);
          remaining.delete(row);
        }
      }
    }
  }

  const cleaned = await invoke(path.join(system, "taskkill.exe"), ["/pid", String(pid), "/T", "/F"],
    options.waitTimeoutMs ?? 5000);
  if (!root) return cleaned !== undefined;
  const after = await snapshot();
  if (!after) return cleaned !== undefined;
  // An extant PID or child of any observed member leaves cleanup unconfirmed.
  return !after.some(row => owned.has(row.pid) ||
    (owned.has(row.parent) && row.created >= owned.get(row.parent)!.created));
}

/**
 * Forced cleanup for a process that did not stop on request.
 *
 * Windows: `taskkill /pid <pid> /T /F` with shell:false. `/T` makes this a real
 * descendant-tree termination on Windows.
 *
 * Other platforms: a single `process.kill(pid, signal)` on the known process ID.
 * This deliberately does NOT walk or signal the descendant tree -- no process
 * group or `pgid` traversal is performed here -- so a child that spawned its own
 * grandchildren may leave those grandchildren running. The file name reflects
 * the Windows capability and the shared call site, not a POSIX tree guarantee.
 *
 * Never throws.
 */
export function forceTerminateProcess(
  pid: number | undefined,
  options: ForceTerminateProcessOptions = {}
): void {
  if (!pid) {
    return;
  }
  if (process.platform === "win32") {
    const killer = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { shell: false, stdio: "ignore" });
    killer.on("error", () => undefined);
    return;
  }
  try {
    process.kill(pid, options.posixSignal ?? "SIGTERM");
  } catch {
    // The process may have exited between the liveness check and this signal.
  }
}
