import { createHash } from "node:crypto";
import type { AuditPredicateCoverage } from "./auditRegistry.js";
import type { SourceFactsKitSummary } from "./sourceFacts.js";

export const COVERAGE_REASON_CLASSES = [
  "ACQUISITION_UNAVAILABLE", "INVALID_EVIDENCE", "STALE_EVIDENCE", "UNSUPPORTED_PROFILE_OR_PLATFORM",
  "INCOMPLETE_OBSERVATION_INVENTORY", "UNRESOLVED_DESTINATION", "OPEN_REFERENCE_DOMAIN",
  "UNQUALIFIED_PHYSICAL_STATE", "INCOMPLETE_DECLARATION_SCOPE", "OPEN_RESIDUAL_DECLARATION_DOMAIN",
  "INCOMPLETE_MODIFIER_CHAIN", "UNDETERMINED_APPLICABILITY", "QUALIFIED_POSITIVE", "QUALIFIED_EXCLUSION",
  "APPLICABLE_PHYSICAL_ABSENCE", "FINDING_SUPPORTED", "NOT_APPLICABLE", "OTHER",
] as const;

export type CoverageReasonClass = typeof COVERAGE_REASON_CLASSES[number];
export type CoveragePrecision = "EXACT_SUBJECT" | "AGGREGATE_SCOPE" | "UNATTRIBUTED";
export type CoverageSpan = {
  startLine: number;
  startColumn: number | null;
  endLine: number | null;
  endColumn: number | null;
};
type CoverageFact = { factId: string; originPath?: string; span?: CoverageSpan };
type CoverageObservation = {
  id: string | number;
  span: CoverageSpan;
  operandSpan?: CoverageSpan | null;
  calleeSpan?: CoverageSpan;
  reasonCodes?: readonly string[];
  boundState?: "OPEN" | "FINITE";
  qualification?: string;
  physicalState?: string;
  bindingChainIndex?: number;
};

export type CoverageAttribution = {
  predicateId?: string;
  precision: CoveragePrecision;
  originPath?: string;
  sourceRole?: "candidate";
  aggregateScope?: string;
  factId?: string;
  expressionId?: string;
  observationId?: string | number;
  span?: CoverageSpan;
  alternativeId?: string | number;
  regionId?: string;
  dimension?: string;
  boundState?: "OPEN" | "FINITE";
  physicalState?: string;
  candidateIdentity?: string;
  affectedCandidatePaths?: readonly string[];
  candidateImpact?: "known" | "unknown";
  evidenceProfiles?: readonly string[];
  producerProfile?: string;
  dimensions?: readonly { dimension: string; coverage: string; reasonCodes: readonly string[] }[];
  reasonClass: CoverageReasonClass;
  reasonCodes?: readonly string[];
  relatedFacts?: readonly CoverageFact[];
  observations?: readonly CoverageObservation[];
  alternatives?: readonly { id: number; boundState: "OPEN" | "FINITE"; qualification: string; reasonCodes: readonly string[] }[];
};

export type CoverageAuditContext = Pick<SourceFactsKitSummary,
  "packageName" | "packageVersion" | "artifactSchemaVersion" | "extractorRevision" | "snapshotId" | "selectionFingerprint"> & {
    archiveSha256?: string;
    cliSha256?: string;
    supplementSchemaVersion?: string;
    pathIdentityProfile?: string;
  };

const dispositions = ["QUALIFIED", "FINDING_SUPPORTED", "UNAVAILABLE", "UNDETERMINED", "NOT_APPLICABLE"] as const;
const precisions = ["EXACT_SUBJECT", "AGGREGATE_SCOPE", "UNATTRIBUTED"] as const;
type Completeness = "COMPLETE" | "INCOMPLETE" | "UNAVAILABLE" | "NOT_APPLICABLE";

const ordered = (values: readonly string[]) => [...new Set(values)].sort();
const byKey = <T>(entries: Iterable<T>, key: (entry: T) => string) =>
  [...entries].sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
const tally = <K extends string>(keys: readonly K[], values: readonly K[] | undefined) =>
  Object.fromEntries(keys.map(key => [key, values ? 0 : null])) as Record<K, number | null>;
const isGap = (record: AuditPredicateCoverage) =>
  record.mandatory && (record.status === "UNAVAILABLE" || record.status === "UNDETERMINED");

function spanOf(span: CoverageSpan | undefined) {
  return span && { startLine: span.startLine, startColumn: span.startColumn, endLine: span.endLine, endColumn: span.endColumn };
}

export function coverageAcquisitionReason(code: string | undefined, fallback: CoverageReasonClass): CoverageReasonClass {
  switch (code) {
    case "stale-evidence": return "STALE_EVIDENCE";
    case "unsupported-producer":
    case "unsupported-response": return "UNSUPPORTED_PROFILE_OR_PLATFORM";
    case "missing-standalone-member": return "ACQUISITION_UNAVAILABLE";
    default: return fallback;
  }
}

function contextTuple(context: CoverageAuditContext | null) {
  return context && [context.packageName, context.packageVersion, context.artifactSchemaVersion,
    context.extractorRevision, context.snapshotId, context.selectionFingerprint, context.archiveSha256, context.cliSha256,
    context.supplementSchemaVersion, context.pathIdentityProfile];
}

function canonicalAttribution(record: AuditPredicateCoverage, context: CoverageAuditContext | null): CoverageAttribution {
  const a = record.attribution;
  const originPath = a?.originPath ?? (record.source.kind === "file" && a?.sourceRole !== "candidate" ? record.source.identity : undefined);
  const exact = context && originPath && (a?.factId || a?.expressionId || (a?.observationId !== undefined &&
    a.span?.startColumn != null && a.span.endLine != null && a.span.endColumn != null));
  const precision = a?.precision === "EXACT_SUBJECT" && exact ? "EXACT_SUBJECT"
    : a?.precision === "AGGREGATE_SCOPE" && a.aggregateScope ? "AGGREGATE_SCOPE" : "UNATTRIBUTED";
  return {
    predicateId: a?.predicateId, precision, originPath, sourceRole: a?.sourceRole, aggregateScope: a?.aggregateScope,
    factId: a?.factId, expressionId: a?.expressionId, observationId: a?.observationId, span: spanOf(a?.span),
    alternativeId: a?.alternativeId, regionId: a?.regionId, dimension: a?.dimension, boundState: a?.boundState,
    physicalState: a?.physicalState, candidateIdentity: a?.candidateIdentity,
    affectedCandidatePaths: a?.affectedCandidatePaths && ordered(a.affectedCandidatePaths),
    candidateImpact: a?.candidateImpact,
    evidenceProfiles: a?.evidenceProfiles ? ordered(a.evidenceProfiles) : record.proof ? ["ordinary-" + record.proof.kind] : undefined,
    producerProfile: a?.producerProfile,
    dimensions: a?.dimensions && byKey(a.dimensions.map(d => ({
      dimension: d.dimension, coverage: d.coverage, reasonCodes: ordered(d.reasonCodes),
    })), d => d.dimension),
    reasonClass: a?.reasonClass ?? (record.status === "NOT_APPLICABLE" || record.status === "FINDING_SUPPORTED"
      ? record.status : "OTHER"),
    reasonCodes: a?.reasonCodes && ordered(a.reasonCodes),
    relatedFacts: a?.relatedFacts && byKey(new Map(a.relatedFacts.map(f => {
      const fact = { factId: f.factId, originPath: f.originPath, span: spanOf(f.span) };
      return [JSON.stringify(fact), fact];
    })).values(), f => JSON.stringify(f)),
    alternatives: a?.alternatives && a.alternatives.map(alternative => ({
      id: alternative.id, boundState: alternative.boundState, qualification: alternative.qualification,
      reasonCodes: ordered(alternative.reasonCodes),
    })).sort((a, b) => a.id - b.id),
    observations: a?.observations && byKey(a.observations.map(o => ({
      id: o.id, span: spanOf(o.span)!, operandSpan: o.operandSpan === null ? null : spanOf(o.operandSpan),
      calleeSpan: spanOf(o.calleeSpan), reasonCodes: o.reasonCodes && ordered(o.reasonCodes),
      boundState: o.boundState, qualification: o.qualification, physicalState: o.physicalState, bindingChainIndex: o.bindingChainIndex,
    })), o => JSON.stringify(o)),
  };
}

function digest(prefix: string, tuple: unknown) {
  return prefix + createHash("sha256").update(JSON.stringify(tuple)).digest("hex");
}

function projectRecord(record: AuditPredicateCoverage, context: CoverageAuditContext | null, workspace?: string) {
  const attribution = canonicalAttribution(record, context);
  // Native free text can mention the target workspace. Keep the relative
  // portion while avoiding machine-specific execution roots in report IDs.
  const portable = (value: string) => {
    if (!workspace) return value;
    const slash = workspace.replaceAll("\\", "/");
    const backslash = workspace.replaceAll("/", "\\");
    return value.replaceAll(slash, "<workspace>").replaceAll(backslash, "<workspace>")
      .replaceAll(backslash.replaceAll("\\", "\\\\"), "<workspace>");
  };
  const source = { kind: record.source.kind, identity: portable(record.source.identity) };
  const proof = record.proof && { kind: record.proof.kind, snapshotId: record.proof.snapshotId,
    references: ordered(record.proof.references.map(portable)) };
  const diagnostic = portable(record.diagnostic);
  const reason = portable(record.reason);
  const { detectorId, predicate, capability, actualStatus, status, mandatory } = record;
  const contextKey = contextTuple(context);
  const coverageRecordId = digest("coverage-record-v1:", [contextKey, detectorId, predicate, source.kind,
    source.identity, capability, actualStatus, status, mandatory, diagnostic, reason, proof, attribution]);
  const subject = attribution.precision === "EXACT_SUBJECT"
    ? attribution.expressionId ? ["expression", attribution.expressionId]
      : attribution.factId ? ["fact", attribution.factId]
        : ["observation", attribution.observationId, attribution.span]
    : attribution.precision === "AGGREGATE_SCOPE" ? ["scope", attribution.aggregateScope] : null;
  const obligationId = subject && attribution.predicateId
    ? digest("coverage-obligation-v1:", [contextKey, detectorId, attribution.predicateId, capability,
      attribution.dimension, source.kind, attribution.originPath ?? source.identity, subject,
      attribution.alternativeId, attribution.regionId, attribution.candidateIdentity])
    : null;
  return { coverageRecordId, obligationId, detectorId, predicate, source, capability, actualStatus,
    status, mandatory, diagnostic, reason, proof, attribution };
}

export function coverageAttributionKey(record: AuditPredicateCoverage, context: CoverageAuditContext | null) {
  return JSON.stringify(canonicalAttribution(record, context));
}

function count(value: number | undefined, reason = "Coverage records were not supplied.") {
  return value === undefined ? { availability: "unavailable" as const, count: null, reason }
    : { availability: "available" as const, count: value, reason: null };
}

function ratio(numerator: number | undefined, denominator: number | undefined, emptyReason: string) {
  if (numerator === undefined || denominator === undefined) return {
    availability: "unavailable" as const, numerator: null, denominator: null, rate: null,
    reason: "Coverage records were not supplied.",
  };
  return denominator === 0
    ? { availability: "not-applicable" as const, numerator, denominator, rate: null, reason: emptyReason }
    : { availability: "available" as const, numerator, denominator, rate: numerator / denominator, reason: null };
}

function recordMetrics(records: readonly AuditPredicateCoverage[] | undefined) {
  const mandatory = records?.filter(r => r.mandatory);
  const byDisposition = tally(dispositions, mandatory?.map(r => r.status));
  const unexpectedMandatoryDispositions: Record<string, number> = Object.create(null);
  for (const { status } of mandatory ?? []) {
    if (!Object.hasOwn(byDisposition, status)) {
      unexpectedMandatoryDispositions[status] = (unexpectedMandatoryDispositions[status] ?? 0) + 1;
    } else byDisposition[status]!++;
  }
  const gaps = mandatory?.filter(isGap).length;
  const qualified = mandatory && (byDisposition.QUALIFIED! + byDisposition.FINDING_SUPPORTED!);
  const denominator = qualified === undefined || gaps === undefined ? undefined : qualified + gaps;
  return {
    nativeCoverageRecordCount: count(records?.length),
    mandatoryCoverageRecordCount: count(mandatory?.length),
    mandatoryCoverageByDisposition: { availability: mandatory ? "available" as const : "unavailable" as const,
      counts: byDisposition, unexpected: unexpectedMandatoryDispositions },
    mandatoryGapRecordCount: count(gaps),
    recordedMandatoryQualificationRate: denominator === 0 && Object.keys(unexpectedMandatoryDispositions).length
      ? { ...ratio(undefined, undefined, ""), reason: "Recorded mandatory dispositions include an unrecognized value." }
      : ratio(qualified, denominator, "No applicable mandatory records."),
  };
}

type ProjectedRecord = ReturnType<typeof projectRecord>;
function hasCandidateImpact(record: ProjectedRecord) {
  return record.attribution.candidateImpact !== undefined || isGap(record) && record.detectorId === "dead-code-candidate" &&
    (record.predicate === "unreferenced-script-file" || record.predicate === "unreferenced-source-file");
}

function candidateMetrics(records: readonly ProjectedRecord[] | undefined) {
  const relevant = records?.filter(hasCandidateImpact);
  const paths = ordered(relevant?.flatMap(r => r.attribution.affectedCandidatePaths ?? []) ?? []);
  const unknown = relevant?.filter(r => r.attribution.candidateImpact !== "known" || r.attribution.affectedCandidatePaths === undefined).length;
  const complete = unknown === undefined ? null : unknown === 0;
  return {
    ...count(complete || paths.length ? paths.length : undefined,
      complete === null ? "Coverage records were not supplied." : "Affected candidate attribution is incomplete."),
    complete, unknownRecordCount: unknown ?? null, paths,
  };
}

export function reconcileAuditCoverage(input: {
  records?: readonly AuditPredicateCoverage[];
  detectorIds?: readonly string[];
  context?: CoverageAuditContext | null;
  workspace?: string;
  actualFindingCount: number;
  nativeIncomplete?: boolean;
}) {
  const context = input.context ?? null;
  const records = input.records?.map(record => projectRecord(record, context, input.workspace));
  const gaps = records?.filter(isGap);
  const metricRecords = records && byKey(records, r => r.coverageRecordId);
  const base = recordMetrics(metricRecords);
  if (input.nativeIncomplete !== undefined && (gaps === undefined || (gaps.length > 0) !== input.nativeIncomplete)) {
    throw new Error("Reconciled predicate coverage disagrees with the native mandatory gap state.");
  }
  const unexpected = Object.keys(base.mandatoryCoverageByDisposition.unexpected).length > 0;
  const coverageCompletenessStatus: Completeness = !records ? "UNAVAILABLE" : gaps!.length ? "INCOMPLETE"
    : unexpected ? "UNAVAILABLE" : base.recordedMandatoryQualificationRate.denominator === 0 ? "NOT_APPLICABLE" : "COMPLETE";
  const factDetectors = new Map<string, Set<string>>();
  const obligationRecords = new Map<string, ProjectedRecord[]>();
  const uniqueRecords = new Map<string, ProjectedRecord & { nativeRecordCount: number }>();
  const byDetector = new Map<string, ProjectedRecord[]>();
  const byProfile = new Map<string, ProjectedRecord[]>();
  const byCandidateScope = new Map<string, ProjectedRecord[]>();
  const reasons = tally(COVERAGE_REASON_CLASSES, gaps?.map(r => r.attribution.reasonClass));
  const precision = tally(precisions, records?.map(r => r.attribution.precision));
  for (const gap of gaps ?? []) reasons[gap.attribution.reasonClass]!++;
  for (const id of input.detectorIds ?? []) byDetector.set(id, []);
  for (const record of metricRecords ?? []) {
    const a = record.attribution;
    precision[a.precision]!++;
    const existing = uniqueRecords.get(record.coverageRecordId);
    if (existing) existing.nativeRecordCount++;
    else uniqueRecords.set(record.coverageRecordId, { ...record, nativeRecordCount: 1 });
    append(byDetector, record.detectorId, record);
    for (const profile of a.evidenceProfiles?.length ? a.evidenceProfiles : ["unknown"]) append(byProfile, profile, record);
    if (hasCandidateImpact(record)) {
      append(byCandidateScope, JSON.stringify([record.detectorId, record.predicate]), record);
    }
    if (record.obligationId) append(obligationRecords, record.obligationId, record);
    if (context && a.originPath) {
      const subjects = a.precision === "EXACT_SUBJECT"
        ? [a.factId, a.expressionId].flatMap(factId => factId ? [{ factId, originPath: a.originPath }] : []) : [];
      for (const fact of [...subjects, ...(a.relatedFacts ?? [])]) {
        const key = JSON.stringify([contextTuple(context), fact.originPath ?? a.originPath, fact.factId]);
        const detectors = factDetectors.get(key) ?? new Set<string>();
        detectors.add(record.detectorId);
        factDetectors.set(key, detectors);
      }
    }
  }
  const obligations = byKey(obligationRecords.entries(), ([id]) => id).map(([obligationId, group]) => {
    const observedDispositions = ordered(group.map(r => r.status));
    return { obligationId, coverageRecordIds: ordered(group.map(r => r.coverageRecordId)), observedDispositions,
      mixedDispositions: observedDispositions.length > 1, hasMandatoryGap: group.some(isGap) };
  });
  const withoutObligation = records?.filter(r => !r.obligationId).length;
  const factCountAvailable = records && (context !== null || records.length === 0);
  const factUnavailableReason = records ? "No authenticated audit context was supplied." : "Coverage records were not supplied.";
  const origins = (group: readonly ProjectedRecord[] | undefined) => group && new Set(group.flatMap(r =>
    r.attribution.originPath ? [r.attribution.originPath] : [])).size;
  return {
    schemaVersion: "1.0.0" as const,
    availability: records ? "available" as const : "unavailable" as const,
    coverageCompletenessStatus,
    context,
    metrics: {
      ...base,
      attributableObligationCount: { ...count(records && obligations.length), withoutObligation: withoutObligation ?? null },
      attributableMandatoryGapObligationCount: count(records && obligations.filter(o => o.hasMandatoryGap).length),
      uniqueAuthenticatedFactCount: count(factCountAvailable ? factDetectors.size : undefined, factUnavailableReason),
      sharedCrossDetectorFactCount: count(factCountAvailable ? [...factDetectors.values()].filter(ids => ids.size >= 2).length : undefined,
        factUnavailableReason),
      affectedCandidateCount: candidateMetrics(records),
      exactAttributionRate: ratio(gaps?.filter(g => g.attribution.precision === "EXACT_SUBJECT").length,
        gaps?.length, "No mandatory gap records."),
      unattributedCoverageRecordCount: count(withoutObligation),
      attributionByPrecision: precision,
      originFileCount: { observed: count(origins(records)), mandatoryGaps: count(origins(gaps)) },
      actualFindingCount: count(input.actualFindingCount),
    },
    coverageByDetector: byKey(byDetector.entries(), ([id]) => id).map(([detectorId, group]) =>
      ({ detectorId, ...recordMetrics(records && group) })),
    coverageByEvidenceProfile: { overlapping: true, availability: records ? "available" as const : "unavailable" as const,
      profiles: byKey(byProfile.entries(), ([id]) => id).map(([profile, group]) => ({ profile, ...recordMetrics(group) })) },
    coverageByReason: { availability: records ? "available" as const : "unavailable" as const, counts: reasons },
    affectedCandidatesByDetectorPredicate: byKey(byCandidateScope.entries(), ([key]) => key).map(([, group]) =>
      ({ detectorId: group[0]!.detectorId, predicate: group[0]!.predicate, ...candidateMetrics(group) })),
    obligations,
    records: [...uniqueRecords.values()],
  };
}

function append<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const group = map.get(key);
  if (group) group.push(value);
  else map.set(key, [value]);
}

export type AuditCoverageProjection = ReturnType<typeof reconcileAuditCoverage>;
