import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { DEFAULT_AUDIT_REGISTRY } from "../../src/audits/core/auditRegistry.js";
import { normalizeAuditConfig } from "../../src/audits/core/auditConfig.js";
import { runAudit } from "../../src/audits/core/auditRunner.js";
import { readBoundedFileText } from "../../src/audits/codeRot/utils/boundedRead.js";
import type { SourceFactProvenance } from "../../src/audits/core/sourceFacts.js";

vi.mock("../../src/audits/codeRot/utils/boundedRead.js", { spy: true });

const root = process.cwd();
const detectorId = "dead-code-candidate";
const oracleBytes = fs.readFileSync("tests/fixtures/audits/kitGate4AcceptedBaseline.v010.json");
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const oracle = JSON.parse(oracleBytes.toString()) as {
  fixtureFileHashes: Record<string, string>;
  decisions: { decisionId: string; normalizedKitFindings: { id: string; severity: string; confidence: string; affectedFiles: string[] }[] }[];
};

function inventory(fixture: string): Record<string, string> {
  const paths = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(entry => {
    const file = dir + "/" + entry.name;
    if (entry.isDirectory()) return paths(file);
    expect(entry.isFile(), file).toBe(true);
    return [file];
  });
  return Object.fromEntries(paths(fixture).map(file => [file, sha(fs.readFileSync(path.join(root, file)))]));
}

function provenance(file: string, kind: string, extractionMethod: string, startLine: number,
  startColumn: number | null, endLine: number | null, endColumn: number | null): SourceFactProvenance {
  return { producer: "kit", factId: `audit-fact:${encodeURIComponent(file)}#${kind}#${startLine}#${startColumn ?? "u"}#0`,
    extractionMethod, startLine, startColumn, endLine, endColumn };
}

const controls = [
  { name: "mixed-docs-claims", jvm: [["main", "java", "Widget"], ["main", "kotlin", "Gadget"]] },
  { name: "mixed-java-kotlin", jvm: [["main", "java", "FooService"], ["main", "kotlin", "BarService"],
    ["test", "java", "FooServiceTest"], ["test", "kotlin", "BarServiceTest"]] },
  { name: "mixed-ts-python-jvm", jvm: [["main", "java", "Multiplier"], ["main", "kotlin", "Divider"]] },
  { name: "mixed-python-ts", jvm: [] },
] as const;

it.each(controls)("qualifies the default FACTS03 reader for $name", async ({ name, jvm }) => {
  const fixture = "tests/fixtures/audits/mixed-language/" + name;
  const expectedFiles = Object.fromEntries(Object.entries(oracle.fixtureFileHashes).filter(([file]) => file.startsWith(fixture + "/")));
  expect(sha(oracleBytes)).toBe("a30cad80f5de3975cc17d6b804d7aeedccdb3a3d7f412b5950c098a3176f3457");
  expect(inventory(fixture)).toEqual(expectedFiles);
  const target = path.join(root, fixture);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "facts03-reader-"));
  try {
    vi.mocked(readBoundedFileText).mockClear();
    const audit = await runAudit({
      config: normalizeAuditConfig({ target, types: "code-rot", include: "docs,tests,package,architecture,cli", failOn: "none",
        out: path.join(scratch, "reports") }, root),
      toolRoot: root,
      registry: DEFAULT_AUDIT_REGISTRY.filter(detector => detector.id === detectorId),
      kitSourceProviderDependencies: { workDir: path.join(scratch, "kit") },
    });
    expect(audit.exitCode).toBe(0);
    expect(audit.detectorErrors).toEqual([]);
    expect(audit.skippedDetectors).toEqual([]);
    expect(audit.sourceFacts.provider).toBe("kit");
    expect(audit.sourceFacts.kitEvidence).toMatchObject({ packageName: "@dailephd/my-dev-kit", packageVersion: "1.16.5",
      artifactSchemaVersion: "1.2.0", extractorRevision: "source-audit-v1.9.0", traversalComplete: true });
    expect(audit.coverage?.filter(record => record.mandatory && ["UNAVAILABLE", "UNDETERMINED"].includes(record.status))).toEqual([]);
    expect(vi.mocked(readBoundedFileText).mock.calls.filter(([directory, file]) =>
      directory === target && /\.(?:[jt]s|py|java|kt)$/.test(file))).toEqual([]);
    const fields = ({ id, severity, confidence, affectedFiles }: typeof oracle.decisions[number]["normalizedKitFindings"][number]) =>
      ({ id, severity, confidence, affectedFiles });
    const decision = oracle.decisions.find(row => row.decisionId === fixture + "::" + detectorId)!;
    expect(audit.issues.map(fields).sort((a, b) => a.id.localeCompare(b.id))).toEqual(decision.normalizedKitFindings.map(fields));

    const source = (file: string) => {
      const facts = audit.sourceFacts.files.find(row => row.relativePath === file)!;
      expect(facts.kit?.contentSha256).toBe(expectedFiles[fixture + "/" + file]);
      return facts;
    };
    expect(audit.sourceFacts.files.filter(file => ["java", "kotlin"].includes(file.language))).toHaveLength(jvm.length);
    for (const [scope, language, symbol] of jvm) {
      const file = `src/${scope}/${language}/com/example/${symbol}.${language === "java" ? "java" : "kt"}`;
      const facts = source(file);
      expect(facts.kit).toMatchObject({ jvmPackageName: "com.example", capabilities: { declarations: "complete" } });
      expect(facts.declarations).toEqual([{
        name: symbol, kind: "class", line: 3, exported: true, visibility: "public", exportState: "exported",
        exportOrigin: "visibility-inferred", ownerKey: null, symbolId: `symbol:${file}#${symbol}`,
        jvmDeclaration: { packageName: "com.example", qualifiedName: "com.example." + symbol, role: "type" },
        provenance: provenance(file, "declaration", language + "-lexical", 3, null, null, null),
      }]);
      expect(facts.exports).toEqual([{ name: symbol, kind: "unknown", line: 3, exportOrigin: "visibility-inferred",
        visibility: "public", provenance: provenance(file, "export", language + "-lexical", 3, null, null, null) }]);
    }

    if (name === "mixed-ts-python-jvm" || name === "mixed-python-ts") {
      const symbol = name === "mixed-python-ts" ? "add" : "multiply";
      const importer = name === "mixed-python-ts" ? "tests/test_app.py" : "pytests/test_app.py";
      expect(source(importer).imports).toMatchObject([{ source: "src.app", importedNames: [symbol],
        importResolution: "resolved-local", targetPaths: ["src/app.py"],
        provenance: provenance(importer, "import", "python-ast", 1, 0, 1, ("from src.app import " + symbol).length) }]);
      expect(source("src/index.ts").declarations).toMatchObject([{ name: symbol, kind: "function", exported: true,
        exportOrigin: "declared-export", visibility: "public", ownerKey: null,
        provenance: provenance("src/index.ts", "declaration", "typescript-ast", 1, 0, 3, 1) }]);
      const python = source("src/app.py");
      expect(python.declarations[0]).toMatchObject({ name: symbol, kind: "function", exported: true, ownerKey: null,
        exportOrigin: "python-convention", provenance: provenance("src/app.py", "declaration", "python-ast", 1, 0, 2, 16) });
      if (name === "mixed-python-ts") {
        expect(python.declarations.slice(1)).toMatchObject([
          { name: "Calculator", kind: "class", line: 5, ownerKey: null, exported: true, exportState: "exported", visibility: "unknown",
            exportOrigin: "python-convention", provenance: provenance("src/app.py", "declaration", "python-ast", 5, 0, 7, 24) },
          { name: "compute", kind: "method", line: 6, ownerKey: "python/class:Calculator", exported: false, exportState: "not-exported",
            exportOrigin: "none", provenance: provenance("src/app.py", "declaration", "python-ast", 6, 4, 7, 24) },
        ]);
        expect(python.exports).toMatchObject([
          { name: "add", exportOrigin: "python-convention", provenance: provenance("src/app.py", "export", "python-ast", 1, 0, 2, 16) },
          { name: "Calculator", exportOrigin: "python-convention", provenance: provenance("src/app.py", "export", "python-ast", 5, 0, 7, 24) },
        ]);
        const candidate = audit.issues.find(issue => issue.id === "dead-code-candidate:unreferenced-source-file:src/app.py")!;
        expect(candidate.evidence).toEqual(expect.arrayContaining([expect.objectContaining({ message: expect.stringContaining("recorded 2 export(s)") })]));
      } else {
        expect(python.exports.map(value => value.name)).toEqual(["multiply"]);
      }
    }
  } finally {
    try { expect(inventory(fixture)).toEqual(expectedFiles); }
    finally { fs.rmSync(scratch, { recursive: true, force: true }); }
  }
});
