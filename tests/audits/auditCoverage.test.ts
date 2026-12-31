import { describe, expect, it } from "vitest";
import { coverageAcquisitionReason, reconcileAuditCoverage, type CoverageAttribution } from "../../src/audits/core/auditCoverage.js";
import type { AuditPredicateCoverage } from "../../src/audits/core/auditRegistry.js";

const context = {
  packageName: "@fixture/producer", packageVersion: "1.2.3", artifactSchemaVersion: "1.2.0",
  extractorRevision: "fixture-extractor", snapshotId: "audit-snapshot-fixture", selectionFingerprint: "selection-fixture",
};
const exact: CoverageAttribution = {
  predicateId: "reference", precision: "EXACT_SUBJECT", factId: "authenticated-import-fact",
  span: { startLine: 7, startColumn: 2, endLine: 7, endColumn: 15 },
  evidenceProfiles: ["ordinary-import-target", "P01"], reasonClass: "OPEN_REFERENCE_DOMAIN", boundState: "OPEN",
  candidateImpact: "known", affectedCandidatePaths: ["src/b.ts", "src/a.ts", "src/b.ts"],
};
const reference: AuditPredicateCoverage = {
  detectorId: "dead-code-candidate", predicate: "unreferenced-source-file",
  source: { kind: "file", identity: "src/origin.ts" }, capability: "imports",
  actualStatus: "unresolved", status: "UNAVAILABLE", mandatory: true,
  diagnostic: "ORIGINAL_CODE", reason: "Origin remains open", attribution: exact,
};

const reconcile = (records?: AuditPredicateCoverage[], nativeIncomplete?: boolean) =>
  reconcileAuditCoverage({ records, context, nativeIncomplete, actualFindingCount: 2, detectorIds: ["test-rot", "dead-code-candidate"] });

describe("canonical predicate coverage", () => {
  it("uses deterministic IDs, strips the known workspace from identity and accounts for repeated native records", () => {
    const one = reconcileAuditCoverage({ records: [{ ...reference, reason: "C:/first/src/origin.ts" }],
      context, workspace: "C:/first", actualFindingCount: 1 });
    const two = reconcileAuditCoverage({ records: [{ ...reference, reason: "D:/second/src/origin.ts",
      attribution: { ...exact, affectedCandidatePaths: ["src/a.ts", "src/b.ts"], evidenceProfiles: ["P01", "ordinary-import-target"] } }],
      context, workspace: "D:/second", actualFindingCount: 3 });
    expect(one.records).toEqual(two.records);
    expect(one.records[0]?.coverageRecordId).toMatch(/^coverage-record-v1:[a-f0-9]{64}$/);
    const repeated = reconcile([reference, { ...reference }]);
    expect(repeated.records).toHaveLength(1);
    expect(repeated.records[0]?.nativeRecordCount).toBe(2);
    expect(repeated.metrics.nativeCoverageRecordCount.count).toBe(2);
  });

  it("keeps obligation identity across wording, proof families, outcomes and downstream candidates", () => {
    const qualified: AuditPredicateCoverage = { ...reference, diagnostic: "altered", reason: "acquired from fresh proof",
      status: "QUALIFIED", attribution: { ...exact, evidenceProfiles: ["P03"], candidateImpact: "known", affectedCandidatePaths: [],
        reasonClass: "QUALIFIED_EXCLUSION", boundState: "FINITE" } };
    const unrelated: AuditPredicateCoverage = { ...qualified, attribution: { ...exact, predicateId: "other-premise" } };
    const result = reconcile([reference, qualified, unrelated], true);
    expect(result).toEqual(reconcile([unrelated, qualified, reference], true));
    expect(new Set(result.records.map(row => row.coverageRecordId)).size).toBe(3);
    expect(result.records.find(row => row.reason === reference.reason)?.obligationId).toMatch(/^coverage-obligation-v1:[a-f0-9]{64}$/);
    expect(result.obligations).toEqual(expect.arrayContaining([
      expect.objectContaining({ observedDispositions: ["QUALIFIED", "UNAVAILABLE"], mixedDispositions: true, hasMandatoryGap: true }),
    ]));
    expect(result.metrics.attributableObligationCount.count).toBe(2);
    expect(result.metrics.attributableMandatoryGapObligationCount.count).toBe(1);
    expect(result.coverageCompletenessStatus).toBe("INCOMPLETE");
    expect(() => reconcile([reference, qualified], false)).toThrow("native mandatory gap state");
  });

  it("separates shared facts, semantic obligations, alternatives and candidate consequences", () => {
    const test = { ...reference, detectorId: "test-rot", predicate: "missing-source-import",
      attribution: { ...exact, predicateId: "missing-source-import", candidateImpact: undefined, affectedCandidatePaths: undefined } };
    const result = reconcile([reference, test, { ...test, attribution: { ...test.attribution, alternativeId: 0 } }]);
    expect(result.metrics.attributableObligationCount.count).toBe(3);
    expect(result.metrics.uniqueAuthenticatedFactCount.count).toBe(1);
    expect(result.metrics.sharedCrossDetectorFactCount.count).toBe(1);
    expect(result.metrics.originFileCount.mandatoryGaps.count).toBe(1);
    expect(result.metrics.affectedCandidateCount).toMatchObject({ count: 2, complete: true, paths: ["src/a.ts", "src/b.ts"] });
    expect(result.affectedCandidatesByDetectorPredicate).toMatchObject([{ detectorId: "dead-code-candidate", count: 2 }]);
    expect(result.coverageByEvidenceProfile).toMatchObject({ overlapping: true, profiles: [
      { profile: "P01", nativeCoverageRecordCount: { count: 3 } },
      { profile: "ordinary-import-target", nativeCoverageRecordCount: { count: 3 } },
    ] });
    const separateOrigins = reconcile([reference, { ...test, source: { kind: "file", identity: "src/other.ts" } }]);
    expect(separateOrigins.metrics.uniqueAuthenticatedFactCount.count).toBe(2);
    expect(separateOrigins.metrics.sharedCrossDetectorFactCount.count).toBe(0);
    const candidate: AuditPredicateCoverage = { ...reference, mandatory: false, predicate: "blocked candidate",
      source: { kind: "file", identity: "src/b.ts" }, attribution: {
        precision: "UNATTRIBUTED", sourceRole: "candidate", reasonClass: "OTHER",
      } };
    expect(reconcile([reference, candidate]).metrics.originFileCount.observed.count).toBe(1);
  });

  it("preserves explicit aggregate scope and leaves an ambiguous or legacy record without a stable obligation", () => {
    const ambiguous = { ...reference, attribution: { ...exact, factId: undefined, observationId: "ambiguous",
      span: { startLine: 7, startColumn: null, endLine: null, endColumn: null } } };
    const aggregate: AuditPredicateCoverage = { ...reference, attribution: {
      predicateId: "file-import-inventory", precision: "AGGREGATE_SCOPE", aggregateScope: "file-imports",
      reasonClass: "INCOMPLETE_OBSERVATION_INVENTORY", candidateImpact: "unknown",
    } };
    const result = reconcile([ambiguous, aggregate, { ...reference, attribution: undefined }]);
    expect(result.metrics.uniqueAuthenticatedFactCount.count).toBe(0);
    expect(result.metrics.attributableObligationCount).toMatchObject({ count: 1, withoutObligation: 2 });
    expect(result.metrics.attributionByPrecision).toEqual({ EXACT_SUBJECT: 0, AGGREGATE_SCOPE: 1, UNATTRIBUTED: 2 });
    expect(result.metrics.affectedCandidateCount).toMatchObject({ count: 2, complete: false, unknownRecordCount: 2 });
    expect(result.records.every(row => row.attribution.originPath === "src/origin.ts")).toBe(true);
  });

  it("calculates native counts and a recorded rate excluding NOT_APPLICABLE", () => {
    const fixtures: [AuditPredicateCoverage["status"], CoverageAttribution["reasonClass"]][] = [
      ["QUALIFIED", "QUALIFIED_POSITIVE"], ["FINDING_SUPPORTED", "APPLICABLE_PHYSICAL_ABSENCE"],
      ["UNAVAILABLE", "UNSUPPORTED_PROFILE_OR_PLATFORM"], ["UNDETERMINED", "STALE_EVIDENCE"], ["NOT_APPLICABLE", "NOT_APPLICABLE"],
    ];
    const result = reconcile(fixtures.map(([status, reasonClass]) => ({ ...reference, status, attribution: { ...exact, reasonClass } })));
    expect(result.metrics.mandatoryCoverageByDisposition.counts).toEqual({
      QUALIFIED: 1, FINDING_SUPPORTED: 1, UNAVAILABLE: 1, UNDETERMINED: 1, NOT_APPLICABLE: 1,
    });
    expect(result.metrics.recordedMandatoryQualificationRate).toMatchObject({ rate: 0.5, numerator: 2, denominator: 4, availability: "available" });
    expect(result.metrics.exactAttributionRate).toMatchObject({ rate: 1, numerator: 2, denominator: 2 });
    expect(result.metrics.actualFindingCount.count).toBe(2);
    expect(result.coverageByReason.counts).toMatchObject({ STALE_EVIDENCE: 1, UNSUPPORTED_PROFILE_OR_PLATFORM: 1, APPLICABLE_PHYSICAL_ABSENCE: 0 });
  });

  it("distinguishes unavailable observations, measured zero, empty denominator and missing candidate attribution", () => {
    expect(reconcile().coverageCompletenessStatus).toBe("UNAVAILABLE");
    expect(reconcile().metrics.nativeCoverageRecordCount).toMatchObject({ availability: "unavailable", count: null });
    expect(reconcile([]).coverageCompletenessStatus).toBe("NOT_APPLICABLE");
    expect(reconcile([]).metrics.mandatoryGapRecordCount).toMatchObject({ availability: "available", count: 0 });
    expect(reconcile([]).metrics.exactAttributionRate).toMatchObject({ availability: "not-applicable", denominator: 0, rate: null });
    expect(reconcile([{ ...reference, attribution: undefined }]).metrics.affectedCandidateCount).toMatchObject({
      availability: "unavailable", count: null, complete: false,
    });
    expect(reconcile([reference]).metrics.recordedMandatoryQualificationRate).toMatchObject({ availability: "available", rate: 0 });
    expect(reconcile([{ ...reference, status: "QUALIFIED" }]).coverageCompletenessStatus).toBe("COMPLETE");
  });

  it("classifies typed acquisition outcomes independently of diagnostic wording", () => {
    expect(coverageAcquisitionReason("unsupported-producer", "OTHER")).toBe("UNSUPPORTED_PROFILE_OR_PLATFORM");
    expect(coverageAcquisitionReason("missing-standalone-member", "OTHER")).toBe("ACQUISITION_UNAVAILABLE");
    expect(coverageAcquisitionReason("stale-evidence", "OTHER")).toBe("STALE_EVIDENCE");
    expect(reconcile([{ ...reference, attribution: undefined, reason: "stale-evidence" }]).coverageByReason.counts.OTHER).toBe(1);
  });
});
