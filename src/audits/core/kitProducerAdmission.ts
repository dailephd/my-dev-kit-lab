import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";

type Member = Readonly<{ path: string; size: number; digest: string }>;
type Dependency = Readonly<{ name: string; version: string; ledgerSha256?: string }>;

export type QualifiedKitRuntime = Readonly<{
  runtimeProfileId: string;
  executable: Member;
  runtimeMembers: readonly Member[];
  dependencies: readonly Dependency[];
  artifactSchemaVersion: string;
  extractorRevision: string;
  supplementSchemaVersion: string;
  pathIdentityProfile: string;
  capabilities: readonly string[];
  destinationProfile: "js-ts-finite-destination-domain-v1";
  destinationValidation: "published-predecessor" | "configured-candidates";
}>;

export type TrustedKitDistribution = Readonly<{
  distributionId: string;
  distributionKind: "PUBLISHED" | "QUALIFIED_LOCAL";
  packageName: string;
  packageVersion: string;
  archiveSha256: string;
  archiveIntegrity: string;
  sourceAssociation: Readonly<{ releaseTag: string; sourceSha: string; sourceTree: string }
    | { baseCommit: string; sourceContentSha256: string }>;
  packageMemberManifest: Readonly<{ archiveMemberCount: number }>;
  runtimeProfileId: string;
}>;

type Installation = Readonly<{
  packageRoot: string;
  cliPath: string;
  cliSha256: string;
  packageName: string;
  packageVersion: string;
}>;

const digest = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

export function readMember(filename: string, limit: number): Buffer {
  const canonical = () => path.relative(filename, fs.realpathSync.native(filename)) === "";
  check(fs.lstatSync(filename).isFile() && canonical(), `Unsafe installed member ${filename}.`);
  const handle = fs.openSync(filename, "r");
  try {
    const stat = fs.fstatSync(handle);
    check(stat.isFile() && stat.nlink === 1 && stat.size <= limit && canonical(),
      `Unsafe or oversized installed member ${filename}.`);
    const bytes = Buffer.alloc(stat.size);
    let read = 0;
    while (read < bytes.length) {
      const length = fs.readSync(handle, bytes, read, bytes.length - read, read);
      check(length > 0, "Installed member shortened during the read.");
      read += length;
    }
    check(fs.readSync(handle, Buffer.alloc(1), 0, 1, read) === 0 && canonical(),
      "Installed member changed during the read.");
    return bytes;
  } finally {
    fs.closeSync(handle);
  }
}

// Read regular members from the authenticated npm archive without extracting files.
function archiveMembers(archive: Buffer, memberCount: number): Member[] {
  const bytes = gunzipSync(archive, { maxOutputLength: 16 * 1024 * 1024 });
  const members: Member[] = [];
  const names = new Set<string>();
  let offset = 0;
  for (; offset + 512 <= bytes.length; ) {
    const header = bytes.subarray(offset, offset + 512);
    if (header.every(byte => byte === 0)) break;
    const name = header.subarray(0, 100).toString("utf8").split("\0", 1)[0]!;
    const prefix = header.subarray(345, 500).toString("utf8").split("\0", 1)[0]!;
    const fullName = prefix ? prefix + "/" + name : name;
    const relative = fullName.slice("package/".length);
    const sizeText = header.subarray(124, 136).toString("ascii").replace(/\0.*$/, "").trim();
    check(header[156] === 48 && fullName.startsWith("package/") &&
      relative.split("/").every(part => /^[A-Za-z0-9_.@+-]+$/.test(part) &&
        part !== "." && part !== ".." && !part.endsWith(".") && part.toLowerCase() !== "node_modules") &&
      /^[0-7]+$/.test(sizeText) && !names.has(relative.toLowerCase()) && members.length < memberCount,
    "Invalid or duplicate Kit archive member.");
    const size = Number.parseInt(sizeText, 8);
    const start = offset + 512;
    check(size <= bytes.length - start, "Truncated Kit archive member.");
    names.add(relative.toLowerCase());
    members.push({ path: relative, size, digest: digest(bytes.subarray(start, start + size)) });
    offset = start + Math.ceil(size / 512) * 512;
  }
  check(members.length === memberCount && bytes.length - offset >= 1024 &&
    bytes.subarray(offset).every(byte => byte === 0), "Kit archive inventory or end marker differs.");
  return members;
}

function installedLedger(root: string, skipRootDependencies = false): Member[] {
  const members: Member[] = [];
  let remaining = 64 * 1024 * 1024;
  let entries = 0;
  function visit(relative: string, depth: number): void {
    const directory = path.join(root, relative);
    check(depth <= 24 && path.relative(directory, fs.realpathSync.native(directory)) === "",
      "Installed member directory escapes its canonical location.");
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      check(++entries <= 4096, "Installed member inventory exceeds its bound.");
      if (!relative && skipRootDependencies && entry.name === "node_modules") continue;
      const filename = relative ? relative + "/" + entry.name : entry.name;
      if (entry.isDirectory()) visit(filename, depth + 1);
      else {
        const bytes = readMember(path.join(root, filename), remaining);
        remaining -= bytes.length;
        members.push({ path: filename, size: bytes.length, digest: digest(bytes) });
      }
    }
  }
  visit("", 0);
  return members.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

function qualifyDependency(cliPath: string, requirement: Dependency) {
  const resolver = createRequire(cliPath);
  const root = (resolver.resolve.paths(requirement.name) ?? [])
    .map(directory => path.join(directory, requirement.name))
    .find(candidate => {
      try { fs.lstatSync(candidate); return true; }
      catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return false; throw error; }
    });
  check(root && path.relative(root, fs.realpathSync.native(root)) === "",
    `Missing or linked Kit runtime dependency ${requirement.name}.`);
  const entry = resolver.resolve(requirement.name);
  const relative = path.relative(root, entry);
  check(relative && !relative.startsWith("..") && !path.isAbsolute(relative),
    `Kit runtime dependency ${requirement.name} resolves outside its package.`);
  const metadata = JSON.parse(readMember(path.join(root, "package.json"), 64 * 1024).toString("utf8"));
  const version = String(metadata.version);
  const [major = 0, minor = 0, patch = 0] = version.split(".").map(Number);
  const [minMajor = 0, minMinor = 0, minPatch = 0] = requirement.version.replace(/^\^/, "").split(".").map(Number);
  const compatible = requirement.version.startsWith("^") && /^\d+\.\d+\.\d+$/.test(version) &&
    major === minMajor && (minor > minMinor || minor === minMinor && patch >= minPatch);
  check(metadata.name === requirement.name && (version === requirement.version || compatible),
    `Kit runtime dependency ${requirement.name} has an unqualified version.`);
  const ledgerSha256 = requirement.ledgerSha256 && digest(JSON.stringify(
    installedLedger(root).map(member => [member.path, member.size, member.digest])));
  check(ledgerSha256 === requirement.ledgerSha256,
    `Kit runtime dependency ${requirement.name} differs from its qualified member ledger.`);
  return { name: requirement.name, root, version, ...(ledgerSha256 && { ledgerSha256 }) };
}

/** The managed provider owns the production catalog instance. */
export function createKitProducerCatalog(
  distributionRecords: readonly TrustedKitDistribution[],
  runtimeRecords: readonly QualifiedKitRuntime[],
) {
  const distributions = new Map<string, TrustedKitDistribution>();
  const archives = new Map<string, TrustedKitDistribution>();
  const integrities = new Set<string>();
  const runtimes = new Map<string, QualifiedKitRuntime>();
  for (const runtime of runtimeRecords) {
    check(!runtimes.has(runtime.runtimeProfileId), "Duplicate qualified Kit runtime ID.");
    runtimes.set(runtime.runtimeProfileId, freeze(structuredClone(runtime)));
  }
  for (const record of distributionRecords) {
    check(!distributions.has(record.distributionId) && !archives.has(record.archiveSha256) &&
      !integrities.has(record.archiveIntegrity) && runtimes.has(record.runtimeProfileId), "Conflicting Kit distribution or missing qualified runtime.");
    const distribution = freeze(structuredClone(record));
    distributions.set(distribution.distributionId, distribution);
    archives.set(distribution.archiveSha256, distribution);
    integrities.add(distribution.archiveIntegrity);
  }
  function admit(distributionId: string, resolveInstallation: () => Installation, archive?: Buffer) {
    const distribution = distributions.get(distributionId);
    check(distribution, "Unknown Kit distribution.");
    check(archive || distribution.distributionKind === "PUBLISHED", "Qualified local Kit requires its archive.");
    if (archive) check(digest(archive) === distribution.archiveSha256 &&
      "sha512-" + createHash("sha512").update(archive).digest("base64") === distribution.archiveIntegrity,
    "Kit archive bytes differ from the exact FACTS03 distribution identity.");
    const manifest = archive && archiveMembers(archive, distribution.packageMemberManifest.archiveMemberCount);
    const installation = resolveInstallation();
    const runtime = runtimes.get(distribution.runtimeProfileId)!;
    check(installation.packageName === distribution.packageName && installation.packageVersion === distribution.packageVersion &&
      installation.cliSha256 === runtime.executable.digest &&
      path.relative(installation.cliPath, path.join(installation.packageRoot, runtime.executable.path)) === "",
    "FACTS03 installation does not match its qualified runtime and distribution.");
    const runtimeMembers = [runtime.executable, ...runtime.runtimeMembers];
    for (const member of runtimeMembers) {
      const bytes = readMember(path.join(installation.packageRoot, member.path), member.size);
      check(bytes.length === member.size && digest(bytes) === member.digest,
        `FACTS03 installed member ${member.path} differs from its qualified runtime.`);
    }
    if (manifest) {
      const installed = new Map(installedLedger(installation.packageRoot, true).map(member => [member.path, member]));
      check(installed.size === manifest.length && manifest.every(member => {
        const actual = installed.get(member.path);
        return actual?.size === member.size && actual.digest === member.digest;
      }), "FACTS03 installed member inventory differs from the exact selected archive.");
    }
    const runtimeDependencies = runtime.dependencies.map(requirement => qualifyDependency(installation.cliPath, requirement));
    return freeze({ distribution, runtime, installation: { ...installation }, archiveObserved: archive !== undefined,
      admissionMode: archive ? "authenticated-archive-pair" : "published-installation",
      memberScope: manifest ? "archive-members" : "runtime-members", installedMembers: manifest || runtimeMembers, runtimeDependencies });
  }
  return Object.freeze({ byArchive: (archiveSha256: string) => archives.get(archiveSha256), admit });
}

export type AdmittedKitProducer = ReturnType<ReturnType<typeof createKitProducerCatalog>["admit"]>;

export function custodyNodeEnvironment(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^(NODE_OPTIONS|NODE_PATH|NODE_COMPILE_CACHE|NODE_V8_COVERAGE|NODE_CHANNEL_FD)$/i.test(name)));
}

type RetainedDependency = Readonly<{
  name: string;
  version: string;
  files: Readonly<Record<string, string>>;
}>;

export function authenticateRetainedKitRuntime(
  archive: Buffer, installation: Installation, expected: readonly Member[],
  dependencyParent: string, dependencies: readonly RetainedDependency[],
) {
  const manifests = [archiveMembers(archive, expected.length), installedLedger(installation.packageRoot)];
  for (const [i, members] of manifests.entries()) {
    const byPath = new Map(members.map(member => [member.path, member]));
    check(byPath.size === expected.length && expected.every(member => {
      const actual = byPath.get(member.path);
      return actual?.size === member.size && actual.digest === member.digest;
    }), `FACTS02 ${i === 0 ? "archive" : "installed package"} member inventory differs from the retained ledger.`);
  }
  const names = dependencies.map(dependency => dependency.name);
  const require = createRequire(installation.cliPath);
  // Use Node's import-condition resolver from the actual CLI URL without importing any code.
  const imports: string[] = JSON.parse(execFileSync(process.execPath, [
    "--experimental-import-meta-resolve", "--input-type=module", "-e",
    "const [parent, ...names] = process.argv.slice(1); console.log(JSON.stringify(names.map(name => import.meta.resolve(name, parent))));",
    pathToFileURL(installation.cliPath).href, ...names,
  ], { env: custodyNodeEnvironment(), windowsHide: true, timeout: 10_000, maxBuffer: 64 * 1024, encoding: "utf8" }));
  const resolvedDependencies = dependencies.map(({ name, version, files }, index) => {
    const root = path.join(dependencyParent, name);
    const members = installedLedger(root);
    check(members.length === Object.keys(files).length &&
      members.every(member => Object.hasOwn(files, member.path) && files[member.path] === member.digest),
    `FACTS02 runtime dependency ${name} differs from its retained member ledger.`);
    const metadata = JSON.parse(readMember(path.join(root, "package.json"), 64 * 1024).toString("utf8"));
    check(metadata.name === name && metadata.version === version, `Wrong FACTS02 version for ${name}.`);
    const entrypoints = { import: fileURLToPath(imports[index]!), require: require.resolve(name) };
    for (const entry of Object.values(entrypoints)) {
      const relative = path.relative(root, entry).split(path.sep).join("/");
      check(Object.hasOwn(files, relative) && path.relative(entry, fs.realpathSync.native(entry)) === "",
        `FACTS02 runtime dependency ${name} resolves outside its authenticated members.`);
    }
    return { name, version, root, entrypoints, members };
  });
  return { installedMembers: manifests[1]!, resolvedDependencies };
}
