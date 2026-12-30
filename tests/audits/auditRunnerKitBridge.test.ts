import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// The legacy collector is wrapped (not replaced) so tests can prove when it is,
// and is not, invoked.
// Test-only wrapper: lets one test drive the real audit command with an explicit
// Kit request (the command has no provider flag). Production code is untouched.
const forceProvider = vi.hoisted(() => ({ mode: undefined as undefined | "kit", override: undefined as Partial<import("../../src/audits/core/auditRunner.js").RunAuditOptions> | undefined }));
vi.mock("../../src/audits/core/auditRunner.js", async () => {
  const actual = await vi.importActual<typeof import("../../src/audits/core/auditRunner.js")>("../../src/audits/core/auditRunner.js");
  return {
    ...actual,
    runAudit: (options: Parameters<typeof actual.runAudit>[0]) =>
      actual.runAudit(forceProvider.mode ? { ...options, ...forceProvider.override, sourceProviderMode: forceProvider.mode } : options),
  };
});


import { verifyAuditExecutionReceipts } from "../../src/audits/core/auditExecutionReceipt.js";
import { normalizeAuditConfig } from "../../src/audits/core/auditConfig.js";
import {
  DEFAULT_AUDIT_REGISTRY,
  KIT_SOURCE_EVIDENCE_REQUIREMENTS,
  NON_SOURCE_DETECTOR_IDS,
  detectorRequiresKitSourceEvidence,
  resolveKitSourceEvidenceRequirement,
  selectDetectors,
  type AuditDetector,
} from "../../src/audits/core/auditRegistry.js";
import { runAudit } from "../../src/audits/core/auditRunner.js";
import { KitSourceEvidenceAcquisitionError } from "../../src/audits/core/kitSourceEvidence.js";
import { FACTS03_C4_FINAL_IMPLEMENTATION_KIT, FACTS03_CORRECTED_FINAL_IMPLEMENTATION_KIT, FACTS03_FINAL_IMPLEMENTATION_KIT, FACTS03_LOCAL_CORRECTION_KIT, QUALIFIED_CURRENT_PUBLISHED_KIT, QUALIFIED_PUBLISHED_KIT,
  resolveInstalledKitPackage, resolveQualifiedKitArchive, type KitCommandRunner } from "../../src/audits/core/kitSourceProvider.js";
import { runAuditCommandFromArgs } from "../../src/commands/runAuditCommand.js";
import { runMeasuredCommand } from "../../src/core/runMeasuredCommand.js";


const CANDIDATE_ROOT = path.resolve(
  process.env.LAB_KIT_CANDIDATE_ROOT ??
    path.join("node_modules", "@dailephd", "my-dev-kit")
);
if (!fs.existsSync(path.join(CANDIDATE_ROOT, "package.json"))) throw new Error("Required published Kit installation missing");

const roots: string[] = [];
function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `lab-kit-runner-${prefix}-`));
  roots.push(dir);
  return dir;
}
afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

function writeFiles(root: string, files: Record<string, string>): void {
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, ...relative.split("/"));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
}

function fixture(files: Record<string, string>): string {
  const root = tempDir("fx");
  writeFiles(root, { "package.json": JSON.stringify({ name: "fx", version: "1.0.0" }), ...files });
  return root;
}

function detector(id: string, run: AuditDetector["run"] = () => []): AuditDetector {
  return {
    id,
    auditType: "code-rot",
    title: id,
    description: id,
    supportedIncludeAreas: ["docs", "tests", "package", "architecture", "cli"],
    run,
  };
}

function spyRunner(): { runCommand: KitCommandRunner; calls: string[][] } {
  const calls: string[][] = [];
  return {
    calls,
    runCommand: async (options) => {
      calls.push([...(options.args ?? [])]);
      return runMeasuredCommand(options);
    },
  };
}

function configFor(root: string, failOn = "none") {
  return normalizeAuditConfig({ target: root, failOn, out: path.join(root, "audit-out") } as never, root);
}

beforeEach(() => {
  forceProvider.override = undefined;
});

// The explicit qualification lane requires the sealed local pair. Ordinary
// public CI has no access to these implementation-only inputs.
describe.skipIf(process.env.LAB_FACTS03_LOCAL_PAIR !== "1")("FACTS03 exact local pair", () => {
  const expected = process.env.LAB_FACTS03_FINAL_PAIR === "1"
    ? FACTS03_C4_FINAL_IMPLEMENTATION_KIT : FACTS03_LOCAL_CORRECTION_KIT;

  function bindings() {
    const archive = process.env.LAB_FACTS03_LOCAL_ARCHIVE;
    const installed = process.env.LAB_FACTS03_LOCAL_PACKAGE_ROOT;
    if (!archive || !installed) throw new Error("Exact local pair requires both artifact paths.");
    return { archive, installed, deps: resolveQualifiedKitArchive(archive, installed) };
  }

  it("authenticates the local archive and canonical members without changing the default", () => {
    const { archive, installed, deps } = bindings();
    expect(deps.expectation).toBe(expected);
    expect(resolveInstalledKitPackage().cliSha256).toBe(QUALIFIED_CURRENT_PUBLISHED_KIT.cliSha256);
    expect(() => resolveQualifiedKitArchive(archive, CANDIDATE_ROOT)).toThrow(/version "1\.16\.5" is not 1\.16\.4/);
    const root = tempDir("wrong-local");
    const impostor = path.join(root, "archive.tgz");
    fs.writeFileSync(impostor, "not the qualified archive");
    expect(() => resolveQualifiedKitArchive(impostor, installed)).toThrow(/qualified local archive/);
    for (const member of ["package.json", "dist/cli.js", "dist/assets/tree-sitter-rust-orchard.wasm"]) {
      const output = path.join(root, member);
      fs.mkdirSync(path.dirname(output), { recursive: true });
      fs.copyFileSync(path.join(installed, member), output);
    }
    fs.appendFileSync(path.join(root, "dist/assets/tree-sitter-rust-orchard.wasm"), "changed");
    expect(() => resolveQualifiedKitArchive(archive, root)).toThrow(/tree-sitter-rust-orchard/);
    fs.appendFileSync(path.join(root, "dist/cli.js"), "changed");
    expect(() => resolveQualifiedKitArchive(archive, root)).toThrow(/CLI SHA-256/);
  });

  it.runIf(process.env.LAB_FACTS03_FINAL_PAIR === "1")("admits all three historical pairs and rejects cross-pair and superseded bytes", () => {
    const { archive, installed, deps } = bindings();
    expect(deps.expectation).toBe(FACTS03_C4_FINAL_IMPLEMENTATION_KIT);
    expect(expected.runtimeProfileId).toBe("kit-facts03-configured-candidates-c4-stream");
    const predecessorInstalled = process.env.LAB_FACTS03_C4_PREDECESSOR_PACKAGE_ROOT;
    for (const [previous, previousArchive, previousInstalled] of [
      [FACTS03_LOCAL_CORRECTION_KIT, process.env.LAB_FACTS03_ORIGINAL_ARCHIVE, process.env.LAB_FACTS03_ORIGINAL_PACKAGE_ROOT],
      [FACTS03_FINAL_IMPLEMENTATION_KIT, process.env.LAB_FACTS03_PRIOR_FINAL_ARCHIVE, process.env.LAB_FACTS03_PRIOR_FINAL_PACKAGE_ROOT],
      [FACTS03_CORRECTED_FINAL_IMPLEMENTATION_KIT, process.env.LAB_FACTS03_C4_PREDECESSOR_ARCHIVE, predecessorInstalled],
    ] as const) {
      if (!previousArchive || !previousInstalled) throw new Error("The retained historical pair is required.");
      expect(resolveQualifiedKitArchive(previousArchive, previousInstalled).expectation).toBe(previous);
      expect(previous.runtimeProfileId).toBe("kit-facts03-configured-candidates");
      expect(previous.distributionId).not.toBe(expected.distributionId);
      expect(() => resolveQualifiedKitArchive(previousArchive, installed)).toThrow(/CLI SHA-256|exact selected archive/);
      expect(() => resolveQualifiedKitArchive(archive, previousInstalled)).toThrow(/CLI SHA-256|exact selected archive/);
      if (previous !== FACTS03_CORRECTED_FINAL_IMPLEMENTATION_KIT) {
        expect(() => resolveQualifiedKitArchive(previousArchive, predecessorInstalled!)).toThrow(/exact selected archive/);
      }
    }
    const superseded = process.env.LAB_FACTS03_SUPERSEDED_ARCHIVE;
    if (!superseded) throw new Error("The superseded distribution is required.");
    const bytes = fs.readFileSync(superseded);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe("03e3fce0eb1d9b5dc7910f0578cc0cda0d528f89a185f5f4b4e769764665f439");
    expect(() => resolveQualifiedKitArchive(superseded, installed)).toThrow(/does not match a qualified local archive/);
  });

  it.each(["standalone", "batch", "stream"])("qualifies the configured family and retains an open sibling through %s", async mode => {
    const { deps } = bindings();
    const root = fixture({
      "package.json": '{"name":"fx","type":"module"}',
      "tsconfig.json": '{"compilerOptions":{"module":"NodeNext","moduleResolution":"NodeNext"}}',
      "tests/imports.test.ts": [
        'declare const choice: boolean;',
        'declare const unresolved: string;',
        'import(choice ? "../src/peer.js" : unresolved);',
        'import("../src/other.js");',
        'import("../src/literal.js");',
        'import("../src/absent.js");',
      ].join("\n"),
      "src/peer.ts": "export const peer = 1;",
      "src/other.tsx": "export const other = 2;",
      "src/literal.js": "export const literal = 3;",
      "src/unreferenced.ts": "export const unreferenced = 4;",
    });
    const result = await runAudit({
      config: { ...configFor(root), include: ["tests", "cli", "package"] }, toolRoot: root,
      registry: DEFAULT_AUDIT_REGISTRY.filter(d => d.id === "dead-code-candidate" || d.id === "test-rot"),
      kitSourceProviderDependencies: { ...deps, disableStream: mode !== "stream", disableBatch: mode === "standalone" },
    });
    expect(result.predicateCoverage?.context).toMatchObject({ archiveSha256: expected.archiveSha256,
      cliSha256: expected.cliSha256 });
    expect(result.exitCode).toBe(2);
    const evidence = result.coverage!.filter(record => record.attribution?.evidenceProfiles?.includes("P03"));
    expect(evidence.some(record => record.reason.includes("src/peer.ts"))).toBe(true);
    expect(evidence.some(record => record.attribution?.boundState === "OPEN")).toBe(true);
    expect(result.predicateCoverage?.metrics.nativeCoverageRecordCount.count).toBe(result.coverage!.length);
  }, 120000);

  it("uses native built-in value evidence while retaining compiler-inclusive and expression gaps", async () => {
    const { deps } = bindings();
    const origin = "tests/explicit-builtins.test.ts";
    const root = fixture({
      "package.json": '{"name":"fx","type":"module"}',
      "tsconfig.json": '{"compilerOptions":{"module":"NodeNext","moduleResolution":"NodeNext"}}',
      [origin]: [
        "import type { Stats } from 'node:fs';",
        "void import('node:fs/promises');",
        "void import(flag ? 'node:path' : process.env.UNKNOWN);",
        "void import('node:not-a-real-builtin');",
        "void import(flag ? 'node:os' : 'unknown-sibling-package');",
        "void import(new URL('../src/anchor.js', import.meta.url).href);",
        "import 'node:stream';",
      ].join("\n"),
      "src/anchor.js": "export const anchor = 1;",
      "src/unreferenced.js": "export const unreferenced = 1;",
    });
    const result = await runAudit({
      config: { ...configFor(root), include: ["tests", "cli", "package"] }, toolRoot: root,
      registry: DEFAULT_AUDIT_REGISTRY.filter(d => d.id === "dead-code-candidate" || d.id === "test-rot"),
      kitSourceProviderDependencies: { ...deps, disableStream: true, disableBatch: true },
    });
    const coverage = result.predicateCoverage!;
    const records = coverage.records.filter(row => row.source.identity === origin && row.predicate === "missing-source-import");
    const builtin = { status: "QUALIFIED", actualStatus: "runtime-builtin", mandatory: true,
      attribution: expect.objectContaining({ boundState: "OPEN", reasonCodes: expect.arrayContaining(["COMPILER_ROUTE_UNRESOLVED"]) }) };
    expect(records).toContainEqual(expect.objectContaining({ ...builtin, reason: expect.stringContaining('"node:fs/promises"') }));
    expect(records).toContainEqual(expect.objectContaining({ ...builtin, reason: expect.stringContaining('"node:path"'),
      attribution: expect.objectContaining({ boundState: "OPEN", evidenceProfiles: expect.arrayContaining(["P03"]),
        reasonCodes: expect.arrayContaining(["COMPILER_ROUTE_UNRESOLVED"]), alternativeId: 0 }) }));
    expect(records).toContainEqual(expect.objectContaining({ status: "UNAVAILABLE", mandatory: true,
      attribution: expect.objectContaining({ regionId: "operand-inventory", reasonClass: "INCOMPLETE_OBSERVATION_INVENTORY",
        span: expect.objectContaining({ startLine: 3 }) }) }));
    expect(records).toContainEqual(expect.objectContaining({ status: "UNAVAILABLE", mandatory: true,
      reason: expect.stringContaining('"node:not-a-real-builtin"') }));
    for (const [alternativeId, status] of [[0, "QUALIFIED"], [1, "UNAVAILABLE"]] as const) {
      expect(records).toContainEqual(expect.objectContaining({ status, mandatory: true,
        attribution: expect.objectContaining({ alternativeId, span: expect.objectContaining({ startLine: 5 }) }) }));
    }
    expect(records).toContainEqual(expect.objectContaining({ status: "UNAVAILABLE", mandatory: true,
      attribution: expect.objectContaining({ boundState: "OPEN", reasonClass: "OPEN_REFERENCE_DOMAIN",
        reasonCodes: expect.arrayContaining(["STATIC_MODEL_ONLY"]), span: expect.objectContaining({ startLine: 6 }) }) }));
    const dead = coverage.records.filter(row => row.detectorId === "dead-code-candidate" && row.source.identity === origin);
    for (const line of [1, 2, 3, 7]) {
      expect(dead).toContainEqual(expect.objectContaining({ status: "UNAVAILABLE", mandatory: true,
        attribution: expect.objectContaining({ boundState: "OPEN", span: expect.objectContaining({ startLine: line }) }) }));
    }
    expect(coverage.context).toMatchObject({ archiveSha256: expected.archiveSha256,
      cliSha256: expected.cliSha256 });
    expect(result.exitCode).toBe(2);
    expect(coverage.coverageCompletenessStatus).toBe("INCOMPLETE");
  }, 120000);

  it("authenticates binary data applicability separately from applicable text and executable content", async () => {
    const { deps } = bindings();
    const corpus = "tests/fixtures/android/advanced-security-fixtures/secret-candidates-bounds/module/";
    const binary = corpus + "binary-control.properties";
    const text = corpus + "text-control.properties";
    const unknownRole = "tests/fixtures/command-control.properties";
    const executable = corpus + "unavailable.test.ts";
    const changed = corpus + "changed-control.properties";
    const removed = corpus + "removed-control.properties";
    const root = fixture({
      "src/anchor.ts": "export const anchor = 1;",
      "tests/anchor.test.ts": "export {};",
      [binary]: "npm run binary-command\0",
      [text]: "npm run missing-text-command\n",
      [unknownRole]: "npm run fixture-command\0",
      [executable]: "export {};",
      [changed]: "abc\0",
      [removed]: "abc\0",
    });
    const detector = DEFAULT_AUDIT_REGISTRY.find(d => d.id === "test-rot")!;
    const result = await runAudit({
      config: { ...configFor(root), include: ["tests"] }, toolRoot: root,
      registry: [{ ...detector, run(ctx) {
        const reader = ctx.kitSourceReader!;
        expect(reader.authenticatedRawTestObservation?.(changed)).toEqual({ kind: "AUTHENTICATED_NON_TEXT" });
        fs.writeFileSync(path.join(root, changed), "xyz\0");
        fs.unlinkSync(path.join(root, removed));
        expect(reader.authenticatedRawTestObservation?.(changed)).toEqual({ kind: "UNAVAILABLE" });
        expect(reader.authenticatedRawTestObservation?.(removed)).toEqual({ kind: "UNAVAILABLE" });
        return detector.run({ ...ctx, kitSourceReader: {
          ...reader,
          async cachedAuthenticatedFixtureContent(filePath) {
            if (filePath === executable) {
              throw new KitSourceEvidenceAcquisitionError("capability-insufficient", "Executable content unavailable in control.");
            }
            return reader.cachedAuthenticatedFixtureContent?.(filePath);
          },
        } });
      } }],
      kitSourceProviderDependencies: { ...deps, disableStream: true, disableBatch: true },
    });
    const content = result.coverage!.filter(row => row.predicate === "bounded-content predicates");
    expect(content.filter(row => row.source.identity === binary)).toEqual([
      expect.objectContaining({ status: "NOT_APPLICABLE", actualStatus: "authenticated-non-text", mandatory: false }),
    ]);
    expect(result.coverage!.filter(row => row.source.identity === binary && row.mandatory)).toEqual([]);
    expect(content).toContainEqual(expect.objectContaining({ source: { kind: "file", identity: text }, status: "QUALIFIED", mandatory: true }));
    expect(result.issues.some(issue => issue.title.includes("missing-text-command"))).toBe(true);
    for (const origin of [unknownRole, changed, removed, executable]) {
      expect(content).toContainEqual(expect.objectContaining({ source: { kind: "file", identity: origin }, status: "UNAVAILABLE", mandatory: true }));
    }
    expect(result.exitCode).toBe(2);
  }, 120000);
});

describe("FACTS03 managed published runner", () => {

  function observeB5Fixture(label: string, result: Awaited<ReturnType<typeof runAudit>>) {
    const coverage = result.predicateCoverage!;
    expect(coverage.context).toMatchObject({ packageVersion: QUALIFIED_CURRENT_PUBLISHED_KIT.packageVersion, archiveSha256: QUALIFIED_CURRENT_PUBLISHED_KIT.archiveSha256,
      cliSha256: QUALIFIED_CURRENT_PUBLISHED_KIT.cliSha256 });
    expect(coverage.metrics.nativeCoverageRecordCount.count).toBe(result.coverage!.length);
    expect(coverage.coverageCompletenessStatus).toBe("INCOMPLETE");
    expect(coverage.metrics.actualFindingCount.count).toBe(result.issues.length);
    const m = coverage.metrics;
    if (process.env.LAB_B5_FIXTURE_METRICS === "1") process.stdout.write("B5_FIXTURE " + JSON.stringify({ label, native: m.nativeCoverageRecordCount.count,
      mandatory: m.mandatoryCoverageRecordCount.count, gaps: m.mandatoryGapRecordCount.count, qualification: m.recordedMandatoryQualificationRate,
      obligations: m.attributableObligationCount.count, facts: m.uniqueAuthenticatedFactCount.count,
      shared: m.sharedCrossDetectorFactCount.count, candidates: m.affectedCandidateCount.count, candidatesComplete: m.affectedCandidateCount.complete,
      exact: m.exactAttributionRate, withoutObligation: m.unattributedCoverageRecordCount.count,
      findings: m.actualFindingCount.count, exit: result.exitCode }) + "\n");
    return coverage;
  }

  async function audit(files: Record<string, string>, failOn = "none",
    wrapCommand: (run: KitCommandRunner) => KitCommandRunner = run => run) {
    const root = fixture(files);
    const spy = spyRunner();
    const config = { ...configFor(root, failOn), include: ["cli", "package"] as const };
    const result = await runAudit({ config: { ...config, include: [...config.include] }, toolRoot: root,
      registry: DEFAULT_AUDIT_REGISTRY.filter(d => d.id === "dead-code-candidate"),
      kitSourceProviderDependencies: { runCommand: wrapCommand(spy.runCommand), disableStream: true, disableBatch: true },
    });
    return { result, calls: spy.calls };
  }


  async function auditTestRot(files: Record<string, string>, failOn = "none",
    wrapCommand: (run: KitCommandRunner, root: string) => KitCommandRunner = run => run) {
    const root = fixture(files);
    const spy = spyRunner();
    const result = await runAudit({ config: { ...configFor(root, failOn), include: ["tests"] }, toolRoot: root,
      registry: DEFAULT_AUDIT_REGISTRY.filter(d => d.id === "test-rot"),
      kitSourceProviderDependencies: { runCommand: wrapCommand(spy.runCommand, root), disableStream: true, disableBatch: true },
    });
    return { result, calls: spy.calls };
  }

  const declarationOrigin = "src/augment.ts";
  const declarationPeer = "src/shapes.ts";
  const declarationFlag = "--declaration-completeness-proof";
  const declarationPair = {
    [declarationOrigin]: [
      "export interface WidgetShape { size: number }",
      "export type WidgetLabel = string;",
      "export declare function parseWidget(value: string): number;",
      "declare global { interface Window { widgetReady: boolean } }",
      "const enum WidgetMode { Primary }",
    ].join("\n"),
    [declarationPeer]: [
      "export interface widgetshape { size: number }",
      "export type WidgetLabel = string;",
      "export function parseWidget(value: string) { return value.length; }",
    ].join("\n"),
    "tests/outside.test.ts": "export interface WidgetShape {}",
    "vitest.config.ts": "export interface WidgetShape {}",
  };

  async function auditDeclarations(files: Record<string, string>, failOn = "none", options: {
    wrap?: (run: KitCommandRunner, root: string) => KitCommandRunner;
    beforeDetector?: (ctx: Parameters<AuditDetector["run"]>[0]) => void;
  } = {}) {
    const root = fixture(files);
    const spy = spyRunner();
    const duplicate = DEFAULT_AUDIT_REGISTRY.find(d => d.id === "duplicate-implementation-candidate")!;
    const observed: import("../../src/audits/core/kitFacts03Consumer.js").Facts03ConsumerResult[] = [];
    const result = await runAudit({
      config: { ...configFor(root, failOn), include: ["package", "architecture"] }, toolRoot: root,
      registry: [{ ...duplicate, run(ctx) {
        options.beforeDetector?.(ctx);
        const reader = ctx.kitSourceReader!;
        return duplicate.run({ ...ctx, kitSourceReader: { ...reader, async readFacts03Evidence(selections) {
          const results = await reader.readFacts03Evidence!(selections);
          observed.push(...results);
          return results;
        } } });
      } }],
      kitSourceProviderDependencies: { runCommand: options.wrap?.(spy.runCommand, root) ?? spy.runCommand,
        disableStream: true, disableBatch: true },
    });
    return { result, observed, proofCalls: spy.calls.filter(args => args.includes(declarationFlag)) };
  }

  function declarationFindings(result: Awaited<ReturnType<typeof runAudit>>) {
    return result.issues.filter(issue => issue.evidence.some(entry => entry.message.startsWith("Source facts:")));
  }

  it("B4C ordinary declarations stay complete and skip P04 under native exit 0 and exit 1", async () => {
    const ordinary = {
      "src/one.ts": "export interface WidgetShape {}",
      "src/two.ts": "export interface WidgetShape {}",
    };
    for (const [threshold, exitCode] of [["none", 0], ["low", 0], ["medium", 1]] as const) {
      const files = exitCode === 0 ? ordinary : {
        ...ordinary,
        "package.json": JSON.stringify({ name: "fx", version: "1.0.0", scripts: {
          first: "tsx scripts/start.ts", second: "tsx scripts/start.ts",
        } }),
        "scripts/start.ts": "console.log('start');",
      };
      const { result, proofCalls, observed } = await auditDeclarations(files, threshold);
      expect(result.issues.some(issue => issue.severity === "medium" && issue.title.includes("duplicate entrypoints")))
        .toBe(exitCode === 1);
      expect(result.exitCode).toBe(exitCode);
      expect(result.detectorErrors).toEqual([]);
      expect(declarationFindings(result)).toMatchObject([{ affectedFiles: ["src/one.ts", "src/two.ts"],
        severity: "info", confidence: "low", falsePositiveRisk: "high" }]);
      expect(result.coverage?.filter(record => record.capability === "declarations" && record.mandatory)).toMatchObject([
        ...(exitCode === 1 ? [{ status: "QUALIFIED", source: { identity: "scripts/start.ts" } }] : []),
        { status: "QUALIFIED", source: { identity: "src/one.ts" } },
        { status: "QUALIFIED", source: { identity: "src/two.ts" } },
      ]);
      expect(proofCalls).toEqual([]);
      expect(observed).toEqual([]);
    }
  }, 120000);

  it("B4C published P04 qualifies interface, type and ambient residual positives with native exit 2", async () => {
    const { result, observed, proofCalls } = await auditDeclarations(declarationPair);
    const coverage = observeB5Fixture("declarations", result);
    expect(coverage.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: "QUALIFIED", attribution: expect.objectContaining({ dimension: "exported-named", relatedFacts: expect.arrayContaining([expect.objectContaining({ factId: expect.stringContaining("#declaration#1#") })]) }) }),
      expect.objectContaining({ status: "UNAVAILABLE", mandatory: true, attribution: expect.objectContaining({ dimension: "residual-legacy", reasonClass: "OPEN_RESIDUAL_DECLARATION_DOMAIN" }) }),
    ]));
    expect(proofCalls.map(args => args.slice(4, -1))).toEqual([
      ["--audit-file", declarationOrigin, "--page", "0", declarationFlag],
    ]);
    expect(observed).toMatchObject([{ status: "AVAILABLE", value: { proof: {
      scope: "named-top-level",
      executableDeclarations: { coverage: "partial", reasonCodes: ["UNESTABLISHED_CONST_ENUM_RUNTIME"] },
      exportedNamedDeclarations: { coverage: "complete", witnessFactIds: [
        "audit-fact:src%2Faugment.ts#declaration#1#0#0", "audit-fact:src%2Faugment.ts#declaration#2#0#0",
      ] },
      regionObservations: expect.arrayContaining([
        expect.objectContaining({ classification: "ambient", span: expect.objectContaining({ startLine: 4 }) }),
      ]),
    } } }]);
    expect(result.sourceFacts.files.find(file => file.relativePath === declarationOrigin)).toMatchObject({
      parseStatus: "file-level-only", kit: { producerStatus: "parsed", capabilities: { declarations: "partial" } },
    });
    expect(result.exitCode).toBe(2);
    expect(result.sourceFacts.filesByParseStatus["file-level-only"]).toBe(1);
    expect(declarationFindings(result)).toHaveLength(3);
    for (const [kind, name] of [["interface", "WidgetShape"], ["type", "WidgetLabel"], ["function", "parseWidget"]]) {
      expect(declarationFindings(result).find(issue => issue.title.includes(kind + ' "' + name + '"'))).toMatchObject({
        severity: "info", confidence: "low", falsePositiveRisk: "high",
        affectedFiles: [declarationOrigin, declarationPeer],
        evidence: [{ message: expect.stringContaining("authenticated exported declaration candidates") }],
      });
    }
    expect(result.coverage).toEqual(expect.arrayContaining([
      expect.objectContaining({ predicate: "duplicate declarations: exported-named scope", status: "QUALIFIED" }),
      expect.objectContaining({ predicate: "duplicate declarations: authenticated residual", status: "FINDING_SUPPORTED",
        diagnostic: expect.stringContaining("audit-fact:src%2Faugment.ts#declaration#3#0#0") }),
      expect.objectContaining({ predicate: "duplicate declarations: residual legacy scope",
        source: { kind: "file", identity: declarationOrigin }, actualStatus: "OPEN", status: "UNAVAILABLE", mandatory: true }),
    ]));
  }, 120000);

  it("B4C keeps scoped positives under partial exported coverage and rejects a cloned residual declaration", async () => {
    const { result, observed } = await auditDeclarations({
      ...declarationPair, [declarationOrigin]: declarationPair[declarationOrigin].replace("const enum WidgetMode { Primary }", ""),
    }, "none", {
      beforeDetector(ctx) {
        const file = ctx.sourceFacts!.files.find(entry => entry.relativePath === declarationOrigin)!;
        const index = file.declarations.findIndex(declaration => declaration.name === "parseWidget");
        expect(index).toBeGreaterThanOrEqual(0);
        file.declarations[index] = { ...file.declarations[index]! };
      },
      wrap: run => async options => {
        const response = await run(options);
        if (!options.args?.includes(declarationFlag)) return response;
        const page = JSON.parse(response.stdout);
        const proof = page.declarationCompletenessProof;
        expect(proof.executableDeclarations.coverage).toBe("complete");
        const reasonCodes = ["UNQUALIFIED_EXPORT_ATTRIBUTION"];
        proof.exportedNamedDeclarations = { ...proof.exportedNamedDeclarations, coverage: "partial", reasonCodes };
        proof.reasonCodes = reasonCodes;
        return { ...response, stdout: JSON.stringify(page) };
      },
    });
    expect(observed).toMatchObject([{ status: "AVAILABLE", value: { proof: {
      executableDeclarations: { coverage: "complete" }, exportedNamedDeclarations: { coverage: "partial" },
    } } }]);
    expect(declarationFindings(result)).toHaveLength(2);
    expect(declarationFindings(result).map(issue => issue.title).join("\n")).not.toContain("parseWidget");
    expect(result.exitCode).toBe(2);
    expect(result.coverage).toEqual(expect.arrayContaining([
      expect.objectContaining({ predicate: "duplicate declarations: exported-named scope", actualStatus: "partial",
        status: "UNAVAILABLE", mandatory: true }),
      expect.objectContaining({ predicate: "duplicate declarations: unqualified residual", status: "UNAVAILABLE",
        mandatory: true, diagnostic: expect.stringContaining("audit-fact:src%2Faugment.ts#declaration#3#0#0") }),
    ]));
  }, 120000);

  it("B4C keeps the residual domain open with no observed residual and preserves global grouping limits", async () => {
    const declaration = [
      "export interface WidgetShape { count: number }",
      "export interface WidgetShape { title: string }",
      "export interface LocalOnly {}",
      "export interface LocalOnly { label: string }",
      "export type KindMatters = string;",
      "export function test_helper() {}",
      "declare global { interface Window {} }",
    ].join("\n");
    const peer = "export interface WIDGETSHAPE {}";
    const { result, observed, proofCalls } = await auditDeclarations({
      [declarationOrigin]: declaration,
      "src/first.ts": peer + "\nexport interface KindMatters {}\nexport function test_helper() {}",
      "src/second.ts": peer,
      "src/third.ts": peer,
      "src/fourth.ts": peer,
    });
    expect(proofCalls).toHaveLength(1);
    expect(observed).toMatchObject([{ status: "AVAILABLE", value: { proof: {
      executableDeclarations: { coverage: "complete" }, exportedNamedDeclarations: { coverage: "complete" },
    } } }]);
    expect(declarationFindings(result)).toEqual([]);
    expect(result.coverage?.filter(record =>
      ["duplicate declarations: authenticated residual", "duplicate declarations: unqualified residual"].includes(record.predicate)))
      .toEqual([]);
    expect(result.coverage).toContainEqual(expect.objectContaining({
      predicate: "duplicate declarations: residual legacy scope", source: { identity: declarationOrigin, kind: "file" },
      actualStatus: "OPEN", mandatory: true, status: "UNAVAILABLE",
    }));
    expect(result.exitCode).toBe(2);
  }, 120000);


  it("B4C published P04 keeps an unsupported export attribution open without manufacturing a duplicate", async () => {
    const { result, observed, proofCalls } = await auditDeclarations({
      [declarationOrigin]: [
        "export interface IndependentShape {}",
        "export { Unbound as WidgetShape };",
        "declare global { interface Window {} }",
      ].join("\n"),
      [declarationPeer]: "export interface IndependentShape {}\nexport interface WidgetShape {}",
    });
    expect(proofCalls).toHaveLength(1);
    expect(observed).toMatchObject([{ status: "AVAILABLE", value: { proof: {
      executableDeclarations: { coverage: "complete" },
      exportedNamedDeclarations: { coverage: "partial", reasonCodes: ["UNQUALIFIED_EXPORT_ATTRIBUTION"],
        witnessFactIds: ["audit-fact:src%2Faugment.ts#declaration#1#0#0"] },
    } } }]);
    expect(declarationFindings(result)).toMatchObject([{
      title: 'Exported interface "IndependentShape" is declared in 2 unrelated files (weak signal)',
      affectedFiles: [declarationOrigin, declarationPeer],
    }]);
    expect(result.coverage).toEqual(expect.arrayContaining([
      expect.objectContaining({ predicate: "duplicate declarations: exported-named scope", actualStatus: "partial",
        status: "UNAVAILABLE", mandatory: true }),
      expect.objectContaining({ predicate: "duplicate declarations: residual legacy scope", actualStatus: "OPEN",
        status: "UNAVAILABLE", mandatory: true }),
    ]));
    expect(result.exitCode).toBe(2);
  }, 120000);


  it.each(["omitted", "stale", "invalid", "wrong-origin"] as const)("B4C %s P04 cannot manufacture a duplicate", async mode => {
    let requests = 0;
    const pending = auditDeclarations({
      [declarationOrigin]: "export interface WidgetShape {}\ndeclare global { interface Window {} }",
      [declarationPeer]: declarationPair[declarationPeer],
    }, "none", {
      wrap: (run, root) => async options => {
        const response = await run(options);
        if (!options.args?.includes(declarationFlag)) return response;
        requests += 1;
        const page = JSON.parse(response.stdout);
        expect(page.declarationCompletenessProof).toBeDefined();
        if (mode === "stale") {
          writeFiles(root, { [declarationOrigin]: "export interface ChangedShape {}" });
          return response;
        }
        if (mode === "omitted") delete page.declarationCompletenessProof;
        else if (mode === "wrong-origin") page.declarationCompletenessProof.originFile = declarationPeer;
        else page.declarationCompletenessProof.exportedNamedDeclarations.witnessFactIds = [
          "audit-fact:src%2Faugment.ts#declaration#99#0#0",
        ];
        return { ...response, stdout: JSON.stringify(page) };
      },
    });
    if (mode === "invalid" || mode === "wrong-origin") {
      await expect(pending).rejects.toMatchObject({ category: "artifact-invalid" });
    } else {
      const { result, observed } = await pending;
      expect(observed).toMatchObject([{ status: "UNAVAILABLE", reason: mode === "stale" ? "stale-evidence" : "missing-standalone-member" }]);
      expect(result.exitCode).toBe(2);
      expect(declarationFindings(result)).toEqual([]);
      expect(result.coverage).toContainEqual(expect.objectContaining({
        predicate: "duplicate declarations: residual legacy scope", actualStatus: "OPEN", mandatory: true, status: "UNAVAILABLE",
      }));
    }
    expect(requests).toBe(1);
  }, 120000);


  const testOrigin = "tests/control.test.ts";
  const completeTestRot = {
    [testOrigin]: [
      "import '../src/foo.server';",
      "export { fixture } from '../src/foo.fixture';",
      "import '../src/next.config';",
      "import '../src/data.json';",
      "import '../assets/theme.css';",
      "import '../src/absent.css';",
      "import '../src/absent.js';",
      "import { test as base } from '@playwright/test';",
      "const isolatedTest = base.extend({});",
      "const test = isolatedTest.extend({});",
      "test.skip(process.env.CI === 'true', 'conditional');",
      "test.only('focus', () => {});",
    ].join("\n"),
    "src/foo.server.ts": "export const server = 1;",
    "src/foo.fixture.ts": "export const fixture = 1;",
    "src/next.config.ts": "export default {};",
    "src/data.json": "{}",
    "assets/theme.css": "body {}",
  };

  it.each([["none", 0], ["high", 1]] as const)("qualifies dotted stems, physical resources and multi-hop modifiers with fail-on %s", async (failOn, exitCode) => {
    const { result, calls } = await auditTestRot(completeTestRot, failOn);
    expect(result.detectorErrors).toEqual([]);
    expect(result.exitCode).toBe(exitCode);
    expect(result.issues.map(issue => issue.title)).toEqual([
      'Test "tests/control.test.ts" imports a missing source file: "../src/absent.css"',
      'Test "tests/control.test.ts" imports a missing source file: "../src/absent.js"',
      'Committed "test.skip(" in "tests/control.test.ts"',
      'Committed "test.only(" in "tests/control.test.ts"',
    ]);
    const skip = result.issues.find(issue => issue.title.includes("test.skip"))!;
    const only = result.issues.find(issue => issue.title.includes("test.only"))!;
    expect(skip).toMatchObject({ severity: "medium", releaseBlocking: false,
      recommendedAction: expect.stringContaining("whether the .skip call is intentional"),
      validationCommands: ["npx playwright test tests/control.test.ts"] });
    expect(only).toMatchObject({ severity: "high", releaseBlocking: true });
    expect(result.coverage).toEqual(expect.arrayContaining([
      expect.objectContaining({ predicate: "missing-source-import", status: "QUALIFIED", reason: expect.stringContaining("../src/foo.server") }),
      expect.objectContaining({ predicate: "missing-source-import", status: "QUALIFIED", reason: expect.stringContaining("physical resource presence (outside-selection)") }),
      expect.objectContaining({ predicate: "missing-source-import", status: "FINDING_SUPPORTED", reason: expect.stringContaining("physical absence of the exact relative resource") }),
      expect.objectContaining({ predicate: "executable test modifiers", status: "QUALIFIED" }),
    ]));
    expect(calls.filter(args => args.includes("--resource-reference-proof"))).toHaveLength(3);
    expect(calls.filter(args => args.includes("--test-modifier-chain-proof"))).toHaveLength(1);
    expect(calls.filter(args => args.includes("--package-reference-proof") || args.includes("--destination-domain-proof"))).toEqual([]);
  }, 120000);

  it("keeps a positive finite alternative and an aliased Playwright finding under separate unresolved obligations", async () => {
    const { result, calls } = await auditTestRot({
      [testOrigin]: [
        "import { runner as focused } from '../src/barrel.ts';",
        "const name = process.env.CONTROL ? '../src/used.js' : 'unknown-absent-package';",
        "void import(name);",
        "focused.only('focus', () => {});",
        "function shadow(focused: any) { focused.skip(); }",
        "const example = 'focused.skip()'; // focused.only()",
      ].join("\n"),
      "src/wrapper.ts": [
        "import { test as base } from '@playwright/test';",
        "const isolatedTest = base.extend({});",
        "const runner = isolatedTest.extend({}); export { runner };",
      ].join("\n"),
      "src/barrel.ts": "export { runner } from './wrapper.ts';",
      "src/used.ts": "export const used = 1;",
    });
    expect(result.exitCode).toBe(2);
    expect(result.issues.map(issue => issue.title), JSON.stringify(result.detectorErrors)).toEqual(['Committed "focused.only(" in "tests/control.test.ts"']);
    expect(result.coverage).toEqual(expect.arrayContaining([
      expect.objectContaining({ predicate: "missing-source-import", status: "QUALIFIED", reason: expect.stringContaining("alternative 0") }),
      expect.objectContaining({ predicate: "missing-source-import", status: "UNAVAILABLE", mandatory: true,
        reason: expect.stringContaining("unknown-absent-package") }),
      expect.objectContaining({ predicate: "executable test modifiers", status: "UNAVAILABLE", mandatory: true }),
    ]));
    expect(calls.filter(args => args.includes("--destination-domain-proof"))).toHaveLength(1);
    expect(calls.filter(args => args.includes("--test-modifier-chain-proof"))).toHaveLength(1);
    const coverage = observeB5Fixture("test-rot", result);
    const alternatives = coverage.records.filter(r => r.attribution.alternativeId !== undefined);
    expect(alternatives).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: "QUALIFIED", attribution: expect.objectContaining({ alternativeId: 0, precision: "EXACT_SUBJECT" }) }),
      expect.objectContaining({ status: "UNAVAILABLE", attribution: expect.objectContaining({ alternativeId: 1, precision: "EXACT_SUBJECT" }) }),
    ]));
    expect(new Set(alternatives.map(row => row.obligationId)).size).toBe(2);
    expect(coverage.records).toContainEqual(expect.objectContaining({ predicate: "executable test modifier call",
      status: "FINDING_SUPPORTED", attribution: expect.objectContaining({ observationId: "only", span: expect.objectContaining({ startLine: 4 }) }) }));
  }, 120000);

  it("qualifies linked package imports once and leaves ordinary nonrelative imports outside the audit", async () => {
    const { result, calls } = await auditTestRot({
      "tsconfig.json": JSON.stringify({ compilerOptions: { module: "NodeNext", moduleResolution: "NodeNext", paths: { "@local/types": ["./src/shape.d.ts"] } } }),
      "package.json": JSON.stringify({ name: "fx", version: "1.0.0", type: "module", imports: { "#local": "./src/runtime.js" }, dependencies: { "qualified-package": "1.0.0" } }),
      "src/shape.d.ts": "export interface Shape { id: number }",
      "src/runtime.js": "export const local = 1;",
      "node_modules/qualified-package/package.json": JSON.stringify({
        name: "qualified-package", version: "1.0.0", type: "module",
        exports: { ".": { types: "./index.d.ts", import: "./index.js" } },
      }),
      "node_modules/qualified-package/index.d.ts": "export declare const value: number;",
      "node_modules/qualified-package/index.js": "export const value = 1;",
      "node_modules/@types/node/package.json": JSON.stringify({ name: "@types/node", version: "1.0.0", types: "index.d.ts" }),
      "node_modules/@types/node/index.d.ts": "declare module 'node:path' { export function join(...paths: string[]): string; }",
      [testOrigin]: [
        "import 'uninstalled-static-package';",
        "void import('node:path');",
        "void import('#local');",
        "void import('qualified-package');",
        "void import('@local/types');",
        "void import('uninstalled-dynamic-package');",
      ].join("\n"),
    });
    expect(result.exitCode).toBe(2);
    expect(result.issues).toEqual([]);
    expect(result.coverage!.filter(row => row.predicate === "missing-source-import" && row.reason.includes("uninstalled-dynamic-package")))
      .toEqual([expect.objectContaining({ status: "UNAVAILABLE", mandatory: true })]);
    expect(result.coverage!.filter(row => row.reason.includes("uninstalled-static-package"))).toEqual([]);
    const destinations = result.coverage!.filter(row => row.predicate === "missing-source-import");
    expect(destinations).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: "QUALIFIED", actualStatus: "outside", reason: expect.stringContaining("installed-package route") }),
      expect.objectContaining({ status: "QUALIFIED", actualStatus: "present", reason: expect.stringContaining("package-imports value route") }),
      expect.objectContaining({ status: "QUALIFIED", actualStatus: "runtime-builtin", reason: expect.stringContaining('"node:path"'),
        attribution: expect.objectContaining({ boundState: "OPEN", reasonCodes: expect.arrayContaining(["COMPILER_ROUTE_UNRESOLVED"]) }) }),
      expect.objectContaining({ status: "UNAVAILABLE", reason: expect.stringMatching(/@local\/types.*VALUE_ROUTE_UNRESOLVED/) }),
    ]));
    const linked = result.predicateCoverage?.records.find(row => row.predicate === "missing-source-import" &&
      row.reason.includes("package-imports value route"));
    expect(linked?.attribution).toMatchObject({ precision: "EXACT_SUBJECT", producerProfile: "js-ts-finite-destination-domain-v1",
      expressionId: expect.any(String), factId: expect.any(String), span: { startLine: 3 },
      relatedFacts: [expect.objectContaining({ factId: linked?.attribution.factId,
        span: { startLine: 3, startColumn: 5, endLine: 3, endColumn: 21 } })] });
    expect(linked?.attribution.expressionId).not.toBe(linked?.attribution.factId);
    expect(calls.filter(args => args.includes("--package-reference-proof"))).toHaveLength(5);
    expect(calls.filter(args => args.includes("--destination-domain-proof"))).toHaveLength(5);
  }, 120000);


  it("keeps an indexed dotted stem open and a directory at a resource path unresolved", async () => {
    let stripped = false;
    const { result, calls } = await auditTestRot({
      [testOrigin]: "import '../src/foo.server'; import '../src/theme.css'; it.only('focus', () => {});",
      "src/foo.server.ts": "export const server = 1;",
      "src/theme.css/member.txt": "directory control",
    }, "none", run => async options => {
      const response = await run(options);
      if (!options.args?.includes("--audit-import-target") || response.exitCode !== 0) return response;
      const raw = JSON.parse(response.stdout);
      if (raw.sourceSpecifier !== "../src/foo.server") return response;
      expect(raw.candidatePaths).toEqual(["src/foo.server.ts"]);
      delete raw.sourceReferenceProof;
      stripped = true;
      return { ...response, stdout: JSON.stringify(raw) };
    });
    expect(stripped).toBe(true);
    expect(result.exitCode).toBe(2);
    expect(result.issues.map(issue => issue.title)).toEqual(['Committed "it.only(" in "tests/control.test.ts"']);
    expect(result.coverage!.filter(row => row.predicate === "missing-source-import" && row.status === "UNAVAILABLE"))
      .toEqual([expect.objectContaining({ reason: expect.stringContaining("../src/foo.server") }),
        expect.objectContaining({ reason: expect.stringContaining("../src/theme.css") })]);
    expect(calls.filter(args => args.includes("--resource-reference-proof"))).toHaveLength(1);
    expect(calls.filter(args => args.includes("--package-reference-proof") || args.includes("--test-modifier-chain-proof"))).toEqual([]);
  }, 120000);

  it("qualifies a complete finite expression with a physically present resource outside selection", async () => {
    const { result, calls } = await auditTestRot({
      [testOrigin]: "const selected = process.env.SELECT ? '../src/present.ts' : '../assets/present.css'; void import(selected);",
      "src/present.ts": "export const present = 1;",
      "assets/present.css": "body {}",
    });
    expect(result.detectorErrors).toEqual([]);
    expect(result.exitCode).toBe(0);
    expect(result.issues).toEqual([]);
    expect(result.coverage!.filter(row => row.predicate === "missing-source-import")).toEqual([
      expect.objectContaining({ status: "QUALIFIED", reason: expect.stringContaining("alternative 0") }),
      expect.objectContaining({ status: "QUALIFIED", reason: expect.stringContaining("physical resource presence (outside-selection)") }),
    ]);
    expect(calls.filter(args => args.includes("--destination-domain-proof"))).toHaveLength(1);
    expect(calls.filter(args => args.includes("--resource-reference-proof"))).toEqual([]);
  }, 120000);

  it("qualifies each finite relative alternative while keeping import inventory independently incomplete", async () => {
    const { result, calls } = await auditTestRot({
      [testOrigin]: [
        "import '../src/present.ts';",
        "const selected = process.env.SELECT ? '../src/present.ts' : '../src/absent.ts';",
        "void import(selected);",
        "void require(process.env.UNKNOWN);",
      ].join("\n"),
      "src/present.ts": "export const present = 1;",
    });
    expect(result.exitCode).toBe(2);
    expect(result.issues).toEqual([expect.objectContaining({
      title: 'Test "tests/control.test.ts" imports a missing source file: "../src/absent.ts"',
      description: expect.stringContaining("possible static import destination"),
    })]);
    expect(result.coverage).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: "QUALIFIED", predicate: "missing-source-import", reason: expect.stringContaining("alternative 0") }),
      expect.objectContaining({ status: "FINDING_SUPPORTED", predicate: "missing-source-import", reason: expect.stringContaining("alternative 1") }),
    ]));
    expect(result.coverage!.some(row => row.mandatory && row.status === "UNAVAILABLE" &&
      row.source.identity === testOrigin && row.reason.includes("unsupported-require"))).toBe(true);
    expect(calls.filter(args => args.includes("--destination-domain-proof"))).toHaveLength(1);
  }, 120000);

  it("keeps distinct modifier observations at one persisted finding ID with parameterized syntax present", async () => {
    const { result, calls } = await auditTestRot({
      [testOrigin]: [
        "import { test } from '@playwright/test';",
        "import { test as unit } from 'vitest';",
        "unit.each([1, 2])('case %i', () => {});",
        "test.only('first', () => {}); test.only('second', () => {});",
      ].join("\n"),
    });
    expect(result.detectorErrors).toEqual([]);
    expect(result.exitCode).toBe(0);
    expect(result.issues).toEqual([expect.objectContaining({ releaseBlocking: true,
      title: 'Committed "test.only(" in "tests/control.test.ts"',
      validationCommands: ["npx playwright test tests/control.test.ts"] })]);
    const callsAtLine = result.coverage!.filter(row => row.predicate === "executable test modifier call");
    expect(callsAtLine).toHaveLength(2);
    expect(callsAtLine.map(row => row.reason)).toEqual([
      expect.stringContaining('"startLine":4,"startColumn":0'),
      expect.stringContaining('"startLine":4,"startColumn":30'),
    ]);
    expect(calls.filter(args => args.includes("--test-modifier-chain-proof"))).toHaveLength(1);
  }, 120000);

  const staleChainFiles = {
    [testOrigin]: "import { runner as focused } from '../src/wrapper.ts'; focused.only('focus', () => {});",
    "src/wrapper.ts": "import { test as base } from '@playwright/test'; const wrapped = base.extend({}); export const runner = wrapped.extend({});",
  };

  it("does not use a P05 chain whose wrapper changed after acquisition", async () => {
    let changed = false;
    const { result } = await auditTestRot(staleChainFiles, "none", (run, root) => async options => {
      const response = await run(options);
      if (!options.args?.includes("--test-modifier-chain-proof") || response.exitCode !== 0) return response;
      const raw = JSON.parse(response.stdout);
      expect(raw.testModifierChainProof?.observations).toHaveLength(1);
      fs.appendFileSync(path.join(root, "src/wrapper.ts"), "\n// changed after query");
      changed = true;
      return response;
    });
    expect(changed).toBe(true);
    expect(result.exitCode).toBe(2);
    expect(result.issues).toEqual([]);
    expect(result.detectorErrors).toContainEqual(expect.objectContaining({ message: expect.stringContaining("stale-evidence") }));
    expect(result.predicateCoverage?.coverageByReason.counts.STALE_EVIDENCE).toBe(1);
  }, 120000);

  it("fails closed when a returned P05 observation is malformed", async () => {
    let mutated = false;
    await expect(auditTestRot(staleChainFiles, "none", run => async options => {
      const response = await run(options);
      if (!options.args?.includes("--test-modifier-chain-proof") || response.exitCode !== 0) return response;
      const raw = JSON.parse(response.stdout);
      expect(raw.testModifierChainProof?.observations).toHaveLength(1);
      raw.testModifierChainProof.observations[0].chainIndex = 17;
      mutated = true;
      return { ...response, stdout: JSON.stringify(raw) };
    })).rejects.toMatchObject({ category: "artifact-invalid" });
    expect(mutated).toBe(true);
  }, 120000);

  it.each([["none", 0], ["low", 1]] as const)("keeps a genuine unused finding with complete reference coverage and fail-on %s", async (failOn, exitCode) => {
    const { result, calls } = await audit({
      "src/index.ts": "import './foo.server.ts'; import './data.json'; import './theme.css';",
      "src/foo.server.ts": "export const used = 1;",
      "src/unused.ts": "export const unused = 2;",
      "src/data.json": "{}",
      "src/theme.css": "body {}",
    }, failOn);
    expect(result.detectorErrors).toEqual([]);
    expect(result.exitCode).toBe(exitCode);
    expect(result.issues.filter(i => i.title.includes("has no detected in-repo importer")).flatMap(i => i.affectedFiles))
      .toEqual(["src/unused.ts"]);
    expect(calls.filter(args => args.includes("--audit-import-target") && !args.includes("--resource-reference-proof"))).toHaveLength(3);
    expect(calls.filter(args => args.includes("--resource-reference-proof"))).toHaveLength(2);
    expect(calls.filter(args => args.includes("--package-reference-proof") || args.includes("--destination-domain-proof"))).toHaveLength(0);
  }, 120000);

  const dottedStemFiles = {
    "src/index.ts": "import './foo.server';",
    "src/foo.server.ts": "export const used = 1;",
    "src/unused.ts": "export const unused = 2;",
  };

  it("discharges the exact dotted-stem candidate using the ordinary source-reference witness", async () => {
    const { result, calls } = await audit(dottedStemFiles);
    expect(result.detectorErrors).toEqual([]);
    expect(result.exitCode).toBe(0);
    expect(result.coverage!.filter(c => c.mandatory && c.status === "UNAVAILABLE")).toEqual([]);
    expect(result.coverage).toContainEqual(expect.objectContaining({
      source: { kind: "file", identity: "src/index.ts" }, predicate: "selected module reference", status: "QUALIFIED",
      reason: "Kit qualifies one selected static source reference for this recorded module reference.",
      proof: expect.objectContaining({ kind: "import-target", references: [expect.any(String), "src/foo.server.ts"] }),
    }));
    expect(result.issues.filter(i => i.title.includes("has no detected in-repo importer")).flatMap(i => i.affectedFiles))
      .toEqual(["src/unused.ts"]);
    expect(calls.filter(args => args.includes("--package-reference-proof"))).toEqual([]);
  }, 120000);

  it("keeps an indexed dotted-stem target unresolved when its ordinary witness is unavailable", async () => {
    let removed = false;
    const { result } = await audit(dottedStemFiles, "none", run => async options => {
      const response = await run(options);
      if (!options.args?.includes("--audit-import-target") || response.exitCode !== 0) return response;
      const raw = JSON.parse(response.stdout);
      if (raw.sourceSpecifier !== "./foo.server") return response;
      expect(raw.candidatePaths).toEqual(["src/foo.server.ts"]);
      expect(raw.sourceReferenceProof.qualifiedReference.targetPath).toBe("src/foo.server.ts");
      delete raw.sourceReferenceProof;
      removed = true;
      return { ...response, stdout: JSON.stringify(raw) };
    });
    expect(removed).toBe(true);
    expect(result.detectorErrors).toEqual([{
      id: "dead-code-candidate",
      message: expect.stringMatching(/^PARTIAL_COVERAGE UNAVAILABLE:.*Remaining affected candidates: \["src\/foo\.server\.ts","src\/unused\.ts"\]/),
    }]);
    expect(result.coverage!.filter(c => c.predicate === "selected module reference")).toEqual([]);
    expect(result.exitCode).toBe(2);
    expect(result.coverage).toEqual(expect.arrayContaining([expect.objectContaining({
      source: { kind: "file", identity: "src/index.ts" }, status: "UNAVAILABLE", mandatory: true,
      reason: expect.stringContaining('Remaining affected candidates: ["src/foo.server.ts","src/unused.ts"]'),
    })]));
  }, 120000);

  it("discharges only the witnessed dotted-stem candidate when an independent expression stays open", async () => {
    const { result } = await audit({
      ...dottedStemFiles,
      "src/index.ts": "import './foo.server'; void import(process.env.TARGET);",
    });
    expect(result.detectorErrors).toEqual([{
      id: "dead-code-candidate",
      message: expect.stringMatching(/^PARTIAL_COVERAGE UNAVAILABLE:.*Remaining affected candidates: \["src\/unused\.ts"\]/),
    }]);
    expect(result.exitCode).toBe(2);
    const coverage = observeB5Fixture("dead-code", result);
    expect(coverage.metrics.affectedCandidateCount).toMatchObject({ count: 1, complete: true, paths: ["src/unused.ts"] });
    expect(coverage.records).toContainEqual(expect.objectContaining({ mandatory: true, status: "UNAVAILABLE",
      attribution: expect.objectContaining({ expressionId: expect.any(String), boundState: "OPEN",
        affectedCandidatePaths: ["src/unused.ts"], precision: "EXACT_SUBJECT" }) }));
    const gaps = result.coverage!.filter(c => c.mandatory && c.status === "UNAVAILABLE");
    expect(gaps).toEqual([expect.objectContaining({
      source: { kind: "file", identity: "src/index.ts" },
      reason: expect.stringMatching(/dynamic import.*"kind":"OPEN".*Remaining affected candidates: \["src\/unused\.ts"\]/),
    })]);
  }, 120000);

  it("keeps an independent finding and an open sibling after a qualified expression witness", async () => {
    const { result, calls } = await audit({
      "src/index.ts": "const name = process.env.CONTROL ? './used.js' : 'unknown-absent-package'; void import(name);",
      "src/used.ts": "export const used = 1;",
      "src/old/possible.ts": "export const possible = 2;",
    });
    expect(result.exitCode).toBe(2);
    expect(result.issues.some(i => i.affectedFiles.includes("src/old/possible.ts") && i.title.includes("old/"))).toBe(true);
    const gaps = result.coverage!.filter(c => c.mandatory && c.status === "UNAVAILABLE" && c.reason.includes("js-ts-finite-destination-domain-v1"));
    expect(gaps).toHaveLength(1);
    expect(gaps[0]?.reason).toContain('Remaining affected candidates: ["src/old/possible.ts"]');
    expect(gaps[0]?.reason).toContain('"kind":"OPEN"');
    expect(calls.filter(args => args.includes("--destination-domain-proof"))).toHaveLength(1);
  }, 120000);

  it("keeps a directory at a resource path unresolved without treating it as absent", async () => {
    const { result, calls } = await audit({
      "src/index.ts": "import './theme.css';",
      "src/theme.css/.keep": "",
      "src/unused.ts": "export const unused = 2;",
    });
    expect(result.exitCode).toBe(2);
    expect(result.coverage).toEqual(expect.arrayContaining([expect.objectContaining({
      status: "UNAVAILABLE", mandatory: true,
      reason: expect.stringMatching(/js-ts-resource-reference-v1.*physical UNQUALIFIED; executable UNDETERMINED.*"kind":"OPEN".*\["src\/unused.ts"\]/),
    })]));
    expect(calls.filter(args => args.includes("--resource-reference-proof"))).toHaveLength(1);
  }, 120000);

  it("accounts for a linked literal import once alongside a separate open expression", async () => {
    const { result, calls } = await audit({
      "src/index.ts": "void import('./linked.ts'); void import(process.env.TARGET);",
      "src/linked.ts": "export const used = 1;",
      "src/unused.ts": "export const unused = 2;",
    });
    expect(result.exitCode).toBe(2);
    const referenceGaps = result.coverage!.filter(c => c.mandatory && c.reason.includes("bound ") && c.status === "UNAVAILABLE");
    expect(referenceGaps).toHaveLength(1);
    expect(referenceGaps[0]?.reason).toContain('Remaining affected candidates: ["src/unused.ts"]');
    expect(calls.filter(args => args.includes("--audit-import-target") && !args.includes("--destination-domain-proof"))).toHaveLength(1);
    expect(calls.filter(args => args.includes("--destination-domain-proof"))).toHaveLength(1);
  }, 120000);

  it("uses a type-only local alias witness and a disjoint installed subpath", async () => {
    const { result, calls } = await audit({
      "package.json": JSON.stringify({ name: "fx", version: "1.0.0", type: "module", dependencies: { external: "1.0.0" } }),
      "tsconfig.json": JSON.stringify({ compilerOptions: { module: "ESNext", moduleResolution: "Bundler",
        paths: { "@local/types": ["./src/shape.d.ts"] } } }),
      "src/index.ts": "import type { Shape } from '@local/types'; import value from 'external/sub'; export const item: Shape = value;",
      "src/shape.d.ts": "export interface Shape { id: number }",
      "src/unused.ts": "export const unused = 2;",
      "node_modules/external/package.json": JSON.stringify({ name: "external", version: "1.0.0", type: "module",
        exports: { "./sub": { types: "./sub.d.ts", import: "./sub.js" } } }),
      "node_modules/external/sub.js": "export default { id: 1 };",
      "node_modules/external/sub.d.ts": "declare const value: { id: number }; export default value;",
    });
    const references = result.coverage!.filter(c => c.predicate === "selected file reference domain");
    expect(references.map(c => c.reason)).toEqual(expect.arrayContaining([
      expect.stringContaining("compiler/declaration src/shape.d.ts"),
      expect.stringMatching(/value-bearing installed-package complete.*"paths":\[\]/),
    ]));
    expect(result.exitCode).toBe(2);
    const mandatory = result.coverage!.filter(c => c.mandatory && c.status === "UNAVAILABLE");
    expect(mandatory.map(c => c.source.identity)).toEqual(["src/shape.d.ts", "src/shape.d.ts"]);
    expect(mandatory.every(c => c.reason.endsWith('Remaining affected candidates: ["src/unused.ts"].'))).toBe(true);
    expect(calls.filter(args => args.includes("--package-reference-proof"))).toHaveLength(2);
    expect(calls.filter(args => args.includes("--resource-reference-proof"))).toHaveLength(0);
  }, 120000);

  it.each([["empty", "# no statements"], ["literal", "& 'ABSOLUTE_WORKER'"], ["unsupported", "if ("]] as const)(
    "keeps the PowerShell %s origin separate from ordinary imports", async (kind, source) => {
      const root = fixture({
        "scripts/origin.ps1": source,
        "scripts/worker.ps1": "# no statements",
        "src/unused.ts": "export const unused = 2;",
      });
      if (kind === "literal") {
        // On POSIX the test targets parser unavailability. An absolute path under
        // .my-dev-kit-workflow triggers Kit's earlier PowerShell keyword preflight.
        const worker = process.platform === "win32" ? path.join(root, "scripts", "worker.ps1") : "./worker.ps1";
        writeFiles(root, { "scripts/origin.ps1": source.replace("ABSOLUTE_WORKER", worker) });
      }
      const spy = spyRunner();
      const result = await runAudit({ config: { ...configFor(root), include: ["cli", "package"] }, toolRoot: root,
        registry: DEFAULT_AUDIT_REGISTRY.filter(d => d.id === "dead-code-candidate"),
        kitSourceProviderDependencies: { runCommand: spy.runCommand, disableStream: true, disableBatch: true },
      });
      expect(spy.calls.filter(args => args.includes("--powershell-reference-origin-proof"))).toHaveLength(2);
      const origin = result.coverage!.filter(c => c.source.identity === "scripts/origin.ps1");
      const nativeQualified = origin.some(c => c.reason.includes("AST inventory complete"));
      if (process.platform !== "win32") {
        expect(origin.some(c => c.attribution?.reasonCodes?.includes("PARSER_UNAVAILABLE"))).toBe(true);
      }
      const projectedOrigin = result.predicateCoverage!.records.filter(r =>
        r.source.identity === "scripts/origin.ps1" && r.attribution.evidenceProfiles?.includes("P06"));
      expect(projectedOrigin.length).toBeGreaterThan(0);
      expect(projectedOrigin.every(r => r.attribution.precision === "AGGREGATE_SCOPE" && !r.attribution.factId)).toBe(true);
      if (nativeQualified && kind === "empty") {
        expect(origin.filter(c => c.mandatory && c.status === "UNAVAILABLE")).toEqual([]);
        expect(result.exitCode).toBe(0);
      } else {
        expect(result.exitCode).toBe(2);
        expect(origin.some(c => c.mandatory && c.reason.includes('"kind":"OPEN"'))).toBe(true);
        if (nativeQualified && kind === "literal") {
          expect(origin.some(c => c.reason.includes('witnesses ["scripts/worker.ps1"]'))).toBe(true);
          expect(origin.filter(c => c.mandatory).every(c => !c.reason.split("Remaining affected candidates: ").at(-1)?.includes("scripts/worker.ps1"))).toBe(true);
          expect(projectedOrigin.some(r => r.attribution.observations?.some(o => o.physicalState === "present"))).toBe(true);
          expect(projectedOrigin.filter(r => r.mandatory).every(r =>
            r.attribution.boundState === "OPEN" && !r.attribution.affectedCandidatePaths?.includes("scripts/worker.ps1"))).toBe(true);
        }
      }
    }, 120000);
});

it.each([
  {
    description: "writes retained findings and public coverage errors while CLI fail-on none returns 2",
    source: "await import(process.env.LAB_FIXTURE_DESTINATION);",
    exitCode: 2,
  },
  {
    description: "writes retained findings and exits 0 for a constant import disjoint from the selected domain",
    source: "const name='./unknown.js'; await import(name);",
    exitCode: 0,
  },
])("$description", async ({ source, exitCode }) => {
  const root = fixture({ "tests/check.test.ts": `${source}\ntest.only('retained',()=>{});\n` });
  const workspace = tempDir("b5-receipts");
  const out = path.join(workspace, "audit-out");
  forceProvider.mode = "kit";
  forceProvider.override = { registry: DEFAULT_AUDIT_REGISTRY.filter(d => d.id === "test-rot") };
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    expect(await runAuditCommandFromArgs(["--target", root, "--include", "tests", "--fail-on", "none", "--out", out],
      { evidenceWorkspace: workspace })).toBe(exitCode);
    const report = JSON.parse(fs.readFileSync(path.join(out, "code-rot-audit.json"), "utf8"));
    expect(report.schemaVersion).toBe("1.0");
    if (exitCode === 2) {
      expect(report.detectorErrors).toEqual(expect.arrayContaining([expect.objectContaining({
        id: "test-rot",
        message: expect.stringMatching(/^PARTIAL_COVERAGE UNAVAILABLE: missing-source-import;.*UNSUPPORTED_EXPRESSION;?\s*$/),
      })]));
    } else {
      expect(report.detectorErrors).toEqual([]);
    }
    expect(report.issues.some((i: {title: string}) => i.title.includes(".only"))).toBe(true);
    expect(report.summary.finalExitCode).toBe(exitCode);
    const receiptRoot = path.join(workspace, "lab-output", "evidence");
    const directory = path.join(receiptRoot, fs.readdirSync(receiptRoot)[0]!);
    const loadReceipt = (name: string) => JSON.parse(fs.readFileSync(path.join(directory, name + ".json"), "utf8")).evidence;
    expect(verifyAuditExecutionReceipts(directory).terminal).toBe("outcome");
    const observations = loadReceipt("detector-observations");
    const final = loadReceipt("audit-result");
    const coverage = report.summary.predicateCoverage;
    expect(coverage.context.packageVersion).toBe(QUALIFIED_CURRENT_PUBLISHED_KIT.packageVersion);
    expect(final.coverage).toEqual(expect.arrayContaining(observations.coverage));
    expect(final.coverage.length).toBeGreaterThan(observations.coverage.length);
    expect(coverage.records).toEqual(expect.arrayContaining([expect.objectContaining({
      attribution: expect.objectContaining({ predicateId: "registry-capability-evidence", precision: "AGGREGATE_SCOPE" }),
    })]));
    expect(coverage.metrics.nativeCoverageRecordCount.count).toBe(final.coverage.length);
    expect(coverage.metrics.actualFindingCount.count).toBe(report.issues.length);
    expect(coverage.coverageCompletenessStatus).toBe(exitCode === 2 ? "INCOMPLETE" : "COMPLETE");
  } finally { forceProvider.mode = undefined; forceProvider.override = undefined; error.mockRestore(); log.mockRestore(); }
}, 120000);

it("propagates a required query failure inside detector.run to CLI exit 2 under fail-on none", async () => {
  const root = fixture({ "tests/check.test.ts": '// npm run vanished\n' });
  const out = path.join(root, "audit-out");
  forceProvider.mode = "kit";
  forceProvider.override = { registry: DEFAULT_AUDIT_REGISTRY.filter((entry) => entry.id === "test-rot"),
    kitSourceProviderDependencies: { expectation: QUALIFIED_CURRENT_PUBLISHED_KIT, installedPackageRoot: CANDIDATE_ROOT, disableStream: true, disableBatch: true, runCommand: async (options) => {
      if (options.args?.includes("--contains")) return { ...(await runMeasuredCommand({ commandId: options.commandId, cwd: options.cwd, outDir: options.outDir, executable: process.execPath, args: ["-e", "process.exit(2)"], resolveCommand: false })), ok: false };
      return runMeasuredCommand(options);
    } } };
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    expect(await runAuditCommandFromArgs(["--target", root, "--types", "code-rot", "--include", "tests", "--fail-on", "none", "--out", out])).toBe(2);
    expect(error.mock.calls.flat().join(" ")).toContain("source-occurrence");
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
    expect(fs.existsSync(path.join(out, "code-rot-audit.json"))).toBe(false);
  } finally { forceProvider.mode = undefined; forceProvider.override = undefined; error.mockRestore(); log.mockRestore(); }
}, 120000);

describe("detector requirement selection", () => {
  it("classifies exactly the five frozen source-dependent detectors", () => {
    expect(Object.keys(KIT_SOURCE_EVIDENCE_REQUIREMENTS).sort()).toEqual(
      ["cross-platform-rot", "dead-code-candidate", "docs-code-mismatch", "duplicate-implementation-candidate", "test-rot"].sort()
    );
    for (const id of NON_SOURCE_DETECTOR_IDS) expect(detectorRequiresKitSourceEvidence(id)).toBe(false);
    // Every registered detector is classified one way or the other.
    expect(DEFAULT_AUDIT_REGISTRY.map((entry) => entry.id).sort()).toEqual(
      [...Object.keys(KIT_SOURCE_EVIDENCE_REQUIREMENTS), ...NON_SOURCE_DETECTOR_IDS].sort()
    );
  });

  it("requires Kit only for a selection that contains a source-dependent detector", () => {
    const nonSource = NON_SOURCE_DETECTOR_IDS.map((id) => detector(id));
    expect(resolveKitSourceEvidenceRequirement(nonSource)).toMatchObject({ required: false, detectorIds: [] });
    const withSource = resolveKitSourceEvidenceRequirement([...nonSource, detector("test-rot"), detector("docs-code-mismatch")]);
    expect(withSource).toMatchObject({ required: true, detectorIds: ["test-rot", "docs-code-mismatch"], capabilities: ["declarations", "imports"], includeScriptsRoot: false });
    expect(resolveKitSourceEvidenceRequirement([detector("dead-code-candidate")]).includeScriptsRoot).toBe(true);
  });

  it("is resolved from the already-selected detectors (include areas narrow the selection)", () => {
    const tests = selectDetectors(DEFAULT_AUDIT_REGISTRY, ["code-rot"], ["tests"]);
    expect(tests.map((entry) => entry.id)).toEqual(expect.arrayContaining(["test-rot", "dead-code-candidate"]));
    expect(resolveKitSourceEvidenceRequirement(tests).required).toBe(true);
  });
});

describe("Kit default and retired provider boundary", () => {
  it("defaults to Kit and fails closed when its required package is missing", async () => {
    const root = fixture({ "src/a.ts": "export const a=1;", "tests/a.test.ts": "export {};" });
    const spy = spyRunner();
    await expect(runAudit({ config: configFor(root), toolRoot: root, registry: [detector("test-rot")], kitSourceProviderDependencies: { installedPackageRoot: path.join(root,"missing"), runCommand: spy.runCommand } })).rejects.toMatchObject({ category: "package-missing" });
    expect(spy.calls).toEqual([]);
  });

  it("default and explicit Kit produce identical findings and exit codes", async () => {
    const root = fixture({ "src/a.ts": "export const a=1;", "tests/a.test.ts": "export {};" });
    const options = { config: configFor(root), toolRoot: root, registry: [detector("test-rot")], kitSourceProviderDependencies: { expectation: QUALIFIED_CURRENT_PUBLISHED_KIT, installedPackageRoot: CANDIDATE_ROOT } };
    const byDefault = await runAudit(options), explicit = await runAudit({ ...options, sourceProviderMode: "kit" });
    expect(byDefault.sourceFacts.provider).toBe("kit");
    expect(byDefault.issues).toEqual(explicit.issues); expect(byDefault.exitCode).toBe(explicit.exitCode);
  }, 120000);

  it("C. an explicit Kit request with a missing package is fatal at the runtime boundary, with no fallback", async () => {
    const root = fixture({ "src/a.ts": "export const a = 1;\n", "tests/a.test.ts": "export {};\n" });
    await expect(
      runAudit({ config: configFor(root, "none"), toolRoot: root, registry: [detector("test-rot")], sourceProviderMode: "kit", kitSourceProviderDependencies: { installedPackageRoot: path.join(root, "nope") } })
    ).rejects.toMatchObject({ category: "package-missing" });
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
  });

  it("C. an explicit Kit request with an incompatible candidate is fatal with no fallback", async () => {
    const root = fixture({ "src/a.ts": "export const a = 1;\n", "tests/a.test.ts": "export {};\n" });
    const pkg = tempDir("wrongpkg");
    writeFiles(pkg, {
      "package.json": JSON.stringify({ name: QUALIFIED_CURRENT_PUBLISHED_KIT.packageName, version: "9.9.9", bin: { "my-dev-kit": "dist/cli.js" } }),
      "dist/cli.js": "// x\n",
    });
    await expect(
      runAudit({ config: configFor(root, "none"), toolRoot: root, registry: [detector("test-rot")], sourceProviderMode: "kit", kitSourceProviderDependencies: { installedPackageRoot: pkg } })
    ).rejects.toMatchObject({ category: "package-identity" });
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
  });

  it("rejects the retired mode before reading even invalid configuration", async () => {
    await expect(runAudit({ sourceProviderMode: "legacy-comparison" } as never)).rejects.toEqual(new RangeError('sourceProviderMode "legacy-comparison" is retired; use "kit".'));
  });

  it("E. an explicit Kit non-source-only selection initializes neither Kit nor source analysis", async () => {
    const root = fixture({ "src/a.ts": "export const a = 1;\n" });
    const spy = spyRunner();
    const result = await runAudit({
      config: configFor(root), toolRoot: root, registry: NON_SOURCE_DETECTOR_IDS.map((id) => detector(id)), sourceProviderMode: "kit",
      kitSourceProviderDependencies: { installedPackageRoot: path.join(root, "nope"), runCommand: spy.runCommand },
    });
    expect(result.sourceFacts.provider).toBe("not-collected");
    expect(spy.calls).toEqual([]);
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
  });
});

describe("runAudit source provider selection", () => {
  it("selects detectors before collection and does not touch Kit for a non-source-only selection", async () => {
    const root = fixture({ "src/a.ts": "export const a = 1;\n" });
    const spy = spyRunner();
    const result = await runAudit({
      config: configFor(root),
      toolRoot: root,
      registry: NON_SOURCE_DETECTOR_IDS.map((id) => detector(id)),
      // Deliberately not installed: a non-source run must not even resolve it.
      sourceProviderMode: "kit",
      kitSourceProviderDependencies: { installedPackageRoot: path.join(root, "no-such-kit"), runCommand: spy.runCommand },
    });
    expect(result.sourceFacts.provider).toBe("not-collected");
    expect(result.sourceFacts.files).toEqual([]);
    expect(result.detectorErrors).toEqual([]);
    expect(spy.calls).toEqual([]);
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
  });

  it("keeps findings and ordering identical across providers for non-source detectors", async () => {
    const root = fixture({ "src/a.ts": "export const a = 1;\n" });
    const issue = (id: string) => ({
      id, auditType: "code-rot" as const, detectorId: id, title: id, description: id, severity: "low" as const, confidence: "medium" as const,
      falsePositiveRisk: "low" as const, category: "t", evidence: [], affectedFiles: [], recommendedAction: "", suggestedFixStrategy: "",
      validationCommands: [], releaseBlocking: false, implementationBlocking: false, autoFixEligible: false,
    });
    const registry = [detector("stale-command-reference", () => [issue("one"), issue("two")]), detector("package-release-rot", () => [issue("three")])];
    const kit = await runAudit({ config: configFor(root), toolRoot: root, registry });
    const legacy = await runAudit({ config: configFor(root), toolRoot: root, registry, sourceProviderMode: "kit" });
    expect(kit.issues.map((entry) => entry.id)).toEqual(["one", "two", "three"]);
    expect(kit.issues).toEqual(legacy.issues);
    expect(kit.exitCode).toBe(legacy.exitCode);
  });

  it("rejects null and other untyped runtime values before any audit side effect", async () => {
    for (const value of [null, false, true, 0, "", "KIT", {}, []]) {
      await expect(runAudit({ sourceProviderMode: value } as never)).rejects.toEqual(new RangeError('Unsupported sourceProviderMode; supported value: "kit".'));
    }
  });

  it("makes a missing Kit fatal for a source-dependent selection, even with --fail-on none, with no native fallback", async () => {
    const root = fixture({ "src/a.ts": "export const a = 1;\n", "tests/a.test.ts": "export {};\n" });
    const detectorRan = vi.fn(() => []);
    await expect(
      runAudit({
        config: configFor(root, "none"),
        toolRoot: root,
        registry: [detector("test-rot", detectorRan)],
        sourceProviderMode: "kit",
        kitSourceProviderDependencies: { installedPackageRoot: path.join(root, "no-such-kit") },
      })
    ).rejects.toMatchObject({ name: "KitSourceEvidenceAcquisitionError", category: "package-missing" });
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
    expect(detectorRan).not.toHaveBeenCalled();
  });

  it("does not convert a failed Kit subprocess into a detector error or a clean audit", async () => {
    const root = fixture({ "README.md": "The project uses `com.example.A`.\n", "src/A.java": "public class A {}\n" });
    const pkg = tempDir("fakepkg");
    writeFiles(pkg, {
      "package.json": JSON.stringify({ name: QUALIFIED_PUBLISHED_KIT.packageName, version: QUALIFIED_PUBLISHED_KIT.packageVersion, bin: { "my-dev-kit": "dist/cli.js" } }),
      "dist/cli.js": `// ${QUALIFIED_PUBLISHED_KIT.extractorRevision}\n`,
    });
    const failing: KitCommandRunner = async (options) => ({
      commandId: options.commandId, commandString: "", executable: process.execPath, args: [], cwd: ".", startedAt: "", endedAt: "",
      durationMs: 0, exitCode: 2, stdout: "", stderr: "AUDIT_EVIDENCE_UNAVAILABLE: nope", stdoutPath: "", stderrPath: "", telemetryPath: "", ok: false,
    });
    const error = await runAudit({
      config: configFor(root, "none"),
      toolRoot: root,
      registry: [detector("docs-code-mismatch")],
      sourceProviderMode: "kit",
      kitSourceProviderDependencies: { installedPackageRoot: pkg, expectation: { ...QUALIFIED_PUBLISHED_KIT,
        cliSha256: createHash("sha256").update(fs.readFileSync(path.join(pkg, "dist/cli.js"))).digest("hex") }, runCommand: failing },
    }).then(
      () => undefined,
      (caught: unknown) => caught
    );
    expect(error).toBeInstanceOf(KitSourceEvidenceAcquisitionError);
    expect((error as KitSourceEvidenceAcquisitionError).category).toBe("artifact-missing");
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
  });

  it("maps an explicitly requested but missing Kit to exit code 2 through the audit command even with --fail-on none", async () => {
    const root = fixture({ "src/a.ts": "export const a = 1;\n", "tests/a.test.ts": "export {};\n" });
    const out = path.join(root, "audit-out");
    forceProvider.mode = "kit";
    forceProvider.override = { kitSourceProviderDependencies: { installedPackageRoot: path.join(root, "missing-kit") } };
    const originalError = console.error;
    const originalLog = console.log;
    const logged: string[] = [];
    console.error = (...args: unknown[]) => void logged.push(args.join(" "));
    console.log = () => undefined;
    try {
      const code = await runAuditCommandFromArgs(["--target", root, "--types", "code-rot", "--include", "tests", "--fail-on", "none", "--out", out]);
      expect(code).toBe(2);
    } finally {
      forceProvider.mode = undefined;
      forceProvider.override = undefined;
      console.error = originalError;
      console.log = originalLog;
    }
    expect(logged.join("\n")).toContain("audit runtime failure");
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
    // No report is written for a failed evidence acquisition.
    expect(fs.existsSync(out)).toBe(false);
  });
});

describe("M03 acquisition diagnostic context", () => {
  it.each(["none", "high"])("names selected detector requirements at the CLI boundary with fail-on %s", async failOn => {
    const root = fixture({ "src/a.ts": "export const a = 1;\n", "tests/a.test.ts": "export {};\n" });
    const out = path.join(root, "audit-out");
    const ran = vi.fn(() => []);
    forceProvider.mode = "kit";
    forceProvider.override = {
      registry: [detector("test-rot", ran)],
      kitSourceProviderDependencies: { installedPackageRoot: path.join(root, "missing-kit") },
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(await runAuditCommandFromArgs(["--target", root, "--types", "code-rot", "--include", "tests", "--fail-on", failOn, "--out", out])).toBe(2);
      const message = error.mock.calls.flat().join(" ");
      expect(message).toContain("package-missing");
      expect(message).toContain("test-rot [imports]");
      expect(message).not.toContain("docs-code-mismatch");
      expect(ran).not.toHaveBeenCalled();
      expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
      expect(fs.existsSync(out)).toBe(false);
    } finally {
      forceProvider.mode = undefined;
      forceProvider.override = undefined;
      error.mockRestore(); log.mockRestore();
    }
  });

  it("derives multiple detector capability mappings and excludes non-source detectors", async () => {
    const root = fixture({ "src/a.ts": "export const a = 1;\n", "tests/a.test.ts": "export {};\n" });
    await expect(runAudit({ config: configFor(root), toolRoot: root, sourceProviderMode: "kit",
      registry: [detector("dead-code-candidate"), detector("test-rot"), detector("package-release-rot")],
      kitSourceProviderDependencies: { installedPackageRoot: path.join(root, "missing-kit") },
    })).rejects.toMatchObject({ category: "package-missing", message: expect.stringContaining("dead-code-candidate [declarations, imports]; test-rot [imports]") });
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
  });

  it("preserves the exact acquisition error, category and detail for a detector-time failure", async () => {
    const root = fixture({});
    const original = new KitSourceEvidenceAcquisitionError("stale-evidence", "STALE_SOURCE_EVIDENCE fact-17", "snapshot-23");
    const caught = await runAudit({ config: configFor(root), toolRoot: root, sourceProviderMode: "kit",
      registry: [detector("test-rot", () => { throw original; })],
    }).catch(error => error);
    expect(caught).toBe(original);
    expect(caught).toMatchObject({ category: "stale-evidence", detail: "snapshot-23" });
    expect(caught.message).toContain("STALE_SOURCE_EVIDENCE fact-17");
    expect(caught.message).toContain("test-rot [imports]");
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
  });
});

describe("runAudit with the exact installed Kit candidate", () => {
  const detectorIds = ["docs-code-mismatch", "duplicate-implementation-candidate", "dead-code-candidate", "test-rot"];

  async function runKit(root: string, collected: { seen?: string[] } = {}) {
    const seen: string[] = [];
    const result = await runAudit({
      config: configFor(root),
      toolRoot: root,
      registry: detectorIds.map((id) =>
        detector(id, (ctx) => {
          seen.push(`${id}:${ctx.sourceFacts?.provider}:${ctx.sourceFacts?.files.length}`);
          return [];
        })
      ),
      sourceProviderMode: "kit",
      kitSourceProviderDependencies: { expectation: QUALIFIED_CURRENT_PUBLISHED_KIT, installedPackageRoot: CANDIDATE_ROOT },
    });
    collected.seen = seen;
    return result;
  }

  const fixtures: Record<string, Record<string, string>> = {
    "TypeScript/JavaScript": {
      "src/a.ts": 'import { b } from "./b";\nexport function a() { return b; }\n',
      "src/b.js": "export const b = 1;\n",
      "tests/a.test.ts": 'import { a } from "../src/a";\nvoid a;\n',
    },
    Python: {
      "src/pkg/__init__.py": "",
      "src/pkg/mod.py": '__all__ = ["run"]\nimport os\ndef run():\n    return os.name\n',
      "tests/test_mod.py": "from pkg.mod import run\n",
    },
    "Java/Kotlin": {
      "src/main/java/a/Sample.java": "package a;\npublic class Sample {}\n",
      "src/main/kotlin/a/Thing.kt": "package a\ninternal class Thing\n",
    },
    mixed: {
      "src/a.ts": "export const a = 1;\n",
      "src/mod.py": "def f():\n    return 1\n",
      "src/Sample.java": "public class Sample {}\n",
      "src/Thing.kt": "class Thing\n",
      "tests/a.test.ts": 'import { a } from "../src/a";\nvoid a;\n',
    },
  };

  it.each(Object.entries(fixtures))("runs source-dependent detectors on the %s fixture with Kit evidence", async (_name, files) => {
    const root = fixture(files);
    const collected: { seen?: string[] } = {};
    const result = await runKit(root, collected);
    expect(result.exitCode).toBe(0);
    expect(result.detectorErrors).toEqual([]);
    expect(result.sourceFacts.provider).toBe("kit");
    expect(result.sourceFacts.kitEvidence?.traversalComplete).toBe(true);
    expect(result.sourceFacts.files.length).toBeGreaterThan(0);
    expect(result.sourceFacts.files.every((file) => file.analyzerId?.startsWith("kit:"))).toBe(true);
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
    // Every detector saw the Kit-backed snapshot.
    expect(collected.seen).toHaveLength(detectorIds.length);
    expect(collected.seen!.every((entry) => entry.includes(":kit:"))).toBe(true);
  }, 180000);

  it("retains Kit attribution and keeps retired selection unavailable", async () => {
    const root = fixture(fixtures["mixed"]!); const kit = await runKit(root);
    expect(kit.sourceFacts.provider).toBe("kit");
    expect(kit.sourceFacts.files.every(file => file.analyzerId?.startsWith("kit:"))).toBe(true);
    await expect(runAudit({ sourceProviderMode: "legacy-comparison" } as never)).rejects.toBeInstanceOf(RangeError);
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
  },180000);

  it("invokes the installed candidate CLI and never indexes for a non-source-only run", async () => {
    const root = fixture(fixtures["TypeScript/JavaScript"]!);
    const withKit = spyRunner();
    await runAudit({
      config: configFor(root),
      toolRoot: root,
      registry: [detector("test-rot")],
      sourceProviderMode: "kit",
      kitSourceProviderDependencies: { expectation: QUALIFIED_CURRENT_PUBLISHED_KIT, installedPackageRoot: CANDIDATE_ROOT, disableStream: true, disableBatch: true, runCommand: withKit.runCommand },
    });
    expect(withKit.calls.some((args) => args[1] === "index")).toBe(true);
    expect(withKit.calls.some((args) => args.includes("--audit-files"))).toBe(true);
    expect(withKit.calls.some((args) => args.includes("--audit-file"))).toBe(true);

    const withoutKit = spyRunner();
    await runAudit({
      config: configFor(root),
      toolRoot: root,
      registry: NON_SOURCE_DETECTOR_IDS.map((id) => detector(id)),
      sourceProviderMode: "kit",
      kitSourceProviderDependencies: { expectation: QUALIFIED_CURRENT_PUBLISHED_KIT, installedPackageRoot: CANDIDATE_ROOT, disableStream: true, disableBatch: true, runCommand: withoutKit.runCommand },
    });
    expect(withoutKit.calls).toEqual([]);
  }, 180000);

  it("covers required inventory files outside the conventional roots", async () => {
    const root = fixture({ "src/a.ts": "export const a = 1;\n", "lib/b.ts": "export const b = 1;\n" });
    const result = await runKit(root);
    expect(result.sourceFacts.kitEvidence?.sourceRoots).toEqual(["lib", "src"]);
    expect(fs.existsSync(path.resolve("src/audits/core/collectSourceFacts.ts"))).toBe(false);
  }, 120000);
});
