import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, expect, it } from "vitest";
import { createKitProducerCatalog, type QualifiedKitRuntime, type TrustedKitDistribution } from "../../src/audits/core/kitProducerAdmission.js";
import { authenticateFacts02CurrentResources, observeFacts02RetainedRuntime, resolveQualifiedKitArchive } from "../../src/audits/core/kitSourceProvider.js";

const sha = (text: Buffer | string, algorithm = "sha256") => createHash(algorithm).update(text).digest("hex");
const cli = "export const qualified = true;";
const asset = "qualified runtime asset";
const metadata = '{"name":"fixture-kit","version":"1.0.0","type":"module"}';
const dependencyManifest = '{"name":"fixture-runtime","version":"1.0.0","main":"index.js"}';
const dependencyCode = "module.exports = 1;";
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function files(documentation: string) {
  return { "package.json": metadata, "dist/cli.js": cli, "dist/asset": asset, "README.md": documentation };
}

const custodyArchive = process.env.LAB_FACTS02_KIT_ARCHIVE;
const custodyPackage = process.env.LAB_FACTS02_KIT_PACKAGE_ROOT;
if (custodyArchive && custodyPackage && fs.existsSync(path.resolve(custodyArchive, "../../validation/consumer-custody.json"))) {
  it("authenticates the independent FACTS02 consumer and denies changes to every required evidence family", () => {
    const authority = fs.mkdtempSync(path.join(os.tmpdir(), "fc-"));
    roots.push(authority);
    fs.mkdirSync(path.join(authority, ".git"));
    fs.writeFileSync(path.join(authority, "package.json"), '{"name":"@dailephd/my-dev-kit-lab"}');
    const campaign = path.join(authority, ".my-dev-kit-workflow/tmp/f03/h3/f02-final-reference");
    const negative = path.resolve(campaign, "../f02-a5/pack", path.basename(custodyArchive));
    const archive = path.join(campaign, "pack", path.basename(custodyArchive));
    const installed = path.join(campaign, "consumer/node_modules/@dailephd/my-dev-kit");
    const record = path.join(campaign, "validation/consumer-custody.json");
    fs.cpSync(path.resolve(custodyArchive, "../.."), campaign, { recursive: true });
    fs.mkdirSync(path.dirname(negative), { recursive: true });
    fs.copyFileSync(path.resolve(custodyArchive, "../../../f02-a5/pack", path.basename(custodyArchive)), negative);
    const verify = () => authenticateFacts02CurrentResources(authority, archive, installed);
    const originalRecord = fs.readFileSync(record);
    expect(verify).toThrow(/independently authenticated/);
    fs.unlinkSync(record);
    expect(() => resolveQualifiedKitArchive(archive, installed)).toThrow(/package-identity/);
    const observation = observeFacts02RetainedRuntime(archive, installed);
    expect(observation.consumer.installedMembers).toHaveLength(60);
    expect(observation.consumer.resolvedDependencies.map(dep => [dep.name, dep.version, dep.members.length])).toEqual([
      ["commander", "12.1.0", 14], ["smol-toml", "1.9.1", 19], ["typescript", "5.9.3", 132], ["web-tree-sitter", "0.25.10", 66],
    ]);
    fs.writeFileSync(record, JSON.stringify(observation, null, 2) + "\n");
    expect(verify()).toMatchObject({
      admissionMode: "QUALIFIED_CONSUMER_COPY", installed, archive, negativeArchive: negative,
      receiptSha256: "81a4673848803c6d3afd7701424e99e94d081f8eff8cc15c823cb3ca1e8bd8c1",
    });
    for (const file of [
      archive, negative, record, path.join(campaign, "validation/qualification.json"),
      path.join(campaign, "validation/archive-members.json"), path.join(campaign, "validation/dependency-members.json"),
      path.join(campaign, "consumer/package.json"), path.join(campaign, "consumer/package-lock.json"),
      path.join(installed, "README.md"), path.join(campaign, "consumer/node_modules/commander/esm.mjs"),
    ]) {
      const before = fs.readFileSync(file);
      fs.appendFileSync(file, "\n");
      try { expect(verify).toThrow(/package-identity/); }
      finally { fs.writeFileSync(file, before); }
    }
    fs.writeFileSync(record, originalRecord);
    const forged = { ...observation, verdict: "PASS" };
    fs.writeFileSync(record, JSON.stringify(forged, null, 2) + "\n");
    expect(verify).toThrow(/independently authenticated/);
    fs.writeFileSync(record, JSON.stringify(observation, null, 2) + "\n");
    const extra = path.join(installed, "dist/extra.js");
    fs.writeFileSync(extra, "export {}");
    expect(verify).toThrow(/installed package member inventory/);
    fs.unlinkSync(extra);
    const dependency = path.join(campaign, "consumer/node_modules/smol-toml");
    const foreign = path.join(authority, "foreign");
    fs.renameSync(dependency, foreign);
    expect(verify).toThrow(/package-identity/);
    fs.symlinkSync(foreign, dependency, process.platform === "win32" ? "junction" : "dir");
    expect(verify).toThrow(/package-identity/);
    fs.unlinkSync(dependency);
    fs.renameSync(foreign, dependency);
    expect(() => resolveQualifiedKitArchive(negative, installed)).toThrow(/does not match a qualified local archive/);
    const approvedArchive = fs.readFileSync(archive);
    fs.copyFileSync(negative, archive);
    try { expect(verify).toThrow(/does not match a qualified local archive/); }
    finally { fs.writeFileSync(archive, approvedArchive); }
    expect(verify().admissionMode).toBe("QUALIFIED_CONSUMER_COPY");
  }, 60_000);
}

function archive(entries: readonly [string, string][]) {
  const blocks = entries.flatMap(([name, value]) => {
    const header = Buffer.alloc(512);
    header.write("package/" + name);
    header.write(Buffer.byteLength(value).toString(8).padStart(11, "0"), 124);
    header[156] = 48;
    const data = Buffer.alloc(512);
    data.write(value);
    return [header, data];
  });
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

const runtime: QualifiedKitRuntime = {
  runtimeProfileId: "fixture-runtime-v1",
  executable: { path: "dist/cli.js", size: Buffer.byteLength(cli), digest: sha(cli) },
  runtimeMembers: [{ path: "dist/asset", size: Buffer.byteLength(asset), digest: sha(asset) }],
  dependencies: [{ name: "fixture-runtime", version: "1.0.0", ledgerSha256: sha(JSON.stringify([
    ["index.js", dependencyCode.length, sha(dependencyCode)],
    ["package.json", dependencyManifest.length, sha(dependencyManifest)],
  ])) }],
  artifactSchemaVersion: "1.2.0", extractorRevision: "source-audit-v1.9.0",
  supplementSchemaVersion: "1.0.0", pathIdentityProfile: "selected-source-path-v1",
  capabilities: ["FACTS03-DESTINATION-DOMAIN/1.0.0"],
  destinationProfile: "js-ts-finite-destination-domain-v1", destinationValidation: "configured-candidates",
};

function distribution(id: string, bytes: Buffer): TrustedKitDistribution {
  return {
    distributionId: id, distributionKind: "QUALIFIED_LOCAL", packageName: "fixture-kit", packageVersion: "1.0.0",
    archiveSha256: sha(bytes), archiveIntegrity: "sha512-" + createHash("sha512").update(bytes).digest("base64"),
    sourceAssociation: { baseCommit: "1".repeat(40), sourceContentSha256: "2".repeat(64) },
    packageMemberManifest: { archiveMemberCount: 4 }, runtimeProfileId: "fixture-runtime-v1",
  };
}

const archiveA = archive(Object.entries(files("Fixture distribution A")));
const archiveB = archive(Object.entries(files("Fixture distribution B")));
const a = distribution("fixture-A", archiveA);
const b = distribution("fixture-B", archiveB);

function install(documentation: string) {
  const workspace = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "lab-kit-admission-")));
  roots.push(workspace);
  const packageRoot = path.join(workspace, "node_modules", "fixture-kit");
  const dependency = path.join(workspace, "node_modules", "fixture-runtime");
  fs.mkdirSync(path.join(packageRoot, "dist"), { recursive: true });
  fs.mkdirSync(dependency, { recursive: true });
  for (const [name, contents] of Object.entries(files(documentation))) fs.writeFileSync(path.join(packageRoot, name), contents);
  fs.writeFileSync(path.join(dependency, "package.json"), dependencyManifest);
  fs.writeFileSync(path.join(dependency, "index.js"), dependencyCode);
  const cliPath = path.join(packageRoot, "dist", "cli.js");
  return { workspace, dependency, packageRoot, resolve: () => ({ packageRoot, cliPath,
    cliSha256: sha(fs.readFileSync(cliPath)), packageName: "fixture-kit", packageVersion: "1.0.0" }) };
}

it.each([[a, b], [b, a]])("admits each archive independently regardless of catalog order", (first, second) => {
  const catalog = createKitProducerCatalog([first, second], [runtime]);
  const admittedA = catalog.admit(catalog.byArchive(sha(archiveA))!.distributionId, install("Fixture distribution A").resolve, archiveA);
  const admittedB = catalog.admit(catalog.byArchive(sha(archiveB))!.distributionId, install("Fixture distribution B").resolve, archiveB);
  expect(admittedA.runtime).toBe(admittedB.runtime);
  expect(admittedA.distribution.distributionId).toBe("fixture-A");
  expect(admittedB.distribution.distributionId).toBe("fixture-B");
  expect(admittedA.distribution.archiveSha256).not.toBe(admittedB.distribution.archiveSha256);
  expect(Object.isFrozen(admittedA.installation)).toBe(true);
});

it("rejects catalog ambiguity, including a reused distribution ID or archive", () => {
  for (const duplicate of [a, { ...b, distributionId: a.distributionId }, { ...a, distributionId: b.distributionId }])
    expect(() => createKitProducerCatalog([a, duplicate], [runtime])).toThrow(/Conflicting Kit distribution/);
  expect(() => createKitProducerCatalog([a], [runtime, runtime])).toThrow(/Duplicate qualified Kit runtime/);
});

it("rejects an unregistered same-runtime archive and a wrong installation with identical CLI bytes", () => {
  const catalog = createKitProducerCatalog([a, b], [runtime]);
  const unknown = archive(Object.entries(files("Unregistered documentation")));
  const installed = install("Fixture distribution B");
  expect(catalog.byArchive(sha(unknown))).toBeUndefined();
  expect(() => catalog.admit(a.distributionId, installed.resolve, unknown)).toThrow(/exact FACTS03 distribution/);
  expect(() => catalog.admit(a.distributionId, installed.resolve, archiveA)).toThrow(/installed member inventory/);
  fs.writeFileSync(path.join(installed.packageRoot, "README.md"), "Modified documentation");
  expect(() => catalog.admit(b.distributionId, installed.resolve, archiveB)).toThrow(/installed member inventory/);
});

it.each(["dist/cli.js", "dist/asset", "dependency"])("rejects changed %s", member => {
  const catalog = createKitProducerCatalog([a], [runtime]);
  const installed = install("Fixture distribution A");
  fs.appendFileSync(member === "dependency" ? path.join(installed.dependency, "index.js") : path.join(installed.packageRoot, member), "change");
  expect(() => catalog.admit(a.distributionId, installed.resolve, archiveA)).toThrow(/qualified runtime|installed member|qualified member ledger/);
});

it.each(["archive path", "archive duplicate", "installed member", "dependency"])("rejects unsafe %s", kind => {
  const installed = install("Fixture distribution A");
  if (kind.startsWith("archive")) {
    const entries = Object.entries(files("Fixture distribution A"));
    entries[3]![0] = kind === "archive path" ? "../README.md" : "dist/cli.js";
    const bytes = archive(entries);
    const catalog = createKitProducerCatalog([distribution("unsafe", bytes)], [runtime]);
    expect(() => catalog.admit("unsafe", installed.resolve, bytes)).toThrow(/Invalid or duplicate/);
  } else {
    const location = kind === "dependency" ? installed.dependency : path.join(installed.packageRoot, "dist");
    const moved = path.join(installed.workspace, "outside");
    fs.renameSync(location, moved);
    fs.symlinkSync(moved, location, process.platform === "win32" ? "junction" : "dir");
    const catalog = createKitProducerCatalog([a], [runtime]);
    expect(() => catalog.admit(a.distributionId, installed.resolve, archiveA)).toThrow(/Unsafe|linked/);
  }
});
