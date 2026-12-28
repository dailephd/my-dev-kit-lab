import { facts03LegacyOptionalBound, isFacts03DeclarationEvidence, normalizeFacts03Evidence } from "../../src/audits/core/kitFacts03Consumer.js";
import { adaptKitEvidenceToSourceFacts, qualifyFacts03ScopedDeclarations } from "../../src/audits/core/kitSourceAdapter.js";
import { scanProjectInventory } from "../../src/audits/core/projectInventory.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { FACTS03_PUBLISHED_KIT, assertSourceReferencePremises, readFreshModifierSource,
  type Facts03Acquisition, type Facts03SupplementRequest, type Facts03SupplementSelection } from "../../src/audits/core/kitSourceProvider.js";
import { afterEach, describe, expect, it } from "vitest";
import {
  KIT_FACT_PAGE_SIZE,
  validateFacts03Acquisition, revalidateFacts03Proof,
  type Facts03ValidationContext, type Facts03ValidationResult, type ValidatedFacts03Acquisition, type KitSourceReferencePremise,
  KIT_INVENTORY_PAGE_SIZE,
  KitSourceEvidenceAcquisitionError,
  assertRequiredCapabilities,
  assertKitJsonRawContent,
  assertSelectionCoversRequired,
  collectAllPages,
  crossValidateFileRecord,
  crossValidateInventory,
  flattenFactPages,
  flattenInventoryPages,
  sha256Hex,
  validateFactPage,
  validateKitFact,
  validateKitFileRecord,
  validateKitImportProof,
  validateKitImportDomain,
  type KitFact,
  validateKitOrdinarySourceReference,
  validateKitTestModifierProof,
  type KitSourceEvidence,
  validateInventoryPage,
  validateKitArtifact,
  validateKitManifestReference,
  validateKitRelativePath,
  type KitCapabilityName,
  type KitFileRecord,
} from "../../src/audits/core/kitSourceEvidence.js";

const SNAPSHOT = "a".repeat(64);
const HASH = "b".repeat(64);

function capabilities(overrides: Partial<Record<KitCapabilityName, string>> = {}): Record<string, string> {
  return {
    declarations: "complete",
    imports: "complete",
    exports: "complete",
    "identifier-literals": "unsupported",
    "test-observations": "unsupported",
    "fixture-references": "unsupported",
    "process-observations": "unsupported",
    "api-client-calls": "not-applicable",
    "source-ranges": "complete",
    ...overrides,
  };
}

function fileJson(filePath: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    path: filePath,
    sizeBytes: 10,
    contentSha256: HASH,
    language: "typescript",
    role: "source",
    status: "parsed",
    lineCount: 1,
    analyzerId: "typescript-ast",
    capabilities: capabilities(),
    warnings: [],
    ...overrides,
  };
}

const COVERAGE = {
  selectedFileCount: 2,
  recordedFileCount: 2,
  unreadableFileCount: 0,
  excludedPathCount: 0,
  unsupportedFileCount: 0,
  inventoryComplete: true,
  exclusionsAreExplicit: true,
};

function inventoryJson(pageIndex: number, total: number, files: unknown[], overrides: Record<string, unknown> = {}) {
  const totalPages = Math.max(1, Math.ceil(total / KIT_INVENTORY_PAGE_SIZE));
  return {
    schemaVersion: "1.0.0",
    snapshotId: SNAPSHOT,
    pageIndex,
    pageSize: KIT_INVENTORY_PAGE_SIZE,
    totalItems: total,
    totalPages,
    nextPageIndex: pageIndex === totalPages - 1 ? null : pageIndex + 1,
    mode: "audit-files",
    coverage: { ...COVERAGE, selectedFileCount: total, recordedFileCount: total },
    files,
    ...overrides,
  };
}

function factJson(filePath: string, id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    kind: "declaration",
    span: { path: filePath, startLine: 1, startColumn: 0, endLine: 1, endColumn: 5 },
    extractionMethod: "typescript-ast",
    name: "thing",
    declarationKind: "function",
    ...extra,
  };
}

function factPageJson(filePath: string, pageIndex: number, total: number, facts: unknown[], overrides: Record<string, unknown> = {}) {
  const totalPages = Math.max(1, Math.ceil(total / KIT_FACT_PAGE_SIZE));
  return {
    schemaVersion: "1.0.0",
    snapshotId: SNAPSHOT,
    pageIndex,
    pageSize: KIT_FACT_PAGE_SIZE,
    totalItems: total,
    totalPages,
    nextPageIndex: pageIndex === totalPages - 1 ? null : pageIndex + 1,
    mode: "audit-file",
    status: "found",
    file: fileJson(filePath, { diagnostics: [] }),
    facts,
    ...overrides,
  };
}

function expectFailure(fn: () => unknown, category: string): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(KitSourceEvidenceAcquisitionError);
    expect((error as KitSourceEvidenceAcquisitionError).category).toBe(category);
    return;
  }
  throw new Error(`expected ${category} failure`);
}

describe("path validation", () => {
  it.each(["../outside.ts", "src/../x.ts", "/abs.ts", "C:/x.ts", "src\\x.ts", "./x.ts", "src//x.ts", "", "src/"])(
    "rejects %j",
    (value) => {
      expectFailure(() => validateKitRelativePath(value, "p"), "path-invalid");
    }
  );
  it("accepts canonical paths", () => {
    expect(validateKitRelativePath("src/a/b.ts", "p")).toBe("src/a/b.ts");
  });
});

describe("inventory page validation", () => {
  it("accepts a complete single page", () => {
    const page = validateInventoryPage(inventoryJson(0, 2, [fileJson("src/a.ts"), fileJson("src/b.ts")]), {
      snapshotId: SNAPSHOT,
      pageIndex: 0,
    });
    expect(page.files.map((file) => file.path)).toEqual(["src/a.ts", "src/b.ts"]);
    expect(page.nextPageIndex).toBeNull();
  });

  it("rejects wrong schema, mode, snapshot, page index and page size", () => {
    const base = () => inventoryJson(0, 1, [fileJson("src/a.ts")]);
    expectFailure(() => validateInventoryPage({ ...base(), schemaVersion: "2.0.0" }, { snapshotId: SNAPSHOT, pageIndex: 0 }), "schema-mismatch");
    expectFailure(() => validateInventoryPage({ ...base(), mode: "audit-file" }, { snapshotId: SNAPSHOT, pageIndex: 0 }), "page-invalid");
    expectFailure(() => validateInventoryPage({ ...base(), snapshotId: "c".repeat(64) }, { snapshotId: SNAPSHOT, pageIndex: 0 }), "snapshot-mismatch");
    expectFailure(() => validateInventoryPage(base(), { snapshotId: SNAPSHOT, pageIndex: 1 }), "page-invalid");
    expectFailure(() => validateInventoryPage({ ...base(), pageSize: 32 }, { snapshotId: SNAPSHOT, pageIndex: 0 }), "page-invalid");
  });

  it("rejects inconsistent totals, bad nextPageIndex and wrong record count", () => {
    expectFailure(() => validateInventoryPage(inventoryJson(0, 1, [fileJson("src/a.ts")], { totalPages: 5 }), { snapshotId: SNAPSHOT, pageIndex: 0 }), "page-invalid");
    expectFailure(() => validateInventoryPage(inventoryJson(0, 1, [fileJson("src/a.ts")], { nextPageIndex: 1 }), { snapshotId: SNAPSHOT, pageIndex: 0 }), "page-invalid");
    expectFailure(() => validateInventoryPage(inventoryJson(0, 2, [fileJson("src/a.ts")]), { snapshotId: SNAPSHOT, pageIndex: 0 }), "page-invalid");
  });

  it("rejects an invalid path, role and capability status", () => {
    expectFailure(() => validateInventoryPage(inventoryJson(0, 1, [fileJson("../x.ts")]), { snapshotId: SNAPSHOT, pageIndex: 0 }), "path-invalid");
    expectFailure(() => validateInventoryPage(inventoryJson(0, 1, [fileJson("src/a.ts", { role: "weird" })]), { snapshotId: SNAPSHOT, pageIndex: 0 }), "page-invalid");
    expectFailure(
      () => validateInventoryPage(inventoryJson(0, 1, [fileJson("src/a.ts", { capabilities: capabilities({ imports: "great" }) })]), { snapshotId: SNAPSHOT, pageIndex: 0 }),
      "page-invalid"
    );
    const missing = capabilities() as Record<string, unknown>;
    delete missing.imports;
    expectFailure(() => validateInventoryPage(inventoryJson(0, 1, [fileJson("src/a.ts", { capabilities: missing })]), { snapshotId: SNAPSHOT, pageIndex: 0 }), "page-invalid");
  });
});

describe("multi-page traversal", () => {
  const total = KIT_INVENTORY_PAGE_SIZE + 3;
  const allFiles = Array.from({ length: total }, (_, index) => fileJson(`src/f${String(index).padStart(3, "0")}.ts`));
  const pageFor = (pageIndex: number) =>
    inventoryJson(pageIndex, total, allFiles.slice(pageIndex * KIT_INVENTORY_PAGE_SIZE, (pageIndex + 1) * KIT_INVENTORY_PAGE_SIZE));

  it("walks every declared page under one snapshot id", async () => {
    const requested: number[] = [];
    const pages = await collectAllPages(
      async (pageIndex) => {
        requested.push(pageIndex);
        return validateInventoryPage(pageFor(pageIndex), { snapshotId: SNAPSHOT, pageIndex });
      },
      { maxPages: 10, label: "inventory" }
    );
    expect(requested).toEqual([0, 1]);
    expect(new Set(pages.map((page) => page.snapshotId))).toEqual(new Set([SNAPSHOT]));
    expect(flattenInventoryPages(pages)).toHaveLength(total);
  });

  it("fails when the traversal limit is exceeded", async () => {
    await expect(
      collectAllPages(async (pageIndex) => validateInventoryPage(pageFor(pageIndex), { snapshotId: SNAPSHOT, pageIndex }), { maxPages: 1, label: "inventory" })
    ).rejects.toMatchObject({ category: "traversal-incomplete" });
  });

  it("fails on mixed snapshot ids", async () => {
    await expect(
      collectAllPages(
        async (pageIndex) => {
          const page = validateInventoryPage(pageFor(pageIndex), { snapshotId: SNAPSHOT, pageIndex });
          return pageIndex === 1 ? { ...page, snapshotId: "d".repeat(64) } : page;
        },
        { maxPages: 10, label: "inventory" }
      )
    ).rejects.toMatchObject({ category: "snapshot-mismatch" });
  });

  it("fails on inconsistent totals between pages", async () => {
    await expect(
      collectAllPages(
        async (pageIndex) => {
          const page = validateInventoryPage(pageFor(pageIndex), { snapshotId: SNAPSHOT, pageIndex });
          return pageIndex === 1 ? { ...page, totalItems: page.totalItems + 1 } : page;
        },
        { maxPages: 10, label: "inventory" }
      )
    ).rejects.toMatchObject({ category: "page-invalid" });
  });

  it("fails on a skipped page and on a missing terminal page", async () => {
    await expect(
      collectAllPages(
        async (pageIndex) => {
          const page = validateInventoryPage(pageFor(pageIndex), { snapshotId: SNAPSHOT, pageIndex });
          return pageIndex === 0 ? { ...page, nextPageIndex: 2 } : page;
        },
        { maxPages: 10, label: "inventory" }
      )
    ).rejects.toMatchObject({ category: "page-invalid" });
    // A terminal marker before the declared last page is a missing terminal page.
    expectFailure(
      () => validateInventoryPage(pageFor(0) && inventoryJson(0, total, allFiles.slice(0, KIT_INVENTORY_PAGE_SIZE), { nextPageIndex: null }), { snapshotId: SNAPSHOT, pageIndex: 0 }),
      "page-invalid"
    );
  });

  it("rejects a repeated inventory page (repeated file identities)", async () => {
    const pages = await collectAllPages(
      async (pageIndex) => validateInventoryPage(pageFor(pageIndex), { snapshotId: SNAPSHOT, pageIndex }),
      { maxPages: 10, label: "inventory" }
    );
    expectFailure(() => flattenInventoryPages([pages[0]!, pages[0]!, pages[1]!]), "page-invalid");
  });
});

describe("fact page validation and traversal", () => {
  it("validates facts spread over two pages and unique identities", async () => {
    const total = KIT_FACT_PAGE_SIZE + 2;
    const facts = Array.from({ length: total }, (_, index) => factJson("src/a.ts", `audit-fact:src%2Fa.ts#declaration#${index + 1}#0#0`));
    const pages = await collectAllPages(
      async (pageIndex) =>
        validateFactPage(factPageJson("src/a.ts", pageIndex, total, facts.slice(pageIndex * KIT_FACT_PAGE_SIZE, (pageIndex + 1) * KIT_FACT_PAGE_SIZE)), {
          snapshotId: SNAPSHOT,
          pageIndex,
          path: "src/a.ts",
        }),
      { maxPages: 10, label: "facts" }
    );
    expect(pages).toHaveLength(2);
    expect(flattenFactPages("src/a.ts", pages, new Set())).toHaveLength(total);
  });

  it("rejects duplicate fact identities", () => {
    const page = validateFactPage(
      factPageJson("src/a.ts", 0, 2, [factJson("src/a.ts", "audit-fact:x#1"), factJson("src/a.ts", "audit-fact:x#1")]),
      { snapshotId: SNAPSHOT, pageIndex: 0, path: "src/a.ts" }
    );
    expectFailure(() => flattenFactPages("src/a.ts", [page], new Set()), "page-invalid");
  });

  it("rejects facts for another file, bad ids and not-selected status", () => {
    const expected = { snapshotId: SNAPSHOT, pageIndex: 0, path: "src/a.ts" };
    expectFailure(() => validateFactPage(factPageJson("src/a.ts", 0, 1, [factJson("src/other.ts", "audit-fact:x#1")]), expected), "page-invalid");
    expectFailure(() => validateFactPage(factPageJson("src/a.ts", 0, 1, [factJson("src/a.ts", "nope")]), expected), "page-invalid");
    expectFailure(() => validateFactPage(factPageJson("src/a.ts", 0, 0, [], { status: "not-selected", file: null }), expected), "selection-incomplete");
    expectFailure(() => validateFactPage(factPageJson("src/other.ts", 0, 0, []), expected), "page-invalid");
  });

  it("preserves null export state, columns and import resolution", () => {
    const page = validateFactPage(
      factPageJson("src/a.ts", 0, 2, [
        factJson("src/a.ts", "audit-fact:x#1", { exported: null, span: { path: "src/a.ts", startLine: 3, startColumn: null, endLine: null, endColumn: null } }),
        {
          id: "audit-fact:x#2",
          kind: "import",
          span: { path: "src/a.ts", startLine: 1, startColumn: 0, endLine: 1, endColumn: 4 },
          extractionMethod: "typescript-ast",
          sourceSpecifier: "./b",
          importedNames: ["b"],
          importResolution: "unresolved",
          targetPaths: [],
        },
      ]),
      { snapshotId: SNAPSHOT, pageIndex: 0, path: "src/a.ts" }
    );
    expect(page.facts[0]!.exported).toBeNull();
    expect(page.facts[0]!.span.startColumn).toBeNull();
    expect(page.facts[1]!.importResolution).toBe("unresolved");
  });
});

describe("manifest reference and artifact validation", () => {
  const expectation = { packageName: "@dailephd/my-dev-kit", packageVersion: "1.14.0", artifactSchemaVersion: "1.0.0" };

  function artifact(overrides: Record<string, unknown> = {}): Uint8Array {
    return Buffer.from(
      JSON.stringify({
        artifactKind: "my-dev-kit-v1-source-audit-evidence",
        schemaVersion: "1.0.0",
        producer: { packageName: "@dailephd/my-dev-kit", packageVersion: "1.14.0" },
        source: {
          projectRoot: "C:/t",
          sourceRoots: ["src"],
          excludes: [],
          symbolIndexSchemaVersion: "3",
          codeGraphSchemaVersion: "1.1.0",
          selectionFingerprint: "e".repeat(64),
          snapshotId: SNAPSHOT,
        },
        coverage: COVERAGE,
        files: [fileJson("src/a.ts"), fileJson("src/b.ts")],
        ...overrides,
      })
    );
  }
  const reference = (bytes: Uint8Array, overrides: Record<string, unknown> = {}) =>
    validateKitManifestReference({
      sourceAuditEvidence: { path: "source-audit-evidence.json", schemaVersion: "1.0.0", sha256: sha256Hex(bytes), snapshotId: SNAPSHOT, ...overrides },
    });

  it("accepts a consistent manifest and artifact", () => {
    const bytes = artifact();
    const header = validateKitArtifact(bytes, reference(bytes), expectation);
    expect(header.producer.packageVersion).toBe("1.14.0");
    expect(header.files.map((file) => file.path)).toEqual(["src/a.ts", "src/b.ts"]);
  });

  it("rejects a missing reference, wrong schema, bad path and a wrong checksum", () => {
    const bytes = artifact();
    expectFailure(() => validateKitManifestReference({}), "artifact-missing");
    expectFailure(() => reference(bytes, { schemaVersion: "2.0.0" }), "schema-mismatch");
    expectFailure(() => reference(bytes, { path: "../x.json" }), "artifact-invalid");
    expectFailure(() => validateKitArtifact(bytes, reference(bytes, { sha256: "0".repeat(64) }), expectation), "artifact-invalid");
  });

  it("rejects wrong artifact schema, kind, producer and snapshot", () => {
    for (const [overrides, category] of [
      [{ schemaVersion: "9.9.9" }, "schema-mismatch"],
      [{ artifactKind: "other" }, "artifact-invalid"],
      [{ producer: { packageName: "@dailephd/other", packageVersion: "1.14.0" } }, "package-identity"],
      [{ producer: { packageName: "@dailephd/my-dev-kit", packageVersion: "1.13.0" } }, "package-identity"],
    ] as const) {
      const bytes = artifact(overrides);
      expectFailure(() => validateKitArtifact(bytes, reference(bytes), expectation), category);
    }
    const bytes = artifact();
    expectFailure(() => validateKitArtifact(bytes, reference(bytes, { snapshotId: "f".repeat(64) }), expectation), "snapshot-mismatch");
  });

  it("rejects invalid JSON with a consistent checksum", () => {
    const bytes = Buffer.from("{not json");
    expectFailure(() => validateKitArtifact(bytes, reference(bytes), expectation), "invalid-json");
  });
});

describe("cross validation and completeness", () => {
  const records = (): KitFileRecord[] =>
    ["src/a.ts", "src/b.ts"].map((entry) => validateInventoryPage(inventoryJson(0, 2, [fileJson("src/a.ts"), fileJson("src/b.ts")]), { snapshotId: SNAPSHOT, pageIndex: 0 }).files.find((file) => file.path === entry)!);
  const header = (overrides: Record<string, unknown> = {}) => ({
    artifactKind: "my-dev-kit-v1-source-audit-evidence",
    schemaVersion: "1.0.0",
    producer: { packageName: "@dailephd/my-dev-kit", packageVersion: "1.14.0" },
    source: {
      projectRoot: "C:/t",
      sourceRoots: ["src"],
      excludes: [],
      symbolIndexSchemaVersion: "3",
      codeGraphSchemaVersion: "1.1.0",
      selectionFingerprint: "e".repeat(64),
      snapshotId: SNAPSHOT,
    },
    coverage: COVERAGE,
    files: records().map((record) => ({ path: record.path, contentSha256: record.contentSha256, language: record.language, role: record.role, status: record.status })),
    ...overrides,
  });
  const pages = () => [validateInventoryPage(inventoryJson(0, 2, [fileJson("src/a.ts"), fileJson("src/b.ts")]), { snapshotId: SNAPSHOT, pageIndex: 0 })];

  it("accepts a matching selection", () => {
    expect(() => crossValidateInventory(header() as never, records(), pages(), ["src"])).not.toThrow();
  });

  it("rejects wrong source roots, incomplete coverage and unreadable files", () => {
    expectFailure(() => crossValidateInventory(header() as never, records(), pages(), ["tests"]), "root-mismatch");
    expectFailure(() => crossValidateInventory(header({ coverage: { ...COVERAGE, inventoryComplete: false } }) as never, records(), pages(), ["src"]), "selection-incomplete");
    expectFailure(() => crossValidateInventory(header({ coverage: { ...COVERAGE, unreadableFileCount: 1 } }) as never, records(), pages(), ["src"]), "selection-incomplete");
    expectFailure(() => crossValidateInventory(header({ coverage: { ...COVERAGE, selectedFileCount: 3, recordedFileCount: 3 } }) as never, records(), pages(), ["src"]), "selection-incomplete");
  });

  it("rejects an artifact/inventory disagreement and a changed exact-file record", () => {
    const tampered = header();
    (tampered.files[0] as { contentSha256: string }).contentSha256 = "9".repeat(64);
    expectFailure(() => crossValidateInventory(tampered as never, records(), pages(), ["src"]), "selection-incomplete");
    const original = records()[0]!;
    expectFailure(() => crossValidateFileRecord(original, { ...original, contentSha256: "9".repeat(64) }), "stale-evidence");
  });

  it("flags Lab files outside the Kit selection", () => {
    expect(() => assertSelectionCoversRequired(records(), ["src/a.ts"])).not.toThrow();
    expectFailure(() => assertSelectionCoversRequired(records(), ["src/a.ts", "lib/missing.ts"]), "selection-incomplete");
  });

  it("treats partial, unsupported and missing required capabilities as fatal", () => {
    const [record] = records();
    expect(() => assertRequiredCapabilities(record!, ["declarations", "imports"])).not.toThrow();
    expect(() => assertRequiredCapabilities(record!, [])).not.toThrow();
    expectFailure(() => assertRequiredCapabilities({ ...record!, capabilities: { ...record!.capabilities, imports: "partial" } }, ["imports"]), "capability-insufficient");
    expectFailure(() => assertRequiredCapabilities({ ...record!, capabilities: { ...record!.capabilities, imports: "unsupported" } }, ["imports"]), "capability-insufficient");
    const missing = { ...record!, capabilities: { ...record!.capabilities } } as { capabilities: Record<string, unknown> };
    delete missing.capabilities.imports;
    expectFailure(() => assertRequiredCapabilities(missing as never, ["imports"]), "capability-insufficient");
    expectFailure(() => assertRequiredCapabilities({ ...record!, status: "partial" }, ["declarations"]), "capability-insufficient");
  });
});

describe("JSON raw evidence is independent of semantic support", () => {
  const record = validateInventoryPage(inventoryJson(0, 1, [fileJson("tests/fixtures/payload.json", {
    status: "unsupported", language: "unsupported", role: "unknown", analyzerId: null, lineCount: null,
    capabilities: capabilities({ imports: "unsupported", declarations: "unsupported" }),
  })]), { snapshotId: SNAPSHOT, pageIndex: 0 }).files[0]!;
  it("accepts the qualified hash contract without accepting semantic facts", () => {
    expect(() => assertKitJsonRawContent(record, true)).not.toThrow();
    expectFailure(() => assertRequiredCapabilities(record, ["imports"]), "capability-insufficient");
    expectFailure(() => assertRequiredCapabilities(record, ["declarations"]), "capability-insufficient");
  });
  it.each([null, "", "wrong", "A".repeat(64)])("rejects missing or invalid content hash %s", (contentSha256) => {
    expectFailure(() => assertKitJsonRawContent({ ...record, contentSha256 }, true), "capability-insufficient");
  });
  it("rejects unqualified producers and arbitrary extensions", () => {
    expectFailure(() => assertKitJsonRawContent(record, false), "capability-insufficient");
    expectFailure(() => assertKitJsonRawContent({ ...record, path: "tests/file.txt" }, true), "capability-insufficient");
  });
});

describe("qualified bounded literal values", () => {
  const observation = () => factJson("tests/a.ts", "audit-fact:tests%2Fa.ts#test-observation#1#0#0", {
    kind: "test-observation", observationKind: "test-title", value: null,
    valueTruncated: true, valueSha256: HASH,
  });
  it("retains producer-redacted scalar values as unknown with their hash, never as absence", () => {
    const fact = validateKitFact(observation(), "fact", "tests/a.ts");
    expect(fact.value).toBeNull();
    expect(fact.valueTruncated).toBe(true);
    expect(fact.valueSha256).toBe(HASH);
  });
  it.each([
    {value: 42}, {value: "prefix", valueTruncated: true}, {valueSha256: undefined},
    {valueSha256: "bad"}, {valueTruncated: "true"}, {value: undefined},
  ])("refuses malformed or contradictory bounded literal metadata %j", override => {
    expectFailure(() => validateKitFact({...observation(),...override}, "fact", "tests/a.ts"), "page-invalid");
  });
});

describe("versioned direct modifier coverage", () => {
  const expected = { snapshotId: SNAPSHOT, pageIndex: 0 };
  const page = (status: string, schemaVersion = "1.2.0") => inventoryJson(0, 1, [fileJson("tests/a.ts", {
    status,
    capabilities: { ...capabilities({ "test-observations": "partial" }),
      "dynamic-import-expressions": "partial", "direct-test-modifiers": "complete" },
  })], { schemaVersion });
  it("retains an exact typed claim without upgrading the observation family", () => {
    const record = validateInventoryPage(page("parsed"), expected).files[0];
    expect(record.capabilities).toMatchObject({ "test-observations": "partial", "direct-test-modifiers": "complete" });
    expectFailure(() => crossValidateFileRecord(record, { ...record,
      capabilities: { ...record.capabilities, "direct-test-modifiers": "partial" } }), "stale-evidence");
  });
  it("rejects forged completeness on recovered files and at the legacy boundary", () => {
    expectFailure(() => validateInventoryPage(page("partial"), expected), "page-invalid");
    expectFailure(() => validateInventoryPage(page("parsed", "1.0.0"), expected), "schema-mismatch");
  });
})

describe("FACTS02-ORDINARY-SOURCE-REFERENCE/1.0.0", () => {
  const origin = "src/entry.ts";
  const peer = "src/peer.ts";
  const alternate = "src/peer.tsx";
  const absent = "src/peer.js";
  const selectionFingerprint = "c".repeat(64);
  const file = (filePath: string) => validateKitFileRecord(fileJson(filePath), filePath);
  const fact = validateKitFact({
    id: "audit-fact:src%2Fentry.ts#import#1#0#0", kind: "import", extractionMethod: "typescript-ast",
    span: { path: origin, startLine: 1, startColumn: 0, endLine: 1, endColumn: 19 },
    sourceSpecifier: "./peer.js", importedNames: [], importResolution: "observed",
  }, "ordinary import", origin);
  const extension = (targets: string[], qualified = false) => {
    const inventory = [origin, ...targets].map(file);
    const evidence: KitSourceEvidence = {
      producer: { packageName: "@dailephd/my-dev-kit", packageVersion: "1.16.0" },
      artifactSchemaVersion: "1.2.0", extractorRevision: "source-audit-v1.6.0",
      source: { projectRoot: "/fixture", sourceRoots: ["src"], excludes: [], symbolIndexSchemaVersion: "3",
        codeGraphSchemaVersion: "1.1.0", selectionFingerprint, snapshotId: SNAPSHOT },
      inventory, snapshotId: SNAPSHOT, coverage: { ...COVERAGE, selectedFileCount: inventory.length, recordedFileCount: inventory.length },
      fileEvidence: new Map([[origin, { record: inventory[0]!, facts: [fact], factPages: 1 }]]),
      inventoryPages: 1, factPages: 1, traversalComplete: true,
    };
    const parent = validateKitImportProof({
      schemaVersion: "1.1.0", mode: "audit-import-target", snapshotId: SNAPSHOT,
      importFactId: fact.id, originFile: origin, sourceSpecifier: fact.sourceSpecifier,
      status: targets.length ? "present" : "indeterminate", candidatePaths: targets,
      selectionComplete: true, reasonCode: targets.length === 1 ? "TARGET_IN_SELECTED_INVENTORY" : "FIXTURE",
    }, { snapshotId: SNAPSHOT, fact, evidence });
    const candidateDomain = [absent, ...targets].sort();
    const payload = {
      schemaVersion: "1.0.0", profile: "js-ts-selected-source-reference-v1",
      pathIdentityProfile: "selected-source-path-v1", snapshotId: SNAPSHOT, selectionFingerprint,
      selectedDomainDigest: sha256Hex(JSON.stringify(inventory.map(record => record.path).sort())),
      originFile: origin, originContentSha256: HASH, importFactId: fact.id, sourceSpecifier: fact.sourceSpecifier,
      resolutionPlatform: process.platform === "win32" ? "win32" : "posix",
      candidateEnumerationComplete: true, candidateDomain,
      qualifiedReference: qualified ? { targetPath: peer, targetContentSha256: HASH, referenceKind: "selected-source-reference" } : null,
      premiseRefs: candidateDomain.map(filePath => ({ role: "candidate", path: filePath,
        state: filePath === absent ? "absent" : "file", contentSha256: filePath === absent ? null : HASH })),
      reasonCode: null,
    };
    return { payload, parse: (raw: unknown) => validateKitOrdinarySourceReference(raw, parent, evidence, fact), parent };
  };

  it("keeps legacy envelopes readable and derives singleton, multiple, empty and unknown bounds independently", () => {
    const single = extension([peer], true);
    expect(single.parse(single.payload)).toMatchObject({ selectedTargetUpperBound: [peer], qualifiedSourceReferencePath: peer });
    expect(validateKitImportProof({ ...single.parent, sourceReferenceProof: { ignored: false } }, { snapshotId: SNAPSHOT, fact }))
      .toMatchObject({ candidatePaths: [peer], status: "present" });
    const multiple = extension([peer, alternate]);
    expect(multiple.parse(multiple.payload).selectedTargetUpperBound).toEqual([peer, alternate]);
    expect(multiple.parse(multiple.payload).qualifiedSourceReferencePath).toBeUndefined();
    const missing = extension([]);
    expect(missing.parse(missing.payload).selectedTargetUpperBound).toEqual([]);
    expect(single.parse({ ...single.payload, candidateEnumerationComplete: false, candidateDomain: null,
      qualifiedReference: null, reasonCode: "UNSUPPORTED_PROFILE" }).selectedTargetUpperBound).toBeUndefined();
  });

  it.each([
    ["schemaVersion", "2.0.0"], ["profile", "unknown"], ["pathIdentityProfile", "unknown"],
    ["snapshotId", "wrong"], ["selectionFingerprint", "wrong"], ["selectedDomainDigest", "wrong"],
    ["originFile", "src/other.ts"], ["originContentSha256", "d".repeat(64)],
    ["importFactId", "different-fact"], ["sourceSpecifier", "./other.js"],
    ["resolutionPlatform", process.platform === "win32" ? "posix" : "win32"],
    ["candidateDomain", ["../outside.ts"]], ["candidateDomain", Array(257).fill(peer)],
    ["candidateDomain", ["src/" + "x".repeat(4096) + ".ts"]],
    ["candidateDomain", [peer, peer]], ["candidateDomain", [peer, absent]], ["candidateDomain", []],
    ["qualifiedReference", { targetPath: peer, targetContentSha256: "d".repeat(64), referenceKind: "selected-source-reference" }],
    ["premiseRefs", Array(1025).fill({})], ["premiseRefs", []],
    ["reasonCode", "CONTRADICTORY"], ["extra", true],
  ])("rejects invalid closed proof data in %s", (key, value) => {
    const one = extension([peer], true);
    expect(() => one.parse({ ...one.payload, [key as string]: value })).toThrow(KitSourceEvidenceAcquisitionError);
  });

  it("rejects conflicting, noncanonical and non-closed premise records", () => {
    const one = extension([peer]);
    const first = one.payload.premiseRefs[0]!;
    for (const premise of [
      { ...first }, { ...first, extra: true }, { ...first, role: "path", state: "directory" },
      { role: "path", path: peer, state: "absent", contentSha256: null },
      ...(process.platform === "win32" ? [{ role: "path", path: "src/Peer.ts", state: "file", contentSha256: HASH }] : []),
    ]) {
      expect(() => one.parse({ ...one.payload, premiseRefs: [...one.payload.premiseRefs, premise] }))
        .toThrow(KitSourceEvidenceAcquisitionError);
    }
    expect(() => one.parse({ ...one.payload, candidateEnumerationComplete: false, candidateDomain: null,
      reasonCode: "x".repeat(1048576) })).toThrow(/serialized byte budget/);
  });
});

describe("FACTS02-PLAYWRIGHT-MODIFIER-PROVENANCE/1.0.0", () => {
  const originFile = "tests/check.test.ts";
  const wrapperPath = "tests/support/fixture.ts";
  const selectionFingerprint = "c".repeat(64);
  const span = (path: string, line: number, startColumn: number, endColumn: number) =>
    ({ path, startLine: line, startColumn, endLine: line, endColumn });

  function contract(kind: "direct" | "local" | "imported") {
    const baseImport = 'import { test as base } from "@playwright/test";';
    const originImport = 'import { test } from "./support/fixture";';
    const prefix = kind === "imported" ? [originImport] : kind === "local"
      ? [baseImport, "const test = base.extend({});"] : ['import { test } from "@playwright/test";'];
    const originText = [...prefix, 'test.skip(process.env.GUARD, "review");', 'test.only("focus", () => {});'].join("\r\n");
    const wrapperText = [baseImport, "export const test = base.extend({});"].join("\r\n");
    const record = (path: string, text: string) => validateKitFileRecord(fileJson(path, {
      sizeBytes: Buffer.byteLength(text), lineCount: text.split("\n").length, contentSha256: sha256Hex(text),
    }), path);
    const originRecord = record(originFile, originText);
    const wrapperRecord = record(wrapperPath, wrapperText);
    const inventory = kind === "imported" ? [originRecord, wrapperRecord] : [originRecord];
    const selected = new Map(inventory.map(file => [file.path, file]));
    const selectedDomainDigest = sha256Hex(JSON.stringify([...selected.keys()].sort()));
    const fact = validateKitFact(factJson(originFile, "audit-fact:tests%2Fcheck.test.ts#import#1#0#0", {
      kind: "import", span: span(originFile, 1, 0, 41),
      sourceSpecifier: "./support/fixture", importedNames: ["test"], importResolution: "resolved-local",
      targetPaths: [wrapperPath],
    }), "import", originFile);
    const origin = { record: originRecord, facts: kind === "imported" ? [fact] : [], factPages: 1 };
    const evidence: KitSourceEvidence = {
      producer: { packageName: "@dailephd/my-dev-kit", packageVersion: "1.16.0" },
      artifactSchemaVersion: "1.2.0", extractorRevision: "source-audit-v1.6.0",
      source: { projectRoot: "/fixture", sourceRoots: ["tests"], excludes: [], symbolIndexSchemaVersion: "3",
        codeGraphSchemaVersion: "1.1.0", selectionFingerprint, snapshotId: SNAPSHOT },
      inventory, snapshotId: SNAPSHOT, coverage: { ...COVERAGE, selectedFileCount: inventory.length, recordedFileCount: inventory.length },
      fileEvidence: new Map([[originFile, origin]]), inventoryPages: 1, factPages: 1, traversalComplete: true,
    };
    const identity = { schemaVersion: "1.0.0", snapshotId: SNAPSHOT, selectionFingerprint, selectedDomainDigest,
      originFile, originContentSha256: originRecord.contentSha256 };
    const importTargetProof = {
      schemaVersion: "1.1.0", mode: "audit-import-target", snapshotId: SNAPSHOT, originFile,
      importFactId: fact.id, sourceSpecifier: "./support/fixture", candidatePaths: [wrapperPath],
      status: "present", reasonCode: "TARGET_IN_SELECTED_INVENTORY", selectionComplete: true,
      sourceReferenceProof: {
        ...identity, profile: "js-ts-selected-source-reference-v1", pathIdentityProfile: "selected-source-path-v1",
        importFactId: fact.id, sourceSpecifier: "./support/fixture", resolutionPlatform: process.platform === "win32" ? "win32" : "posix",
        candidateEnumerationComplete: true, candidateDomain: [wrapperPath], reasonCode: null,
        qualifiedReference: { targetPath: wrapperPath, targetContentSha256: wrapperRecord.contentSha256, referenceKind: "selected-source-reference" },
        premiseRefs: [{ path: wrapperPath, role: "candidate", state: "file", contentSha256: wrapperRecord.contentSha256 }],
      },
    };
    const wrapper = { path: wrapperPath, contentSha256: wrapperRecord.contentSha256,
      exportBindingSpan: span(wrapperPath, 2, 13, 35), importTargetProof };
    const runnerBinding = {
      localName: "test", kind: kind === "direct" ? "direct-playwright" : `${kind}-extended-playwright`,
      bindingSpan: kind === "local" ? span(originFile, 2, 6, 28) : span(originFile, 1, 9, 13),
      baseLocalName: kind === "direct" ? "test" : "base",
      baseImportSpan: span(kind === "imported" ? wrapperPath : originFile, 1, 9, kind === "direct" ? 13 : 21),
      extensionSpan: kind === "local" ? span(originFile, 2, 13, 28) : kind === "imported" ? span(wrapperPath, 2, 20, 35) : null,
      wrapper: kind === "imported" ? wrapper : null,
    };
    const wire = {
      ...identity, profile: "js-ts-playwright-direct-extended-modifiers-v1", coverage: "complete", runnerBinding,
      observations: [
        { modifier: "skip", calleeSpan: span(originFile, prefix.length + 1, 0, 9), callSpan: span(originFile, prefix.length + 1, 0, 38) },
        { modifier: "only", calleeSpan: span(originFile, prefix.length + 2, 0, 9), callSpan: span(originFile, prefix.length + 2, 0, 28) },
      ],
      reasonCodes: [],
    };
    const parse = (raw: Record<string, unknown> = wire) => validateKitTestModifierProof(raw, origin, evidence, selected,
      selectedDomainDigest, file => Buffer.from(file.path === originFile ? originText : wrapperText));
    return { wire, parse, origin, wrapper, importTargetProof };
  }

  it.each(["direct", "local", "imported"] as const)("qualifies %s runner evidence and preserves exact conditional and focus spans", kind => {
    const { parse, wire } = contract(kind);
    expect(parse()).toMatchObject({ originFile, coverage: "complete", observations: wire.observations,
      runnerBinding: { kind: wire.runnerBinding.kind } });
    if (kind === "imported") expect(parse().runnerBinding.wrapper?.reference.qualifiedSourceReferencePath).toBe(wrapperPath);
  });

  it("admits the extension only in its authorized page and preserves all legacy pagination and identities", async () => {
    const { wire } = contract("direct");
    const file = fileJson(originFile, { capabilities: { ...capabilities(), "dynamic-import-expressions": "complete" } });
    const total = KIT_FACT_PAGE_SIZE + 1;
    const facts = Array.from({ length: total }, (_, index) => factJson(originFile, "audit-fact:legacy#" + index));
    const page = (pageIndex: number, extra: Record<string, unknown> = {}) => factPageJson(originFile, pageIndex, total,
      facts.slice(pageIndex * KIT_FACT_PAGE_SIZE, (pageIndex + 1) * KIT_FACT_PAGE_SIZE),
      { file, schemaVersion: "1.2.0", ...extra });
    const expected = { snapshotId: SNAPSHOT, path: originFile, qualifiedTestModifierProof: true } as const;
    const pages = await collectAllPages(async pageIndex => validateFactPage(
      page(pageIndex, pageIndex === 0 ? { testModifierProof: wire } : {}), { ...expected, pageIndex }),
    { maxPages: 2, label: "modifier fixture pages" });
    expect(pages[0]).toMatchObject({ totalItems: total, totalPages: 2, testModifierProof: wire });
    expect(flattenFactPages(originFile, pages, new Set()).map(fact => fact.id)).toEqual(facts.map(fact => fact.id));
    expectFailure(() => validateFactPage(page(1, { testModifierProof: wire }), { ...expected, pageIndex: 1 }), "page-invalid");
    expectFailure(() => validateFactPage(page(0, { testModifierProof: wire, status: "unsupported" }), { ...expected, pageIndex: 0 }), "page-invalid");
    const oldPage = page(0, { schemaVersion: "1.1.0", file: fileJson(originFile), testModifierProof: wire });
    expectFailure(() => validateFactPage(oldPage, { ...expected, pageIndex: 0 }), "page-invalid");
    expect(validateFactPage(oldPage, { ...expected, qualifiedTestModifierProof: undefined, pageIndex: 0 }))
      .not.toHaveProperty("testModifierProof");
    expectFailure(() => validateFactPage(page(0, { testModifierProof: { extra: "x".repeat(1024 * 1024) } }),
      { ...expected, pageIndex: 0 }), "page-invalid");
  });

  it("keeps qualified partial positives without granting complete coverage", () => {
    const { parse, wire } = contract("local");
    const partial = { ...wire, coverage: "partial", reasonCodes: ["UNRESOLVED_BINDING_USE", "UNSUPPORTED_MODIFIER_FORM"] };
    expect(parse(partial)).toMatchObject({ coverage: "partial", observations: wire.observations });
    for (const reasonCodes of [[], ["UNKNOWN"], ["UNRESOLVED_BINDING_USE", "UNRESOLVED_BINDING_USE"],
      ["UNSUPPORTED_MODIFIER_FORM", "UNRESOLVED_BINDING_USE"], Array(7).fill("PROOF_BUDGET_EXCEEDED")]) {
      expect(() => parse({ ...partial, reasonCodes })).toThrow(KitSourceEvidenceAcquisitionError);
    }
    expect(() => parse({ ...wire, reasonCodes: partial.reasonCodes })).toThrow(KitSourceEvidenceAcquisitionError);
  });

  it("rejects identity, binding, observation and closed shape contradictions", () => {
    const { parse, wire } = contract("direct");
    const [skip, only] = wire.observations;
    for (const change of [
      { snapshotId: HASH }, { selectionFingerprint: HASH }, { selectedDomainDigest: HASH }, { originContentSha256: HASH },
      { originFile: wrapperPath }, { originFile: "a".repeat(4097) }, { schemaVersion: "1.1.0" }, { profile: "unknown" },
      { runtimeExecuted: false }, { coverage: "unknown" }, { observations: Array(1025).fill(skip) },
      { observations: [only, skip] }, { observations: [skip, skip] },
      { observations: [{ ...skip, condition: true }] }, { observations: [{ ...skip, modifier: "fixme" }] },
      { observations: [{ ...skip, callSpan: skip!.calleeSpan }] },
      { observations: [{ ...skip, calleeSpan: { ...skip!.calleeSpan, startColumn: null } }] },
      { observations: [{ ...skip, calleeSpan: { ...skip!.calleeSpan, path: wrapperPath } }] },
      { observations: [{ ...skip, calleeSpan: { ...skip!.calleeSpan, startLine: 0 } }] },
      { observations: [{ ...skip, callSpan: { ...skip!.callSpan, endColumn: 40 } }] },
      { observations: [{ ...skip, callSpan: { ...skip!.callSpan, endLine: 4 } }] },
      ...[{ kind: "arbitrary-factory" }, { localName: "fake" }, { baseLocalName: "unrelated" },
        { baseImportSpan: span(originFile, 1, 9, 14) }, { extensionSpan: wire.runnerBinding.bindingSpan }, { extra: true }]
        .map(fields => ({ runnerBinding: { ...wire.runnerBinding, ...fields } })),
    ]) {
      expect(() => parse({ ...wire, ...change }), JSON.stringify(change).slice(0, 150)).toThrow(KitSourceEvidenceAcquisitionError);
    }
    const local = contract("local");
    expect(() => local.parse({ ...local.wire,
      runnerBinding: { ...local.wire.runnerBinding, extensionSpan: span(originFile, 1, 0, 10) } })).toThrow(/runner spans/);
  });

  it("requires the actual named origin import and a qualified ordinary target, even when the graph target agrees", () => {
    const { parse, wire, origin, wrapper, importTargetProof } = contract("imported");
    const withWrapper = (changed: Record<string, unknown>) => ({ ...wire,
      runnerBinding: { ...wire.runnerBinding, wrapper: { ...wrapper, ...changed } } });
    for (const changed of [
      { path: originFile }, { path: "tests/unselected.ts" }, { contentSha256: HASH }, { extra: true },
      { exportBindingSpan: span(originFile, 2, 13, 35) },
      { importTargetProof: { ...importTargetProof, sourceReferenceProof: undefined } },
      { importTargetProof: { ...importTargetProof, importFactId: "audit-fact:wrong" } },
      { importTargetProof: { ...importTargetProof, sourceSpecifier: "./different" } },
      { importTargetProof: { ...importTargetProof, sourceReferenceProof: { ...importTargetProof.sourceReferenceProof, qualifiedReference: null } } },
      { importTargetProof: { ...importTargetProof, sourceReferenceProof: { ...importTargetProof.sourceReferenceProof,
        qualifiedReference: { ...importTargetProof.sourceReferenceProof.qualifiedReference, targetPath: originFile } } } },
    ]) expect(() => parse(withWrapper(changed))).toThrow(KitSourceEvidenceAcquisitionError);
    expect(() => parse({ ...wire, runnerBinding: { ...wire.runnerBinding, bindingSpan: span(originFile, 2, 0, 4) } }))
      .toThrow(/named import fact/);
    const [fact] = origin.facts;
    origin.facts[0] = { ...fact!, importedNames: ["expect"] };
    expect(() => parse()).toThrow(/named import fact/);
    origin.facts.length = 0;
    expect(() => parse()).toThrow(/named import fact/);
  });
});

describe("FACTS02-COMPUTED-POSITIVE-REFERENCE/1.0.0", () => {
  const origin = "src/entry.mjs";
  const peer = "src/peer.mjs";
  const alternate = "src/peer.mts";
  const selectionFingerprint = "c".repeat(64);
  const span = { path: origin, startLine: 2, startColumn: 5, endLine: 2, endColumn: 18 };
  const operandSpan = { ...span, startColumn: 12, endColumn: 17 };
  const fact: KitFact = {
    id: "audit-fact:src%2Fentry.mjs#dynamic-import-expression#2#5#0",
    kind: "dynamic-import-expression", extractionMethod: "typescript-ast", span,
    dynamicImport: { operandForm: "computed", operandSpan },
  };
  const fixture = (targets = [peer]) => {
    const inventory = [origin, ...targets].map(filePath => validateKitFileRecord(fileJson(filePath, {
      language: filePath.endsWith(".mts") ? "typescript" : "javascript", lineCount: 2,
      capabilities: { ...capabilities(), "dynamic-import-expressions": "complete" },
    }), filePath, "1.2.0"));
    const evidence: KitSourceEvidence = {
      producer: { packageName: "@dailephd/my-dev-kit", packageVersion: "1.16.0" },
      artifactSchemaVersion: "1.2.0", extractorRevision: "source-audit-v1.6.0",
      source: { projectRoot: process.cwd(), sourceRoots: ["src"], excludes: [], symbolIndexSchemaVersion: "3",
        codeGraphSchemaVersion: "1.1.0", selectionFingerprint, snapshotId: SNAPSHOT },
      inventory, snapshotId: SNAPSHOT, coverage: { ...COVERAGE, selectedFileCount: inventory.length, recordedFileCount: inventory.length },
      fileEvidence: new Map([[origin, { record: inventory[0]!, facts: [fact], factPages: 1 }]]),
      inventoryPages: 1, factPages: 1, traversalComplete: true,
    };
    const source = { type: "source-span", filePath: origin, contentSha256: HASH };
    const alternative = {
      alternativeIndex: 0, specifier: "./peer.mjs", premiseIndexes: [0, 1],
      resolution: { status: "present", candidatePaths: [peer, alternate], reasonCode: "TARGET_IN_SELECTED_INVENTORY",
        candidateEnumerationComplete: true, selectionComplete: true },
    };
    const payload = {
      schemaVersion: "1.0.0", mode: "audit-import-domain", snapshotId: SNAPSHOT, selectionFingerprint,
      originFile: origin, originContentSha256: HASH, importExpressionFactId: fact.id, resolverProfile: "js-ts-dynamic-import-v1",
      pathIdentityProfile: "selected-source-path-v1", resolutionPlatform: process.platform === "win32" ? "win32" : "posix",
      selectedDomainDigest: sha256Hex(JSON.stringify(inventory.map(record => record.path).sort())),
      outcome: "finite", operandAlternatives: [alternative], domainComplete: true,
      premiseRefs: [
        { ...source, role: "operand", span: operandSpan },
        { ...source, role: "binding", span: { ...span, startLine: 1, endLine: 1 } },
        { ...source, role: "operation", span },
      ],
      qualifiedPositiveWitnesses: [],
      disjointProof: null, reasonCode: null,
    };
    const witness = {
      schemaVersion: "1.0.0", profile: "js-ts-computed-exact-source-reference-v1",
      expressionFactId: fact.id, alternativeIndex: 0, specifier: "./peer.mjs",
      targetPath: peer, targetContentSha256: HASH, premiseIndexes: [0, 1],
      resolutionPremiseRefs: [
        { role: "candidate", path: peer, state: "file", contentSha256: HASH },
        { role: "candidate", path: alternate, state: "absent", contentSha256: null },
        ...["jsconfig.json", "src/jsconfig.json", "src/tsconfig.json", "tsconfig.json"].map(filePath =>
          ({ role: "config", path: filePath, state: "absent", contentSha256: null })),
      ],
    };
    const parse = (raw: unknown, qualified: boolean = true) => validateKitImportDomain(raw, evidence, fact, qualified ? true : undefined);
    return { evidence, payload, witness, alternative, parse };
  };

  it("adds an expression-only positive without changing the finite bound or fabricating ordinary facts", () => {
    const f = fixture();
    const response = { ...f.payload, expressionReferenceProof: f.witness };
    expect(f.parse(response)).toMatchObject({ expressionFactId: fact.id, positivePaths: [peer], selectedTargetUpperBound: [peer] });
    for (const result of [f.parse(response, false), f.parse(f.payload)]) {
      expect(result.positivePaths).toEqual([]);
      expect(result.selectedTargetUpperBound).toEqual([peer]);
    }
    expect(f.evidence.fileEvidence.get(origin)?.facts).toEqual([fact]);
    expect(fact.dynamicImport?.literalImportFactId).toBeUndefined();
  });

  it.each([
    { alternativeIndex: 1 }, { expressionFactId: "other" }, { specifier: "./different.mjs" },
    { targetPath: alternate }, { targetContentSha256: "" }, { targetContentSha256: "d".repeat(64) },
    { premiseIndexes: [1, 0] }, { premiseIndexes: [0, 0] }, { premiseIndexes: [0, 2] },
    { premiseIndexes: [0, 256] }, { premiseIndexes: [0] }, { schemaVersion: "1.1.0" },
    { profile: "unqualified" }, { unexpected: true }, { resolutionPremiseRefs: [] },
    { resolutionPremiseRefs: Array(1025).fill({}) }, { targetPath: "../outside.js" },
  ])("rejects invalid extension fields %j", patch => {
    const f = fixture();
    expect(() => f.parse({ ...f.payload, expressionReferenceProof: { ...f.witness, ...patch } }))
      .toThrow(KitSourceEvidenceAcquisitionError);
  });

  it.each(["./peer", "./peer.mts", "@/peer.mjs", "./p%65er.mjs", "./peer.mjs?q", "./peer.mjs#x",
    "file:///src/peer.mjs", "/src/peer.mjs", "./peer/index.mjs"])("rejects nonexact operand %s", specifier => {
    const f = fixture();
    expect(() => f.parse({ ...f.payload, operandAlternatives: [{ ...f.alternative, specifier }],
      expressionReferenceProof: { ...f.witness, specifier } })).toThrow(KitSourceEvidenceAcquisitionError);
  });

  it("requires complete singleton destination and authenticated parent identity", () => {
    const f = fixture();
    for (const patch of [{ snapshotId: "other" }, { selectionFingerprint: "other" }, { originContentSha256: "other" },
      { originFile: "src/other.mjs" }, { resolutionPlatform: f.payload.resolutionPlatform === "win32" ? "posix" : "win32" },
      { extraBytes: "x".repeat(1048576) },
      { operandAlternatives: [{ ...f.alternative, resolution: { ...f.alternative.resolution, candidateEnumerationComplete: false } }] },
      { operandAlternatives: [{ ...f.alternative, resolution: { ...f.alternative.resolution, candidatePaths: [alternate] } }] },
      { operandAlternatives: [f.alternative, { ...f.alternative, alternativeIndex: 1, specifier: "./other.mjs" }] }]) {
      expect(() => f.parse({ ...f.payload, ...patch, expressionReferenceProof: f.witness })).toThrow(KitSourceEvidenceAcquisitionError);
    }
    const multiple = fixture([peer, alternate]);
    expect(() => multiple.parse({ ...multiple.payload, expressionReferenceProof: multiple.witness })).toThrow(KitSourceEvidenceAcquisitionError);
    expect(multiple.parse(multiple.payload).selectedTargetUpperBound).toEqual([peer, alternate]);
    const multiOperands = { ...f.payload, operandAlternatives: [f.alternative,
      { ...f.alternative, alternativeIndex: 1, specifier: "./other.mjs" }] };
    expect(f.parse(multiOperands).selectedTargetUpperBound).toEqual([peer]);
  });

  it("requires absent applicable configs and consistent candidate states", () => {
    const f = fixture();
    const refs = f.witness.resolutionPremiseRefs;
    const config = refs.find(p => p.path === "tsconfig.json")!;
    for (const resolutionPremiseRefs of [
      refs.filter(p => p !== config), refs.filter(p => p.path !== alternate),
      refs.map(p => p === config ? { ...p, state: "file", contentSha256: HASH } : p),
      refs.map(p => p.path === alternate ? { ...p, state: "file", contentSha256: HASH } : p),
      [...refs, { role: "path", path: peer, state: "absent", contentSha256: null }],
      [...refs, { role: "path", path: "../escape", state: "absent", contentSha256: null }],
      [...refs, { role: "path", path: "src", state: "directory", contentSha256: null, extra: true }],
    ]) {
      expect(() => f.parse({ ...f.payload, expressionReferenceProof: { ...f.witness, resolutionPremiseRefs } }))
        .toThrow(KitSourceEvidenceAcquisitionError);
    }
  });

  it("preserves separate literal-linked, unknown and disjoint behavior", () => {
    const f = fixture();
    const link: KitFact = { id: "audit-fact:src%2Fentry.mjs#import#2#5#0", kind: "import",
      extractionMethod: "typescript-ast", span, sourceSpecifier: "./peer.mjs" };
    const linked: KitFact = { ...fact, dynamicImport: { operandForm: "string-literal", operandSpan, literalImportFactId: link.id } };
    f.evidence.fileEvidence.get(origin)!.facts.push(link);
    const literal = { ...f.payload, qualifiedPositiveWitnesses: [{
      importFactId: link.id, targetPath: peer, targetContentSha256: HASH, targetProof: {
        schemaVersion: "1.1.0", mode: "audit-import-target", snapshotId: SNAPSHOT, importFactId: link.id,
        originFile: origin, sourceSpecifier: "./peer.mjs", status: "present", candidatePaths: [peer],
        selectionComplete: true, reasonCode: "TARGET_IN_SELECTED_INVENTORY",
      },
    }] };
    expect(validateKitImportDomain(literal, f.evidence, linked, true).positivePaths).toEqual([peer]);
    expect(() => validateKitImportDomain({ ...literal, expressionReferenceProof: f.witness }, f.evidence, linked, true))
      .toThrow(KitSourceEvidenceAcquisitionError);
    const unknown = { ...f.payload, outcome: "indeterminate", domainComplete: false,
      premiseRefs: [], operandAlternatives: [], reasonCode: "UNSUPPORTED_EXPRESSION" };
    expect(f.parse(unknown)).toMatchObject({ positivePaths: [], outcome: "indeterminate" });
    expect(f.parse(unknown).selectedTargetUpperBound).toBeUndefined();
    const missing = ["src/missing.mjs", "src/missing.mts"];
    const disjoint = { ...f.payload, outcome: "disjoint-selected-domain",
      operandAlternatives: [{ ...f.alternative, specifier: "./missing.mjs",
        resolution: { ...f.alternative.resolution, status: "proven-missing", candidatePaths: missing,
          reasonCode: "ALL_CANDIDATES_ABSENT_IN_COMPLETE_SELECTION" } }],
      disjointProof: { rule: "fixed-normalized-path-v1", values: missing, premiseIndexes: [0, 1] } };
    expect(f.parse(disjoint)).toMatchObject({ excludesSelectedDomain: true, positivePaths: [], selectedTargetUpperBound: [] });
  });
});


describe("FACTS03 independent validation", () => {
  const platform = process.platform === "win32" ? "win32" : "posix";
  const key = "d".repeat(64);
  const origin = "src/main.ts";
  const config = "tsconfig.json";
  const target = "src/peer.ts";
  const script = "src/main.ps1";
  const span = (filePath: string, line: number, startColumn: number, endColumn: number) =>
    ({ path: filePath, startLine: line, startColumn, endLine: line, endColumn });

  function fixture(selection: Facts03SupplementSelection, contents: Record<string, string>, selected: string[],
    facts: Record<string, KitFact[]>, rootPlatform: "win32" | "posix" = platform, fileOverrides: Record<string, unknown> = {}) {
    const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "lab-facts03-")));
    roots.push(root);
    function write(file: string, content: string) {
      const destination = path.join(root, file);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, content);
    }
    for (const [file, content] of Object.entries(contents)) write(file, content);
    const inventory = selected.map(file => validateKitFileRecord(fileJson(file, {
      sizeBytes: Buffer.byteLength(contents[file]!),
      contentSha256: sha256Hex(contents[file]!),
      lineCount: contents[file]!.split("\n").length,
      language: file.endsWith(".ps1") ? "powershell" : file.endsWith(".js") ? "javascript" : "typescript",
      capabilities: { ...capabilities(), "dynamic-import-expressions": file.endsWith(".ps1") ? "unsupported" : "complete" },
      ...fileOverrides,
    }), file, "1.2.0"));
    const inventoryByPath = new Map(inventory.map(file => [file.path, file]));
    const evidence: KitSourceEvidence = {
      producer: { packageName: FACTS03_PUBLISHED_KIT.packageName, packageVersion: "1.16.4" },
      artifactSchemaVersion: "1.2.0", extractorRevision: FACTS03_PUBLISHED_KIT.extractorRevision,
      source: { projectRoot: root, sourceRoots: ["src"], excludes: [], symbolIndexSchemaVersion: "3",
        codeGraphSchemaVersion: "1.1.0", selectionFingerprint: key, snapshotId: SNAPSHOT },
      inventory, snapshotId: SNAPSHOT, coverage: { ...COVERAGE, selectedFileCount: inventory.length, recordedFileCount: inventory.length },
      fileEvidence: new Map(inventory.map(file => [file.path,
        { record: file, factPages: 1, facts: facts[file.path] ?? [] }])),
      inventoryPages: 1, factPages: inventory.length, traversalComplete: true,
    };
    const context: Facts03ValidationContext = {
      admittedProducer: FACTS03_PUBLISHED_KIT, evidence, selection, resolutionPlatform: rootPlatform, nodeVersion: process.version,
      readCurrentSource: file => readFreshModifierSource(root, file),
      verifyCurrentPremises: (premises, inspectFile) => assertSourceReferencePremises(root, premises, inventoryByPath, inspectFile),
    };
    const identity = { producer: FACTS03_PUBLISHED_KIT, snapshotId: SNAPSHOT, selectionFingerprint: key };
    const request: Facts03SupplementRequest = "path" in selection ? { ...identity, ...selection, selector: "audit-file", page: 0 }
      : selection.member === "destinationDomainProof" ? { ...identity, member: selection.member, factId: selection.factId, selector: "audit-import-domain" }
        : { ...identity, factId: selection.factId, member: selection.member, selector: "audit-import-target" };
    const subject = "path" in selection ? selection.path : Object.values(facts).flat().find(fact => fact.id === selection.factId)!.span.path;
    const selectedDomainDigest = sha256Hex(JSON.stringify([...selected].sort()));
    const shared = {
      schemaVersion: "1.0.0", pathIdentityProfile: "selected-source-path-v1", snapshotId: SNAPSHOT,
      selectionFingerprint: key, selectedDomainDigest, originFile: subject, originContentSha256: sha256Hex(contents[subject]!),
    };
    const page = factPageJson(subject, 0, facts[subject]?.length ?? 0, facts[subject] ?? [],
      { schemaVersion: "1.2.0", file: { ...inventoryByPath.get(subject)!, diagnostics: [] } });
    function premise(role: KitSourceReferencePremise["role"], file: string): KitSourceReferencePremise {
      return { role, path: file, state: contents[file] === undefined ? "absent" : "file",
        contentSha256: contents[file] === undefined ? null : sha256Hex(contents[file]!) };
    }
    const delivered = (rawSupplement: unknown, ordinary: unknown = page): Facts03Acquisition =>
      ({ status: "DELIVERED", request, rawSupplement, ordinary });
    const validate = (rawSupplement: unknown, ordinary: unknown = page) => validateFacts03Acquisition(delivered(rawSupplement, ordinary), context);
    return { root, write, context, shared, premise, delivered, validate, request, page };
  }

  function ordinaryImport(fact: KitFact, status = "indeterminate", candidatePaths: string[] = []) {
    return { schemaVersion: "1.1.0", mode: "audit-import-target", snapshotId: SNAPSHOT,
      originFile: fact.span.path, importFactId: fact.id, sourceSpecifier: fact.sourceSpecifier,
      status, candidatePaths, selectionComplete: true,
      reasonCode: status === "present" ? "TARGET_IN_SELECTED_INVENTORY" : "UNQUALIFIED_IMPORT_SPECIFIER" };
  }

  function importFact(file: string, specifier: string, text: string, names = ["test"]): KitFact {
    return { id: "audit-fact:" + encodeURIComponent(file) + "#import#1#0#0", span: span(file, 1, 0, text.length),
      extractionMethod: "typescript-ast", kind: "import", sourceSpecifier: specifier, importedNames: names };
  }

  function validated(result: Facts03ValidationResult): ValidatedFacts03Acquisition {
    expect(result.status).toBe("VALIDATED");
    if (result.status !== "VALIDATED") throw new Error(JSON.stringify(result));
    return result;
  }

  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  });

  function packageCase(kind: "local" | "installed" | "builtin") {
    const specifier = kind === "local" ? "@app/peer" : kind === "builtin" ? "node:fs" : "pkg";
    const text = (kind === "local" ? "import type { Test } from '" : "import test from '") + specifier + "';";
    const fact = importFact(origin, specifier, text);
    const file = kind === "local" ? target : "node_modules/pkg/dist/index.d.ts";
    const runtime = "node_modules/pkg/dist/index.js";
    const pkg = "node_modules/pkg/package.json";
    const contents = { [origin]: text, [config]: '{"compilerOptions":{"moduleResolution":"bundler"}}',
      [file]: "export const test = 1;", [runtime]: "export const test = 2;",
      [pkg]: '{"name":"pkg","version":"1.2.3"}', "package.json": '{"type":"module","dependencies":{"pkg":"1.2.3"}}' };
    const f = fixture({ member: "packageReferenceProof", factId: fact.id }, contents, kind === "local" ? [origin, file] : [origin],
      { [origin]: [fact] });
    const compiler = { role: "compiler", status: "qualified", entryKind: kind === "local" ? "source" : "declaration",
      path: file, contentSha256: sha256Hex(contents[file]!), selectedDomainRelation: kind === "local" ? "selected" : "outside-selection" };
    const routes = kind === "local" ? [compiler] : kind === "installed" ? [compiler,
      { role: "value", status: "qualified", entryKind: "value", path: runtime, contentSha256: sha256Hex(contents[runtime]),
        selectedDomainRelation: "outside-selection" }] : [
      { role: "compiler", status: "indeterminate", reasonCode: "COMPILER_ROUTE_UNRESOLVED" },
      { role: "value", status: "qualified", entryKind: "builtin", builtinSpecifier: specifier }];
    const wire = {
      ...f.shared, profile: "js-ts-package-reference-v1", importFactId: fact.id, originSpan: fact.span, sourceSpecifier: specifier,
      resolutionPlatform: platform, resolutionMode: kind === "builtin" ? "nodenext-esm" : "bundler-esm",
      compilerVersion: "5.9.3", nodeVersion: process.version, referenceKind: kind === "local" ? "type-only" : "value-bearing",
      routeKind: kind === "local" ? "configured-local" : kind === "builtin" ? "node-builtin" : "installed-package",
      packageScope: "package.json", packageRoot: kind === "installed" ? "node_modules/pkg" : null,
      packageName: kind === "installed" ? "pkg" : null, packageVersion: kind === "installed" ? "1.2.3" : null,
      routes, routeCompleteness: kind === "builtin" ? "partial" : "complete",
      selectedTargetUpperBound: kind === "local" ? [file] : kind === "builtin" ? null : [],
      reasonCodes: kind === "builtin" ? ["COMPILER_ROUTE_UNRESOLVED"] : [],
      premiseRefs: [...(kind === "builtin" ? [] : [f.premise("candidate", file)]),
        ...(kind === "installed" ? [f.premise("candidate", runtime)] : []), f.premise("config", config),
        ...(kind === "installed" ? [f.premise("package-metadata", pkg)] : []),
        ...(kind === "installed" ? [f.premise("package-metadata", "node_modules/pkg/dist/package.json")] : []),
        f.premise("package-metadata", "package.json"), f.premise("package-metadata", "src/package.json"),
        ...(kind === "installed" ? [f.premise("path", "node_modules/pkg"), f.premise("path", "src/node_modules/pkg")] : []),
        f.premise("path", origin)].map(ref => ref.path === "node_modules/pkg" ? { ...ref, state: "directory" } : ref)
        .sort((a, b) => (a.role + "/" + a.path) < (b.role + "/" + b.path) ? -1 : 1),
    };
    return { ...f, wire, ordinary: ordinaryImport(fact) };
  }

  it.each(["local", "installed", "builtin"] as const)("keeps compiler/value qualification and exact bounds for %s routes", kind => {
    const f = packageCase(kind);
    const proof = validated(f.validate(f.wire, f.ordinary));
    expect(proof.value).toEqual({ member: "packageReferenceProof", proof: f.wire });
    const consumer = normalizeFacts03Evidence(f.context.selection, proof);
    if (consumer.status !== "AVAILABLE" || consumer.value.member !== "packageReferenceProof") throw new Error("Expected P01");
    const { value } = consumer;
    expect(value.compilerRoutes.map(route => route.entryKind)).toEqual(kind === "builtin" ? [] : [kind === "local" ? "source" : "declaration"]);
    expect(value.valueRoutes.map(route => route.entryKind)).toEqual(kind === "local" ? [] : [kind === "builtin" ? "builtin" : "value"]);
    expect(value.selectedSourceWitnesses.map(route => route.path)).toEqual(kind === "local" ? [target] : []);
    expect(value.selectedTargetBound).toEqual(kind === "builtin" ? { kind: "OPEN" }
      : { kind: "FINITE", paths: kind === "local" ? [target] : [] });
    expect(facts03LegacyOptionalBound(value.selectedTargetBound)).toEqual(kind === "builtin" ? undefined : kind === "local" ? [target] : []);
    expect(() => normalizeFacts03Evidence(f.context.selection, { ...proof })).toThrow(/exact C03 result/);
    expect(proof.value.proof).not.toBe(f.wire);
    expect(Object.isFrozen(proof.value.proof)).toBe(true);
    expect(revalidateFacts03Proof(proof, f.context)).toEqual(proof);
    expect(() => f.validate({ ...f.wire, selectedTargetUpperBound: kind === "local" ? [] : [origin] }, f.ordinary))
      .toThrow(KitSourceEvidenceAcquisitionError);
    if (kind === "local") {
      const conflicted = f.validate({ ...f.wire, routeCompleteness: "partial", selectedTargetUpperBound: null,
        reasonCodes: ["RECORDED_TARGET_CONFLICT"] }, f.ordinary);
      expect(normalizeFacts03Evidence(f.context.selection, conflicted)).toMatchObject({
        status: "AVAILABLE", value: { compilerRoutes: [{ path: target }], selectedSourceWitnesses: [],
          selectedTargetBound: { kind: "OPEN" } },
      });
      expect(f.wire.routes).toHaveLength(1);
      expect(() => f.validate({ ...f.wire, referenceKind: "value-bearing" }, f.ordinary)).toThrow(/applicable routes/);
    }
  });

  it("uses the independently validated P01 built-in route only for the runtime destination", async () => {
    const { packageDestination } = await import("../../src/audits/codeRot/detectors/testRotDetector.js");
    const f = packageCase("builtin");
    const select = (wire: unknown) => {
      const normalized = normalizeFacts03Evidence(f.context.selection, validated(f.validate(wire, f.ordinary)));
      if (normalized.status !== "AVAILABLE" || normalized.value.member !== "packageReferenceProof") throw new Error("Expected P01");
      return normalized.value;
    };
    const proof = select(f.wire);
    expect(packageDestination(proof, proof.proof, f.wire.sourceSpecifier)).toMatchObject({ status: "runtime-builtin" });
    expect(proof.selectedTargetBound).toEqual({ kind: "OPEN" });
    expect(packageDestination(proof, proof.proof, "node:path").status).toBeUndefined();
    expect(packageDestination(proof, proof.proof, f.wire.sourceSpecifier, ["UNSUPPORTED_RUNTIME_SPECIFIER"]).status).toBeUndefined();
    const conflict = select({ ...f.wire, reasonCodes: ["COMPILER_ROUTE_UNRESOLVED", "RECORDED_TARGET_CONFLICT"] });
    expect(packageDestination(conflict, conflict.proof, f.wire.sourceSpecifier)).toMatchObject({
      reason: expect.stringContaining("RECORDED_TARGET_CONFLICT"),
    });
    expect(packageDestination(conflict, conflict.proof, f.wire.sourceSpecifier).status).toBeUndefined();

    const unavailable = select({ ...f.wire, routeCompleteness: "unsupported",
      routes: [f.wire.routes[0], { role: "value", status: "indeterminate", reasonCode: "VALUE_ROUTE_UNRESOLVED" }],
      reasonCodes: ["COMPILER_ROUTE_UNRESOLVED", "VALUE_ROUTE_UNRESOLVED"] });
    expect(packageDestination(unavailable, unavailable.proof, f.wire.sourceSpecifier).status).toBeUndefined();
    expect(() => f.validate({ ...f.wire, routes: [f.wire.routes[0],
      { role: "value", status: "qualified", entryKind: "builtin", builtinSpecifier: "node:path" }] }, f.ordinary)).toThrow(/inconsistent built-in/);
    f.write(config, "{}");
    expect(normalizeFacts03Evidence(f.context.selection, f.validate(f.wire, f.ordinary)))
      .toMatchObject({ status: "UNAVAILABLE", reason: "stale-evidence" });
  });

  it("does not transfer the explicit built-in disposition to partial installed packages", async () => {
    const { packageDestination } = await import("../../src/audits/codeRot/detectors/testRotDetector.js");
    const f = packageCase("installed");
    const wire = { ...f.wire, routeCompleteness: "partial", selectedTargetUpperBound: null,
      routes: [{ role: "compiler", status: "indeterminate", reasonCode: "COMPILER_ROUTE_UNRESOLVED" }, f.wire.routes[1]],
      reasonCodes: ["COMPILER_ROUTE_UNRESOLVED"] };
    const normalized = normalizeFacts03Evidence(f.context.selection, validated(f.validate(wire, f.ordinary)));
    if (normalized.status !== "AVAILABLE" || normalized.value.member !== "packageReferenceProof") throw new Error("Expected P01");
    const { value } = normalized;
    expect(value.selectedTargetBound).toEqual({ kind: "OPEN" });
    expect(packageDestination(value, value.proof, wire.sourceSpecifier).status).toBeUndefined();
  });

  it.each(["package-imports", "package-self-reference"] as const)(
    "checks scoped identities and both applicable entry roles for %s", routeKind => {
      const specifier = routeKind === "package-imports" ? "#peer" : "pkg";
      const text = "import peer from '" + specifier + "';";
      const fact = importFact(origin, specifier, text);
      const runtime = "src/peer.js";
      const files = {
        [origin]: text, [target]: "export const peer = 1;", [runtime]: "export const peer = 2;",
        [config]: '{"compilerOptions":{"moduleResolution":"bundler"}}',
        "package.json": '{"name":"pkg","version":"1.2.3","exports":{"types":"./src/peer.ts","import":"./src/peer.js"},"imports":{"#peer":{"types":"./src/peer.ts","import":"./src/peer.js"}}}',
      };
      const f = fixture({ member: "packageReferenceProof", factId: fact.id }, files, [origin, target, runtime], { [origin]: [fact] });
      const wire = {
        ...f.shared, profile: "js-ts-package-reference-v1", importFactId: fact.id, originSpan: fact.span, sourceSpecifier: specifier,
        resolutionPlatform: platform, resolutionMode: "bundler-esm", compilerVersion: "5.9.3", nodeVersion: process.version,
        referenceKind: "value-bearing", routeKind, packageScope: "package.json", packageRoot: ".",
        packageName: "pkg", packageVersion: "1.2.3",
        routes: [
          { role: "compiler", status: "qualified", entryKind: "source", path: target,
            contentSha256: sha256Hex(files[target]), selectedDomainRelation: "selected" },
          { role: "value", status: "qualified", entryKind: "value", path: runtime,
            contentSha256: sha256Hex(files[runtime]), selectedDomainRelation: "selected" },
        ],
        routeCompleteness: "complete", selectedTargetUpperBound: [runtime, target], reasonCodes: [],
        premiseRefs: [f.premise("candidate", runtime), f.premise("candidate", target), f.premise("config", config),
          f.premise("package-metadata", "package.json"), f.premise("package-metadata", "src/package.json"), f.premise("path", origin)],
      };
      validated(f.validate(wire, ordinaryImport(fact)));
      expect(() => f.validate({ ...wire, packageScope: "src/package.json" }, ordinaryImport(fact))).toThrow(KitSourceEvidenceAcquisitionError);
      expect(() => f.validate({ ...wire, selectedTargetUpperBound: [target] }, ordinaryImport(fact))).toThrow(/selected-domain bound/);
    });

  it("rejects omitted precedence, forged runtime, route kind and declaration role identities", () => {
    const f = packageCase("installed");
    for (const wire of [
      { ...f.wire, nodeVersion: "v1.2.3" },
      { ...f.wire, premiseRefs: f.wire.premiseRefs.filter(ref => ref.path !== "src/node_modules/pkg") },
      { ...f.wire, premiseRefs: f.wire.premiseRefs.filter(ref => ref.path !== "src/package.json") },
      { ...f.wire, routes: [{ ...f.wire.routes[0], entryKind: "source" }, f.wire.routes[1]] },
      { ...f.wire, routes: [{ ...f.wire.routes[0], role: "value" }, f.wire.routes[1]] },
    ]) expect(() => f.validate(wire, f.ordinary)).toThrow(KitSourceEvidenceAcquisitionError);
  });

  it("does not qualify a canonical premise that is inaccessible through an aliased directory", () => {
    const text = "import data from './linked/data.json';";
    const fact = importFact(origin, "./linked/data.json", text);
    const file = "src/linked/data.json";
    const f = fixture({ member: "resourceReferenceProof", factId: fact.id },
      { [origin]: text, "physical/other.json": "{}" }, [origin], { [origin]: [fact] });
    const wire = { ...f.shared, profile: "js-ts-resource-reference-v1", importFactId: fact.id,
      originSpan: fact.span, sourceSpecifier: fact.sourceSpecifier, resolutionPlatform: platform,
      resolutionMode: "legacy", routeKind: "relative", resourceKind: "json",
      candidateObservations: [{ path: file, state: "absent", contentSha256: null, sizeBytes: null }],
      physicalState: "absent", routeComplete: true, target: null, selectedExecutableTargetUpperBound: [],
      loaderSemantics: "not-established", reasonCodes: [],
      premiseRefs: [f.premise("candidate", file), f.premise("config", config), f.premise("path", origin)] };
    const proof = validated(f.validate(wire, ordinaryImport(fact)));
    fs.symlinkSync(path.join(f.root, "physical"), path.join(f.root, "src/linked"), process.platform === "win32" ? "junction" : "dir");
    expect(revalidateFacts03Proof(proof, f.context)).toMatchObject({ status: "UNAVAILABLE", reason: "stale-evidence" });
  });

  it.each(["snapshotId", "selectionFingerprint", "selectedDomainDigest", "originFile", "originContentSha256",
    "importFactId", "profile", "schemaVersion", "pathIdentityProfile"] as const)("rejects forged proof identity %s", field => {
    const f = packageCase("local");
    expect(() => f.validate({ ...f.wire, [field]: "forged" }, f.ordinary)).toThrow(KitSourceEvidenceAcquisitionError);
  });

  it("rejects unbound requests, out-of-range spans, malformed deliveries and oversized or escaping premises", () => {
    const f = packageCase("local");
    const good = f.delivered(f.wire, f.ordinary);
    if (good.status !== "DELIVERED") throw new Error("expected delivered fixture");
    expectFailure(() => validateFacts03Acquisition({ ...good, request: { ...good.request, selectionFingerprint: "e".repeat(64) } },
      f.context), "snapshot-mismatch");
    expectFailure(() => validateFacts03Acquisition({ ...good, request: { ...good.request, producer: { ...good.request.producer,
      cliSha256: "e".repeat(64) } as typeof FACTS03_PUBLISHED_KIT } }, f.context), "package-identity");
    for (const value of [null, { from: "batch" }, { ...f.wire, unexpected: true },
      { ...f.wire, originSpan: { ...f.wire.originSpan, endColumn: 999 } },
      { ...f.wire, premiseRefs: Array(1025).fill(f.premise("path", origin)) },
      { ...f.wire, premiseRefs: [f.premise("config", "../outside.json")] }]) {
      expect(() => f.validate(value, f.ordinary)).toThrow(KitSourceEvidenceAcquisitionError);
    }
    for (const reason of ["unsupported-response", "missing-standalone-member"] as const) {
      const omitted = { status: "UNAVAILABLE" as const, reason, request: f.request, ordinary: f.ordinary };
      const result = validateFacts03Acquisition(omitted, f.context);
      expect(result).toEqual(omitted);
      expect(normalizeFacts03Evidence(f.context.selection, result)).toEqual({
        status: "UNAVAILABLE", reason, request: f.request, selection: f.context.selection,
      });
    }
    const unsupported = { status: "UNAVAILABLE" as const, reason: "unsupported-producer" as const, selection: f.context.selection };
    expect(validateFacts03Acquisition(unsupported, { ...f.context, admittedProducer: undefined })).toEqual(unsupported);
    const insufficient = validateFacts03Acquisition(good, { ...f.context, readCurrentSource() {
      throw new KitSourceEvidenceAcquisitionError("capability-insufficient", "Origin exceeds the bounded read policy.");
    } });
    expect(normalizeFacts03Evidence(f.context.selection, insufficient)).toMatchObject({
      status: "UNAVAILABLE", reason: "capability-insufficient", selection: f.context.selection,
      request: f.request, detail: expect.stringContaining("bounded read policy"),
    });
  });

  it.each([origin, config, "node_modules/pkg/package.json", "node_modules/pkg/dist/index.js"])(
    "uses the same live checks during validation and revalidation when %s changes", file => {
      const f = packageCase("installed");
      const good = validated(f.validate(f.wire, f.ordinary));
      if (file.endsWith("package.json")) {
        expect(() => f.validate({ ...f.wire, packageVersion: "1.2.4" }, f.ordinary)).toThrow(/authenticated manifest/);
      }
      f.write(file, "replacement bytes");
      expect(f.validate(f.wire, f.ordinary)).toMatchObject({ status: "UNAVAILABLE", reason: "stale-evidence" });
      expect(revalidateFacts03Proof(good, f.context)).toMatchObject({ status: "UNAVAILABLE", reason: "stale-evidence" });
    });

  it.each([["json", true], ["css", true], ["json", false]] as const)(
    "separates %s physical presence (%s), executable exclusion and loader semantics", (kind, present) => {
      const resource = "src/style." + kind;
      const specifier = "./style." + kind;
      const text = "import data from '" + specifier + "';";
      const fact = importFact(origin, specifier, text);
      const contents = { [origin]: text, ...(present && { [resource]: "data" }) };
      const f = fixture({ member: "resourceReferenceProof", factId: fact.id }, contents, [origin], { [origin]: [fact] });
      const candidate = f.premise("candidate", resource);
      const physical = { path: resource, state: candidate.state, contentSha256: candidate.contentSha256, sizeBytes: present ? 4 : null };
      const wire = {
        ...f.shared, profile: "js-ts-resource-reference-v1", importFactId: fact.id, originSpan: fact.span, sourceSpecifier: specifier,
        resolutionPlatform: platform, resolutionMode: "legacy", routeKind: "relative", resourceKind: kind,
        candidateObservations: [physical], physicalState: present ? "present" : "absent", routeComplete: true,
        target: present ? { path: resource, contentSha256: candidate.contentSha256, sizeBytes: 4, selectedInventoryRelation: "outside-selection" } : null,
        selectedExecutableTargetUpperBound: [], loaderSemantics: "not-established", reasonCodes: [],
        premiseRefs: [candidate, f.premise("config", config), f.premise("path", origin)],
      };
      const proof = validated(f.validate(wire, ordinaryImport(fact)));
      expect(proof.value.proof).toMatchObject({ physicalState: wire.physicalState, selectedExecutableTargetUpperBound: [], loaderSemantics: "not-established" });
      const consumer = normalizeFacts03Evidence(f.context.selection, proof);
      expect(consumer).toMatchObject({ status: "AVAILABLE", value: {
        member: "resourceReferenceProof", executableDomainRelation: "EXCLUDED", executableTargetBound: { kind: "FINITE", paths: [] },
        physicalEvidence: present ? { kind: "PRESENT", target: { path: resource, selectedInventoryRelation: "outside-selection" } }
          : { kind: "ABSENT", path: resource },
        proof: { loaderSemantics: "not-established" },
      } });
      const partial = { ...wire, candidateObservations: [{ path: resource, state: "unknown", contentSha256: null, sizeBytes: null }],
        physicalState: "indeterminate", routeComplete: false, target: null, selectedExecutableTargetUpperBound: null,
        reasonCodes: ["RESOURCE_PROBE_FAILED"], premiseRefs: wire.premiseRefs.slice(1) };
      validated(f.validate(partial, ordinaryImport(fact)));
      expect(() => f.validate({ ...partial, selectedExecutableTargetUpperBound: [] }, ordinaryImport(fact))).toThrow(/exclusion/);
      expect(() => f.validate({ ...wire, loaderSemantics: "runtime-qualified" }, ordinaryImport(fact))).toThrow(/loader/);
      expect(() => f.validate({ ...wire, candidateObservations: [{ ...physical, path: "src/another." + kind }] }, ordinaryImport(fact)))
        .toThrow(/candidate/);
      f.write(resource, "changed");
      expect(revalidateFacts03Proof(proof, f.context)).toMatchObject({ status: "UNAVAILABLE", reason: "stale-evidence" });
    });


  it("requires the absence of earlier configured resource candidates before a terminal CSS file", () => {
    const specifier = "@styles/css";
    const text = "import styles from '" + specifier + "';";
    const fact = importFact(origin, specifier, text);
    const first = "src/first.css";
    const second = "src/second.css";
    const f = fixture({ member: "resourceReferenceProof", factId: fact.id },
      { [origin]: text, [second]: "body{}", [config]: '{"compilerOptions":{"paths":{"@styles/css":["./src/first.css","./src/second.css"]}}}' },
      [origin], { [origin]: [fact] });
    const hash = sha256Hex("body{}");
    const candidates = [
      { path: first, state: "absent", contentSha256: null, sizeBytes: null },
      { path: second, state: "file", contentSha256: hash, sizeBytes: 6 },
    ];
    const wire = { ...f.shared, profile: "js-ts-resource-reference-v1", importFactId: fact.id,
      originSpan: fact.span, sourceSpecifier: specifier, resolutionPlatform: platform,
      resolutionMode: "legacy", routeKind: "configured", resourceKind: "css", candidateObservations: candidates,
      physicalState: "present", routeComplete: true,
      target: { path: second, contentSha256: hash, sizeBytes: 6, selectedInventoryRelation: "outside-selection" },
      selectedExecutableTargetUpperBound: [], loaderSemantics: "not-established", reasonCodes: [],
      premiseRefs: [f.premise("candidate", first), f.premise("candidate", second), f.premise("config", config), f.premise("path", origin)] };
    const proof = validated(f.validate(wire, ordinaryImport(fact)));
    expect(() => f.validate({ ...wire, candidateObservations: [...candidates].reverse() }, ordinaryImport(fact))).toThrow(/candidate/);
    f.write(first, "body{color:red}");
    expect(revalidateFacts03Proof(proof, f.context)).toMatchObject({ status: "UNAVAILABLE", reason: "stale-evidence" });
  });

  function destinationCase() {
    const expression = "import(flag ? './peer.ts' : './other.ts')";
    const absent = "src/other.ts";
    const occurrence = span(origin, 1, 0, expression.length);
    const operand = span(origin, 1, 7, expression.length - 1);
    const fact: KitFact = { kind: "dynamic-import-expression", extractionMethod: "typescript-ast",
      id: "audit-fact:src%2Fmain.ts#dynamic-import-expression#1#0#0", span: occurrence,
      dynamicImport: { operandForm: "computed", operandSpan: operand } };
    const contents = { [origin]: expression, [target]: "export {};" };
    const f = fixture({ member: "destinationDomainProof", factId: fact.id }, contents, [origin, target], { [origin]: [fact] });
    const digest = sha256Hex(contents[target]);
    const route = (index: number, file: string, present: boolean) => ({
      alternativeIndex: index, value: "./" + path.basename(file), valueKind: "module-specifier", premiseIndexes: [0],
      destinationKind: "selected-source", qualification: "complete",
      selectedSourceWitnesses: present ? [{ path: file, contentSha256: digest }] : [],
      physicalEntries: [{ path: file, state: present ? "file" : "absent", contentSha256: present ? digest : null,
        sizeBytes: present ? Buffer.byteLength(contents[target]) : null, entryKind: "source",
        selectedInventoryRelation: present ? "selected" : "outside-selection" }],
      selectedTargetUpperBound: present ? [file] : [],
      resolutionPremiseRefs: [f.premise("candidate", file), f.premise("config", config), f.premise("path", origin)],
      routeEvidence: null, reasonCodes: [],
    });
    const positive = route(0, target, true);
    const missing = route(1, absent, false);
    const unknown = { ...missing, destinationKind: "unknown", qualification: "unsupported",
      physicalEntries: [], selectedTargetUpperBound: null, resolutionPremiseRefs: [],
      reasonCodes: ["UNQUALIFIED_DESTINATION"] };
    const wire = { ...f.shared, profile: "js-ts-finite-destination-domain-v1", importExpressionFactId: fact.id,
      originSpan: occurrence, operandSpan: operand, resolutionPlatform: platform, evaluationProfile: "bounded-string",
      operandCompleteness: "complete",
      operandPremiseRefs: [{ type: "source-span", filePath: origin, contentSha256: f.shared.originContentSha256,
        span: operand, role: "operand" }],
      alternatives: [positive, missing], selectedTargetUpperBound: [target], reasonCodes: [] };
    const ordinary = { ...f.shared, schemaVersion: "1.0.0", mode: "audit-import-domain", importExpressionFactId: fact.id,
      resolverProfile: "js-ts-dynamic-import-v1", resolutionPlatform: platform, outcome: "indeterminate", operandAlternatives: [],
      domainComplete: false, premiseRefs: [], qualifiedPositiveWitnesses: [], disjointProof: null, reasonCode: "UNSUPPORTED_EXPRESSION" };
    return { ...f, wire, ordinary, positive, missing, unknown };
  }

  it("checks finite alternatives, index identity and aggregate equality while retaining independent positives", () => {
    const f = destinationCase();
    expect(validated(f.validate(f.wire, f.ordinary)).value.proof).toMatchObject({ selectedTargetUpperBound: [target] });
    const mixed = { ...f.wire, alternatives: [f.positive, f.unknown], selectedTargetUpperBound: null,
      reasonCodes: ["UNQUALIFIED_DESTINATION"] };
    const partial = validated(f.validate(mixed, f.ordinary));
    expect(normalizeFacts03Evidence(f.context.selection, partial)).toMatchObject({ status: "AVAILABLE", value: {
      member: "destinationDomainProof", selectedTargetBound: { kind: "OPEN" }, alternatives: [
        { observation: { alternativeIndex: 0, selectedSourceWitnesses: [{ path: target }] },
          selectedTargetBound: { kind: "FINITE", paths: [target] } },
        { observation: { alternativeIndex: 1, selectedSourceWitnesses: [] }, selectedTargetBound: { kind: "OPEN" } },
      ],
    } });
    expect(partial.value.proof).toMatchObject({ selectedTargetUpperBound: null, alternatives: [
      { selectedSourceWitnesses: [{ path: target }], qualification: "complete" },
      { selectedSourceWitnesses: [], qualification: "unsupported" },
    ] });
    for (const invalid of [{ ...mixed, selectedTargetUpperBound: [] }, { ...f.wire, selectedTargetUpperBound: [] },
      { ...f.wire, alternatives: [{ ...f.positive, premiseIndexes: [1] }, f.missing] },
      { ...f.wire, alternatives: [f.positive, { ...f.missing, alternativeIndex: 0 }] },
      { ...f.wire, alternatives: [{ ...f.positive, selectedSourceWitnesses: [] }, f.missing] },
      { ...f.wire, operandSpan: { ...f.wire.operandSpan, startColumn: 8 } },
    ]) expect(() => f.validate(invalid, f.ordinary)).toThrow(KitSourceEvidenceAcquisitionError);
    const changed = { ...f.context, evidence: { ...f.context.evidence, snapshotId: "f".repeat(64) } };
    expect(revalidateFacts03Proof(partial, changed)).toMatchObject({ status: "UNAVAILABLE", reason: "stale-evidence" });
  });

  it("reuses the resource validator for a bounded nested absence and rejects a nested contradiction", () => {
    const f = destinationCase();
    const missing = "src/missing.json";
    const physical = { path: missing, state: "absent", contentSha256: null, sizeBytes: null };
    const route = { kind: "resource", resolutionMode: "legacy", routeKind: "relative", resourceKind: "json",
      candidateObservations: [physical], routeComplete: true, physicalState: "absent", target: null,
      selectedExecutableTargetUpperBound: [], loaderSemantics: "not-established", reasonCodes: [] };
    const wire = { ...f.wire, selectedTargetUpperBound: [], alternatives: [{
      ...f.missing, value: "./missing.json", alternativeIndex: 0, destinationKind: "resource", routeEvidence: route,
      resolutionPremiseRefs: [f.premise("candidate", missing), ...f.missing.resolutionPremiseRefs.slice(1)],
      physicalEntries: [{ ...physical, entryKind: "json", selectedInventoryRelation: "outside-selection" }],
    }] };
    validated(f.validate(wire, f.ordinary));
    for (const changed of [{ ...route, originFile: target }, { ...route, physicalState: "present" },
      { ...route, selectedExecutableTargetUpperBound: [target] }]) {
      const contradictory = { ...wire, alternatives: [{ ...wire.alternatives[0], routeEvidence: changed }] };
      expect(() => f.validate(contradictory, f.ordinary)).toThrow(KitSourceEvidenceAcquisitionError);
    }
  });

  it("binds a canonical file URL to its precise physical candidate", () => {
    const f = destinationCase();
    const fileUrl = pathToFileURL(path.join(f.root, target)).href;
    const alternative = { ...f.positive, value: fileUrl, valueKind: "file-url" };
    const wire = { ...f.wire, alternatives: [alternative] };
    validated(f.validate(wire, f.ordinary));
    const forged = { ...alternative, value: fileUrl.replace("/peer.ts", "%2Fpeer.ts") };
    expect(() => f.validate({ ...wire, alternatives: [forged] }, f.ordinary)).toThrow(KitSourceEvidenceAcquisitionError);
  });

  it("keeps modeled paths open even with a physical entry and a selected file", () => {
    const f = destinationCase();
    const absolute = path.join(f.root, target);
    const wire = { ...f.wire, evaluationProfile: "bounded-static-path", operandCompleteness: "modeled",
      operandPremiseRefs: [...f.wire.operandPremiseRefs, { ...f.wire.operandPremiseRefs[0], role: "operation" }],
      alternatives: [{ ...f.positive, value: absolute, valueKind: "physical-path", destinationKind: "unknown",
        premiseIndexes: [0, 1], qualification: "partial", selectedSourceWitnesses: [], selectedTargetUpperBound: null,
        resolutionPremiseRefs: f.positive.resolutionPremiseRefs.slice(0, 1), reasonCodes: ["STATIC_MODEL_ONLY"] }],
      selectedTargetUpperBound: null, reasonCodes: ["STATIC_MODEL_ONLY"] };
    expect(validated(f.validate(wire, f.ordinary)).value.proof).toMatchObject({ selectedTargetUpperBound: null });
    expect(() => f.validate({ ...wire, selectedTargetUpperBound: [target] }, f.ordinary)).toThrow(/aggregate/);
  });

  it("preserves independent declaration dimensions, ambient regions and exported interface/type witnesses", () => {
    const lines = ["export interface Shape {}", "export type Name = string;", "export declare interface Ambient {}", "const enum E { A }", "export function work() {}"];
    const declaration = (name: string, declarationKind: string, index: number): KitFact => ({
      kind: "declaration", id: "audit-fact:src%2Fmain.ts#declaration#" + (index + 1) + "#0#0",
      name, symbolId: "symbol:" + origin + "#" + name, extractionMethod: "typescript-ast", declarationKind,
      exported: true, exportOrigin: "declared-export", span: span(origin, index + 1, 0, lines[index]!.length),
    });
    const witnesses = [declaration("Shape", "interface", 0), declaration("Name", "type", 1), declaration("work", "function", 4)];
    const ambient = declaration("Ambient", "interface", 2);
    const executableWitnesses = [witnesses[2]!.id];
    const f = fixture({ member: "declarationCompletenessProof", path: origin }, { [origin]: lines.join("\n") },
      [origin], { [origin]: [...witnesses.slice(0, 2), ambient, witnesses[2]!] }, platform,
      { status: "partial", capabilities: { ...capabilities({ declarations: "partial" }), "dynamic-import-expressions": "partial" } });
    const reason = "UNESTABLISHED_CONST_ENUM_RUNTIME";
    const wire = { ...f.shared, profile: "js-ts-top-level-declaration-completeness-v1", scope: "named-top-level",
      executableDeclarations: { coverage: "partial", witnessFactIds: executableWitnesses, reasonCodes: [reason] },
      exportedNamedDeclarations: { coverage: "complete", witnessFactIds: witnesses.map(fact => fact.id), reasonCodes: [] },
      regionObservations: [
        { span: witnesses[0]!.span, classification: "type-only", reasonCode: null },
        { span: span(origin, 3, 0, lines[2]!.length), classification: "ambient", reasonCode: null },
        { span: span(origin, 4, 0, lines[3]!.length), classification: "unsupported", reasonCode: reason },
      ], reasonCodes: [reason] };
    expect(validated(f.validate(wire)).value.proof).toMatchObject({
      scope: "named-top-level", executableDeclarations: { coverage: "partial" },
      exportedNamedDeclarations: { coverage: "complete", witnessFactIds: witnesses.map(fact => fact.id) },
    });
    const complete = { ...wire, executableDeclarations: { coverage: "complete", witnessFactIds: executableWitnesses, reasonCodes: [] },
      regionObservations: wire.regionObservations.slice(0, 2), reasonCodes: [] };
    validated(f.validate(complete));
    for (const malformed of [
      { ...wire, scope: "entire-file" },
      { ...wire, exportedNamedDeclarations: { ...wire.exportedNamedDeclarations, witnessFactIds: ["audit-fact:src%2Fmain.ts#declaration#3#0#0"] } },
      { ...wire, regionObservations: [{ ...wire.regionObservations[0], classification: "ambient" }] },
      { ...wire, regionObservations: [{ ...wire.regionObservations[0], span: span(origin, 1, 0, 80) }] },
    ]) expect(() => f.validate(malformed)).toThrow(KitSourceEvidenceAcquisitionError);
    const consumer = normalizeFacts03Evidence(f.context.selection, f.validate(wire));
    if (consumer.status !== "AVAILABLE" || !isFacts03DeclarationEvidence(consumer)) throw new Error("Expected P04");
    const snapshot = adaptKitEvidenceToSourceFacts({ evidence: f.context.evidence,
      inventory: scanProjectInventory(f.root), targetRoot: f.root, requiredCapabilities: [] });
    const file = snapshot.files.find(entry => entry.relativePath === origin)!;
    const [shape, name, residual, work] = file.declarations;
    expect(qualifyFacts03ScopedDeclarations(file, consumer, file.declarations)).toEqual({
      exportedNamedCoverage: "complete", scopedWitnesses: [shape, name, work],
      authenticatedResidual: [residual], unqualifiedResidual: [], residualDomain: "OPEN",
    });
    expect(qualifyFacts03ScopedDeclarations(file, consumer, [shape!, name!, work!])).toMatchObject({
      authenticatedResidual: [], residualDomain: "OPEN",
    });
    expect(qualifyFacts03ScopedDeclarations(file, consumer, [{ ...residual! }])).toMatchObject({
      authenticatedResidual: [], unqualifiedResidual: [{ name: "Ambient" }], residualDomain: "OPEN",
    });
    expect(() => qualifyFacts03ScopedDeclarations({ ...file }, consumer, file.declarations)).toThrow(/authenticated declaration file/);
    expect(file.parseStatus).toBe("file-level-only");
    expect(snapshot.filesByParseStatus).toMatchObject({ parsed: 0, "file-level-only": 1 });
  });

  function chainCase(hops: 0 | 1 | 2) {
    const base = hops === 0 ? origin : "src/base.ts";
    const middle = "src/relay.ts";
    const rootLine = "import { test as runner } from '@playwright/test';";
    const extension = "export const wrapped = runner.extend({});";
    const reExport = "export { wrapped as relay } from './base.ts';";
    const from = hops === 1 ? base : middle;
    const fromName = hops === 1 ? "wrapped" : "relay";
    const specifier = "./" + path.basename(from);
    const consumer = hops ? "import { " + fromName + " as run } from '" + specifier + "';" : rootLine;
    const call = (hops ? "run" : "runner") + ".skip('hold', () => {});";
    const contents = { [base]: rootLine + "\n" + extension, [origin]: consumer + "\n" + call,
      ...(hops === 2 && { [middle]: reExport }) };
    const rootFact = importFact(base, "@playwright/test", rootLine);
    const consumerFact = hops ? importFact(origin, specifier, consumer, [fromName]) : rootFact;
    const localExport: KitFact = { id: "audit-fact:src%2Fbase.ts#export#2#0#0", kind: "export",
      name: "wrapped", exported: true, exportOrigin: "declared-export", extractionMethod: "typescript-ast",
      span: span(base, 2, 0, extension.length) };
    const relayExport: KitFact = { id: "audit-fact:src%2Frelay.ts#export#1#0#0", kind: "export", name: "relay",
      exported: true, exportOrigin: "re-export", extractionMethod: "typescript-ast", sourceSpecifier: "./base.ts",
      span: span(middle, 1, 0, reExport.length) };
    const files = Object.keys(contents).sort();
    const f = fixture({ member: "testModifierChainProof", path: origin }, contents, files, {
      [base]: [rootFact, localExport], [origin]: [consumerFact], ...(hops === 2 && { [middle]: [relayExport] }),
    });
    const bind = (file: string, name: string, bindingKind: string, line: number, column: number) =>
      ({ path: file, name, bindingKind, span: span(file, line, column, column + name.length) });
    const root = bind(base, "runner", "local", 1, rootLine.indexOf("runner"));
    const extended = bind(base, "wrapped", "local", 2, extension.indexOf("wrapped"));
    const exported = { ...extended, bindingKind: "exported" };
    const relay = bind(middle, "relay", "exported", 1, reExport.indexOf("relay"));
    const final = hops ? bind(origin, "run", "local", 1, consumer.indexOf("run")) : root;
    const originOffset = extension.indexOf("runner");
    const reference = (fact: KitFact, file: string) => ({ ...ordinaryImport(fact, "present", [file]), sourceReferenceProof: {
      schemaVersion: "1.0.0", profile: "js-ts-selected-source-reference-v1", pathIdentityProfile: "selected-source-path-v1",
      snapshotId: SNAPSHOT, selectionFingerprint: key, selectedDomainDigest: f.shared.selectedDomainDigest,
      originFile: fact.span.path, originContentSha256: f.premise("path", fact.span.path).contentSha256, importFactId: fact.id,
      sourceSpecifier: fact.sourceSpecifier, resolutionPlatform: platform, candidateEnumerationComplete: true, candidateDomain: [file],
      qualifiedReference: { targetPath: file, targetContentSha256: f.premise("path", file).contentSha256,
        referenceKind: "selected-source-reference" },
      premiseRefs: [f.premise("candidate", file)], reasonCode: null,
    } });
    const transitions = hops ? [
      { kind: "extend", fromBinding: root, toBinding: extended,
        receiverSpan: span(base, 2, originOffset, originOffset + 6), initializerSpan: span(base, 2, originOffset, extension.length - 1) },
      { kind: "local-export", fromBinding: extended, toBinding: exported, exportSpan: localExport.span, exportFactId: localExport.id },
      ...(hops === 2 ? [{ kind: "re-export", fromBinding: exported, toBinding: relay, exportSpan: relayExport.span,
        exportFactId: relayExport.id, importTargetProof: reference(relayExport, base) }] : []),
      { kind: "import", fromBinding: hops === 2 ? relay : exported, toBinding: final, importSpan: consumerFact.span,
        importFactId: consumerFact.id, importTargetProof: reference(consumerFact, from) },
    ] : [];
    const chain = { chainIndex: 0, root: { binding: root, sourceSpecifier: "@playwright/test",
      importedName: "test", importFactId: rootFact.id }, transitions, consumerBinding: final };
    const observation = { chainIndex: 0, modifier: "skip", calleeSpan: span(origin, 2, 0, call.indexOf("(")),
      callSpan: span(origin, 2, 0, call.length - 1) };
    const wire = { ...f.shared, profile: "js-ts-playwright-binding-chain-modifiers-v1", coverage: "partial",
      participatingFiles: f.context.evidence.inventory.map(({ path, contentSha256, sizeBytes }) => ({ path, contentSha256, sizeBytes })),
      chains: [chain], observations: [observation], reasonCodes: ["UNQUALIFIED_RUNNER_BINDING"] };
    return { ...f, wire, chain, observation, middle };
  }

  it.each([0, 1, 2] as const)("preserves a modifier with %s wrapper hops and validates each binding and fact", hops => {
    const f = chainCase(hops);
    const proof = validated(f.validate(f.wire));
    expect(proof.value.proof).toMatchObject({ coverage: "partial", observations: [{ modifier: "skip", chainIndex: 0 }] });
    expect(normalizeFacts03Evidence(f.context.selection, proof)).toMatchObject({ status: "AVAILABLE", value: {
      member: "testModifierChainProof", observations: [{ observation: f.observation,
        chain: { chainIndex: 0, consumerBinding: f.chain.consumerBinding } }],
      proof: { coverage: "partial" },
    } });
    for (const changed of [
      { ...f.wire, observations: [{ ...f.observation, chainIndex: 1 }] },
      { ...f.wire, observations: [{ ...f.observation, modifier: "only" }] },
      { ...f.wire, chains: [{ ...f.chain, consumerBinding: { ...f.chain.consumerBinding, name: "other" } }] },
      ...(hops ? [
        { ...f.wire, chains: [{ ...f.chain, transitions: f.chain.transitions.slice(1) }] },
        { ...f.wire, chains: [{ ...f.chain, transitions: [{ ...f.chain.transitions[0], toBinding: f.chain.root.binding }] }] },
      ] : []),
    ]) expect(() => f.validate(changed)).toThrow(KitSourceEvidenceAcquisitionError);
    if (hops === 2) {
      f.write(f.middle, "export {};");
      expect(revalidateFacts03Proof(proof, f.context)).toMatchObject({ status: "UNAVAILABLE", reason: "stale-evidence" });
    }
  });

  it.each(["utf8", "utf8-bom"] as const)("checks %s PowerShell source, empty closure, and open literal or modeled observations", encoding => {
    const destination = "src/target.ps1";
    const operand = "C:\\fixtures\\src\\target.ps1";
    const command = "& '" + operand + "'";
    const commandBytes = (encoding === "utf8-bom" ? "\uFEFF" : "") + command;
    const f = fixture({ member: "powerShellReferenceOriginProof", path: script },
      { [script]: commandBytes, [destination]: "# no commands" }, [script, destination], {}, "win32");
    f.context.evidence.source.projectRoot = "C:\\fixtures";
    const parser = { engine: "System.Management.Automation.Language.Parser", version: "5.1.22621.1", edition: "Desktop",
      assemblyIdentity: "System.Management.Automation, Version=3.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35",
      executableSha256: "a".repeat(64) };
    const base = { ...f.shared, profile: "powershell-static-reference-origin-v1",
      originSizeBytes: Buffer.byteLength(commandBytes), encoding, parser, resolutionPlatform: "win32",
      observationCoverage: "complete", observations: [], selectedTargetUpperBound: [], premiseRefs: [], reasonCodes: [] };
    const empty = fixture({ member: "powerShellReferenceOriginProof", path: script },
      { [script]: "# no commands" }, [script], {}, "win32");
    validated(empty.validate({ ...base, ...empty.shared, encoding: "utf8", originSizeBytes: 13 }));
    const observation = { observationIndex: 0, commandSpan: span(script, 1, 0, command.length),
      operandSpan: span(script, 1, 2, command.length), mechanism: "call-operator", operand, evaluationProfile: "literal",
      qualification: "complete", physicalState: "present",
      target: { path: destination, contentSha256: sha256Hex("# no commands"), sizeBytes: 13, selectedInventoryRelation: "selected" },
      selectedTargetUpperBound: [destination], reasonCodes: [] };
    const wire = { ...base, observations: [observation], selectedTargetUpperBound: null,
      premiseRefs: [f.premise("candidate", destination)], reasonCodes: ["INCOMPLETE_REFERENCE_DOMAIN"] };
    expect(normalizeFacts03Evidence(f.context.selection, f.validate(wire))).toMatchObject({ status: "AVAILABLE", value: {
      selectedTargetBound: { kind: "OPEN" }, proof: { observationCoverage: "complete" },
      observations: [{ observation: { observationIndex: 0 }, selectedSourceWitness: { path: destination },
        selectedTargetBound: { kind: "FINITE", paths: [destination] } }],
    } });
    expect(validated(f.validate(wire)).value.proof).toMatchObject({ selectedTargetUpperBound: null,
      observations: [{ selectedTargetUpperBound: [destination], qualification: "complete" }] });
    const modeledCase = fixture({ member: "powerShellReferenceOriginProof", path: script },
      { [script]: "& $local:target", [destination]: "# no commands" }, [script, destination], {}, "win32");
    modeledCase.context.evidence.source.projectRoot = "C:\\fixtures";
    validated(modeledCase.validate({ ...wire, ...modeledCase.shared, encoding: "utf8", originSizeBytes: 15,
      reasonCodes: ["INCOMPLETE_REFERENCE_DOMAIN", "UNQUALIFIED_PATH_BINDING"],
      observations: [{ ...observation, commandSpan: span(script, 1, 0, 15), operandSpan: span(script, 1, 2, 15),
        evaluationProfile: "modeled-static-path", qualification: "partial", selectedTargetUpperBound: null,
        reasonCodes: ["UNQUALIFIED_PATH_BINDING"] }] }));
    for (const changed of [{ ...wire, selectedTargetUpperBound: [] },
      { ...wire, parser: { ...parser, edition: "Core" } }, { ...wire, parser: { ...parser, executableSha256: "arbitrary" } },
      { ...wire, observations: [{ ...observation, operandSpan: span(script, 1, 2, 400) }] },
      { ...wire, observations: [{ ...observation, selectedTargetUpperBound: [] }] },
    ]) expect(() => f.validate(changed)).toThrow(KitSourceEvidenceAcquisitionError);
    const posix = fixture({ member: "powerShellReferenceOriginProof", path: script },
      { [script]: "# no commands" }, [script], {}, "posix");
    const unsupported = posix.validate({ ...base, ...posix.shared, encoding: "utf8", originSizeBytes: 13, parser: null,
      resolutionPlatform: "posix", observationCoverage: "unsupported", selectedTargetUpperBound: null,
      reasonCodes: ["INCOMPLETE_REFERENCE_DOMAIN", "PARSER_UNAVAILABLE"] });
    expect(normalizeFacts03Evidence(posix.context.selection, unsupported)).toMatchObject({
      status: "AVAILABLE", value: { selectedTargetBound: { kind: "OPEN" }, observations: [],
        proof: { observationCoverage: "unsupported", parser: null, reasonCodes: expect.arrayContaining(["PARSER_UNAVAILABLE"]) } },
    });
  });
});
