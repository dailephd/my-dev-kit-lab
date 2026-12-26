/* FACTS03 wire contracts and structural checks adapted from Kit v1.16.4.
MIT License

Copyright (c) 2026 dailephd LLC

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import type { KitExactSpan as ExactAuditSpan, KitImportProof, KitSourceReferencePremise } from "./kitSourceEvidence.js";

export const AUDIT_CONTENT_MAX_BYTES = 200000;

type Facts03EmbeddedImportTarget = Omit<KitImportProof, "schemaVersion" | "status" | "selectionComplete" | "declarationProof"> & {
  schemaVersion: "1.1.0";
  status: Exclude<KitImportProof["status"], "proven-missing">;
  selectionComplete: true;
  sourceReferenceProof: {
    schemaVersion: "1.0.0";
    profile: "js-ts-selected-source-reference-v1";
    pathIdentityProfile: "selected-source-path-v1";
    snapshotId: string;
    selectionFingerprint: string;
    selectedDomainDigest: string;
    originFile: string;
    originContentSha256: string;
    importFactId: string;
    sourceSpecifier: string;
    resolutionPlatform: "win32" | "posix";
    candidateEnumerationComplete: true;
    candidateDomain: string[];
    qualifiedReference: { targetPath: string; targetContentSha256: string; referenceKind: "selected-source-reference" };
    premiseRefs: KitSourceReferencePremise[];
    reasonCode: null;
  };
};

export const POWERSHELL_REFERENCE_ORIGIN_PROFILE = 'powershell-static-reference-origin-v1'
export const POWERSHELL_PARSER_ENGINE = 'System.Management.Automation.Language.Parser'
export const POWERSHELL_DESKTOP_ASSEMBLY = 'System.Management.Automation, Version=3.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35'
export const POWERSHELL_REFERENCE_REASONS = [
  'PARSER_UNAVAILABLE', 'PARSER_UNQUALIFIED', 'UNSUPPORTED_ENCODING', 'UNSUPPORTED_PARSE_PROFILE',
  'PARSE_UNCERTAINTY', 'UNQUALIFIED_COMMAND_BINDING', 'UNQUALIFIED_PATH_BASE', 'UNQUALIFIED_PATH_BINDING',
  'UNSUPPORTED_REFERENCE_MECHANISM', 'UNQUALIFIED_PATH_IDENTITY', 'INCOMPLETE_REFERENCE_DOMAIN',
  'INCOMPLETE_SELECTION', 'REFERENCE_PREMISE_CHANGED', 'PROOF_BUDGET_EXCEEDED',
] as const
export type PowerShellReferenceReason = typeof POWERSHELL_REFERENCE_REASONS[number]
export const POWERSHELL_REFERENCE_MECHANISMS = [
  'direct-script', 'call-operator', 'dot-source', 'static-command', 'dynamic-command', 'unknown',
] as const

export interface PowerShellParserIdentity {
  engine: typeof POWERSHELL_PARSER_ENGINE
  version: string
  edition: 'Desktop'
  assemblyIdentity: string
  executableSha256: string
}

export interface PowerShellReferenceObservation {
  observationIndex: number
  commandSpan: ExactAuditSpan
  operandSpan: ExactAuditSpan | null
  mechanism: typeof POWERSHELL_REFERENCE_MECHANISMS[number]
  operand: string | null
  evaluationProfile: 'literal' | 'modeled-static-path' | 'unknown'
  qualification: 'complete' | 'partial' | 'unsupported'
  physicalState: 'present' | 'absent' | 'indeterminate'
  target: { path: string; contentSha256: string; sizeBytes: number; selectedInventoryRelation: 'selected' | 'outside-selection' | 'unknown' } | null
  selectedTargetUpperBound: string[] | null
  reasonCodes: PowerShellReferenceReason[]
}

export interface PowerShellReferenceOriginProof {
  schemaVersion: '1.0.0'
  profile: typeof POWERSHELL_REFERENCE_ORIGIN_PROFILE
  pathIdentityProfile: 'selected-source-path-v1'
  snapshotId: string
  selectionFingerprint: string
  selectedDomainDigest: string
  originFile: string
  originContentSha256: string
  originSizeBytes: number
  parser: PowerShellParserIdentity | null
  encoding: 'utf8' | 'utf8-bom' | 'unsupported' | 'unknown'
  resolutionPlatform: 'win32' | 'posix'
  observationCoverage: 'complete' | 'partial' | 'unsupported'
  observations: PowerShellReferenceObservation[]
  selectedTargetUpperBound: string[] | null
  premiseRefs: KitSourceReferencePremise[]
  reasonCodes: PowerShellReferenceReason[]
}


export const TEST_MODIFIER_PROOF_MAX_OBSERVATIONS = 1024
export const TEST_MODIFIER_PROOF_MAX_BYTES = 1024 * 1024
export const TEST_MODIFIER_PROOF_MAX_PATH_BYTES = 4096

export const DECLARATION_COMPLETENESS_PROFILE = 'js-ts-top-level-declaration-completeness-v1'
export const DECLARATION_COMPLETENESS_MAX_ENTRIES = 1024
export const DECLARATION_COMPLETENESS_MAX_BYTES = 1024 * 1024
export const DECLARATION_COMPLETENESS_REASONS = [
  'INCOMPLETE_DECLARATION_EVIDENCE',
  'MISSING_DECLARATION_FACT',
  'PARSE_UNCERTAINTY',
  'PROOF_BUDGET_EXCEEDED',
  'UNQUALIFIED_AMBIENT_REGION',
  'UNQUALIFIED_DECLARATION_BINDING',
  'UNQUALIFIED_EXPORT_ATTRIBUTION',
  'UNQUALIFIED_SOURCE_IDENTITY',
  'UNESTABLISHED_CONST_ENUM_RUNTIME',
  'UNSUPPORTED_DECLARATION_REGION',
  'UNSUPPORTED_EXECUTABLE_DECLARATION_REGION',
] as const

export const EXECUTABLE_DECLARATION_KINDS = ['class', 'const', 'enum', 'function', 'variable'] as const
export const EXPORTED_NAMED_DECLARATION_KINDS = [...EXECUTABLE_DECLARATION_KINDS, 'interface', 'type'] as const

export type DeclarationCompletenessReason = (typeof DECLARATION_COMPLETENESS_REASONS)[number]
export interface DeclarationCompletenessDimension {
  coverage: 'complete' | 'partial' | 'unsupported'
  witnessFactIds: string[]
  reasonCodes: DeclarationCompletenessReason[]
}

export type DeclarationRegionObservation = { span: ExactAuditSpan } & (
  | { classification: 'ambient' | 'type-only'; reasonCode: null }
  | { classification: 'unsupported'; reasonCode: DeclarationCompletenessReason }
)

export interface DeclarationCompletenessProof {
  schemaVersion: '1.0.0'
  profile: typeof DECLARATION_COMPLETENESS_PROFILE
  pathIdentityProfile: 'selected-source-path-v1'
  snapshotId: string
  selectionFingerprint: string
  selectedDomainDigest: string
  originFile: string
  originContentSha256: string
  scope: 'named-top-level'
  executableDeclarations: DeclarationCompletenessDimension
  exportedNamedDeclarations: DeclarationCompletenessDimension
  regionObservations: DeclarationRegionObservation[]
  reasonCodes: DeclarationCompletenessReason[]
}

export function compareDeclarationRegions(a: DeclarationRegionObservation, b: DeclarationRegionObservation): number {
  const span = a.span.startLine - b.span.startLine || a.span.startColumn - b.span.startColumn ||
    a.span.endLine - b.span.endLine || a.span.endColumn - b.span.endColumn
  const left = a.reasonCode ?? a.classification
  const right = b.reasonCode ?? b.classification
  return span || (left < right ? -1 : left > right ? 1 : 0)
}


export const RESOURCE_REFERENCE_PROFILE = 'js-ts-resource-reference-v1'
export const RESOURCE_REFERENCE_REASON_CODES = [
  'UNQUALIFIED_RESOURCE_REFERENCE', 'UNSUPPORTED_RESOURCE_KIND', 'UNQUALIFIED_CONFIGURATION',
  'UNQUALIFIED_RESOURCE_ROUTE', 'UNQUALIFIED_MAPPING_TARGET', 'UNQUALIFIED_PATH_IDENTITY',
  'RESOURCE_PROBE_FAILED', 'RESOURCE_CONTENT_IDENTITY_UNAVAILABLE', 'INCOMPLETE_SELECTION',
  'RECORDED_TARGET_CONFLICT', 'REFERENCE_PREMISE_CHANGED', 'REFERENCE_RESPONSE_BUDGET_EXCEEDED',
] as const

export type ResourceReferenceReason = typeof RESOURCE_REFERENCE_REASON_CODES[number]

export type ResourceCandidateObservation = { path: string } & (
  | { state: 'file'; contentSha256: string; sizeBytes: number }
  | { state: 'absent' | 'directory' | 'unknown'; contentSha256: null; sizeBytes: null }
)

export interface ResourceReferenceProof {
  schemaVersion: '1.0.0'
  profile: typeof RESOURCE_REFERENCE_PROFILE
  pathIdentityProfile: 'selected-source-path-v1'
  snapshotId: string
  selectionFingerprint: string
  selectedDomainDigest: string
  originFile: string
  originContentSha256: string
  importFactId: string
  originSpan: ExactAuditSpan
  sourceSpecifier: string
  resolutionPlatform: 'win32' | 'posix'
  resolutionMode: 'legacy' | 'bundler-esm' | 'nodenext-esm' | null
  routeKind: 'relative' | 'configured' | 'unknown'
  resourceKind: 'json' | 'css' | 'unknown'
  candidateObservations: ResourceCandidateObservation[]
  routeComplete: boolean
  physicalState: 'present' | 'absent' | 'indeterminate'
  target: {
    path: string
    contentSha256: string
    sizeBytes: number
    selectedInventoryRelation: 'selected' | 'outside-selection' | 'unknown'
  } | null
  selectedExecutableTargetUpperBound: [] | null
  loaderSemantics: 'not-established'
  premiseRefs: KitSourceReferencePremise[]
  reasonCodes: ResourceReferenceReason[]
}


export const PACKAGE_REFERENCE_PROFILE = 'js-ts-package-reference-v1'
export const PACKAGE_REFERENCE_REASON_CODES = [
  'UNQUALIFIED_CONFIGURATION', 'UNSUPPORTED_RESOLUTION_MODE', 'UNQUALIFIED_REFERENCE_KIND',
  'UNQUALIFIED_LOCAL_SHADOWING', 'UNQUALIFIED_PACKAGE_SCOPE', 'UNQUALIFIED_PACKAGE_IDENTITY',
  'UNSUPPORTED_PACKAGE_ROUTE', 'UNSUPPORTED_PACKAGE_CONDITION', 'COMPILER_ROUTE_UNRESOLVED',
  'VALUE_ROUTE_UNRESOLVED', 'UNQUALIFIED_PATH_IDENTITY', 'INCOMPLETE_SELECTION',
  'RECORDED_TARGET_CONFLICT', 'REFERENCE_PREMISE_CHANGED', 'REFERENCE_RESPONSE_BUDGET_EXCEEDED',
] as const

export type PackageReferenceReason = typeof PACKAGE_REFERENCE_REASON_CODES[number]


export type PackageReferenceRoute =
  | { role: 'compiler' | 'value'; status: 'indeterminate'; reasonCode: PackageReferenceReason }
  | { role: 'value'; status: 'qualified'; entryKind: 'builtin'; builtinSpecifier: string }
  | ({ status: 'qualified'; path: string; contentSha256: string; selectedDomainRelation: 'selected' | 'outside-selection' | 'unknown' } &
    ({ role: 'compiler'; entryKind: 'source' | 'declaration' } | { role: 'value'; entryKind: 'value' }))

export interface PackageReferenceProof {
  schemaVersion: '1.0.0'
  profile: typeof PACKAGE_REFERENCE_PROFILE
  pathIdentityProfile: 'selected-source-path-v1'
  snapshotId: string
  selectionFingerprint: string
  selectedDomainDigest: string
  originFile: string
  originContentSha256: string
  importFactId: string
  originSpan: ExactAuditSpan
  sourceSpecifier: string
  resolutionPlatform: 'win32' | 'posix'
  resolutionMode: 'bundler-esm' | 'nodenext-esm' | null
  compilerVersion: string
  nodeVersion: string
  referenceKind: 'type-only' | 'value-bearing' | 'unknown'
  routeKind: 'configured-local' | 'package-imports' | 'package-self-reference' | 'installed-package' | 'node-builtin' | 'unknown'
  packageScope: string | null
  packageName: string | null
  packageRoot: string | null
  packageVersion: string | null
  routes: PackageReferenceRoute[]
  routeCompleteness: 'complete' | 'partial' | 'unsupported'
  selectedTargetUpperBound: string[] | null
  premiseRefs: KitSourceReferencePremise[]
  reasonCodes: PackageReferenceReason[]
}


export const DESTINATION_DOMAIN_PROFILE = 'js-ts-finite-destination-domain-v1'
export const DESTINATION_DOMAIN_REASONS = [
  'UNSUPPORTED_EXPRESSION', 'UNKNOWN_RUNTIME_VALUE', 'UNQUALIFIED_BINDING', 'UNSUPPORTED_PATH_OPERATION',
  'PATH_IDENTITY_UNCERTAIN', 'INCOMPLETE_REFERENCE_PROFILE', 'DOMAIN_LIMIT_EXCEEDED', 'QUERY_BUDGET_EXCEEDED',
  'UNQUALIFIED_DESTINATION', 'UNSUPPORTED_RUNTIME_SPECIFIER', 'STATIC_MODEL_ONLY', 'INCOMPLETE_SELECTION',
  'REFERENCE_PREMISE_CHANGED', 'RECORDED_TARGET_CONFLICT',
] as const
export type DestinationDomainReason = typeof DESTINATION_DOMAIN_REASONS[number]

type ReferenceIdentityFields = 'schemaVersion' | 'profile' | 'pathIdentityProfile' | 'snapshotId' |
  'selectionFingerprint' | 'selectedDomainDigest' | 'originFile' | 'originContentSha256' |
  'importFactId' | 'originSpan' | 'sourceSpecifier' | 'resolutionPlatform'
export type PackageRouteEvidence = Omit<PackageReferenceProof, ReferenceIdentityFields | 'premiseRefs'>
export type ResourceRouteEvidence = Omit<ResourceReferenceProof, ReferenceIdentityFields | 'premiseRefs'>

export interface DestinationOperandPremise {
  type: 'source-span'
  filePath: string
  contentSha256: string
  span: ExactAuditSpan
  role: 'operand' | 'binding' | 'operation' | 'guard'
}

export type DestinationPhysicalEntry = ResourceCandidateObservation & {
  entryKind: 'source' | 'declaration' | 'value' | 'json' | 'css' | 'unknown'
  selectedInventoryRelation: 'selected' | 'outside-selection' | 'unknown'
}

export interface DestinationAlternative {
  alternativeIndex: number
  value: string
  valueKind: 'module-specifier' | 'physical-path' | 'file-url'
  premiseIndexes: number[]
  destinationKind: 'selected-source' | 'package' | 'resource' | 'builtin' | 'unknown'
  qualification: 'complete' | 'partial' | 'unsupported'
  selectedSourceWitnesses: { path: string; contentSha256: string }[]
  physicalEntries: DestinationPhysicalEntry[]
  selectedTargetUpperBound: string[] | null
  resolutionPremiseRefs: KitSourceReferencePremise[]
  routeEvidence: ({ kind: 'package' } & PackageRouteEvidence) | ({ kind: 'resource' } & ResourceRouteEvidence) | null
  reasonCodes: DestinationDomainReason[]
}

export interface DestinationDomainProof {
  schemaVersion: '1.0.0'
  profile: typeof DESTINATION_DOMAIN_PROFILE
  pathIdentityProfile: 'selected-source-path-v1'
  snapshotId: string
  selectionFingerprint: string
  selectedDomainDigest: string
  originFile: string
  originContentSha256: string
  importExpressionFactId: string
  originSpan: ExactAuditSpan
  operandSpan: ExactAuditSpan
  resolutionPlatform: 'win32' | 'posix'
  evaluationProfile: 'bounded-string' | 'bounded-static-path' | 'mixed' | 'unknown'
  operandCompleteness: 'complete' | 'modeled' | 'incomplete'
  operandPremiseRefs: DestinationOperandPremise[]
  alternatives: DestinationAlternative[]
  selectedTargetUpperBound: string[] | null
  reasonCodes: DestinationDomainReason[]
}

export interface TestModifierObservation {
  modifier: 'skip' | 'only'
  calleeSpan: ExactAuditSpan
  callSpan: ExactAuditSpan
}


export const TEST_MODIFIER_CHAIN_PROFILE = 'js-ts-playwright-binding-chain-modifiers-v1'
export const TEST_MODIFIER_CHAIN_MAX_TRANSITIONS = 32
export const TEST_MODIFIER_CHAIN_MAX_FILES = 64
export const TEST_MODIFIER_CHAIN_REASONS = [
  "UNQUALIFIED_RUNNER_BINDING", "UNQUALIFIED_WRAPPER_REFERENCE", "UNSUPPORTED_MODIFIER_FORM",
  "UNRESOLVED_BINDING_USE", "INCOMPLETE_SOURCE_ANALYSIS", "PROOF_BUDGET_EXCEEDED",
  'UNQUALIFIED_EXPORT_TRANSITION',
  'RUNNER_BINDING_CYCLE',
  'REFERENCE_PREMISE_CHANGED',
] as const

export type TestModifierChainReason = (typeof TEST_MODIFIER_CHAIN_REASONS)[number]

export interface TestModifierBindingIdentity {
  path: string
  name: string
  bindingKind: 'local' | 'exported'
  span: ExactAuditSpan
}

type TestModifierBindingTransition = {
  fromBinding: TestModifierBindingIdentity
  toBinding: TestModifierBindingIdentity
}

export type TestModifierChainTransition = TestModifierBindingTransition & (
  | { kind: 'extend'; initializerSpan: ExactAuditSpan; receiverSpan: ExactAuditSpan }
  | { kind: 'local-export'; exportSpan: ExactAuditSpan; exportFactId: string }
  | { kind: 'import'; importSpan: ExactAuditSpan; importFactId: string; importTargetProof: Facts03EmbeddedImportTarget }
  | { kind: 're-export'; exportSpan: ExactAuditSpan; exportFactId: string; importTargetProof: Facts03EmbeddedImportTarget }
)

export interface TestModifierChain {
  chainIndex: number
  root: {
    binding: TestModifierBindingIdentity
    importFactId: string
    sourceSpecifier: '@playwright/test'
    importedName: 'test'
  }
  transitions: TestModifierChainTransition[]
  consumerBinding: TestModifierBindingIdentity
}

export interface TestModifierChainProof {
  schemaVersion: '1.0.0'
  profile: typeof TEST_MODIFIER_CHAIN_PROFILE
  pathIdentityProfile: 'selected-source-path-v1'
  snapshotId: string
  selectionFingerprint: string
  selectedDomainDigest: string
  originFile: string
  originContentSha256: string
  coverage: 'complete' | 'partial' | 'unsupported'
  participatingFiles: Array<{ path: string; contentSha256: string; sizeBytes: number }>
  chains: TestModifierChain[]
  observations: Array<TestModifierObservation & { chainIndex: number }>
  reasonCodes: TestModifierChainReason[]
}

export function compareTestModifierObservations(a: TestModifierObservation, b: TestModifierObservation): number {
  return a.calleeSpan.startLine - b.calleeSpan.startLine ||
    a.calleeSpan.startColumn - b.calleeSpan.startColumn ||
    a.calleeSpan.endLine - b.calleeSpan.endLine ||
    a.calleeSpan.endColumn - b.calleeSpan.endColumn ||
    (a.modifier < b.modifier ? -1 : a.modifier > b.modifier ? 1 : 0)
}
