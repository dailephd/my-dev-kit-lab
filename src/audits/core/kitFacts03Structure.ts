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
import { isBuiltin } from 'node:module'
import { posix, win32 } from 'node:path'
import {
  closedReferenceObject, KitSourceEvidenceAcquisitionError, referencePath, sha256Hex,
  spanContains, validateKitRelativePath, validateKitImportProof, validateKitOrdinarySourceReference,
  validateSourceReferencePremises,
} from './kitSourceEvidence.js'
import type { Facts03ValidationContext, KitExactSpan as ExactAuditSpan, KitFact, KitFileRecord, KitSourceEvidence } from './kitSourceEvidence.js'
import type { Facts03SupplementRequest } from './kitSourceProvider.js'
import {
  AUDIT_CONTENT_MAX_BYTES,
  compareDeclarationRegions, compareTestModifierObservations,
  DECLARATION_COMPLETENESS_MAX_ENTRIES,
  DECLARATION_COMPLETENESS_PROFILE, DECLARATION_COMPLETENESS_REASONS,
  DESTINATION_DOMAIN_PROFILE, DESTINATION_DOMAIN_REASONS,
  EXECUTABLE_DECLARATION_KINDS, EXPORTED_NAMED_DECLARATION_KINDS,
  PACKAGE_REFERENCE_PROFILE, PACKAGE_REFERENCE_REASON_CODES,
  POWERSHELL_DESKTOP_ASSEMBLY, POWERSHELL_PARSER_ENGINE, POWERSHELL_REFERENCE_MECHANISMS,
  POWERSHELL_REFERENCE_ORIGIN_PROFILE, POWERSHELL_REFERENCE_REASONS,
  RESOURCE_REFERENCE_PROFILE, RESOURCE_REFERENCE_REASON_CODES,
  TEST_MODIFIER_CHAIN_MAX_FILES, TEST_MODIFIER_CHAIN_MAX_TRANSITIONS, TEST_MODIFIER_CHAIN_PROFILE,
  TEST_MODIFIER_CHAIN_REASONS, TEST_MODIFIER_PROOF_MAX_BYTES, TEST_MODIFIER_PROOF_MAX_OBSERVATIONS,
  TEST_MODIFIER_PROOF_MAX_PATH_BYTES,
} from './kitFacts03Wire.js'
import type {
  DeclarationCompletenessProof, DeclarationRegionObservation, DestinationDomainProof,
  PackageReferenceProof, PowerShellReferenceOriginProof, ResourceReferenceProof,
  TestModifierBindingIdentity, TestModifierChainProof, TestModifierObservation,
} from './kitFacts03Wire.js'

type Obj = Record<string, unknown>
const SHA256_PATTERN = /^[0-9a-f]{64}$/
const MAX_TEXT_CHARS = 4096
function fail(label: string, reason: string): never {
  throw new KitSourceEvidenceAcquisitionError('artifact-invalid', label + ' ' + reason)
}
function requireObj(value: unknown, label: string): Obj {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(label, 'must be an object')
  return value as Obj
}
function requireClosed(value: Obj, label: string, keys: readonly string[]): void {
  closedReferenceObject(value, keys, label)
}
function requirePath(value: unknown, label: string): string {
  return validateKitRelativePath(value, label)
}

function requireArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(path, 'must be an array')
  if (Object.keys(value).length !== value.length) fail(path, 'requires a dense array')
  return value
}

function requireText(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_TEXT_CHARS) {
    fail(path, 'must be a non-empty bounded string')
  }
  return value
}

function requireBool(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') fail(path, 'must be a boolean')
  return value
}

function isNonNegInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function requireNonNegInt(value: unknown, path: string): number {
  if (!isNonNegInt(value)) fail(path, 'must be a nonnegative integer')
  return value
}

function requireOneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    fail(path, 'is not an allowed value')
  }
  return value as T
}


function requireSha(value: unknown, path: string): string {
  if (typeof value !== 'string' || !SHA256_PATTERN.test(value)) fail(path, 'must be a lowercase SHA-256 hex string')
  return value
}

function requireNullable<T>(value: unknown, path: string, check: (v: unknown, p: string) => T): T | null {
  return value === null ? null : check(value, path)
}

function requireStringArray(value: unknown, path: string, unique: boolean): string[] {
  const arr = requireArray(value, path)
  const seen = new Set<string>()
  arr.forEach((item, i) => {
    const text = requireText(item, `${path}[${i}]`)
    if (unique) {
      if (seen.has(text)) fail(`${path}[${i}]`, 'is duplicated')
      seen.add(text)
    }
  })
  return arr as string[]
}

function validateSpan(value: unknown, path: string, expectedPath: string): void {
  const span = requireObj(value, path)
  requireClosed(span, path, ['path', 'startLine', 'startColumn', 'endLine', 'endColumn'])
  if (requirePath(span.path, `${path}.path`) !== expectedPath) fail(`${path}.path`, 'must match the owning file path')
  const startLine = span.startLine
  if (typeof startLine !== 'number' || !Number.isInteger(startLine) || startLine < 1) {
    fail(`${path}.startLine`, 'must be a positive integer')
  }
  const startColumn = requireNullable(span.startColumn, `${path}.startColumn`, requireNonNegInt)
  const endLine = requireNullable(span.endLine, `${path}.endLine`, requireNonNegInt)
  const endColumn = requireNullable(span.endColumn, `${path}.endColumn`, requireNonNegInt)
  if (endLine !== null && endLine < startLine) fail(`${path}.endLine`, 'must not precede startLine')
  if (endColumn !== null && endLine === null) fail(`${path}.endColumn`, 'requires endLine')
  if (endLine === startLine && startColumn !== null && endColumn !== null && endColumn < startColumn) {
    fail(`${path}.endColumn`, 'must not precede startColumn on the same line')
  }
}

// --- facts -----------------------------------------------------------------

function validatePowerShellReferenceOriginProof(page: Obj, file: KitFileRecord, artifact: KitSourceEvidence): asserts page is Obj & { powerShellReferenceOriginProof: PowerShellReferenceOriginProof } {
  const at = '$.powerShellReferenceOriginProof'
  const proof = requireObj(page.powerShellReferenceOriginProof, at)
  const identities = {
    schemaVersion: '1.0.0', profile: POWERSHELL_REFERENCE_ORIGIN_PROFILE, pathIdentityProfile: 'selected-source-path-v1',
    originFile: file.path, originContentSha256: file.contentSha256, originSizeBytes: file.sizeBytes, snapshotId: page.snapshotId,
  }
  const keys = [...Object.keys(identities), 'selectionFingerprint', 'selectedDomainDigest', 'parser', 'encoding',
    'resolutionPlatform', 'observationCoverage', 'observations', 'selectedTargetUpperBound', 'premiseRefs', 'reasonCodes']
  requireClosed(proof, at, keys)
  for (const [key, expected] of Object.entries(identities)) {
    if (proof[key] !== expected) fail(at + '.' + key, 'does not match the page identity')
  }
  const origin = requirePath(proof.originFile, at + '.originFile')
  if (!/\.ps1$/i.test(origin)) fail(at + '.originFile', 'requires a selected .ps1 file')
  requireSha(proof.originContentSha256, at + '.originContentSha256')
  requireNonNegInt(proof.originSizeBytes, at + '.originSizeBytes')
  requireSha(proof.selectionFingerprint, at + '.selectionFingerprint')
  requireSha(proof.selectedDomainDigest, at + '.selectedDomainDigest')
  const selected = new Map(artifact.inventory.map(entry => [entry.path, entry]))
  const inventoryComplete = completeSelection(artifact)
  {
    const entry = selected?.get(origin)
    if (artifact.artifactSchemaVersion !== '1.2.0' || artifact.snapshotId !== proof.snapshotId ||
        artifact.source.selectionFingerprint !== proof.selectionFingerprint ||
        declarationSelectedDomainDigest(artifact) !== proof.selectedDomainDigest ||
        !entry || entry.contentSha256 !== proof.originContentSha256 || entry.sizeBytes !== proof.originSizeBytes) {
      fail(at, 'does not match the authenticated artifact and origin')
    }
  }
  const platform = requireOneOf(proof.resolutionPlatform, ['win32', 'posix'], at)
  const encoding = requireOneOf(proof.encoding, ['utf8', 'utf8-bom', 'unsupported', 'unknown'], at)
  const coverage = requireOneOf(proof.observationCoverage, ['complete', 'partial', 'unsupported'], at)
  const observations = requireArray(proof.observations, at + '.observations')
  const { premiseRefs, states, premises } = validateReferencePremises(proof.premiseRefs, artifact, platform)
  if (observations.length > TEST_MODIFIER_PROOF_MAX_OBSERVATIONS) fail(at, 'exceeds the observation budget')
  const readReasons = (value: unknown, label: string) => {
    const reasons = requireArray(value, label).map(reason => requireOneOf(reason, POWERSHELL_REFERENCE_REASONS, label))
    if (reasons.some((reason, i) => i > 0 && reason <= reasons[i - 1])) fail(label, 'requires unique sorted reasons')
    return reasons
  }
  const reasons = readReasons(proof.reasonCodes, at + '.reasonCodes')
  const open = reasons.includes('INCOMPLETE_REFERENCE_DOMAIN')
  if (open !== (proof.selectedTargetUpperBound === null) ||
      !open && (coverage !== 'complete' || observations.length !== 0 || reasons.length !== 0 ||
        requireArray(proof.selectedTargetUpperBound, at).length !== 0) ||
      reasons.includes('INCOMPLETE_SELECTION') === inventoryComplete) {
    fail(at, 'has inconsistent domain or selection completeness')
  }
  if (proof.parser !== null) {
    const parser = requireObj(proof.parser, at + '.parser')
    const fields = ['engine', 'version', 'edition', 'assemblyIdentity', 'executableSha256']
    requireClosed(parser, at + '.parser', fields)
    if (platform !== 'win32' || parser.engine !== POWERSHELL_PARSER_ENGINE || parser.edition !== 'Desktop' ||
        parser.assemblyIdentity !== POWERSHELL_DESKTOP_ASSEMBLY || !/^5\.1\.\d{1,8}\.\d{1,8}$/.test(requireText(parser.version, at)) ||
        (encoding !== 'utf8' && encoding !== 'utf8-bom')) fail(at + '.parser', 'does not identify the supported parser profile')
    requireSha(parser.executableSha256, at + '.parser.executableSha256')
  }
  if (coverage !== 'unsupported' && Number(proof.originSizeBytes) > AUDIT_CONTENT_MAX_BYTES ||
      coverage !== 'unsupported' && proof.parser === null ||
      coverage === 'unsupported' && (observations.length > 0 || !reasons.some(reason => [
        'PARSER_UNAVAILABLE', 'PARSER_UNQUALIFIED', 'UNSUPPORTED_ENCODING', 'UNSUPPORTED_PARSE_PROFILE', 'PARSE_UNCERTAINTY',
        'UNQUALIFIED_PATH_IDENTITY', 'PROOF_BUDGET_EXCEEDED',
      ].includes(reason))) ||
      coverage === 'partial' && !reasons.includes('PARSE_UNCERTAINTY') ||
      (encoding === 'unsupported') !== reasons.includes('UNSUPPORTED_ENCODING') ||
      proof.parser !== null && reasons.some(reason => reason === 'PARSER_UNAVAILABLE' || reason === 'PARSER_UNQUALIFIED' ||
        reason === 'UNSUPPORTED_PARSE_PROFILE' || reason === 'UNSUPPORTED_ENCODING')) {
    fail(at, 'has inconsistent parser coverage')
  }
  const used = new Set<string>()
  const fsPath = platform === 'win32' ? win32 : posix
  const physicalPath = (operand: string, label: string): string => {
    const absolute = platform === 'win32' ? operand.replaceAll('\\', '/') : operand
    const match = /^(?:[a-z]:)?\/(.+)$/i.exec(absolute)
    if (!match || /[:*?[\]\\\0-\x1f]/u.test(match[1]) ||
        match[1].split('/').some(part => !part || part === '.' || part === '..')) {
      fail(label, 'requires an ordinary exact physical path')
    }
    return fsPath.relative(artifact.source.projectRoot, operand).split(fsPath.sep).join('/')
  }
  let previous: ExactAuditSpan | undefined
  const compareSpans = (a: ExactAuditSpan, b: ExactAuditSpan) =>
    a.startLine - b.startLine || a.startColumn - b.startColumn || a.endLine - b.endLine || a.endColumn - b.endColumn
  for (const [i, raw] of observations.entries()) {
    const label = at + '.observations[' + i + ']'
    const row = requireObj(raw, label)
    const fields = ['observationIndex', 'commandSpan', 'operandSpan', 'mechanism', 'operand', 'evaluationProfile',
      'qualification', 'physicalState', 'target', 'selectedTargetUpperBound', 'reasonCodes']
    requireClosed(row, label, fields)
    const span = requireExactModifierSpan(row.commandSpan, label + '.commandSpan', origin)
    if (row.observationIndex !== i || previous && compareSpans(previous, span) >= 0) fail(label, 'requires ordered unique AST spans')
    previous = span
    const operandSpan = requireNullable(row.operandSpan, label, value => requireExactModifierSpan(value, label + '.operandSpan', origin))
    const mechanism = requireOneOf(row.mechanism, POWERSHELL_REFERENCE_MECHANISMS, label)
    const evaluation = requireOneOf(row.evaluationProfile, ['literal', 'modeled-static-path', 'unknown'], label)
    const operand = requireNullable(row.operand, label, value => {
      if (typeof value !== 'string' || Buffer.byteLength(value) > TEST_MODIFIER_PROOF_MAX_PATH_BYTES) fail(label, 'requires a bounded operand')
      return value
    })
    const qualification = requireOneOf(row.qualification, ['complete', 'partial', 'unsupported'], label)
    const state = requireOneOf(row.physicalState, ['present', 'absent', 'indeterminate'], label)
    const rowReasons = readReasons(row.reasonCodes, label)
    if (operandSpan && !containsModifierSpan(span, operandSpan) ||
        (operand === null) !== (evaluation === 'unknown') || operand !== null && operandSpan === null ||
        evaluation === 'modeled-static-path' && (!rowReasons.includes('UNQUALIFIED_PATH_BINDING') ||
          (mechanism !== 'call-operator' && mechanism !== 'dot-source')) ||
        rowReasons.some(reason => !reasons.includes(reason)) || (qualification === 'complete') !== (rowReasons.length === 0) ||
        coverage === 'partial' && (state !== 'indeterminate' || !rowReasons.includes('PARSE_UNCERTAINTY'))) {
      fail(label, 'has inconsistent operand, coverage or qualification')
    }
    if (state === 'indeterminate') {
      if (row.target !== null || row.selectedTargetUpperBound !== null || qualification === 'complete') fail(label, 'has unqualified target evidence')
      continue
    }
    if (!operand || !/\.ps1$/i.test(operand) || !fsPath.isAbsolute(operand) ||
        (platform === 'win32' ? !/^[a-z]:[/\\]/i.test(operand) : !/^\/[^/]/.test(operand)) ||
        mechanism === 'static-command' || mechanism === 'dynamic-command' || mechanism === 'unknown' ||
        qualification === 'unsupported') fail(label, 'requires a supported physical path observation')
    const destination = physicalPath(operand, label)
    requireModifierPath(destination, label)
    const matchesOperand = (entry: string) => destination === entry
    const target = requireNullable(row.target, label, requireObj)
    let bound: string[] | null = null
    if (state === 'present') {
      if (!target) fail(label, 'requires an authenticated target')
      const targetKeys = ['path', 'contentSha256', 'sizeBytes', 'selectedInventoryRelation']
      requireClosed(target, label, targetKeys)
      const entry = requireModifierPath(target.path, label)
      const digest = requireSha(target.contentSha256, label)
      const size = requireNonNegInt(target.sizeBytes, label)
      const relation = requireOneOf(target.selectedInventoryRelation, ['selected', 'outside-selection', 'unknown'], label)
      const indexed = selected?.get(entry)
      if (!matchesOperand(entry) || size > AUDIT_CONTENT_MAX_BYTES ||
          states.get('candidate\0' + entry) !== 'file' || premises.get('candidate\0' + entry) !== digest ||
          selected && (indexed ? relation !== 'selected' || indexed.contentSha256 !== digest || indexed.sizeBytes !== size :
            relation !== (inventoryComplete ? 'outside-selection' : 'unknown'))) fail(label, 'has inconsistent physical or selected identity')
      used.add(entry)
      bound = relation === 'selected' ? [entry] : relation === 'outside-selection' ? [] : null
    } else {
      if (target !== null || states.get('candidate\0' + destination) !== 'absent' || selected.has(destination)) {
        fail(label, 'requires a qualified absent premise')
      }
      used.add(destination)
      bound = inventoryComplete ? [] : null
    }
    if (evaluation === 'modeled-static-path') bound = null
    if (JSON.stringify(row.selectedTargetUpperBound) !== JSON.stringify(bound)) fail(label, 'has an inconsistent per-observation bound')
  }
  for (const raw of premiseRefs) {
    const premise = raw
    if (premise.role !== 'candidate' || premise.state === 'directory' ||
        !used.has(premise.path as string)) fail(at, 'contains an inapplicable destination premise')
  }
}

function declarationSelectedDomainDigest(artifact: KitSourceEvidence): string {
  return sha256Hex(JSON.stringify(artifact.inventory.map(file => file.path).sort()))
}

function validateDeclarationCompletenessProof(
  page: Obj, file: KitFileRecord, artifact: KitSourceEvidence,
): asserts page is Obj & { declarationCompletenessProof: DeclarationCompletenessProof } {
  const at = '$.declarationCompletenessProof'
  const proof = requireObj(page.declarationCompletenessProof, at)
  const keys = ['schemaVersion', 'profile', 'pathIdentityProfile', 'scope', 'snapshotId', 'selectionFingerprint',
    'selectedDomainDigest', 'originFile', 'originContentSha256', 'executableDeclarations', 'exportedNamedDeclarations',
    'regionObservations', 'reasonCodes']
  requireClosed(proof, at, keys)
  if (proof.schemaVersion !== '1.0.0' || proof.profile !== DECLARATION_COMPLETENESS_PROFILE ||
      proof.pathIdentityProfile !== 'selected-source-path-v1' || proof.scope !== 'named-top-level') {
    fail(at, 'has an unsupported schema, profile or scope')
  }
  if ((file.language !== 'typescript' && file.language !== 'javascript') ||
      (file.status !== 'parsed' && file.status !== 'partial') || typeof file.sizeBytes !== 'number') fail(at, 'requires an eligible JS/TS file')
  const origin = requireModifierPath(requirePath(proof.originFile, at + '.originFile'), at + '.originFile')
  const selection = requireSha(proof.selectionFingerprint, at + '.selectionFingerprint')
  const digest = requireSha(proof.selectedDomainDigest, at + '.selectedDomainDigest')
  const hash = requireSha(proof.originContentSha256, at + '.originContentSha256')
  if (proof.snapshotId !== page.snapshotId || origin !== file.path || hash !== file.contentSha256) {
    fail(at, 'must match the file page identity')
  }
  const selected = artifact.inventory.find(candidate => candidate.path === origin)
  if ((!selected || artifact.artifactSchemaVersion !== page.schemaVersion || selected.contentSha256 !== hash ||
      (artifact.fileEvidence.get(origin)?.facts.length ?? 0) !== page.totalItems || selected.sizeBytes !== file.sizeBytes || selected.lineCount !== file.lineCount ||
      selected.status !== file.status || selected.language !== file.language ||
      artifact.snapshotId !== proof.snapshotId || artifact.source.selectionFingerprint !== selection ||
      declarationSelectedDomainDigest(artifact) !== digest)) fail(at, 'must match the authenticated artifact and selected file')

  const facts = new Map((artifact.fileEvidence.get(origin)?.facts ?? []).map(fact => [fact.id, fact]))

  const checkedSpan = (value: unknown, path: string) => {
    const span = requireExactModifierSpan(value, path, origin)
    const size = file.sizeBytes as number
    if (span.endLine > size + 1 || span.startColumn > size || span.endColumn > size) fail(path, 'is outside the source bounds')
    return span
  }
  const reasons = (value: unknown, path: string): string[] => {
    const list = requireArray(value, path)
    if (list.length > DECLARATION_COMPLETENESS_REASONS.length) fail(path, 'exceeds the reason budget')
    return list.map((item, index) => {
      const reason = requireOneOf(item, DECLARATION_COMPLETENESS_REASONS, path)
      if (index && reason <= String(list[index - 1])) fail(path, 'must be sorted and unique')
      return reason
    })
  }
  const witnessSpans = { executableDeclarations: [] as ExactAuditSpan[], exportedNamedDeclarations: [] as ExactAuditSpan[] }
  const dimension = (key: 'executableDeclarations' | 'exportedNamedDeclarations', kinds: readonly string[]) => {
    const path = at + '.' + key
    const claim = requireObj(proof[key], path)
    const keys = ['coverage', 'witnessFactIds', 'reasonCodes']
    requireClosed(claim, path, keys)
    const coverage = requireOneOf(claim.coverage, ['complete', 'partial', 'unsupported'], path + '.coverage')
    const codes = reasons(claim.reasonCodes, path + '.reasonCodes')
    const witnesses = requireArray(claim.witnessFactIds, path + '.witnessFactIds')
    if ((coverage === 'complete') !== (codes.length === 0) || coverage === 'unsupported' && witnesses.length ||
        witnesses.length > Math.min(DECLARATION_COMPLETENESS_MAX_ENTRIES, page.totalItems as number)) {
      fail(path, 'has inconsistent coverage or exceeds the witness budget')
    }
    if (coverage === 'complete' && (file.capabilities as Obj)['source-ranges'] !== 'complete') {
      fail(path, 'requires complete source ranges')
    }
    for (const [index, raw] of witnesses.entries()) {
      const id = requireText(raw, path + '.witnessFactIds')
      const prefix = 'audit-fact:' + encodeURIComponent(origin) + '#declaration#'
      const position = /^([1-9]\d*)#(0|[1-9]\d*)#(0|[1-9]\d*)$/.exec(id.slice(prefix.length))
      if (!id.startsWith(prefix) || !position || Number(position[1]) > (file.sizeBytes as number) + 1 ||
          Number(position[2]) > (file.sizeBytes as number) || !Number.isSafeInteger(Number(position[3])) ||
          (index > 0 && id <= String(witnesses[index - 1]))) {
        fail(path, 'witness IDs must be valid, sorted and unique')
      }
      const fact = facts.get(id)
      if (!fact) fail(path, 'witness is missing from the file inventory')
      if (fact.kind !== 'declaration' || fact.extractionMethod !== 'typescript-ast' ||
          typeof fact.symbolId !== 'string' || fact.ownerKey || !kinds.includes(String(fact.declarationKind)) ||
          key === 'exportedNamedDeclarations' && (fact.exported !== true || fact.exportOrigin !== 'declared-export')) {
        fail(path, 'witness is not an eligible declaration fact')
      }
      const simpleId = 'symbol:' + origin + '#' + fact.name
      const qualifiedPrefix = 'symbolq:' + encodeURIComponent(origin) + '##' + encodeURIComponent(fact.name ?? '') + '#'
      const ordinal = fact.symbolId.slice(qualifiedPrefix.length)
      if (!fact.name || (fact.symbolId !== simpleId && (!fact.symbolId.startsWith(qualifiedPrefix) ||
          !/^(0|[1-9]\d*)$/.test(ordinal) || !Number.isSafeInteger(Number(ordinal))))) {
        fail(path, 'witness must bind the named top-level declaration')
      }
      const span = checkedSpan(fact.span, path + '.witnessFactIds')
      if (span.startLine !== Number(position[1]) || span.startColumn !== Number(position[2])) fail(path, 'witness ID does not match its span')
      witnessSpans[key].push(span)
    }
    return codes
  }
  const executable = dimension('executableDeclarations', EXECUTABLE_DECLARATION_KINDS)
  const exported = dimension('exportedNamedDeclarations', EXPORTED_NAMED_DECLARATION_KINDS)
  const aggregate = [...new Set([...executable, ...exported])].sort()
  if (!sameMembers(reasons(proof.reasonCodes, at + '.reasonCodes'), aggregate) ||
      executable.includes('UNQUALIFIED_EXPORT_ATTRIBUTION') ||
      exported.some(reason => reason === 'UNESTABLISHED_CONST_ENUM_RUNTIME' || reason === 'UNSUPPORTED_EXECUTABLE_DECLARATION_REGION') ||
      ['PARSE_UNCERTAINTY', 'UNQUALIFIED_AMBIENT_REGION', 'UNSUPPORTED_DECLARATION_REGION'].some(reason =>
        executable.includes(reason) !== exported.includes(reason))) {
    fail(at, 'has inconsistent reasons for the admitted dimensions')
  }

  const regions = requireArray(proof.regionObservations, at + '.regionObservations')
  if (regions.length > DECLARATION_COMPLETENESS_MAX_ENTRIES) fail(at, 'exceeds the region budget')
  let previous: DeclarationRegionObservation | undefined
  for (const [index, item] of regions.entries()) {
    const path = at + '.regionObservations[' + index + ']'
    const region = requireObj(item, path)
    const keys = ['span', 'classification', 'reasonCode']
    requireClosed(region, path, keys)
    const span = checkedSpan(region.span, path + '.span')
    const classification = requireOneOf(region.classification, ['ambient', 'type-only', 'unsupported'], path + '.classification')
    let current: DeclarationRegionObservation
    if (classification === 'unsupported') {
      const reasonCode = requireOneOf(region.reasonCode, DECLARATION_COMPLETENESS_REASONS, path + '.reasonCode')
      if (!aggregate.includes(reasonCode)) fail(path, 'contradicts dimension coverage')
      current = { span, classification, reasonCode }
    } else {
      if (region.reasonCode !== null) fail(path, 'recognized regions require a null reason')
      if (witnessSpans.executableDeclarations.some(witness => containsModifierSpan(span, witness)) ||
          classification === 'ambient' && witnessSpans.exportedNamedDeclarations.some(witness => containsModifierSpan(span, witness))) {
        fail(path, 'contains an ineligible declaration witness')
      }
      current = { span, classification, reasonCode: null }
    }
    if (previous && compareDeclarationRegions(previous, current) >= 0) fail(path, 'must have a unique, sorted identity')
    previous = current
  }
}

function requireModifierPath(value: unknown, label: string): string {
  return referencePath(value, label)
}

function requireExactModifierSpan(value: unknown, path: string, file: string): ExactAuditSpan {
  validateSpan(value, path, file)
  const span = value as ExactAuditSpan
  if (span.startColumn === null || span.endLine === null || span.endColumn === null ||
      (span.startLine === span.endLine && span.startColumn === span.endColumn)) fail(path, 'must be an exact nonempty span')
  return span
}

function validateReferenceIdentity(
  proof: Obj, path: string, artifact: KitSourceEvidence, file: KitFileRecord, fact: KitFact, profile: string,
) {
  if (artifact.artifactSchemaVersion !== '1.2.0' || artifact.inventory.find(entry => entry.path === file.path) !== file ||
      (artifact.fileEvidence.get(file.path)?.facts ?? []).find(entry => entry.id === fact.id) !== fact || fact.extractionMethod !== 'typescript-ast' ||
      !(fact.kind === 'import' || fact.kind === 'export' && fact.exportOrigin === 're-export')) {
    fail(path, 'requires an eligible fact from the authenticated schema 1.2.0 artifact')
  }
  const selected = new Map(artifact.inventory.map(entry => [entry.path, entry]))
  const inventoryComplete = completeSelection(artifact)
  const digest = declarationSelectedDomainDigest(artifact)
  const identities = {
    schemaVersion: '1.0.0', profile, pathIdentityProfile: 'selected-source-path-v1',
    snapshotId: artifact.snapshotId, selectionFingerprint: artifact.source.selectionFingerprint,
    selectedDomainDigest: digest, originFile: file.path, originContentSha256: file.contentSha256,
    importFactId: fact.id, sourceSpecifier: fact.sourceSpecifier,
  }
  for (const [key, expected] of Object.entries(identities)) {
    if (proof[key] !== expected) fail(`${path}.${key}`, 'does not match the authenticated proof identity')
  }
  requireSha(proof.originContentSha256, path + '.originContentSha256')
  requireText(proof.sourceSpecifier, path + '.sourceSpecifier')
  const span = requireExactModifierSpan(proof.originSpan, path + '.originSpan', file.path)
  for (const key of ['startLine', 'startColumn', 'endLine', 'endColumn'] as const) {
    if (span[key] !== fact.span[key]) fail(path + '.originSpan', 'does not match the authenticated fact span')
  }
  const platform = requireOneOf(proof.resolutionPlatform, ['win32', 'posix'], path + '.resolutionPlatform')
  return { selected, inventoryComplete, platform }
}

function validateReferencePremises(value: unknown, artifact: KitSourceEvidence, platform: 'win32' | 'posix') {
  const selected = new Map(artifact.inventory.map(entry => [entry.path, entry]))
  const { premiseRefs } = validateSourceReferencePremises(value, selected, platform)
  const premises = new Map<string, string | null>()
  const states = new Map<string, string>()
  for (const ref of premiseRefs) {
    const key = ref.role + '\0' + ref.path
    premises.set(key, ref.contentSha256)
    states.set(key, ref.state)
  }
  return { premiseRefs, premises, states }
}

/** Check the closed resource supplement against an authenticated inventory and fact. */
function validateResourceReferenceProof(
  value: unknown, artifact: KitSourceEvidence, file: KitFileRecord, fact: KitFact,
): asserts value is ResourceReferenceProof {
  const path = '$.resourceReferenceProof'
  const proof = requireObj(value, path)
  const fields = ['schemaVersion', 'profile', 'pathIdentityProfile', 'snapshotId', 'selectionFingerprint',
    'selectedDomainDigest', 'originFile', 'originContentSha256', 'importFactId', 'originSpan', 'sourceSpecifier',
    'resolutionPlatform', 'resolutionMode', 'routeKind', 'resourceKind', 'candidateObservations',
    'routeComplete', 'physicalState', 'target', 'selectedExecutableTargetUpperBound', 'loaderSemantics',
    'premiseRefs', 'reasonCodes']
  requireClosed(proof, path, fields)
  const { platform } = validateReferenceIdentity(proof, path, artifact, file, fact, RESOURCE_REFERENCE_PROFILE)
  validateResourceRoute(proof, path, artifact, file, proof.sourceSpecifier as string, platform, fact.targetPaths)
}

function validateResourceRoute(proof: Obj, path: string, artifact: KitSourceEvidence, file: KitFileRecord,
  specifier: string, platform: 'win32' | 'posix', targetPaths: readonly string[] | undefined,
): void {
  const selected = new Map(artifact.inventory.map(item => [item.path, item]))
  const inventoryComplete = completeSelection(artifact)
  if (file.language !== 'javascript' && file.language !== 'typescript') fail(path, 'requires a JS/TS resource reference')
  const mode = requireNullable(proof.resolutionMode, path + '.resolutionMode',
    (entry, field) => requireOneOf(entry, ['legacy', 'bundler-esm', 'nodenext-esm'], field))
  const route = requireOneOf(proof.routeKind, ['relative', 'configured', 'unknown'], path + '.routeKind')
  const kind = requireOneOf(proof.resourceKind, ['json', 'css', 'unknown'], path + '.resourceKind')
  const physicalState = requireOneOf(proof.physicalState, ['present', 'absent', 'indeterminate'], path + '.physicalState')
  const complete = requireBool(proof.routeComplete, path + '.routeComplete')
  if (proof.loaderSemantics !== 'not-established' || complete !== (physicalState !== 'indeterminate')) {
    fail(path, 'inconsistent physical or loader semantics')
  }
  const relative = /^(?:\.\.?)(?:\/|$)/.test(specifier)
  const literal = relative ? posix.join(posix.dirname(file.path), specifier) : null
  if (route !== 'unknown' && relative !== (route === 'relative') ||
      mode !== null && route === 'unknown' || (mode !== null || complete) && /[%?#\\:\x00-\x20]|\s$/.test(specifier)) {
    fail(path, 'route kind does not match the source specifier')
  }
  const reasons = requireStringArray(proof.reasonCodes, path + '.reasonCodes', true)
  if (reasons.some((reason, index) => index > 0 && reasons[index - 1] >= reason ||
      !(RESOURCE_REFERENCE_REASON_CODES as readonly string[]).includes(reason))) fail(path + '.reasonCodes', 'invalid reason order or code')
  if ((!complete || !inventoryComplete) && !reasons.length ||
      (complete && (reasons.includes('REFERENCE_PREMISE_CHANGED') || reasons.includes('REFERENCE_RESPONSE_BUDGET_EXCEEDED')))) {
    fail(path, 'incomplete evidence requires an applicable reason')
  }
  const { premises, states, premiseRefs } = validateReferencePremises(proof.premiseRefs, artifact, platform)
  const candidates = requireArray(proof.candidateObservations, path + '.candidateObservations')
  if (candidates.length > 256 || route === 'relative' && candidates.length > 1 ||
      reasons.some(reason => reason === 'REFERENCE_PREMISE_CHANGED' || reason === 'REFERENCE_RESPONSE_BUDGET_EXCEEDED') &&
        (premiseRefs.length || candidates.length)) {
    fail(path + '.candidateObservations', 'invalid candidate or premise domain')
  }
  if (candidates.length && mode === 'nodenext-esm') packageScopeFromPremises(file.path, states, path)
  if (candidates.length && (mode === null || premises.get('path\0' + file.path) !== file.contentSha256 ||
      !premiseRefs.some(item => item.role === 'config' && (route === 'relative' || item.state === 'file')) ||
      mode === 'nodenext-esm' && !premiseRefs.some(item => item.role === 'package-metadata'))) {
    fail(path + '.candidateObservations', 'missing authenticated origin, configuration or scope')
  }
  const seen = new Set<string>()
  let terminal: Obj | undefined
  for (const [index, item] of candidates.entries()) {
    const observation = requireObj(item, path + '.candidateObservations')
    const keys = ['path', 'state', 'contentSha256', 'sizeBytes']
    requireClosed(observation, path + '.candidateObservations', keys)
    const entry = requireModifierPath(observation.path, path + '.candidateObservations.path')
    const state = requireOneOf(observation.state, ['file', 'absent', 'directory', 'unknown'], path + '.candidateObservations.state')
    const digest = state === 'file' ? requireSha(observation.contentSha256, path + '.candidateObservations.contentSha256') : null
    const size = state === 'file' ? requireNonNegInt(observation.sizeBytes, path + '.candidateObservations.sizeBytes') : null
    const key = 'candidate\0' + entry
    if (!/\.(json|css)$/i.test(entry) || /[%?#:\x00-\x20]/.test(entry) ||
        entry.split('/').some(segment => segment.toLowerCase() === 'node_modules') ||
        (route === 'relative' && entry !== literal) || seen.has(entry) ||
        (state !== 'absent' && index !== candidates.length - 1) || digest !== observation.contentSha256 ||
        size !== observation.sizeBytes || (size !== null && size > 1024 * 1024) ||
        (state === 'unknown' ? states.has(key) : states.get(key) !== state || premises.get(key) !== digest)) {
      fail(path + '.candidateObservations', 'candidate is inconsistent with the exact route or premises')
    }
    seen.add(entry)
    terminal = observation
  }
  const target = proof.target === null ? null : requireObj(proof.target, path + '.target')
  if (physicalState === 'present') {
    if (!target || !terminal || terminal.state !== 'file') fail(path, 'present evidence requires a qualified target')
    const keys = ['path', 'contentSha256', 'sizeBytes', 'selectedInventoryRelation']
    requireClosed(target, path + '.target', keys)
    const entry = terminal.path as string
    if (target.path !== entry || target.contentSha256 !== terminal.contentSha256 || target.sizeBytes !== terminal.sizeBytes ||
        !entry.toLowerCase().endsWith('.' + kind)) fail(path + '.target', 'does not match the terminal file observation')
    const record = selected.get(entry)
    const foldedConflict = platform === 'win32' && !record && [...selected.keys()].some(key => key.toLowerCase() === entry.toLowerCase())
    if (foldedConflict || record && (record.contentSha256 !== target.contentSha256 || record.sizeBytes !== target.sizeBytes) ||
        target.selectedInventoryRelation !== (record ? 'selected' : inventoryComplete ? 'outside-selection' : 'unknown')) {
      fail(path + '.target', 'contradicts the authenticated inventory')
    }
  } else if (target !== null) fail(path + '.target', 'requires physical presence')
  if (physicalState === 'absent' && (route !== 'relative' || terminal?.state !== 'absent' ||
      !String(terminal.path).toLowerCase().endsWith('.' + kind) ||
      selected.has(terminal.path as string) || platform === 'win32' && [...selected.keys()].some(
        entry => entry.toLowerCase() === String(terminal.path).toLowerCase()))) fail(path, 'absence requires an exact qualified relative candidate')
  const persistedConflict = targetPaths?.some(candidate => candidate !== target?.path)
  const staleEarlier = candidates.some(item => {
    const observation = item as Obj
    const recorded = selected.get(observation.path as string)
    return recorded && (observation.state !== 'file' || recorded.contentSha256 !== observation.contentSha256 ||
      recorded.sizeBytes !== observation.sizeBytes)
  })
  if (complete && staleEarlier) fail(path, 'a stale candidate prevents a complete resource route')
  if (proof.selectedExecutableTargetUpperBound === null) {
    if (!reasons.length) fail(path, 'requires a reason for the open executable bound')
  } else if (!Array.isArray(proof.selectedExecutableTargetUpperBound) || proof.selectedExecutableTargetUpperBound.length ||
      !complete || !inventoryComplete || reasons.length || persistedConflict || staleEarlier) {
    fail(path, 'invalid executable-domain exclusion')
  }
}

/** Validate negotiated evidence against the caller's already authenticated artifact and fact. */
function validatePackageReferenceProof(
  value: unknown, artifact: KitSourceEvidence, file: KitFileRecord, fact: KitFact,
): asserts value is PackageReferenceProof {
  const path = '$.packageReferenceProof'
  const proof = requireObj(value, path)
  if (file.language !== 'typescript' && file.language !== 'javascript') fail(path, 'requires a JS/TS reference')
  const fields = ['schemaVersion', 'profile', 'pathIdentityProfile', 'snapshotId', 'selectionFingerprint',
    'selectedDomainDigest', 'originFile', 'originContentSha256', 'importFactId', 'originSpan', 'sourceSpecifier',
    'resolutionPlatform', 'resolutionMode', 'compilerVersion', 'nodeVersion', 'referenceKind', 'routeKind',
    'packageScope', 'packageName', 'packageRoot', 'packageVersion', 'routes', 'routeCompleteness',
    'selectedTargetUpperBound', 'premiseRefs', 'reasonCodes']
  requireClosed(proof, path, fields)
  const { platform } = validateReferenceIdentity(proof, path, artifact, file, fact, PACKAGE_REFERENCE_PROFILE)
  validatePackageRoute(proof, path, artifact, file, proof.sourceSpecifier as string, platform, fact.targetPaths)
}

// Reconcile recorded precedence premises without resolving the package.
export function packageScopeFromPremises(file: string, states: ReadonlyMap<string, string>, label: string): string | null {
  let directory = posix.dirname(file)
  for (;;) {
    const manifest = posix.join(directory, 'package.json')
    const state = states.get('package-metadata\0' + manifest)
    if (state === 'file') return manifest
    if (state !== 'absent') fail(label, 'missing package scope precedence premise')
    if (directory === '.') return null
    directory = posix.dirname(directory)
  }
}

function assertInstalledPrecedence(file: string, name: string, root: string, states: ReadonlyMap<string, string>, label: string) {
  let directory = posix.dirname(file)
  for (;;) {
    const entry = posix.join(directory, 'node_modules', name)
    const state = states.get('path\0' + entry)
    if (entry === root && state === 'directory') return
    if (directory === '.' || state !== 'absent') fail(label, 'missing installed package precedence premise')
    directory = posix.dirname(directory)
  }
}

function validatePackageRoute(proof: Obj, path: string, artifact: KitSourceEvidence, file: KitFileRecord,
  specifier: string, platform: 'win32' | 'posix', targetPaths: readonly string[] | undefined,
): void {
  const selected = new Map(artifact.inventory.map(item => [item.path, item]))
  const inventoryComplete = completeSelection(artifact)
  const mode = requireNullable(proof.resolutionMode, path + '.resolutionMode',
    (entry, field) => requireOneOf(entry, ['bundler-esm', 'nodenext-esm'], field))
  const kind = requireOneOf(proof.referenceKind, ['type-only', 'value-bearing', 'unknown'], path + '.referenceKind')
  const routeKind = requireOneOf(proof.routeKind,
    ['configured-local', 'package-imports', 'package-self-reference', 'installed-package', 'node-builtin', 'unknown'], path + '.routeKind')
  const completeness = requireOneOf(proof.routeCompleteness, ['complete', 'partial', 'unsupported'], path + '.routeCompleteness')
  for (const [key, prefix] of [['compilerVersion', ''], ['nodeVersion', 'v']]) {
    if (!new RegExp('^' + prefix + '\\d+\\.\\d+\\.\\d+(?:[-+][a-zA-Z0-9.+-]+)?$').test(requireText(proof[key], path + '.' + key))) {
      fail(path + '.' + key, 'must identify a concrete version')
    }
  }
  const scope = requireNullable(proof.packageScope, path + '.packageScope', requireModifierPath)
  const root = proof.packageRoot === '.' ? '.' : requireNullable(proof.packageRoot, path + '.packageRoot', requireModifierPath)
  const name = requireNullable(proof.packageName, path + '.packageName', requireText)
  const version = requireNullable(proof.packageVersion, path + '.packageVersion', requireText)
  if (name !== null && !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name)) fail(path, 'invalid package name')
  if (version !== null && !/^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.+-]+)?$/.test(version)) fail(path, 'invalid package version')
  if (root === null && (name !== null || version !== null) ||
      ['configured-local', 'node-builtin', 'unknown'].includes(routeKind) && root !== null) fail(path, 'inconsistent package identity')
  if (routeKind === 'package-imports' && !specifier.startsWith('#') ||
      routeKind === 'package-self-reference' && root !== null &&
        (!name || specifier !== name && !specifier.startsWith(name + '/'))) {
    fail(path, 'route kind does not match the source specifier')
  }

  const reasons = requireStringArray(proof.reasonCodes, path + '.reasonCodes', true)
  if (reasons.some((reason, index) => index > 0 && reasons[index - 1] >= reason ||
      !(PACKAGE_REFERENCE_REASON_CODES as readonly string[]).includes(reason))) fail(path + '.reasonCodes', 'invalid reason order or code')
  const { premiseRefs, premises, states } = validateReferencePremises(proof.premiseRefs, artifact, platform)
  const packageMetadata = (entry: string) => premises.get('package-metadata\0' + entry)
  if (scope !== null && (!(scope === 'package.json' || scope.endsWith('/package.json')) || !packageMetadata(scope)) ||
      root !== null && !packageMetadata(root === '.' ? 'package.json' : root + '/package.json')) {
    fail(path, 'missing authenticated package metadata premise')
  }
  if (root !== null && ['package-imports', 'package-self-reference'].includes(routeKind) &&
      scope !== (root === '.' ? 'package.json' : root + '/package.json')) fail(path, 'inconsistent originating package scope')

  const routes = requireArray(proof.routes, path + '.routes')
  const required = kind === 'value-bearing' ? ['compiler', 'value'] : kind === 'type-only' ? ['compiler'] : []
  if (routes.length !== required.length) fail(path + '.routes', 'requires exactly the applicable routes')
  const bound = new Set<string>()
  let qualified = 0
  let unknownRelation = false
  const authenticatedConfig = premiseRefs.some(item => item.role === 'config' && item.state === 'file')
  for (const [index, item] of routes.entries()) {
    const route = requireObj(item, path + '.routes')
    if (route.role !== required[index]) fail(path + '.routes', 'invalid or repeated route role')
    if (route.status === 'indeterminate') {
      const keys = ['role', 'status', 'reasonCode']
      requireClosed(route, path + '.routes', keys)
      if (!reasons.includes(route.reasonCode as string)) fail(path + '.routes', 'missing route reason')
      continue
    }
    if (route.status !== 'qualified' || mode === null || routeKind === 'unknown' ||
        routeKind === 'configured-local' && route.role === 'value' ||
        !authenticatedConfig || premises.get('path\0' + file.path) !== file.contentSha256 ||
        reasons.includes('REFERENCE_PREMISE_CHANGED') || reasons.includes('REFERENCE_RESPONSE_BUDGET_EXCEEDED') ||
        ['package-imports', 'package-self-reference'].includes(routeKind) && (scope === null || root === null)) {
      fail(path + '.routes', 'unqualified route context')
    }
    if (qualified++ === 0 && packageScopeFromPremises(file.path, states, path) !== scope) {
      fail(path, 'package scope disagrees with its precedence premises')
    }
    if (route.entryKind === 'builtin') {
      const keys = ['role', 'status', 'entryKind', 'builtinSpecifier']
      requireClosed(route, path + '.routes', keys)
      if (route.role !== 'value' || mode !== 'nodenext-esm' || routeKind !== 'node-builtin' ||
          route.builtinSpecifier !== specifier || !isBuiltin(specifier)) fail(path + '.routes', 'inconsistent built-in observation')
      continue
    }
    const keys = ['role', 'status', 'entryKind', 'path', 'contentSha256', 'selectedDomainRelation']
    requireClosed(route, path + '.routes', keys)
    const entry = requireModifierPath(route.path, path + '.routes.path')
    const hash = requireSha(route.contentSha256, path + '.routes.contentSha256')
    if (premises.get('candidate\0' + entry) !== hash) fail(path + '.routes', 'missing physical entry premise')
    const entryKind = requireOneOf(route.entryKind, ['source', 'declaration', 'value'], path + '.routes.entryKind')
    const declaration = /\.d\.[cm]?ts$/.test(entry)
    if (route.role === 'compiler' ? entryKind !== (declaration ? 'declaration' : 'source') || !/\.[cm]?[jt]sx?$/.test(entry)
      : entryKind !== 'value' || !/\.[cm]?js$/.test(entry) || routeKind === 'node-builtin') {
      fail(path + '.routes', 'entry kind is incompatible with the route role or path')
    }
    if (routeKind === 'installed-package' && (!root || !name || !version || !scope ||
        (specifier !== name && !specifier.startsWith(name + '/')) ||
        !(root === 'node_modules/' + name || root.endsWith('/node_modules/' + name)) || !entry.startsWith(root + '/'))) {
      fail(path + '.routes', 'entry lacks a matching installed package identity')
    }
    if (routeKind === 'installed-package') assertInstalledPrecedence(file.path, name!, root!, states, path)
    if (routeKind === 'installed-package' || routeKind === 'package-self-reference') {
      const manifest = root === '.' ? 'package.json' : root + '/package.json'
      if (root !== '.' && !entry.startsWith(root + '/') || packageScopeFromPremises(entry, states, path) !== manifest) {
        fail(path, 'entry disagrees with its package scope premises')
      }
    }
    const inventoryEntry = selected.get(entry)
    const foldedConflict = platform === 'win32' && !inventoryEntry &&
      artifact.inventory.some(file => file.path.toLowerCase() === entry.toLowerCase())
    const relation = inventoryEntry ? inventoryEntry.contentSha256 === hash ? 'selected' : 'unknown' :
      inventoryComplete && !foldedConflict ? 'outside-selection' : 'unknown'
    if (route.selectedDomainRelation !== relation &&
        !(relation === 'selected' && route.selectedDomainRelation === 'unknown' && reasons.includes('RECORDED_TARGET_CONFLICT'))) {
      fail(path + '.routes', 'selected relation contradicts the inventory')
    }
    if (route.selectedDomainRelation === 'selected') bound.add(entry)
    if (route.selectedDomainRelation === 'unknown') unknownRelation = true
  }
  if (completeness === 'complete') {
    const upper = requireArray(proof.selectedTargetUpperBound, path + '.selectedTargetUpperBound')
    const expected = [...bound].sort()
    const fold = (entry: string) => platform === 'win32' ? entry.toLowerCase() : entry
    if (!inventoryComplete || unknownRelation || !required.length || qualified !== required.length || reasons.length ||
        upper.length !== expected.length || upper.some((entry, index) => entry !== expected[index]) ||
        targetPaths?.some(entry => !bound.has(entry)) || routeKind === 'configured-local' && !upper.length ||
        routeKind === 'installed-package' && !upper.length && root !== null &&
          artifact.inventory.some(entry => fold(entry.path).startsWith(fold(root) + '/'))) {
      fail(path + '.selectedTargetUpperBound', 'invalid complete selected-domain bound')
    }
  } else if (proof.selectedTargetUpperBound !== null || !reasons.length ||
      (completeness === 'partial') !== (qualified > 0)) {
    fail(path, 'invalid incomplete proof')
  }
}

function containsModifierSpan(outer: ExactAuditSpan, inner: ExactAuditSpan): boolean {
  return spanContains(outer, inner, false)
}

function sameMembers(value: unknown, expected: readonly unknown[]): boolean {
  return Array.isArray(value) && value.length === expected.length && expected.every((entry, index) => entry === value[index])
}

function destinationReasons(value: unknown, path: string): string[] {
  const reasons = requireStringArray(value, path, true)
  if (reasons.some((reason, index) => !(DESTINATION_DOMAIN_REASONS as readonly string[]).includes(reason) ||
      index > 0 && reasons[index - 1]! >= reason)) fail(path, 'invalid or unordered reason codes')
  return reasons
}

function domainRelativePath(root: string, absolute: string, platform: 'win32' | 'posix'): string | null {
  const base = root.replace(/\\/g, '/').replace(/\/$/, '')
  const normalized = posix.normalize(absolute.replace(/\\/g, '/'))
  const prefix = normalized.slice(0, base.length + 1)
  const matches = platform === 'win32' ? prefix.toLowerCase() === (base + '/').toLowerCase() : prefix === base + '/'
  return matches ? normalized.slice(base.length + 1) || null : null
}

function domainUrlRelativePath(root: string, value: string, platform: 'win32' | 'posix'): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== 'file:' || url.host || url.search || url.hash || url.href !== value ||
        /%2f|%5c/i.test(url.pathname)) return null
    const absolute = decodeURIComponent(platform === 'win32' ? url.pathname.slice(1) : url.pathname)
    return domainRelativePath(root, absolute, platform)
  } catch {
    return null
  }
}

/** Verify closed destination evidence against the authenticated expression and inventory. */
function validateDestinationDomainProof(
  value: unknown, artifact: KitSourceEvidence, file: KitFileRecord, fact: KitFact,
  verifyConfiguredPremises?: Facts03ValidationContext['verifyCurrentPremises'],
): asserts value is DestinationDomainProof {
  const path = '$.destinationDomainProof'
  const proof = requireObj(value, path)
  const fields = ['schemaVersion', 'profile', 'pathIdentityProfile', 'snapshotId', 'selectionFingerprint',
    'selectedDomainDigest', 'originFile', 'originContentSha256', 'importExpressionFactId', 'originSpan', 'operandSpan',
    'resolutionPlatform', 'evaluationProfile', 'operandCompleteness', 'operandPremiseRefs', 'alternatives',
    'selectedTargetUpperBound', 'reasonCodes']
  requireClosed(proof, path, fields)
  if (artifact.artifactSchemaVersion !== '1.2.0' || !artifact.inventory.includes(file) || !(artifact.fileEvidence.get(file.path)?.facts ?? []).includes(fact) ||
      fact.kind !== 'dynamic-import-expression' || fact.extractionMethod !== 'typescript-ast' ||
      (file.language !== 'typescript' && file.language !== 'javascript')) fail(path, 'requires an authenticated JS/TS expression')
  const selected = new Map(artifact.inventory.map(entry => [entry.path, entry]))
  const inventoryComplete = completeSelection(artifact)
  const digest = declarationSelectedDomainDigest(artifact)
  const identity = {
    schemaVersion: '1.0.0', profile: DESTINATION_DOMAIN_PROFILE, pathIdentityProfile: 'selected-source-path-v1',
    snapshotId: artifact.snapshotId, selectionFingerprint: artifact.source.selectionFingerprint,
    selectedDomainDigest: digest, originFile: file.path, originContentSha256: file.contentSha256, importExpressionFactId: fact.id,
  }
  for (const [key, expected] of Object.entries(identity)) {
    if (proof[key] !== expected) fail(path + '.' + key, 'does not match the authenticated identity')
  }
  requireSha(proof.originContentSha256, path + '.originContentSha256')
  const checkSpan = (value: unknown, expected: KitFact['span'] | undefined, field: string) => {
    const span = requireExactModifierSpan(value, path + '.' + field, file.path)
    if (!expected || (['startLine', 'startColumn', 'endLine', 'endColumn'] as const).some(key => span[key] !== expected[key])) {
      fail(path + '.' + field, 'does not match the authenticated span')
    }
    return span
  }
  const originSpan = checkSpan(proof.originSpan, fact.span, 'originSpan')
  const operandSpan = checkSpan(proof.operandSpan, fact.dynamicImport?.operandSpan, 'operandSpan')
  if (!containsModifierSpan(originSpan, operandSpan)) fail(path, 'operand escapes the recorded call')
  const platform = requireOneOf(proof.resolutionPlatform, ['win32', 'posix'], path + '.resolutionPlatform')
  const evaluation = requireOneOf(proof.evaluationProfile, ['bounded-string', 'bounded-static-path', 'mixed', 'unknown'], path)
  const completeness = requireOneOf(proof.operandCompleteness, ['complete', 'modeled', 'incomplete'], path)
  const reasons = destinationReasons(proof.reasonCodes, path + '.reasonCodes')
  const operands = requireArray(proof.operandPremiseRefs, path + '.operandPremiseRefs')
  const alternatives = requireArray(proof.alternatives, path + '.alternatives')
  if (operands.length > 256 || alternatives.length > 64) {
    fail(path, 'exceeds the destination evidence budget')
  }
  if (completeness === 'incomplete') {
    if (evaluation !== 'unknown' || !reasons.length ||
        proof.selectedTargetUpperBound !== null) fail(path, 'inconsistent incomplete operand evidence')
    if (!alternatives.length) {
      if (operands.length) fail(path, 'orphaned operand premises')
      return
    }
  }
  if (!alternatives.length || !operands.length || file.status !== 'parsed' ||
      file.capabilities['dynamic-import-expressions'] !== 'complete' ||
      (completeness === 'complete' && evaluation !== 'bounded-string' ||
      completeness === 'modeled' && evaluation !== 'mixed' && evaluation !== 'bounded-static-path')) {
    fail(path, 'inconsistent operand evaluation and completeness')
  }
  const seenPremises = new Set<string>()
  let hasOperation = false
  for (const [index, item] of operands.entries()) {
    const premise = requireObj(item, path)
    const keys = ['type', 'filePath', 'contentSha256', 'span', 'role']
    requireClosed(premise, path, keys)
    const role = requireOneOf(premise.role, ['operand', 'binding', 'operation', 'guard'], path)
    const span = requireExactModifierSpan(premise.span, path, file.path)
    const key = [role, span.startLine, span.startColumn].join(':')
    if (premise.type !== 'source-span' || premise.filePath !== file.path || premise.contentSha256 !== file.contentSha256 ||
        seenPremises.has(key) || (index === 0) !== (role === 'operand')) fail(path, 'invalid operand premise identity')
    if (!index) checkSpan(span, operandSpan, 'operandPremiseRefs[0].span')
    if (role === 'operation') hasOperation = true
    seenPremises.add(key)
  }
  if (completeness !== 'incomplete' && hasOperation !== (completeness === 'modeled')) {
    fail(path, 'operand profile contradicts its operation premises')
  }

  const linked = fact.dynamicImport?.literalImportFactId ? (artifact.fileEvidence.get(file.path)?.facts ?? []).find(entry => entry.id === fact.dynamicImport?.literalImportFactId) : undefined
  if (fact.dynamicImport?.literalImportFactId && (!linked || alternatives.length !== 1 || (alternatives[0] as Obj)?.value !== linked.sourceSpecifier)) {
    fail(path, 'contradicts the linked literal operand')
  }
  const targetPaths = [...(fact.targetPaths ?? []), ...(linked?.targetPaths ?? [])]
  const folded = platform === 'win32' ? new Set([...selected.keys()].map(entry => entry.toLowerCase())) : null
  const seen = new Set<string>()
  const union = new Set<string>()
  const allReasons = new Set<string>(inventoryComplete ? [] : ['INCOMPLETE_SELECTION'])
  let allBounded = inventoryComplete && completeness === 'complete'
  let modeled = 0
  let physicalCount = 0
  let premiseCount = 0
  for (const [index, item] of alternatives.entries()) {
    const alternative = requireObj(item, path)
    const keys = ['alternativeIndex', 'value', 'valueKind', 'premiseIndexes', 'destinationKind', 'qualification',
      'selectedSourceWitnesses', 'physicalEntries', 'selectedTargetUpperBound', 'resolutionPremiseRefs', 'routeEvidence', 'reasonCodes']
    requireClosed(alternative, path, keys)
    const operandValue = alternative.value
    const valueKind = requireOneOf(alternative.valueKind, ['module-specifier', 'physical-path', 'file-url'], path)
    const destination = requireOneOf(alternative.destinationKind, ['selected-source', 'package', 'resource', 'builtin', 'unknown'], path)
    const qualification = requireOneOf(alternative.qualification, ['complete', 'partial', 'unsupported'], path)
    if (typeof operandValue !== 'string' || Buffer.byteLength(operandValue) > 4096 || alternative.alternativeIndex !== index ||
        seen.has(operandValue) || !sameMembers(alternative.premiseIndexes, operands.map((_, i) => i)) ||
        /^file:/i.test(operandValue) !== (valueKind === 'file-url')) fail(path, 'invalid alternative identity or premise indexes')
    seen.add(operandValue)
    const altReasons = destinationReasons(alternative.reasonCodes, path)
    altReasons.forEach(reason => allReasons.add(reason))
    const isModeled = altReasons.includes('STATIC_MODEL_ONLY')
    const absolute = operandValue.startsWith('/') || /^[A-Za-z]:[\\/]/.test(operandValue) ||
      platform === 'win32' && operandValue.startsWith('\\')
    if (absolute && valueKind === 'module-specifier' || !absolute && valueKind === 'physical-path' && !isModeled) {
      fail(path, 'path-valued operand contradicts its value kind')
    }
    if (isModeled) modeled++
    const { states, premises, premiseRefs } = validateReferencePremises(alternative.resolutionPremiseRefs, artifact, platform)
    premiseCount += premiseRefs.length
    const physical = requireArray(alternative.physicalEntries, path)
    physicalCount += physical.length
    const physicalByPath = new Map<string, Obj>()
    let previous = ''
    for (const raw of physical) {
      const entry = requireObj(raw, path)
      const fields = ['path', 'state', 'contentSha256', 'sizeBytes', 'entryKind', 'selectedInventoryRelation']
      requireClosed(entry, path, fields)
      const name = requireModifierPath(entry.path, path)
      const state = requireOneOf(entry.state, ['file', 'absent', 'directory', 'unknown'], path)
      const hash = state === 'file' ? requireSha(entry.contentSha256, path) : null
      const size = state === 'file' ? requireNonNegInt(entry.sizeBytes, path) : null
      const kind = requireOneOf(entry.entryKind, ['source', 'declaration', 'value', 'json', 'css', 'unknown'], path)
      const recorded = selected.get(name)
      const relation = recorded && recorded.contentSha256 === hash && recorded.sizeBytes === size && state === 'file'
        ? 'selected' : !recorded && inventoryComplete && !folded?.has(name.toLowerCase()) ? 'outside-selection' : 'unknown'
      const candidate = 'candidate\0' + name
      if (name <= previous || size !== entry.sizeBytes || hash !== entry.contentSha256 ||
          (state !== 'unknown' && (states.get(candidate) !== state || premises.get(candidate) !== hash)) ||
          (state === 'unknown' && states.has(candidate)) || relation !== entry.selectedInventoryRelation ||
          (kind === 'source' && !/\.[cm]?[jt]sx?$/.test(name)) ||
          (kind === 'declaration' && !/\.d\.[cm]?ts$/i.test(name)) ||
          ((kind === 'json' || kind === 'css') && !name.toLowerCase().endsWith('.' + kind))) fail(path, 'invalid physical entry')
      previous = name
      physicalByPath.set(name, entry)
    }
    if (premiseRefs.some(ref => ref.role === 'candidate' && !physicalByPath.has(ref.path))) {
      fail(path, 'physical observations omit a candidate premise')
    }
    const exact = valueKind === 'file-url' ? domainUrlRelativePath(artifact.source.projectRoot, operandValue, platform) : null
    const expectedWitnesses = new Set<string>()
    let routeBound: readonly string[] | null = null
    let qualifiedRoute = false
    if (alternative.routeEvidence !== null) {
      const route = requireObj(alternative.routeEvidence, path)
      if (route.kind === 'package') {
        const fields = ['kind', 'resolutionMode', 'compilerVersion', 'nodeVersion', 'referenceKind', 'routeKind', 'packageScope',
          'packageName', 'packageRoot', 'packageVersion', 'routes', 'routeCompleteness', 'selectedTargetUpperBound', 'reasonCodes']
        requireClosed(route, path, fields)
        if (valueKind !== 'module-specifier' || route.referenceKind !== 'value-bearing' ||
            destination !== (route.routeKind === 'node-builtin' ? 'builtin' : 'package')) fail(path, 'invalid package occurrence')
        validatePackageRoute({ ...route, premiseRefs }, path, artifact, file, operandValue, platform, targetPaths)
        for (const item of route.routes as Obj[]) {
          if (item.status !== 'qualified') continue
          qualifiedRoute = true
          if (item.entryKind === 'builtin') continue
          const observed = physicalByPath.get(item.path as string)
          if (!observed || observed.state !== 'file' || observed.contentSha256 !== item.contentSha256 ||
              observed.selectedInventoryRelation !== item.selectedDomainRelation) {
            fail(path, 'package route is missing its matching physical entry')
          }
          if (item.selectedDomainRelation === 'selected' && !/\.d\.[cm]?ts$/i.test(String(item.path)) &&
              !(route.reasonCodes as string[]).includes('RECORDED_TARGET_CONFLICT')) expectedWitnesses.add(item.path as string)
        }
        routeBound = route.selectedTargetUpperBound === null ? null :
          (route.selectedTargetUpperBound as string[]).filter(entry => !/\.d\.[cm]?ts$/i.test(entry))
      } else {
        const fields = ['kind', 'resolutionMode', 'routeKind', 'resourceKind', 'candidateObservations',
          'routeComplete', 'physicalState', 'target', 'selectedExecutableTargetUpperBound', 'loaderSemantics', 'reasonCodes']
        requireClosed(route, path, fields)
        if (route.kind !== 'resource' || destination !== 'resource' || valueKind === 'physical-path' ||
            (valueKind === 'file-url' && !exact)) fail(path, 'invalid resource occurrence')
        const relative = exact ? posix.relative(posix.dirname(file.path), exact) : null
        const specifier = relative && !relative.startsWith('../') ? './' + relative : relative ?? operandValue
        validateResourceRoute({ ...route, premiseRefs }, path, artifact, file, specifier, platform, targetPaths)
        for (const item of route.candidateObservations as Obj[]) {
          if (item.state === 'unknown') continue
          const observed = physicalByPath.get(item.path as string)
          if (!observed || observed.state !== item.state || observed.contentSha256 !== item.contentSha256 ||
              observed.sizeBytes !== item.sizeBytes) fail(path, 'resource route is missing its matching physical entry')
        }
        routeBound = route.selectedExecutableTargetUpperBound as [] | null
      }
    } else if (destination === 'selected-source') {
      const relative = /^\.\.?\//.test(operandValue)
      let candidates = relative ? enumerateJsTsCandidatePaths(operandValue, file.path, true) : null
      if (!physical.length || premises.get('path\0' + file.path) !== file.contentSha256 ||
          !premiseRefs.some(ref => ref.role === 'config' && (relative || !!exact || ref.state === 'file')) ||
          valueKind === 'physical-path' || (valueKind === 'file-url' && !exact)) fail(path, 'unqualified source route context')
      if (verifyConfiguredPremises) {
        if (relative && /[%?#\\\x00-\x20]|\/$/.test(operandValue)) fail(path, 'unsupported relative source spelling')
        const current = new Map<string, Uint8Array>()
        verifyConfiguredPremises(premiseRefs.filter(ref => ref.role === 'config' || ref.role === 'package-metadata'),
          (name, bytes) => current.set(name, bytes))
        candidates = configuredDestinationCandidates(path, file.path, operandValue, exact, states, current)
      }
      let outsideFile = false
      for (const [name, entry] of physicalByPath) {
        if (/\.d\.[cm]?ts$/i.test(name) || exact && name !== exact ||
            (relative || verifyConfiguredPremises) && !candidates?.includes(name) ||
            entry.entryKind !== 'source' || entry.state !== 'file' && entry.state !== 'absent' ||
            entry.selectedInventoryRelation === 'unknown' && inventoryComplete) fail(path, 'invalid source candidate family')
        if (entry.selectedInventoryRelation === 'selected') expectedWitnesses.add(name)
        else if (entry.state === 'file') outsideFile = true
      }
      if ((relative || verifyConfiguredPremises) && (!candidates ||
          candidates.some(candidate => !physicalByPath.has(candidate) &&
            (verifyConfiguredPremises || states.get('path\0' + candidate) !== 'absent')))) {
        fail(path, 'source route omits an applicable candidate or blocker')
      }
      if (verifyConfiguredPremises && !relative && !exact && (outsideFile || !expectedWitnesses.size)) {
        fail(path, 'mapped route lacks an independently selected witness')
      }
      routeBound = inventoryComplete && (!verifyConfiguredPremises || !outsideFile) &&
        (relative || exact) && !targetPaths.some(entry => !expectedWitnesses.has(entry)) ?
        [...expectedWitnesses].sort() : null
    } else if (destination !== 'unknown' ||
        physical.length && (valueKind !== 'physical-path' || physical.length !== 1 ||
          !physicalByPath.has(domainRelativePath(artifact.source.projectRoot, operandValue, platform) ?? ''))) {
      fail(path, 'missing or incompatible destination route')
    }
    const witnesses = requireArray(alternative.selectedSourceWitnesses, path)
    const expected = [...expectedWitnesses].sort()
    if (witnesses.length !== expected.length) fail(path, 'incomplete selected witness set')
    for (const [i, item] of witnesses.entries()) {
      const witness = requireObj(item, path)
      requireClosed(witness, path, ['path', 'contentSha256'])
      const entry = selected.get(expected[i]!)
      if (!entry?.contentSha256 || witness.path !== entry.path || witness.contentSha256 !== entry.contentSha256 ||
          !['javascript', 'typescript'].includes(entry.language) || physicalByPath.get(entry.path)?.state !== 'file') {
        fail(path, 'fabricated selected witness')
      }
    }
    const bound = alternative.selectedTargetUpperBound
    const expectedBound = isModeled ? null : routeBound
    const expectedQualification = expectedBound !== null ? 'complete' : physical.length || qualifiedRoute ? 'partial' : 'unsupported'
    if (qualification !== expectedQualification || (qualification === 'complete') !== (altReasons.length === 0) ||
        (expectedBound === null ? bound !== null : !sameMembers(bound, expectedBound))) fail(path, 'invalid alternative bound')
    if (bound === null) allBounded = false
    else for (const entry of bound as string[]) union.add(entry)
  }
  if (physicalCount > 256 || premiseCount > 1024 ||
      (evaluation === 'bounded-static-path' ? modeled !== alternatives.length : evaluation === 'mixed' ? modeled === 0 ||
        modeled === alternatives.length : evaluation === 'bounded-string' && modeled !== 0) ||
      (completeness === 'incomplete' ? [...allReasons].some(reason => !reasons.includes(reason)) ||
        !reasons.some(reason => !allReasons.has(reason)) : !sameMembers(reasons, [...allReasons].sort())) ||
      (allBounded ? !sameMembers(proof.selectedTargetUpperBound, [...union].sort()) : proof.selectedTargetUpperBound !== null)) {
    fail(path, 'invalid aggregate evidence or selected-target bound')
  }
}


function validateTestModifierChainProof(page: Obj, file: KitFileRecord, artifact: KitSourceEvidence, platform: 'win32' | 'posix'): asserts page is Obj & { testModifierChainProof: TestModifierChainProof } {
  const path = '$.testModifierChainProof'
  const proof = requireObj(page.testModifierChainProof, path)
  const keys = ['schemaVersion', 'profile', 'pathIdentityProfile', 'snapshotId', 'selectionFingerprint', 'selectedDomainDigest',
    'originFile', 'originContentSha256', 'coverage', 'participatingFiles', 'chains', 'observations', 'reasonCodes']
  requireClosed(proof, path, keys)
  if (proof.schemaVersion !== '1.0.0' || proof.profile !== TEST_MODIFIER_CHAIN_PROFILE ||
      proof.pathIdentityProfile !== 'selected-source-path-v1') fail(path, 'has an unsupported schema or profile')
  const origin = requireModifierPath(proof.originFile, path + '.originFile')
  const originHash = requireSha(proof.originContentSha256, path + '.originContentSha256')
  requireSha(proof.selectionFingerprint, path + '.selectionFingerprint')
  requireSha(proof.selectedDomainDigest, path + '.selectedDomainDigest')
  if (proof.snapshotId !== page.snapshotId || origin !== file.path || originHash !== file.contentSha256 ||
      (artifact.artifactSchemaVersion !== '1.2.0' || proof.snapshotId !== artifact.snapshotId ||
        proof.selectionFingerprint !== artifact.source.selectionFingerprint ||
        proof.selectedDomainDigest !== declarationSelectedDomainDigest(artifact))) fail(path, 'does not match authenticated page or artifact identities')

  const coverage = requireOneOf(proof.coverage, ['complete', 'partial', 'unsupported'], path + '.coverage')
  const eligible = (entry: Obj | KitFileRecord) => (entry.language === 'typescript' || entry.language === 'javascript') &&
    (entry.status === 'parsed' || entry.status === 'partial')
  if (coverage !== 'unsupported' && !eligible(file) || coverage === 'complete' && file.status !== 'parsed') {
    fail(path, 'has incompatible source analysis and coverage')
  }
  const reasons = requireStringArray(proof.reasonCodes, path + '.reasonCodes', true)
  if ((coverage === 'complete') !== (reasons.length === 0) ||
      coverage === 'unsupported' && !reasons.includes('INCOMPLETE_SOURCE_ANALYSIS') ||
      reasons.some((reason, index) => !TEST_MODIFIER_CHAIN_REASONS.some(code => code === reason) ||
        index > 0 && reason <= reasons[index - 1]!)) fail(path, 'has inconsistent or unordered reason codes')

  const selected = new Map(artifact.inventory.map(entry => [entry.path, entry]))
  const participating = new Map<string, { hash: string; size: number; lines: number | null }>()
  const participants = requireArray(proof.participatingFiles, path + '.participatingFiles')
  if (participants.length > TEST_MODIFIER_CHAIN_MAX_FILES) fail(path, 'exceeds the participating-file budget')
  let previousPath = ''
  for (const item of participants) {
    const at = path + '.participatingFiles'
    const record = requireObj(item, at)
    const fields = ['path', 'contentSha256', 'sizeBytes']
    requireClosed(record, at, fields)
    const relative = requireModifierPath(record.path, at + '.path')
    const hash = requireSha(record.contentSha256, at + '.contentSha256')
    const size = requireNonNegInt(record.sizeBytes, at + '.sizeBytes')
    const selectedFile = selected.get(relative)
    if (relative <= previousPath || size > AUDIT_CONTENT_MAX_BYTES ||
        relative === origin && (size !== file.sizeBytes || hash !== originHash) ||
        (!selectedFile || selectedFile.contentSha256 !== hash || selectedFile.sizeBytes !== size ||
          (relative !== origin || coverage !== 'unsupported') && !eligible(selectedFile) ||
          coverage === 'complete' && selectedFile.status !== 'parsed')) fail(at, 'has an unordered or unauthenticated file identity')
    participating.set(relative, { hash, size, lines: selectedFile?.lineCount ?? (relative === origin ? file.lineCount as number | null : null) })
    previousPath = relative
  }
  if (!participating.has(origin)) fail(path, 'requires an origin file record')

  const usedFiles = new Set([origin])
  function exactSpan(value: unknown, at: string, relative: string) {
    const witness = participating.get(relative)
    if (!witness) fail(at, 'requires a participating file')
    const span = requireExactModifierSpan(value, at, relative)
    if (span.endLine > (witness.lines ?? witness.size + 1) || span.startColumn > witness.size || span.endColumn > witness.size) {
      fail(at, 'is outside participating source bounds')
    }
    return span
  }

  function binding(value: unknown, at: string): TestModifierBindingIdentity {
    const record = requireObj(value, at)
    const fields = ['path', 'name', 'bindingKind', 'span']
    requireClosed(record, at, fields)
    const relative = requireModifierPath(record.path, at + '.path')
    usedFiles.add(relative)
    return { path: relative, name: requireText(record.name, at + '.name'),
      bindingKind: requireOneOf(record.bindingKind, ['local', 'exported'], at + '.bindingKind'),
      span: exactSpan(record.span, at + '.span', relative) }
  }

  const factsByPath = new Map<string, Map<string, KitFact>>()
  function factRef(value: unknown, at: string, relative: string, kind: 'import' | 'export', span: ExactAuditSpan,
    specifier: unknown, name?: string, contained = false) {
    const id = requireText(value, at)
    const prefix = 'audit-fact:' + encodeURIComponent(relative) + '#' + kind + '#'
    if (!id.startsWith(prefix) || !/^\d+#\d+#\d+$/.test(id.slice(prefix.length))) fail(at, 'has an invalid fact identity')
    if (!factsByPath.has(relative)) {
      const entry = artifact.fileEvidence.get(relative)
      if (!entry) throw new KitSourceEvidenceAcquisitionError('capability-insufficient', 'Missing authenticated chain fact pages for ' + relative)
      const facts = entry.facts
      factsByPath.set(relative, new Map(facts.map(fact => [fact.id, fact])))
    }
    const fact = factsByPath.get(relative)?.get(id)
    if (!fact) fail(at, 'has no authenticated fact')
    const spanFromFact = exactSpan(fact.span, at, relative)
    if (fact.kind !== kind || fact.extractionMethod !== 'typescript-ast' || fact.sourceSpecifier !== specifier ||
        !containsModifierSpan(spanFromFact, span) || !contained && !containsModifierSpan(span, spanFromFact) ||
        kind === 'import' && name !== undefined && !(fact.importedNames as string[] | undefined)?.includes(name) ||
        kind === 'export' && (fact.name !== name || fact.exported !== true ||
          fact.exportOrigin !== (specifier === undefined ? 'declared-export' : 're-export'))) fail(at, 'does not match the exact fact')
    return fact
  }

  const bindingKey = (value: TestModifierBindingIdentity) => JSON.stringify([
    value.path, value.name, value.bindingKind, value.span.startLine, value.span.startColumn, value.span.endLine, value.span.endColumn,
  ])
  const endsBefore = (first: ExactAuditSpan, second: ExactAuditSpan) => first.endLine < second.startLine ||
    first.endLine === second.startLine && first.endColumn <= second.startColumn
  const sameStart = (a: ExactAuditSpan, b: ExactAuditSpan) => a.startLine === b.startLine && a.startColumn === b.startColumn
  const consumers = new Set<string>()
  const chains = requireArray(proof.chains, path + '.chains')
  if (chains.length > TEST_MODIFIER_PROOF_MAX_OBSERVATIONS || coverage === 'unsupported' && chains.length !== 0) {
    fail(path, 'has an invalid chain count')
  }
  for (const [index, item] of chains.entries()) {
    const at = path + '.chains[' + index + ']'
    const chain = requireObj(item, at)
    const fields = ['chainIndex', 'root', 'transitions', 'consumerBinding']
    requireClosed(chain, at, fields)
    if (chain.chainIndex !== index) fail(at, 'has an invalid chain index')
    const root = requireObj(chain.root, at + '.root')
    const rootFields = ['binding', 'importFactId', 'sourceSpecifier', 'importedName']
    requireClosed(root, at + '.root', rootFields)
    let current = binding(root.binding, at + '.root.binding')
    if (current.bindingKind !== 'local' || root.sourceSpecifier !== '@playwright/test' || root.importedName !== 'test') {
      fail(at, 'has an invalid Playwright root')
    }
    factRef(root.importFactId, at + '.root.importFactId', current.path, 'import', current.span, root.sourceSpecifier, 'test', true)
    const seen = new Set([bindingKey(current)])
    const transitions = requireArray(chain.transitions, at + '.transitions')
    if (transitions.length > TEST_MODIFIER_CHAIN_MAX_TRANSITIONS) fail(at, 'exceeds the transition budget')
    for (const [position, value] of transitions.entries()) {
      const step = at + '.transitions[' + position + ']'
      const transition = requireObj(value, step)
      const kind = requireOneOf(transition.kind, ['extend', 'local-export', 'import', 're-export'], step + '.kind')
      const fields = ['kind', 'fromBinding', 'toBinding', ...(kind === 'extend' ? ['initializerSpan', 'receiverSpan'] :
        kind === 'import' ? ['importSpan', 'importFactId', 'importTargetProof'] :
        kind === 're-export' ? ['exportSpan', 'exportFactId', 'importTargetProof'] : ['exportSpan', 'exportFactId'])]
      requireClosed(transition, step, fields)
      const from = binding(transition.fromBinding, step + '.fromBinding')
      const to = binding(transition.toBinding, step + '.toBinding')
      const identity = bindingKey(to)
      if (bindingKey(from) !== bindingKey(current) || seen.has(identity)) fail(step, 'disconnects or cycles the chain')
      seen.add(identity)
      current = to
      if (kind === 'extend') {
        const initializer = exactSpan(transition.initializerSpan, step + '.initializerSpan', to.path)
        const receiver = exactSpan(transition.receiverSpan, step + '.receiverSpan', to.path)
        if (from.path !== to.path || from.bindingKind !== 'local' || to.bindingKind !== 'local' ||
            !containsModifierSpan(initializer, receiver) || !sameStart(initializer, receiver) ||
            !endsBefore(to.span, initializer) || !endsBefore(from.span, to.span)) fail(step, 'has inconsistent extension bindings or spans')
      } else if (kind === 'local-export') {
        const span = exactSpan(transition.exportSpan, step + '.exportSpan', to.path)
        if (from.path !== to.path || from.bindingKind !== 'local' || to.bindingKind !== 'exported' ||
            !containsModifierSpan(span, to.span)) fail(step, 'has inconsistent local export bindings')
        factRef(transition.exportFactId, step + '.exportFactId', to.path, 'export', span, undefined, to.name)
      } else {
        const importing = kind === 'import'
        const span = exactSpan(importing ? transition.importSpan : transition.exportSpan, step + '.referenceSpan', to.path)
        if (from.path === to.path || from.bindingKind !== 'exported' || to.bindingKind !== (importing ? 'local' : 'exported') ||
            !containsModifierSpan(span, to.span)) fail(step, 'has inconsistent cross-file bindings')
        const ordinary = requireObj(transition.importTargetProof, step + '.importTargetProof')
        const ordinaryKeys = ['schemaVersion', 'mode', 'snapshotId', 'importFactId', 'originFile', 'sourceSpecifier',
          'status', 'candidatePaths', 'selectionComplete', 'reasonCode', 'sourceReferenceProof']
        requireClosed(ordinary, step + '.importTargetProof', ordinaryKeys)
        const id = importing ? transition.importFactId : transition.exportFactId
        const fact = factRef(id, step + '.factId', to.path, importing ? 'import' : 'export', span,
          ordinary.sourceSpecifier, importing ? from.name : to.name)
        const envelope = validateKitImportProof(ordinary, { snapshotId: artifact.snapshotId, fact, evidence: artifact })
        const reference = validateKitOrdinarySourceReference(ordinary.sourceReferenceProof, envelope, artifact, fact, platform)
        if (envelope.status === 'proven-missing' || envelope.candidatePaths.some(candidate => candidate !== from.path) ||
            reference.qualifiedSourceReferencePath !== from.path) fail(step, 'has an inconsistent reference witness')
      }
    }
    const consumer = binding(chain.consumerBinding, at + '.consumerBinding')
    const key = bindingKey(consumer)
    if (key !== bindingKey(current) || consumer.path !== origin || consumer.bindingKind !== 'local' ||
        consumers.has(key)) fail(at, 'has a mismatched or duplicate origin binding')
    consumers.add(key)
  }
  if (usedFiles.size !== participating.size) fail(path, 'includes unused participating files')

  const observations = requireArray(proof.observations, path + '.observations')
  if (observations.length > TEST_MODIFIER_PROOF_MAX_OBSERVATIONS) fail(path, 'exceeds the observation budget')
  const callsites = new Set<string>()
  const usedChains = new Set<number>()
  let previous: TestModifierObservation | undefined
  for (const [index, item] of observations.entries()) {
    const at = path + '.observations[' + index + ']'
    const observation = requireObj(item, at)
    const fields = ['modifier', 'calleeSpan', 'callSpan', 'chainIndex']
    requireClosed(observation, at, fields)
    const modifier = requireOneOf(observation.modifier, ['skip', 'only'], at + '.modifier')
    const chainIndex = requireNonNegInt(observation.chainIndex, at + '.chainIndex')
    if (chainIndex >= chains.length || !usedChains.has(chainIndex) && chainIndex !== usedChains.size) {
      fail(at, 'must reference an existing chain in first-observation order')
    }
    usedChains.add(chainIndex)
    const calleeSpan = exactSpan(observation.calleeSpan, at + '.calleeSpan', origin)
    const callSpan = exactSpan(observation.callSpan, at + '.callSpan', origin)
    const callsite = callSpan.startLine + ':' + callSpan.startColumn
    const current = { modifier, calleeSpan, callSpan }
    if (!sameStart(callSpan, calleeSpan) || !containsModifierSpan(callSpan, calleeSpan) ||
        callSpan.endLine === calleeSpan.endLine && callSpan.endColumn === calleeSpan.endColumn ||
        callsites.has(callsite) || previous && compareTestModifierObservations(previous, current) >= 0) {
      fail(at, 'requires a distinct, ordered callsite containing its callee')
    }
    callsites.add(callsite)
    previous = current
  }
  if (usedChains.size !== chains.length) fail(path, 'includes an unobserved chain')
}


const JS_TS_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs'] as const

function isJsTsSourceExtension(extension: string): boolean {
  return (JS_TS_EXTENSIONS as readonly string[]).includes(extension.toLowerCase())
}

type JsTsCandidateShape = 'extensionless' | 'explicit-source-extension' | 'declaration' |
  'explicit-resource' | 'potential-dotted-stem' | 'unsupported'

/** Classifies spelling only. A dotted basename still needs profile and physical qualification. */
function classifyJsTsCandidateShape(base: string): JsTsCandidateShape {
  if (!base || base.endsWith('/') || /[\\\x00-\x1f]/.test(base)) return 'unsupported'
  const extension = posix.extname(base).toLowerCase()
  if (!extension) return 'extensionless'
  if (/\.d\.[cm]?ts$/i.test(base)) return 'declaration'
  if (isJsTsSourceExtension(extension)) return 'explicit-source-extension'
  if (['.json', '.css', '.node'].includes(extension)) return 'explicit-resource'
  return extension === '.' ? 'unsupported' : 'potential-dotted-stem'
}

function dottedStemCandidates(
  base: string, sourceExtensions: readonly string[], indexExtensions: readonly string[],
): string[] {
  return [...new Set([
    ...sourceExtensions.map(extension => base + extension),
    ...indexExtensions.map(extension => base + '/index' + extension),
  ])].sort()
}

function jsTsAlternates(base: string): string[] {
  const ext = posix.extname(base).toLowerCase()
  return ext === '.js' ? [base.slice(0, -3) + '.ts', base.slice(0, -3) + '.tsx']
    : ext === '.jsx' ? [base.slice(0, -4) + '.tsx']
    : ext === '.mjs' ? [base.slice(0, -4) + '.mts']
    : ext === '.cjs' ? [base.slice(0, -4) + '.cts']
    : ext ? []
    : JS_TS_EXTENSIONS.flatMap(e => [base + e, base + '/index' + e])
}

/**
 * Inventory candidates for a relative specifier, without filesystem or profile evidence.
 * Dotted stems are opt-in for callers that qualify the resulting shape separately.
 * Null indicates that the requested shape has no applicable inventory enumeration.
 * Paths may begin with ".." when the specifier leaves the project root; callers must reject those.
 */
function enumerateJsTsCandidatePaths(
  specifier: string, importingFile: string, includePotentialDottedStem = false,
): string[] | null {
  if (!specifier.startsWith('.')) return null
  const base = relativeBase(specifier, importingFile)
  if (classifyJsTsCandidateShape(base) === 'potential-dotted-stem') {
    return includePotentialDottedStem ? dottedStemCandidates(base, JS_TS_EXTENSIONS, JS_TS_EXTENSIONS) : null
  }
  const ext = posix.extname(base).toLowerCase()
  const resolvable = ext === '' || (JS_TS_EXTENSIONS as readonly string[]).includes(ext)
  if (!resolvable) return null
  // The literal path is a candidate only when it names a resolvable source file (an extensionless
  // specifier may denote a directory, which is not a source candidate).
  const literal = (JS_TS_EXTENSIONS as readonly string[]).includes(ext) ? [base] : []
  return [...new Set([...literal, ...jsTsAlternates(base)])].sort()
}

function relativeBase(specifier: string, importingFile: string): string {
  return posix.normalize(posix.join(posix.dirname(importingFile.replaceAll('\\', '/')), specifier.replaceAll('\\', '/')))
}

function referenceConfigObject(bytes: Uint8Array | undefined, label: string, jsonOnly = false): Obj {
  if (!bytes) fail(label, 'missing authenticated configuration bytes')
  let parsed: unknown
  try {
    // Configuration admits JSON comments and trailing commas. Preserve strings,
    // including comment markers and commas used inside a compiler option.
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (jsonOnly) parsed = JSON.parse(text)
    else {
      const json = text.replace(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[^]*?\*\//gu,
        token => token.startsWith('"') ? token : ' ')
      parsed = JSON.parse(json.replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/gu, token => token === ',' ? '' : token))
    }
  } catch {
    fail(label, 'invalid authenticated configuration')
  }
  return requireObj(parsed, label)
}

function configuredDestinationCandidates(
  label: string, origin: string, operand: string, exact: string | null,
  states: ReadonlyMap<string, string>, current: ReadonlyMap<string, Uint8Array>,
): string[] {
  const relative = exact !== null || /^\.\.?\//.test(operand)
  const state = (role: string, name: string) => states.get(role + '\0' + name)
  const absent = (role: string, name: string) => {
    if (state(role, name) !== 'absent') fail(label, 'missing applicable absence premise: ' + name)
  }
  let mappingDirectory = '.'
  let baseUrl: string | undefined
  function load(name: string, chain: readonly string[]): Obj {
    if (chain.length > 8 || chain.includes(name) || state('config', name) !== 'file') {
      fail(label, 'missing or cyclic configuration premise')
    }
    const raw = referenceConfigObject(current.get(name), label)
    if (raw.references !== undefined) fail(label, 'unsupported configuration references')
    const own = raw.compilerOptions === undefined ? {} : requireObj(raw.compilerOptions, label)
    let inheritedOptions: Obj = {}
    if (raw.extends !== undefined) {
      if (typeof raw.extends !== 'string' || !/^\.\.?[\\/]/.test(raw.extends)) fail(label, 'unsupported configuration inheritance')
      let inherited = relativeBase(raw.extends, name)
      if (inherited === '..' || inherited.startsWith('../') || inherited.toLowerCase().split('/').includes('node_modules')) {
        fail(label, 'configuration inheritance escapes the supported scope')
      }
      if (!posix.extname(inherited)) {
        absent('config', inherited)
        inherited += '.json'
      }
      inheritedOptions = load(inherited, [...chain, name])
    }
    if (own.paths !== undefined) mappingDirectory = posix.dirname(name)
    if (own.baseUrl !== undefined) {
      if (typeof own.baseUrl !== 'string' || /^(?:\/|[A-Za-z]:)/.test(own.baseUrl)) fail(label, 'unsupported base URL')
      baseUrl = relativeBase(own.baseUrl, name)
    }
    return { ...inheritedOptions, ...own }
  }
  let options: Obj = {}
  for (let directory = posix.dirname(origin); ; directory = posix.dirname(directory)) {
    const names = ['tsconfig.json', 'jsconfig.json'].map(name => posix.join(directory, name))
    if (names.some(name => !['file', 'absent'].includes(state('config', name) ?? ''))) {
      fail(label, 'missing configuration precedence premise')
    }
    const present = names.filter(name => state('config', name) === 'file')
    if (present.length > 1) fail(label, 'ambiguous configuration premise')
    if (present.length === 1) {
      options = load(present[0]!, [])
      break
    }
    if (directory === '.') break
  }
  const module = typeof options.module === 'string' ? options.module.toLowerCase() : undefined
  const resolution = typeof options.moduleResolution === 'string' ? options.moduleResolution.toLowerCase() : undefined
  const nodeNext = module === 'nodenext' && (resolution === undefined || resolution === 'nodenext')
  const bundler = resolution === 'bundler' || (resolution === undefined && module === 'preserve')
  const target = typeof options.target === 'string' ? options.target.toLowerCase() : ''
  const esModule = /^es(?:6|20(?:1[5-9]|[2-9]\d)|next)$/
  const neutralOptions = new Set([
    'paths', 'baseUrl', 'moduleSuffixes', 'moduleResolution', 'target', 'module', 'lib', 'jsx', 'strict',
    'noEmit', 'skipLibCheck', 'allowJs', 'checkJs', 'esModuleInterop', 'allowSyntheticDefaultImports',
    'forceConsistentCasingInFileNames', 'isolatedModules', 'verbatimModuleSyntax', 'declaration',
    'declarationMap', 'sourceMap', 'outDir', 'rootDir', 'incremental', 'noImplicitAny', 'strictNullChecks',
    'noUnusedLocals', 'noUnusedParameters',
  ])
  const profileOptions = bundler ? ['plugins', 'resolveJsonModule', 'noUncheckedIndexedAccess', 'types']
    : nodeNext ? ['resolveJsonModule', 'types'] : []
  if (Object.keys(options).some(key => !neutralOptions.has(key) && !profileOptions.includes(key)) ||
      options.module !== undefined && !/^(?:none|commonjs|amd|umd|system|es6|es2015|es2020|es2022|esnext|node16|node18|node20|nodenext|preserve)$/.test(module ?? '') ||
      options.moduleResolution !== undefined && resolution === undefined ||
      options.moduleSuffixes !== undefined && JSON.stringify(options.moduleSuffixes) !== '[""]' ||
      (bundler ? !(module === 'preserve' || esModule.test(module ?? target)) :
        !nodeNext && (module === 'nodenext' || module === 'node16' || module === 'node18' || module === 'node20' ||
          module === 'preserve' || (resolution !== undefined && !['node', 'node10'].includes(resolution))))) {
    fail(label, 'unsupported selected-source configuration')
  }
  const bases: Array<string | null> = relative ? [exact ?? relativeBase(operand, origin)] : []
  if (!relative) {
    if (nodeNext || /^[./\\]|^[A-Za-z][A-Za-z0-9+.-]*:/.test(operand)) fail(label, 'unsupported mapped source operand')
    const paths = options.paths === undefined ? {} : requireObj(options.paths, label)
    const matches = Object.keys(paths).flatMap(key => {
      const star = key.indexOf('*')
      if (star === -1) return key === operand ? [{ key, rank: Infinity, capture: '' }] : []
      const suffix = key.slice(star + 1)
      return operand.length >= key.length - 1 && operand.startsWith(key.slice(0, star)) && operand.endsWith(suffix) ?
        [{ key, rank: star, capture: operand.slice(star, operand.length - suffix.length) }] : []
    }).sort((a, b) => b.rank - a.rank)
    const match = matches[0]
    if (match && match.rank === matches[1]?.rank) fail(label, 'ambiguous source mapping')
    if (match) {
      const targets = requireArray(paths[match.key], label)
      if (!targets.length || targets.length > 32) fail(label, 'invalid source mapping')
      for (const target of targets) {
        if (typeof target !== 'string' || !target || /^(?:\/|[A-Za-z]:)/.test(target) ||
            !baseUrl && !/^\.\.?[\\/]/.test(target) || (target.match(/\*/g)?.length ?? 0) > 1 ||
            match.rank === Infinity && target.includes('*')) {
          bases.push(null)
          break
        }
        bases.push(posix.join(baseUrl ?? mappingDirectory, target.replace('*', () => match.capture).replaceAll('\\', '/')))
      }
    }
    if (baseUrl) bases.push(posix.join(baseUrl, operand))
  }
  const domain = new Set<string>()
  for (const base of bases) {
    if (base === null || base === '..' || base.startsWith('../') || base.toLowerCase().split('/').includes('node_modules')) {
      fail(label, 'invalid contained source route')
    }
    const specifier = './' + posix.relative(posix.dirname(origin), base)
    const generic = enumerateJsTsCandidatePaths(specifier, origin, true)
    if (!generic?.length) fail(label, 'unsupported source candidate spelling')
    const candidates = family(base, generic)
    for (const candidate of candidates) domain.add(candidate)
    if (candidates.some(candidate => state('candidate', candidate) === 'file')) break
  }
  if (!domain.size) fail(label, 'missing applicable source family')
  return [...domain]

  function family(base: string, generic: string[]): string[] {
    const extension = posix.extname(base).toLowerCase()
    const stem = base.slice(0, base.length - extension.length)
    const shape = classifyJsTsCandidateShape(base)
    if (nodeNext) {
      if (!/\.(?:jsx?|[mc]js)$/.test(base) || options.paths !== undefined || options.baseUrl !== undefined) {
        fail(label, 'unsupported NodeNext source route')
      }
      const scope = packageScopeFromPremises(origin, states, label)
      if (!/\.m[jt]s$/.test(origin) &&
          (!/\.[jt]sx?$/.test(origin) || !scope || referenceConfigObject(current.get(scope), label, true).type !== 'module')) {
        fail(label, 'NodeNext requires an authenticated ESM origin')
      }
      if (posix.dirname(base) !== posix.dirname(origin) && packageScopeFromPremises(base, states, label) !== scope) {
        fail(label, 'NodeNext source route crosses its package scope')
      }
    }
    let candidates = generic
    const blockers: string[] = []
    if (shape === 'extensionless' || shape === 'potential-dotted-stem') {
      blockers.push(...dottedStemCandidates(base, ['.d.ts', '.d.mts', '.d.cts'], ['.d.ts', '.d.mts', '.d.cts']))
      if (bundler) {
        const modern = /\.[cm][jt]s$/
        blockers.push(...candidates.filter(name => modern.test(name)))
        candidates = candidates.filter(name => !modern.test(name))
      } else if (!relative && shape === 'potential-dotted-stem') {
        const modern = /\.(?:mts|cts|mjs)$/
        blockers.push(...candidates.filter(name => modern.test(name)))
        candidates = candidates.filter(name => !modern.test(name))
      }
    } else if (shape === 'explicit-source-extension') {
      if (extension === '.js' || extension === '.jsx' || ((nodeNext || bundler) && /^\.[jt]sx?$/.test(extension))) {
        blockers.push(stem + '.d.ts')
        if (nodeNext || bundler) candidates = ['.js', '.jsx', '.ts', '.tsx'].map(suffix => stem + suffix)
      } else if (/^\.[cm][jt]s$/.test(extension)) {
        const family = extension[1]
        if (/^\.[cm]js$/.test(extension) || nodeNext || bundler) blockers.push(stem + '.d.' + family + 'ts')
        if (nodeNext || bundler) candidates = [stem + '.' + family + 'js', stem + '.' + family + 'ts']
      }
    }
    if (exact !== null) candidates = [base]
    if (!candidates.includes(base)) {
      if (!['absent', 'directory'].includes(state('path', base) ?? '')) fail(label, 'missing base path blocker')
      absent('package-metadata', base + '/package.json')
      blockers.push(...['.json', '.node', '/index.json', '/index.node'].map(suffix => base + suffix))
    }
    for (const blocker of blockers) absent('path', blocker)
    return candidates
  }
}


function completeSelection(evidence: KitSourceEvidence): boolean {
  const { coverage, inventory, traversalComplete } = evidence
  return traversalComplete && coverage.inventoryComplete && coverage.exclusionsAreExplicit &&
    inventory.length === coverage.selectedFileCount && inventory.length === coverage.recordedFileCount
}

export type Facts03Proof =
  | { member: 'packageReferenceProof'; proof: PackageReferenceProof }
  | { member: 'resourceReferenceProof'; proof: ResourceReferenceProof }
  | { member: 'destinationDomainProof'; proof: DestinationDomainProof }
  | { member: 'declarationCompletenessProof'; proof: DeclarationCompletenessProof }
  | { member: 'testModifierChainProof'; proof: TestModifierChainProof }
  | { member: 'powerShellReferenceOriginProof'; proof: PowerShellReferenceOriginProof }

export function validateFacts03Structure(
  raw: unknown, request: Facts03SupplementRequest, evidence: KitSourceEvidence, origin: KitFileRecord,
  fact: KitFact | undefined, pageIdentity: { totalItems: number } | undefined, platform: 'win32' | 'posix',
  verifyConfiguredPremises?: Facts03ValidationContext['verifyCurrentPremises'],
): Facts03Proof {
  const record = requireObj(raw, request.member)
  // All six members share the same maximum wire byte budget. Apply it
  // before walking nested arrays or initializing per-proof lookup tables.
  let serialized: string
  try { serialized = JSON.stringify(record) } catch { fail(request.member, 'is not serializable evidence') }
  if (Buffer.byteLength(serialized) > TEST_MODIFIER_PROOF_MAX_BYTES) fail(request.member, 'exceeds the proof byte budget')
  if (Object.hasOwn(record, 'resolutionPlatform') && record.resolutionPlatform !== platform) {
    fail(request.member, 'does not match the authenticated resolution platform')
  }
  const member = request.member
  if (request.selector !== 'audit-file') {
    if (!fact) fail(member, 'has no authenticated source fact')
    switch (member) {
      case 'packageReferenceProof':
        validatePackageReferenceProof(raw, evidence, origin, fact)
        return { member, proof: raw }
      case 'resourceReferenceProof':
        validateResourceReferenceProof(raw, evidence, origin, fact)
        return { member, proof: raw }
      case 'destinationDomainProof':
        validateDestinationDomainProof(raw, evidence, origin, fact, verifyConfiguredPremises)
        return { member, proof: raw }
    }
  }
  const page: Obj = { [member]: raw, snapshotId: evidence.snapshotId,
    schemaVersion: evidence.artifactSchemaVersion, totalItems: pageIdentity?.totalItems }
  switch (member) {
    case 'declarationCompletenessProof':
      validateDeclarationCompletenessProof(page, origin, evidence)
      return { member, proof: page.declarationCompletenessProof }
    case 'testModifierChainProof':
      validateTestModifierChainProof(page, origin, evidence, platform)
      return { member, proof: page.testModifierChainProof }
    case 'powerShellReferenceOriginProof':
      validatePowerShellReferenceOriginProof(page, origin, evidence)
      return { member, proof: page.powerShellReferenceOriginProof }
    default:
      return fail(member, 'does not match its request selector')
  }
}
