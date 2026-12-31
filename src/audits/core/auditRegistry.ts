import type { CoverageAttribution } from "./auditCoverage.js";
import type { AuditIssue } from "./auditIssue.js";
import type { AuditConfig } from "./auditConfig.js";
import type { AuditTarget } from "./auditTarget.js";
import type { AuditIncludeArea, AuditType } from "./auditTypes.js";
import type { ProjectInventorySnapshot } from "./projectInventory.js";
import type { SourceOfTruthSnapshot } from "./sourceOfTruth.js";
import type { SourceFactsSnapshot } from "./sourceFacts.js";
import type { Facts03SupplementSelection, KitSourceReader } from "./kitSourceProvider.js";
import { MAX_READ_BYTES as DEAD_CODE_MAX_READ_BYTES } from "../codeRot/detectors/deadCodeCandidateDetector.js";
import { isTestRotDataSpecimen, isTestRotRawOnlyInput, MAX_READ_BYTES as TEST_ROT_MAX_READ_BYTES } from "../codeRot/detectors/testRotDetector.js";
import { facts03FactSubjects, KitSourceEvidenceAcquisitionError, type KitCapabilityName } from "./kitSourceEvidence.js";
import {
  STALE_COMMAND_REFERENCE_DETECTOR,
  DOCS_CODE_MISMATCH_DETECTOR,
  PACKAGE_RELEASE_ROT_DETECTOR,
  DUPLICATE_IMPLEMENTATION_DETECTOR,
  DEAD_CODE_CANDIDATE_DETECTOR,
  TEST_ROT_DETECTOR,
  ARCHITECTURE_DRIFT_DETECTOR,
  DEPENDENCY_ENVIRONMENT_ROT_DETECTOR,
  CROSS_PLATFORM_ROT_DETECTOR,
  SECURITY_VALIDATION_ASSUMPTION_ROT_DETECTOR,
} from "../codeRot/codeRotDetectors.js";

// ---------------------------------------------------------------------------
// v0.3.0 Batch 1/2/3 — audit detector contract and registry.
//
// Batch 3 registers the first real code-rot detectors (see
// DEFAULT_AUDIT_REGISTRY below) and extends AuditDetectorContext additively
// with the Batch 2 inventory/sourceOfTruth snapshots so detectors never
// re-scan the project themselves. The remaining code-rot detector families
// (duplicate implementations, dead code, test rot, architecture drift,
// dependency/environment rot, cross-platform rot, security-assumption rot)
// are out of scope for this batch and arrive in later v0.3.0 batches, added
// to the registry without changing this runner/registry contract.
// ---------------------------------------------------------------------------

// Native predicate disposition. The runner reconciles it with the registry
// and retains mandatory gaps in the existing detectorErrors projection.

export type AuditPredicateCoverage = {
  detectorId: string;
  predicate: string;
  source: { kind: "file" | "domain"; identity: string };
  capability: string;
  actualStatus: string;
  status: "QUALIFIED" | "FINDING_SUPPORTED" | "NOT_APPLICABLE" | "UNAVAILABLE" | "UNDETERMINED";
  attribution?: CoverageAttribution;
  proof?: { kind: "import-domain" | "import-target" | "exact-literal-byte" | "authenticated-source-ranges"; snapshotId: string; references: readonly string[] };
  mandatory: boolean;
  diagnostic: string;
  reason: string;
};

export type AuditDetectorContext = {
  target: AuditTarget;
  config: AuditConfig;
  // v0.3.0 Batch 3 — pre-computed by the runner before any detector runs
  // (see auditRunner.ts). Detectors must read from here rather than
  // re-scanning the project or re-collecting source-of-truth themselves.
  inventory: ProjectInventorySnapshot;
  sourceOfTruth: SourceOfTruthSnapshot;
  // v0.3.1 Batch 2 -- optional/additive: the runner always populates this
  // (see auditRunner.ts), but it stays optional here so existing detector
  // tests that build a literal AuditDetectorContext without it keep
  // type-checking unchanged. No current detector reads this field yet.
  sourceFacts?: SourceFactsSnapshot;
  kitSourceReader?: KitSourceReader;
  facts03Requirements?: readonly ApplicableFacts03Requirement[];
  // Non-fatal mandatory predicate coverage; the runner retains it as a detector error.
  reportUnavailable?: (detectorId: string, predicate: string, filePath: string, reason: string, capability?: string, attribution?: CoverageAttribution) => void;
  reportCoverage?: (coverage: AuditPredicateCoverage) => void;
};

export type AuditDetectorSkip = { skip: true; reason: string } | { skip: false };

export type AuditDetector = {
  id: string;
  auditType: AuditType;
  title: string;
  description: string;
  supportedIncludeAreas: readonly AuditIncludeArea[];
  run: (ctx: AuditDetectorContext) => Promise<AuditIssue[]> | AuditIssue[];
  shouldSkip?: (ctx: AuditDetectorContext) => AuditDetectorSkip;
  metadata?: Record<string, unknown>;
};

// v0.3.0 Batch 3/4 — code-rot detectors. Batch 4 completes the full
// code-rot detector family planned in docs/ROADMAP.md's v0.3.0 section:
// stale command/workflow reference, docs/code mismatch, package/release
// rot (Batch 3), plus duplicate-implementation, dead-code, test-rot,
// architecture-drift, dependency/environment-rot, cross-platform-rot, and
// security/validation-assumption-rot (Batch 4).
export const DEFAULT_AUDIT_REGISTRY: readonly AuditDetector[] = createAuditRegistry([
  STALE_COMMAND_REFERENCE_DETECTOR,
  DOCS_CODE_MISMATCH_DETECTOR,
  PACKAGE_RELEASE_ROT_DETECTOR,
  DUPLICATE_IMPLEMENTATION_DETECTOR,
  DEAD_CODE_CANDIDATE_DETECTOR,
  TEST_ROT_DETECTOR,
  ARCHITECTURE_DRIFT_DETECTOR,
  DEPENDENCY_ENVIRONMENT_ROT_DETECTOR,
  CROSS_PLATFORM_ROT_DETECTOR,
  SECURITY_VALIDATION_ASSUMPTION_ROT_DETECTOR,
]);

// Validates a detector list has no duplicate ids. Later batches call this
// when assembling their own registries; Batch 1's empty default trivially
// passes.
export function createAuditRegistry(detectors: readonly AuditDetector[]): readonly AuditDetector[] {
  const seen = new Set<string>();
  for (const detector of detectors) {
    if (seen.has(detector.id)) {
      throw new Error(`Duplicate audit detector id: "${detector.id}".`);
    }
    seen.add(detector.id);
  }
  return detectors;
}

// v0.10.0 Gate 3 -- frozen Gate 1 detector classification.
//
// Only these detectors consume parser-derived source evidence and therefore
// need the managed Kit provider. Every other registered detector (including
// architecture-drift and security-validation-assumption-rot, which keep
// Lab-owned inventory and live path-existence checks) runs without Kit.
// `capabilities` is the Kit capability set the detector's source-fact
// decisions need; `includeScriptsRoot` marks detectors whose evidence
// contract reaches the scripts root.
export type KitSourceEvidenceRequirement = {
  readonly capabilities: readonly KitCapabilityName[];
  readonly includeScriptsRoot: boolean;
  readonly facts03?: readonly Facts03PredicateProfile[];
};

export const KIT_SOURCE_EVIDENCE_REQUIREMENTS: Readonly<Record<string, KitSourceEvidenceRequirement>> = {
  "docs-code-mismatch": { capabilities: ["declarations"], includeScriptsRoot: false },
  "duplicate-implementation-candidate": { capabilities: ["declarations"], includeScriptsRoot: false,
    facts03: [{ predicate: "scoped-exported-named-declarations", member: "declarationCompletenessProof" }] },
  "dead-code-candidate": { capabilities: ["declarations", "imports"], includeScriptsRoot: true,
    facts03: [
      { predicate: "reference-domain", member: "packageReferenceProof" },
      { predicate: "resource-executable-domain", member: "resourceReferenceProof" },
      { predicate: "reference-domain", member: "destinationDomainProof" },
      { predicate: "script-reference-origin", member: "powerShellReferenceOriginProof" },
    ] },
  "test-rot": { capabilities: ["imports"], includeScriptsRoot: false,
    facts03: [
      { predicate: "import-target", member: "packageReferenceProof" },
      { predicate: "resource-physical-state", member: "resourceReferenceProof" },
      { predicate: "import-target", member: "destinationDomainProof" },
      { predicate: "playwright-modifier", member: "testModifierChainProof" },
    ] },
  "cross-platform-rot": { capabilities: [], includeScriptsRoot: false },
};

export const NON_SOURCE_DETECTOR_IDS: readonly string[] = [
  "stale-command-reference",
  "package-release-rot",
  "dependency-environment-rot",
  "security-validation-assumption-rot",
  "architecture-drift",
];

export function detectorRequiresKitSourceEvidence(detectorId: string): boolean {
  return Object.prototype.hasOwnProperty.call(KIT_SOURCE_EVIDENCE_REQUIREMENTS, detectorId);
}

export type KitSourceEvidenceSelectionRequirement = {
  required: boolean;
  detectorIds: string[];
  capabilities: KitCapabilityName[];
  includeScriptsRoot: boolean;
};

// Union of the Kit requirements of the already-selected detectors. A selection
// with no source-dependent detector requires no Kit evidence at all.
export function resolveKitSourceEvidenceRequirement(
  selected: readonly Pick<AuditDetector, "id">[]
): KitSourceEvidenceSelectionRequirement {
  const detectorIds = selected.map((detector) => detector.id).filter(detectorRequiresKitSourceEvidence);
  const capabilities = new Set<KitCapabilityName>();
  let includeScriptsRoot = false;
  for (const id of detectorIds) {
    const requirement = KIT_SOURCE_EVIDENCE_REQUIREMENTS[id]!;
    for (const capability of requirement.capabilities) capabilities.add(capability);
    includeScriptsRoot ||= requirement.includeScriptsRoot;
  }
  return { required: detectorIds.length > 0, detectorIds, capabilities: [...capabilities].sort(), includeScriptsRoot };
}

export type KitRequirementApplicability = "APPLICABLE_REQUIRED" | "APPLICABLE_OPTIONAL" | "NOT_APPLICABLE" | "UNDETERMINED";
export type ApplicableKitFileRequirement = {
  path: string;
  detectorId: string;
  capability: KitCapabilityName;
  applicability: KitRequirementApplicability;
  reason?: string;
};

type Facts03PredicateProfile = {
  readonly predicate: string;
  readonly member: Facts03SupplementSelection["member"];
};

export type ApplicableFacts03Requirement = Facts03PredicateProfile & Readonly<Pick<AuditPredicateCoverage, "detectorId">> & {
  readonly path: string;
  readonly obligation: "EXISTING_PREDICATE" | "LEGACY_DECLARATION_DOMAIN_WITH_RESIDUAL";
};

export type Facts03RequestPlan =
  | { readonly status: "NOT_APPLICABLE" }
  | { readonly status: "ORDINARY_SUFFICIENT" }
  | { readonly status: "UNAVAILABLE"; readonly reason: "unauthenticated-subject" | "unsupported-producer" }
  | { readonly status: "NEEDS_SUPPLEMENT"; readonly selection: Facts03SupplementSelection };

export type Facts03PlanningSubject =
  | { readonly path: string }
  | { readonly path: string; readonly factId: string };

/** Ordinary sufficiency is a decision by the exact predicate for this subject.
 * A planned request carries no coverage verdict. The caller retains its obligation. */
export function planFacts03Request(
  requirements: readonly ApplicableFacts03Requirement[], detectorId: string,
  member: Facts03SupplementSelection["member"], subject: Facts03PlanningSubject,
  snapshot: SourceFactsSnapshot, reader: KitSourceReader | undefined, ordinarySufficient: boolean,
): Facts03RequestPlan {
  const requirement = requirements.find(r => r.detectorId === detectorId && r.member === member && r.path === subject.path);
  if (!requirement) return { status: "NOT_APPLICABLE" };
  if (ordinarySufficient) return { status: "ORDINARY_SUFFICIENT" };
  if (!reader?.readFacts03Evidence || !reader.facts03Producer) return { status: "UNAVAILABLE", reason: "unsupported-producer" };
  if (snapshot.kitEvidence?.snapshotId !== reader.snapshotId) {
    return { status: "UNAVAILABLE", reason: "unauthenticated-subject" };
  }
  const path = subject.path;
  if (member === "powerShellReferenceOriginProof") {
    if ("factId" in subject) return { status: "NOT_APPLICABLE" };
    reader.selectedFile(path);
    return { status: "NEEDS_SUPPLEMENT", selection: { member, path } };
  }
  const file = snapshot.files.find(entry => entry.relativePath === path);
  if (!file) return { status: "UNAVAILABLE", reason: "unauthenticated-subject" };
  reader.selectedFile(path);
  if (member === "declarationCompletenessProof" || member === "testModifierChainProof") {
    return "factId" in subject ? { status: "NOT_APPLICABLE" }
      : { status: "NEEDS_SUPPLEMENT", selection: { member, path } };
  }
  if (!("factId" in subject)) return { status: "NOT_APPLICABLE" };
  const fact = facts03FactSubjects(file).find(entry => entry.factId === subject.factId);
  if (!fact) return { status: "UNAVAILABLE", reason: "unauthenticated-subject" };
  if ((member === "destinationDomainProof") !== (fact.kind === "expression")) return { status: "NOT_APPLICABLE" };
  if (fact.kind === "reference") {
    const relative = /^\.\.?($|\/)/.test(fact.specifier);
    if (member === "packageReferenceProof" && relative ||
        member === "resourceReferenceProof" && (fact.specifier.startsWith("node:") ||
          relative && !/\.(json|css)$/i.test(fact.specifier))) return { status: "NOT_APPLICABLE" };
  }
  return { status: "NEEDS_SUPPLEMENT", selection: { member, factId: fact.factId } };
}

// Gate 1 structured-fact scopes. Raw-reader dependencies remain Gate 4 bypasses;
// this does not certify their replacement or change any finding policy.
export function resolveApplicableKitRequirements(
  selected: readonly Pick<AuditDetector, "id">[],
  inventory: ProjectInventorySnapshot,
  include: readonly AuditIncludeArea[]
): { paths: string[]; requirements: ApplicableKitFileRequirement[]; facts03: ApplicableFacts03Requirement[] } {
  const paths = new Set<string>();
  const requirements: ApplicableKitFileRequirement[] = [];
  const selectRawPath = (filePath: string, detectorId: string) => {
    paths.add(filePath);
    requirements.push({ path: filePath, detectorId, capability: "source-ranges", applicability: "APPLICABLE_OPTIONAL",
      reason: "Selected authenticated raw input; semantic declarations/imports are not required for this raw predicate." });
  };
  const languages = new Set(["typescript", "javascript", "python", "java", "kotlin", "rust"]);
  // The existing JVM docs policy also uses language counts from metadata.
  // A build/config file can activate that gate without supplying any eligible
  // source declarations. Do not certify empty source facts from that signal.
  const docsSelected = selected.some(({ id }) => id === "docs-code-mismatch") && include.includes("docs") && inventory.docsFiles.length > 0;
  const hasJvmInput = inventory.files.some((entry) => (entry.language === "java" || entry.language === "kotlin") &&
    (entry.role === "source" || entry.role === "test"));
  const hasFixtureInputs = inventory.files.some((entry) => entry.relativePath.includes("/fixtures/") || entry.relativePath.startsWith("fixtures/"));
  // Test-rot's bounded predicate loop also reads JSON test inputs. Select their
  // qualified raw content without requiring semantic imports/declarations.
  if (selected.some(({ id }) => id === "test-rot") && include.includes("tests")) {
    for (const entry of inventory.testFiles) {
      if (entry.sizeBytes > TEST_ROT_MAX_READ_BYTES || entry.relativePath.startsWith("tests/audits/codeRot/")) continue;
      if (isTestRotDataSpecimen(entry)) {
        // A specimen can use authenticated bytes already in the selected test
        // inventory. It does not require a producer text range or fact page.
        requirements.push({ path: entry.relativePath, detectorId: "test-rot", capability: "source-ranges",
          applicability: "APPLICABLE_OPTIONAL", reason: "Test data specimen can use byte identity from the selected inventory." });
      } else if (entry.relativePath.endsWith(".json") || (entry.role === "config" && entry.relativePath.endsWith(".gradle.kts")) ||
          (isTestRotRawOnlyInput(entry) && languages.has(entry.language))) {
        selectRawPath(entry.relativePath, "test-rot");
      }
    }
  }
  // Dead-code's reverse-reference and fixture-basename predicates read every
  // applicable test input, including non-semantic JSON. Paths select raw
  // evidence; they do not require declarations or imports from those inputs.
  if (selected.some(({ id }) => id === "dead-code-candidate") &&
      (include.includes("package") || include.includes("tests")) &&
      (include.includes("cli") || include.includes("architecture") ||
        (include.includes("package") && inventory.scriptFiles.length > 0) ||
        (include.includes("tests") && hasFixtureInputs))) {
    for (const entry of inventory.testFiles) {
      if ((entry.relativePath.endsWith(".json") || (entry.role === "config" && entry.relativePath.endsWith(".gradle.kts")) ||
          ((entry.role === "generated" || entry.role === "vendor") && languages.has(entry.language))) &&
          entry.sizeBytes <= DEAD_CODE_MAX_READ_BYTES) selectRawPath(entry.relativePath, "dead-code-candidate");
    }
    // Reverse-reference predicates also read generated/vendor entries in the existing
    // source category. Request raw evidence without making semantic facts apply.
    if (include.includes("cli") || include.includes("architecture") ||
        (include.includes("package") && inventory.scriptFiles.length > 0)) {
      for (const entry of inventory.sourceFiles) {
        if ((entry.role === "generated" || entry.role === "vendor") && languages.has(entry.language) && entry.sizeBytes <= DEAD_CODE_MAX_READ_BYTES) selectRawPath(entry.relativePath, "dead-code-candidate");
      }
    }
  }
  if (docsSelected && !hasJvmInput && inventory.files.some(entry =>
      (entry.language === "java" || entry.language === "kotlin") && entry.role === "unknown")) {
    throw new KitSourceEvidenceAcquisitionError("selection-incomplete",
      "docs-code-mismatch JVM applicability is undetermined: language metadata exists but no eligible source/test declaration paths can be established.");
  }
  for (const entry of inventory.files) {
    if (!languages.has(entry.language) || (entry.role !== "source" && entry.role !== "test" && entry.role !== "config")) continue;
    if (entry.role === "config") {
      for (const { id } of selected) {
        for (const capability of KIT_SOURCE_EVIDENCE_REQUIREMENTS[id]?.capabilities ?? []) {
          requirements.push({ path: entry.relativePath, detectorId: id, capability, applicability: "NOT_APPLICABLE",
            reason: "Configuration role is outside application/test declaration and import predicates; raw configuration checks remain selected independently." });
        }
        if ((id === "test-rot" || id === "dead-code-candidate") && paths.has(entry.relativePath)) requirements.push({ path: entry.relativePath, detectorId: id,
          capability: "source-ranges", applicability: "APPLICABLE_OPTIONAL", reason: "Selected configuration fixture supplies authenticated raw content, not semantic completeness." });
      }
      continue;
    }
    const jvm = entry.language === "java" || entry.language === "kotlin";
    for (const { id } of selected) {
      const capabilities: KitCapabilityName[] = [];
      let select = false;
      if (id === "docs-code-mismatch" && jvm && docsSelected) {
        select = true;
        capabilities.push("declarations");
      } else if (id === "duplicate-implementation-candidate" && include.includes("package") && entry.role === "source") {
        select = true;
        capabilities.push("declarations");
      } else if (id === "dead-code-candidate" && (include.includes("package") || include.includes("tests")) &&
        (include.includes("cli") || include.includes("architecture") || (include.includes("package") && inventory.scriptFiles.length > 0) || (include.includes("tests") && hasFixtureInputs && entry.role === "test"))) {
        select = true;
        if (include.includes("cli") || include.includes("architecture") || (include.includes("package") && inventory.scriptFiles.length > 0)) {
          capabilities.push("imports");
          if ((include.includes("cli") || include.includes("architecture")) && entry.role === "source" && (jvm || entry.language === "python")) capabilities.push("declarations");
        }
      } else if (id === "test-rot" && include.includes("tests") && inventory.testFiles.length > 0) {
        // Source files are selected as import-target inventory, not required
        // import observations. Test-rot reads imports only from test files.
        select = true;
        if (entry.role === "test" && !isTestRotRawOnlyInput(entry) && entry.sizeBytes <= TEST_ROT_MAX_READ_BYTES && !entry.relativePath.startsWith("tests/audits/codeRot/")) capabilities.push("imports");
      } else if (id === "cross-platform-rot" && include.includes("cli") && entry.role === "source" &&
        entry.relativePath.startsWith("src/audits/") && !entry.relativePath.endsWith("/textLines.ts")) {
        select = true;
      }
      if (select) {
        paths.add(entry.relativePath);
        // Full range coverage enriches provenance; Gate 1 requires only
        // start-line locations for the current structural consumers.
        requirements.push({ path: entry.relativePath, detectorId: id, capability: "source-ranges", applicability: "APPLICABLE_OPTIONAL",
          reason: "Selected detector uses this path; start-line provenance is sufficient." });
      }
      for (const capability of KIT_SOURCE_EVIDENCE_REQUIREMENTS[id]?.capabilities ?? []) {
        requirements.push({ path: entry.relativePath, detectorId: id, capability,
          applicability: capabilities.includes(capability) ? "APPLICABLE_REQUIRED" : "NOT_APPLICABLE",
          reason: capabilities.includes(capability) ? `${id} requires ${capability} for this ${entry.role} file and selected include areas.` : `${id} has no ${capability} predicate for this file role and selected include areas.` });
      }
    }
  }
  const jsTsPaths = new Set(inventory.files.filter(entry =>
    entry.language === "javascript" || entry.language === "typescript").map(entry => entry.relativePath));
  const facts03 = requirements.flatMap(({ detectorId, path, capability, applicability }) => {
    if (!jsTsPaths.has(path) || applicability !== "APPLICABLE_REQUIRED") return [];
    return (KIT_SOURCE_EVIDENCE_REQUIREMENTS[detectorId]?.facts03 ?? []).flatMap(profile => {
      const declaration = profile.member === "declarationCompletenessProof";
      if (profile.member === "powerShellReferenceOriginProof" || capability !== (declaration ? "declarations" : "imports")) return [];
      return [{ ...profile, detectorId, path,
        obligation: declaration ? "LEGACY_DECLARATION_DOMAIN_WITH_RESIDUAL" as const : "EXISTING_PREDICATE" as const }];
    });
  });
  // The existing reverse-reference predicate treats non-config scriptFiles as
  // relevant origins when a file candidate family is active. B4A still decides
  // whether any candidate needs this evidence after positive references.
  const powerShellProfile = KIT_SOURCE_EVIDENCE_REQUIREMENTS["dead-code-candidate"]!.facts03!
    .find(profile => profile.member === "powerShellReferenceOriginProof")!;
  if (selected.some(({ id }) => id === "dead-code-candidate") &&
      (include.includes("package") || include.includes("tests")) &&
      (include.includes("cli") || include.includes("architecture") ||
       include.includes("package") && inventory.packageFiles.some(entry => entry.relativePath === "package.json"))) {
    for (const entry of inventory.scriptFiles) {
      if (entry.role !== "config" && /\.ps1$/i.test(entry.relativePath)) {
        facts03.push({ ...powerShellProfile, detectorId: "dead-code-candidate", path: entry.relativePath, obligation: "EXISTING_PREDICATE" });
      }
    }
  }
  return { paths: [...paths].sort(), requirements, facts03 };
}

export function requiredKitCapabilitiesForPath(requirements: readonly ApplicableKitFileRequirement[], filePath: string): KitCapabilityName[] {
  const relevant = requirements.filter((requirement) => requirement.path === filePath);
  const uncertain = relevant.find((requirement) => requirement.applicability === "UNDETERMINED");
  if (uncertain) throw new KitSourceEvidenceAcquisitionError("capability-insufficient",
    `${uncertain.detectorId} applicability for ${filePath} capability ${uncertain.capability} is undetermined.`);
  return [...new Set(relevant.filter((requirement) => requirement.applicability === "APPLICABLE_REQUIRED")
    .map((requirement) => requirement.capability))].sort();
}

// Only docs declaration matching has an authorized partial-positive route.
// Any other applicable required consumer keeps acquisition strict.
export function allowsKitPartialPositiveDeclarations(requirements: readonly ApplicableKitFileRequirement[], filePath: string): boolean {
  const required = requirements.filter(r => r.path === filePath && r.applicability === "APPLICABLE_REQUIRED");
  return required.length > 0 && required.every(r => r.detectorId === "docs-code-mismatch" && r.capability === "declarations");
}

// Filters a registry down to detectors matching the selected audit types and
// at least one selected include area. Order is preserved from the input
// registry (deterministic, not re-sorted).
export function selectDetectors(
  registry: readonly AuditDetector[],
  types: readonly AuditType[],
  include: readonly AuditIncludeArea[]
): readonly AuditDetector[] {
  const typeSet = new Set(types);
  const includeSet = new Set(include);
  return registry.filter(
    (detector) => typeSet.has(detector.auditType) && detector.supportedIncludeAreas.some((area) => includeSet.has(area))
  );
}
