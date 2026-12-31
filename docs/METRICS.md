# Metrics

This document is the canonical metric glossary for my-dev-kit-lab. It defines every metric that appears in benchmark profiles, prompt variants, controlled experiment artifacts, and rendered reports across the registered experiment plugins (`context-strategy-comparison`, `warm-index-reuse`, `incremental-change-staleness`, `context-window-scaling`, `retrieval-precision-recall`, `retrieval-query-strategy-comparison`, `context-pack-generation`, and `agent-success-rate`).

Related documentation:
- [ARCHITECTURE.md](ARCHITECTURE.md) — how metrics flow through the pipeline
- [TUTORIAL.md](TUTORIAL.md) — how to read token savings and correctness scores in the report
- [CURRENT_STATE.md](CURRENT_STATE.md) — current capabilities, plans, and limitations

## Metric interpretation quick reference

| Metric | Higher or positive value | Lower or negative value | Unavailable or N/A |
|---|---|---|---|
| `tokenSavingsPercent` | my-dev-kit used fewer tokens | my-dev-kit used more tokens | One or both runs lacked total-token data |
| `correctnessScore` | More weighted answer-key evidence matched | Less weighted answer-key evidence matched | The run did not produce a scorable answer |
| `complexityScore` | The heuristic indicates greater project complexity | The heuristic indicates lower project complexity | The project was not profiled |

Each entry below uses the same fields: **Meaning**, **Appears in** (the artifact or report source), **Formula**, **Interpretation**, and **Caveat**. Availability follows these repository-wide rules:

- Provider-reported tokens and character-based estimates are different sources and must remain labeled.
- Unavailable means the required input was not supplied or exposed; it is not zero.
- Zero is a measured or derived numeric result with a valid denominator.
- Not applicable means the metric does not describe that run or strategy.
- Invalid zero-denominator cases are reported explicitly rather than divided or coerced to zero.

**Token savings notes:**
- A positive token savings value means the my-dev-kit-guided strategy used fewer tokens than raw-full-file for that run pair.
- A negative token savings value means my-dev-kit-guided used more tokens. This can happen on small projects where raw-full-file is cheaper.
- Token savings are only computed when both paired runs expose token totals. Claude's token totals depend on that run's actual CLI output and may be unavailable; Codex may expose token totals but can produce timeouts or invalid-output runs. See "Warm-index real-agent campaign metrics" below for the explicit per-run `tokenEvidenceStatus` signal used by the `warm-index-reuse` campaign path.
- Token counts in fake-agent runs are estimated using `Math.ceil(characterCount / 4)`. These are context-size estimates, not provider billing totals.

**Correctness scoring notes:**
- Correctness is scored deterministically against benchmark answer keys. It is not semantic LLM judging.
- A run passes if it meets or exceeds the `minimumCorrectFacts` threshold defined in the answer key.

**Complexity score notes:**
- The complexity score is a heuristic 0-100 weighted score. Higher scores indicate projects where raw full-file reading is less attractive.
- Small projects may show negative token savings because raw-full-file is cheaper when the entire project fits easily in context.
- Larger, more localized tasks are where my-dev-kit is expected to become more useful.

## Project complexity metrics

- `fileCount`
  Meaning: total non-generated files captured in the benchmark file tree.
  Appears in: `benchmarks/contracts/benchmark-project-profiles.json`, experiment report project sections.
  Formula: count of file entries in `src/evaluation/projectFileTree.ts`.
  Interpretation: higher means more total files to scan.
  Caveat: includes config and docs files, not only source.
- `sourceFileCount`
  Meaning: number of source-role files in the benchmark project.
  Appears in: project profiles and reports.
  Formula: file-tree entries where role is `source`.
  Interpretation: higher means broader implementation surface.
  Caveat: role detection is path-based.
- `testFileCount`
  Meaning: number of test-role files in the benchmark project.
  Appears in: project profiles and reports.
  Formula: file-tree entries where role is `test`.
  Interpretation: higher can increase raw full-file context size.
  Caveat: test helpers outside test roots still depend on role detection.
- `totalLinesOfCode`
  Meaning: approximate code lines across source and test files.
  Appears in: project profiles and reports.
  Formula: nonblank, non-comment lines counted by `countApproximateCodeLines`.
  Interpretation: higher means more code context overall.
  Caveat: this is approximate and language-agnostic.
- `sourceLinesOfCode`
  Meaning: approximate code lines across source files only.
  Appears in: project profiles and reports.
  Formula: approximate code-line count over source-role files.
  Interpretation: higher usually means more production logic.
  Caveat: comment stripping is simple.
- `testLinesOfCode`
  Meaning: approximate code lines across test files only.
  Appears in: project profiles and reports.
  Formula: approximate code-line count over test-role files.
  Interpretation: higher can increase context noise for raw reads.
  Caveat: tests may still be relevant to answer-key tasks.
- `languageCount`
  Meaning: number of detected code languages in source and test files.
  Appears in: project profiles and reports.
  Formula: unique language count from file-tree metadata.
  Interpretation: higher means more language switching cost.
  Caveat: only known file extensions are counted.
- `internalImportCount`
  Meaning: approximate count of local/internal imports in source files.
  Appears in: project profiles and reports.
  Formula: import-pattern count from `countInternalImports`.
  Interpretation: higher means more cross-file coupling.
  Caveat: regex-based and approximate.
- `exportedSymbolEstimate`
  Meaning: approximate count of exported or top-level callable symbols.
  Appears in: project profiles and reports.
  Formula: regex-based count from `countExportedSymbols`.
  Interpretation: higher means more symbol-selection work.
  Caveat: Python counting treats top-level defs/classes as exported.
- `taskCount`
  Meaning: number of benchmark tasks associated with the project suite or case set used to profile it.
  Appears in: project profiles and reports.
  Formula: provided task stats input during profile generation.
  Interpretation: higher suggests broader benchmark coverage.
  Caveat: this is metadata, not code structure.
- `expectedRelevantFilesAverage`
  Meaning: average count of expected relevant files across answer-key tasks.
  Appears in: project profiles and reports.
  Formula: average expected-file count from profiled tasks.
  Interpretation: higher means tasks span more files.
  Caveat: depends on case selection quality.
- `expectedRelevantSymbolsAverage`
  Meaning: average count of expected relevant symbols across answer-key tasks.
  Appears in: project profiles and reports.
  Formula: average expected-symbol count from profiled tasks.
  Interpretation: higher means symbol selection is less trivial.
  Caveat: depends on answer-key breadth.
- `maxFileLines`
  Meaning: maximum raw line count of any code file in the project.
  Appears in: project profiles and reports.
  Formula: max `lines` value from code-role file-tree entries.
  Interpretation: higher means a single-file read can be heavier.
  Caveat: uses raw line counts, not approximate code lines.
- `averageFileLines`
  Meaning: average raw line count across code files.
  Appears in: project profiles and reports.
  Formula: average `lines` value across source and test code entries.
  Interpretation: higher means broader files on average.
  Caveat: small files and tests can pull the average down.
- `complexityScore`
  Meaning: 0-100 weighted project complexity score.
  Appears in: project profiles and experiment reports.
  Formula: `benchmark-project-complexity-v1` in `src/evaluation/projectComplexity.ts`.
  Interpretation: higher means raw full-file reading should be less attractive.
  Caveat: it is heuristic, not a runtime truth metric.
- `complexityLevel`
  Meaning: bucketed project size label such as `small`, `medium`, or `large`.
  Appears in: project profiles and reports.
  Formula: manually assigned profile label.
  Interpretation: human-readable size category.
  Caveat: coarse label; use the score and metrics for detail.

In the released v0.5.1 benchmark suite, the task statistics (`taskCount`, `expectedRelevantFilesAverage`, `expectedRelevantSymbolsAverage`) of the two warm-index benchmark projects are derived from the dedicated corpus `benchmarks/contracts/warm-index-benchmark-cases.json`: the averages are the mean `expectedFiles` and `expectedSymbols` counts of that project's cases, rounded to two decimals. `npm run verify:benchmarks` fails if a profile disagrees with the corpus. The `benchmark-project-complexity-v1` formula, its weights, and its caps are unchanged; the current values are:

| Project | `taskCount` | `expectedRelevantFilesAverage` | `expectedRelevantSymbolsAverage` | `complexityScore` |
|---|---|---|---|---|
| `task-workflow-medium-ts` | 6 | 3.83 | 4.33 | 31 |
| `task-analytics-large-mixed` | 6 | 4.5 | 4.67 | 47 |

Task locality (`localized`, `cross-module`, `broad-change`) is benchmark metadata on each corpus case. It is not a metric, score, or ranking, and it does not enter the complexity formula.

## Prompt complexity metrics

- `promptChars`
  Meaning: prompt length in characters.
  Appears in: prompt variants, experiment runs, and prompt report tables.
  Formula: `promptText.length`.
  Interpretation: higher means more instruction payload.
  Caveat: character count is not provider billing.
- `promptEstimatedTokens`
  Meaning: estimated prompt tokens.
  Appears in: prompt variants and prompt report tables.
  Formula: `estimated_chars_div_4` via `src/core/countTokens.ts`.
  Interpretation: useful for rough relative comparisons.
  Caveat: not provider-reported usage.
- `instructionCount`
  Meaning: approximate count of instruction-like phrases in the prompt.
  Appears in: prompt report tables.
  Formula: regex count in `measurePromptComplexity`.
  Interpretation: higher means denser instruction framing.
  Caveat: approximate text heuristic.
- `constraintCount`
  Meaning: approximate count of constraint-like phrases in the prompt.
  Appears in: prompt report tables.
  Formula: regex count in `measurePromptComplexity`.
  Interpretation: higher means tighter behavioral constraints.
  Caveat: approximate text heuristic.
- `requestedOutputFieldCount`
  Meaning: count of output fields explicitly requested from the agent.
  Appears in: prompt report tables.
  Formula: number of known field names found in the prompt text.
  Interpretation: higher means a more structured answer contract.
  Caveat: limited to predefined field names.
- `taskStepCount`
  Meaning: count of numbered steps in the prompt body.
  Appears in: prompt report tables.
  Formula: regex count of `1.`, `2.`, and so on.
  Interpretation: higher means more explicit workflow steps.
  Caveat: only numbered steps count.
- `expectedFactCount`
  Meaning: number of answer-key facts in scope for the prompt.
  Appears in: prompt report tables.
  Formula: answer-key fact count.
  Interpretation: higher means more correctness evidence required.
  Caveat: depends on case design.
- `expectedFileCount`
  Meaning: number of expected relevant files in the answer key.
  Appears in: prompt report tables.
  Formula: answer-key expected-file count.
  Interpretation: higher means broader context demand.
  Caveat: answer-key driven.
- `expectedSymbolCount`
  Meaning: number of expected relevant symbols in the answer key.
  Appears in: prompt report tables.
  Formula: answer-key expected-symbol count.
  Interpretation: higher means more symbol-level targeting.
  Caveat: answer-key driven.
- `requiresGraphGuidedRetrieval`
  Meaning: whether the prompt explicitly requires my-dev-kit retrieval flow.
  Appears in: prompt report tables.
  Formula: `strategy === "my-dev-kit-guided"`.
  Interpretation: `true` means command-guided retrieval is expected.
  Caveat: not a guarantee that the agent followed it.
- `requiresCommandExecution`
  Meaning: whether the prompt expects command execution.
  Appears in: prompt report tables.
  Formula: `strategy === "my-dev-kit-guided"`.
  Interpretation: `true` means retrieval commands are part of the task.
  Caveat: prompt intent only.

## Experiment and run metrics

- `durationMs`
  Meaning: measured wall-clock duration of a normalized run.
  Appears in: experiment runs, comparisons, and reports.
  Formula: runtime duration from `runMeasuredCommand` or orchestrator timing.
  Interpretation: lower is faster.
  Caveat: includes local CLI overhead.
- `status`
  Meaning: normalized run outcome such as `completed`, `failed`, `timeout`, `agent-unavailable`, `agent-limit-reached`, or `invalid-output`.
  Appears in: experiment runs and reports.
  Formula: outcome classification in `src/evaluation/classifyAgentRunOutcome.ts`.
  Interpretation: explains whether a run is usable for comparison.
  Caveat: external account/session failures are not code regressions.
- `tokenUsageSource`
  Meaning: where token counts came from.
  Appears in: experiment runs and reports.
  Formula: adapter normalization from `src/agents`.
  Interpretation: provider-reported sources are stronger than missing values.
  Caveat: depends on adapter output format.
- `tokenUsageReliability`
  Meaning: trust label for token usage fields.
  Appears in: experiment runs and reports.
  Formula: adapter normalization from `src/agents`.
  Interpretation: stronger labels mean better comparison quality.
  Caveat: missing or partial token fields reduce reliability.
- `inputTokens`
  Meaning: provider-reported input token count when available.
  Appears in: experiment runs and reports.
  Formula: parsed from agent output.
  Interpretation: lower means less prompt/context input.
  Caveat: may be unavailable.
- `outputTokens`
  Meaning: provider-reported output token count when available.
  Appears in: experiment runs and reports.
  Formula: parsed from agent output.
  Interpretation: lower means a shorter generated response.
  Caveat: may be unavailable.
- `totalTokens`
  Meaning: provider-reported total token count when available.
  Appears in: experiment runs, comparisons, and reports.
  Formula: parsed from agent output or combined provider fields.
  Interpretation: used for token savings comparisons.
  Caveat: prompt estimates do not replace missing totals.
- `correctnessScore`
  Meaning: deterministic answer-key-based correctness score.
  Appears in: correctness artifacts and reports.
  Formula: `0.25 * fileMatchScore + 0.25 * symbolMatchScore + 0.50 * factMatchScore`.
  Interpretation: higher is better; pass threshold is `>= 0.70` with required fact checks.
  Caveat: not semantic judging.
- `fileMatchScore`
  Meaning: fraction of expected files found by the parsed answer.
  Appears in: correctness artifacts and reports.
  Formula: expected files found divided by expected files total.
  Interpretation: higher means better file targeting.
  Caveat: exact-file matching is strict.
- `symbolMatchScore`
  Meaning: fraction of expected symbols found by the parsed answer.
  Appears in: correctness artifacts and reports.
  Formula: expected symbols found divided by expected symbols total.
  Interpretation: higher means better symbol targeting.
  Caveat: depends on parsed answer quality.
- `factMatchScore`
  Meaning: weighted fraction of expected facts found by the parsed answer.
  Appears in: correctness artifacts and reports.
  Formula: matched fact weights divided by total fact weights.
  Interpretation: higher means better factual correctness coverage.
  Caveat: answer-key fact wording still matters.
- `tokenSavingsPercent`
  Meaning: percent reduction in total tokens for my-dev-kit versus raw full-file.
  Appears in: experiment comparisons, summaries, and reports.
  Formula: `(rawTotalTokens - myDevKitTotalTokens) / rawTotalTokens * 100`.
  Interpretation: positive means my-dev-kit used fewer tokens; negative means it used more.
  Caveat: only valid when both paired runs expose total tokens.
- `durationReductionPercent`
  Meaning: percent reduction in wall-clock duration for my-dev-kit versus raw full-file.
  Appears in: experiment comparisons, summaries, and reports.
  Formula: `(rawDurationMs - myDevKitDurationMs) / rawDurationMs * 100`.
  Interpretation: positive means my-dev-kit was faster; negative means it was slower.
  Caveat: local machine noise affects timing.
- `reliabilityLabel`
  Meaning: comparison-level quality label such as `strong`, `correctness-only`, `partial`, `unavailable`, `limit-reached`, or `failed`.
  Appears in: experiment comparisons and reports.
  Formula: derived from paired run outcomes and metric availability.
  Interpretation: stronger labels mean safer aggregate interpretation.
  Caveat: comparison reliability is not the same as correctness.

## Planned v0.4.3 metrics

Implemented in `src/evaluation/stageContextMetrics` and published in `v0.4.3`. This section is retained under its original "Planned v0.4.3 metrics" heading for documentation-consistency tooling; the metrics below are implemented and published, not planned. See [ROADMAP.md](ROADMAP.md) and [CHANGELOG.md](../CHANGELOG.md) for its release state.

Every ratio metric below reports `availability` (`available`, `unavailable`, or `not-applicable`), `numerator`, `denominator`, and `rate` explicitly. Missing metric input is reported as `unavailable`, never coerced to zero; `not-applicable` is distinct from both. Every count metric reports `availability`, `count`, and bounded `evidenceKeys`.

- `requiredEvidenceRecall`
  Meaning: fraction of fixture-required evidence (files, symbols, source ranges, contracts, validators, constants, errors, schemas/serializers, production responsibilities, package scripts, test commands, and workflow/stage/command/rule/report-contract IDs) found in observed evidence.
  Formula: matched required evidence / total required evidence.
  Caveat: requires an explicit `StageContextExpectationFixtureV1`; not computable without it.
- `allowedEvidenceCoverage`
  Meaning: fraction of fixture-allowed (optional) evidence found in observed evidence.
  Formula: matched allowed evidence / total allowed evidence.
- `forbiddenEvidenceInclusion`
  Meaning: fraction of fixture-forbidden evidence that was nonetheless observed.
  Formula: observed forbidden evidence / total forbidden evidence.
  Caveat: a `not-applicable` availability when no forbidden evidence is defined is not the same as zero forbidden inclusion.
- `irrelevantFileInclusion` / `irrelevantInstructionInclusion`
  Meaning: count of observed files/instructions that are not required or allowed by the fixture.
  Caveat: zero irrelevant items is a real, available zero, not the same as `unavailable`.
- `requiredProvenanceRecall`
  Meaning: fraction of fixture-required provenance evidence IDs found in observed evidence.
- `responsibilityMappingCompleteness`
  Meaning: per source instance, whether context-capsule/retrieval-audit-record responsibility mappings are mapped, partially mapped, unmapped, or not applicable, with a mapped rate; partial mappings do not count as complete.
- `stateComparisons`
  Meaning: explicit expected-versus-actual comparisons of artifact state fields (for example context/role adequacy status, freshness state, truncation, unresolved-item counts, warning counts) declared in the fixture's expected states, each with its own `available`/`unavailable`/`not-applicable` availability.
- `contextSize`
  Meaning: per-source character count and estimated token count, plus totals, across all context sources supplied to the strategy.
  Formula: estimated tokens use `ceil(characterCount / 4)` per source — an estimate, not provider-reported tokens.
- `consideredButUnselectedReads` / `unnecessaryReads`
  Meaning: counts of considered-but-unselected and unnecessary reads.
  Caveat: the published upstream `RetrievalAuditRecord` does not expose this evidence; these metrics report `unavailable` with an explicit reason, never zero.
- `targetImmutability`
  Meaning: count of target mutations detected between the before and after target snapshots for a run.
  Caveat: reports `unavailable` when no target-immutability configuration was supplied for the run; a configured, unchanged target reports an available count of zero.

Repeated-run determinism (`StageContextDeterminismResultV1` in `src/evaluation/stageContextDeterminism`) reports whether repeated canonical runs (`repeatCount` 1 through 10, run 1 as baseline) produce identical canonicalized run values via SHA-256 digest comparison. A single run reports `not-applicable`; a canonicalization failure (for example a circular reference) reports `unavailable`.

## Producer-readiness bridge metrics (v0.4.4)

Implemented in `src/evaluation/stageContextMetrics` (`calculateOwnerMetrics.ts`, `calculateAllocationMetrics.ts`, `calculateTruncationClassification.ts`, `calculateSupplementalRawAgreement.ts`, `calculateReadinessAgreement.ts`, `calculateCriticalityMetrics.ts`) and composed once per run by `evaluateProducerReadinessBridge.ts`. These metrics read only evidence Batch 1's readers and the existing `v0.4.3` `ContextCapsule`/`RetrievalAuditRecord` readers already preserve; none reimplement upstream owner selection, evidence allocation, producer parity, or orchestrator readiness. Every metric below uses the same `available`/`unavailable`/`not-applicable` availability model as the `v0.4.3` metrics above; unavailable and not-applicable remain distinct from an available zero.

- `selectedOwnerEvidence` / `expectedOwnerPresent` / `forbiddenOwnerPresent` / owner false positives / false negatives
  Meaning: the owner identities the frozen my-dev-kit producer already selected (`ContextCapsule.selectedOwners`), compared against explicit fixture-declared required/allowed/forbidden owner expectations.
  Caveat: with no owner expectations declared, all four ratio/count metrics report `not-applicable`, not zero. An owner outside a fixture-declared closed set (or explicitly forbidden) is a false positive only when that closed set or forbidden set actually exists.
- `requiredGroupCapacity` / `usedReservation` / `borrowedCapacity` / `unusedCapacity`
  Meaning: per evidence-group allocation facts read directly from `ContextCapsule.evidenceGroups` (`limit`, `usedCount`).
  Caveat: `borrowedCapacity` always reports `unavailable` — no frozen my-dev-kit artifact field exposes cross-group capacity borrowing. `unusedCapacity` is computed (`limit - usedCount`) only when a limit is declared and the result is non-negative; a negative result reports `unavailable` with a diagnostic reason rather than a negative number.
- `requiredEvidenceOmitted`
  Meaning: fixture-required evidence absent from observed evidence.
  Caveat: `requiredEvidenceOmittedEntries[].groupId` is always `null` under the current expectation model — expectation items do not declare a group, so group linkage cannot be derived without inventing a mapping.
- Truncation classification (`avoidable` / `genuine-hard-limit` / `unresolved` / `none`)
  Meaning: classifies each `TruncationRecord` using only `limit`, `used`, and `requiredEvidenceLost`. `avoidable` when required evidence was lost while `used` remained below the declared `limit`; `genuine-hard-limit` when `used` reached or exceeded the limit; `unresolved` when no limit is declared; `none` when no required evidence was lost.
  Caveat: missing required evidence alone never proves `avoidable` — it requires the authoritative `requiredEvidenceLost` and `limit`/`used` evidence together.
- Supplemental/raw agreement
  Meaning: per-field comparison between a Batch 1 supplemental document and the raw `ContextCapsule`/`RetrievalAuditRecord`, limited to fields whose vocabularies are directly, losslessly comparable (canonical repository identity, role, freshness, and truncation-as-yes/no).
  Caveat: adequacy agreement always reports `unavailable` — my-dev-kit's four-sentence `ContextAdequacyStatus` values have no verified mapping onto the orchestrator's five-slug `DeclaredAdequacy` vocabulary, and none is invented. Missing evidence on one side reports `unavailable`, never a forced contradiction. `upstreamProducerParityPreserved` reflects that a successfully read raw pair is itself observed evidence the frozen `assertRawEvidenceParity()` write-time guard already held — it is never recomputed by comparing fields.
- Readiness agreement (`decisionAgreement`, `invalidReady`, `validBlocked`)
  Meaning: compares the observed `OrchestratorContextReadinessResultV1` against an explicit fixture-declared readiness expectation. `invalidReady` is available `true` only when the observed decision is `ready` while the fixture explicitly requires blocking behavior with expected issue codes. `validBlocked` requires the observed decision, allowed decisions, and issue codes to all agree with the fixture.
  Caveat: with no readiness expectation, all three report `not-applicable`. With no readiness input, all three report `unavailable`. None of these ever call or reimplement the frozen orchestrator's `contextReadiness.ts`.
- Criticality-overlay agreement / `mappedCriticalCompleteness`
  Meaning: compares fixture-declared expected criticality per responsibility ID against the `criticality`/`mappingStatus` fields my-dev-kit's own `ResponsibilityMapping` already carries. `mappedCriticalCompleteness` counts only applicable, full-mapping-required, expected-critical responsibilities with resolvable mapping status; partially mapped and unmapped responsibilities never count as complete.
  Caveat: a responsibility with no matching raw mapping entry reports `unavailable`/`missingMappingEvidenceCriticalIds`, and is excluded from the denominator rather than treated as unmapped. With zero resolvable denominator entries, `mappedCriticalCompleteness` reports `not-applicable`, not an available zero.

No composite score, grade, ranking, or lab-generated readiness verdict is calculated anywhere in this section.

## Context-integrity metrics (v0.4.5)

Implemented in `src/evaluation/stageContextMetrics` and composed once per run by the same `evaluateProducerReadinessBridge.ts` used by the `v0.4.4` metrics above. These metrics read only condition-aware producer evidence mirrored exactly from the published `my-dev-kit` `v1.10.4` contract and run-integrity evidence mirrored exactly from the published `my-dev-kit-orchestrator` `v1.2.3` contract; none reimplement upstream witness-adequacy, allocation, judge, correction, or lifecycle policy. Every metric below uses the same `available`/`unavailable`/`not-applicable` availability model as the `v0.4.3`/`v0.4.4` metrics; agreement-style metrics additionally report one of the shared `AgreementOutcomeV1` values (`agreement`, `contradiction`, `insufficient-evidence`, `unsupported-legacy-evidence`, `not-applicable`), never a lab-derived pass/fail verdict.

**Allocation and spillover** (`calculateAllocationMetrics.ts`, per-group and aggregate over `ContextCapsule.groupTruncation`):

- `requiredGroupCapacity` / `usedReservation` / `unusedCapacity`
  Meaning: per-group hard limit, used count, and computed unused capacity (`limit - usedCount`) read from `EvidenceGroup`.
  Caveat: `requiredGroupCapacity`/`unusedCapacity` report `unavailable` when no hard limit is declared; a negative computed remainder is treated as a data inconsistency and reported `unavailable` with a diagnostic reason rather than a negative number.
- `borrowedCapacity`
  Meaning: cross-group capacity borrowing.
  Caveat: always reports `unavailable` — no frozen `my-dev-kit` artifact field exposes cross-group borrowing; this is never inferred from other fields.
- Per-group allocation fields (`reservation`, `initiallySelectedCount`, `unusedReservationContributed`, `borrowedCapacity`, `governingHardBound`, `requiredOmittedCount`, `optionalOmittedCount`, `adequacyAffected`, `aggregateCapacityUsed`, `aggregateCapacityRemaining`)
  Meaning: read directly, field-for-field, from each `GroupTruncationEntry`.
  Caveat: a group entry with none of these additive fields set reports `unavailable` for the whole entry (legacy schema-major-1 evidence), never zero.
- Aggregate allocation totals (`totalReservation`, `totalInitiallySelected`, `totalUnusedReservationContributed`, `totalBorrowedCapacity`, `totalRequiredOmitted`, `totalOptionalOmitted`, `totalDropped`) and group lists (`groupsContributingUnusedReservation`, `groupsBorrowingCapacity`, `groupsWithRequiredOmission`, `groupsWithOptionalOnlyOmission`, `groupsWithAdequacyAffected`)
  Meaning: sums and group-ID lists across all evidence groups.
  Caveat: `not-applicable` when there are no evidence groups; `unavailable` when no group exposes allocation diagnostics; a total is reported `null` (`partial: true`) rather than partially summed when any contributing group lacks a needed field.
- `requiredEvidenceOmitted`
  Meaning: fixture-required evidence (from `StageContextExpectationFixtureV1`) missing from observed evidence.
  Caveat: `groupId` on each omitted-evidence entry is always `null` — expectation items do not declare a group, so group linkage is never invented. `not-applicable` when nothing required is missing.
- Truncation classification (`avoidable` / `genuine-hard-limit` / `unresolved` / `none`)
  Meaning: classifies each `TruncationRecord` using only `limit`, `used`, and `requiredEvidenceLost` — unchanged from the `v0.4.4` classification, now composed alongside the `v0.4.5` allocation/spillover evidence.
- Spillover diagnostics (`groupsContributing`, `groupsBorrowing`, `totalContributed`, `totalBorrowed`, `contributionCoversBorrowing`)
  Meaning: which groups contributed unused reservation versus borrowed capacity, and whether total contribution covers total borrowing.
  Caveat: `unavailable` when no group exposes `v1.10.3`/`v1.10.4` allocation diagnostics.

**Condition coverage** (`calculateConditionCoverageMetrics.ts`, over `roleConditionCoverage`):

- `requiredConditionsTotal` / `requiredConditionsSatisfied` / `requiredConditionsMissing` / `requiredConditionsLost`
  Meaning: counts of required conditions by coverage state — `satisfied` (`conditionSatisfied`), `lost-to-allocation` (`lostRequiredCondition`), or `missing-evidence` (neither).
- `optionalConditionsTotal` / `optionalConditionsSatisfied` / `optionalConditionsMissing`
  Meaning: the same breakdown for non-required conditions.
- `witnessEvidence`
  Meaning: per-condition witness detail (`witnessPolicy`, `requiredWitnessCount`, `availableWitnessCount`, `retainedWitnessCount`, `retainedWitnessIds`, `adequateWitnessRemains`, `coverageState`, `lossReason`, `evidenceGroupIds`) read directly from each `RoleConditionCoverage` entry.
  Caveat: retained-witness identifiers are never fabricated from counts alone; only IDs the producer actually supplied are reported.
- `lastWitnessLossCount`
  Meaning: count of required conditions that lost their last adequate witness (`lostRequiredCondition`).
  Caveat: a real, available zero (no last-witness loss) is distinct from `unavailable` (no condition-coverage evidence at all).
- `conditionToGroupMapping`
  Meaning: whether each condition's `evidenceGroupIds` reference known evidence groups (`mapped`, `unknownGroupIds`).
- Overall availability
  Caveat: the entire metric block reports `unavailable` when `roleConditionCoverage` is absent — this is the expected, documented case for the `v0.4.5` failed-run fixture, which predates condition-level diagnostics (legacy schema-major-1 producer evidence), never treated as an evaluated-empty result.

**Agreement metrics** (comparing producer evidence against itself, and producer evidence against orchestrator run-integrity evidence):

- `producerConditionAgreement`
  Meaning: compares `roleAdequacy.status` against condition-coverage evidence; flags `PRODUCER_INADEQUATE_BUT_ALL_REQUIRED_CONDITIONS_RETAINED` and `PRODUCER_ADEQUATE_BUT_REQUIRED_CONDITION_LOST` contradictions.
  Caveat: reports `unsupported-legacy-evidence` (not `contradiction` or `agreement`) when condition-coverage evidence itself is unavailable — this is the case for the failed-run fixture.
- `requiredEvidenceLossAgreement`
  Meaning: compares `truncation.requiredEvidenceLost` against explicit condition-loss/required-omission evidence; flags `REQUIRED_EVIDENCE_LOST_FALSE_BUT_CONDITION_LOSS_DETECTED` and `REQUIRED_EVIDENCE_LOST_TRUE_BUT_NO_CONDITION_OR_GROUP_LOSS_DETECTED`.
- `capsuleAuditConditionAgreement`
  Meaning: whether the context capsule and retrieval audit record agree on `roleConditionCoverage`, `truncation`, and `roleAdequacy`, using the existing capsule/audit consistency selector.
- `readinessPromptAgreement`
  Meaning: compares `gate.readinessClassification` against `stageMayRenderNormalPrompt` (derived from structured blocked-stage evidence — **not** a literal upstream `promptMode` field, which the orchestrator does not expose) for context-sensitive stages (`implementation`, `test-implementation`); flags `READY_BUT_PROMPT_NOT_NORMAL` and `REFRESH_REQUIRED_BUT_PROMPT_NORMAL`.
  Caveat: `not-applicable` for non-context-sensitive stages.
- `readinessExpectedJudgeAgreement`
  Meaning: checks the gate's own `contextReady`/`expectedJudgeVerdict` invariant; flags `CONTEXT_READY_BUT_EXPECTED_NOT_PASS` and `CONTEXT_NOT_READY_BUT_EXPECTED_NOT_NEED_CONTEXT`.
- `expectedActualJudgeAgreement`
  Meaning: compares the gate's `expectedJudgeVerdict` against the parsed `authoredJudgeVerdict`; flags malformed/missing judge verdicts and the upstream `JUDGE_VERDICT_CONTRADICTS_RUN_INTEGRITY` code (preserved verbatim when the orchestrator's own `blockingCodes` include it) when an authored `PASS` contradicts a canonical `NEED_CONTEXT` requirement.
  Caveat: `insufficient-evidence` when no `judgeIntegrity` evidence was supplied. A syntactically valid, accepted verdict that legitimately differs from the expected one (e.g. a correction-route or terminal blocked verdict) is not itself flagged as a contradiction.
- `judgeCorrectionAgreement`
  Meaning: checks that a `PASS` verdict has no active correction route, that a corrective verdict requiring correction has one, and that `acceptedCorrectionStage` matches the structured route's `routedStage`; flags `PASS_WITH_ACTIVE_CORRECTION_ROUTE`, `CORRECTIVE_VERDICT_WITHOUT_ROUTE`, and `CORRECTION_DESTINATION_MISMATCH`.
- `judgeFinalEligibilityAgreement`
  Meaning: checks that `finalReportEligible` only holds when the authored verdict is `PASS`, parsed, accepted, and matches the expected verdict; flags `ELIGIBLE_WITH_NON_PASS_JUDGE`, `ELIGIBLE_WITH_MALFORMED_OR_MISSING_JUDGE`, `ELIGIBLE_WITH_UNACCEPTED_JUDGE`, and `ELIGIBLE_WITH_UNMATCHED_EXPECTED_VERDICT`.
- `eligibilityFinalArtifactAgreement`
  Meaning: checks eligibility against final-artifact presence and verdict; flags `ELIGIBLE_BUT_ARTIFACT_MISSING`, `INELIGIBLE_BUT_ARTIFACT_PRESENT`, `NEED_CONTEXT_FOLLOWED_BY_FINAL_PASS` (or the more general `INELIGIBLE_WITH_FINAL_PASS`), and `FINAL_ARTIFACT_MALFORMED_VERDICT`. This is the metric that surfaces the real historical `v1.11.0` Batch 1 failed-run's contradiction: a `NEED_CONTEXT` gate followed by a final report with verdict `PASS`.
- `lifecycleIntegrityAgreement`
  Meaning: per-stage lifecycle entries (`completionBasis`: `not-complete` / `artifact-presence-only` / `manual-record`) checked against expected run-integrity blocking; flags `MANUAL_MARK_COMPLETE_BYPASS_SUCCEEDED` when a stage that should be blocked (by `gate.blockedStageNames` or final-report ineligibility) resolved to `complete` anyway, whether through a manual mark-complete record or artifact presence alone.
  Caveat: `not-applicable` when no lifecycle evidence was supplied.
- `endToEndSummary` (`category`: `full-agreement` / `contradiction-present` / `insufficient-evidence` / `unsupported-legacy-evidence`)
  Meaning: aggregates all component agreement outcomes above (plus `producerReadiness` from the `v0.4.4` bridge) — any contradiction anywhere makes the category `contradiction-present`; otherwise any `insufficient-evidence` or `unsupported-legacy-evidence` component determines the category; only when every component agrees is the category `full-agreement`.
  Caveat: this is an aggregation of agreement/contradiction state, not a composite score, grade, ranking, or release verdict — no such value is calculated anywhere in this section.

**Fixture assurance:**

- Fixture hash verification (`src/evaluation/ecosystemFixtures/verifyFixtureHashes.ts`)
  Meaning: SHA-256 comparison of tracked fixture files against the manifest's recorded hashes.
  Interpretation: `ok: false` means the on-disk fixture bytes no longer match what was frozen; evaluation results built from a failed hash check should not be trusted.
- Determinism and fixture self-immutability
  Meaning: reuses `calculateStageContextDeterminism`/`canonicalizeStageContextRun` (`v0.4.3`) to confirm repeated evaluations of the same fixture produce identical canonicalized results, and re-runs fixture hash verification to confirm the frozen bytes were not mutated by evaluation.
  Caveat: this is fixture-level self-immutability, not the `v0.4.3` live-target-mutation check — no live target repository is exercised by this evaluation path.

## Warm-index reuse metrics

Introduced in v0.5.0. The `warm-index-reuse` plugin calculates these metrics once, in `src/experiments/plugins/warmIndexReuse/metrics.ts`, from bounded execution summaries and bounded fake-agent evidence. The report section (`report.warmIndexReuse` in `report.json`, and the text and HTML "Warm Index Reuse Evidence" sections) and the four warm-index plots render these precomputed values; they never recalculate a formula.

The released v0.5.1 expanded benchmark suite adds no warm-index metric and changes no formula: over the dedicated 12-case corpus the same metrics run through task ordinal 6 in each project, and amortization and cumulative sums restart for each project. No token-savings percentage, break-even task, winner, speedup, ranking, or provider billing metric is calculated.

**Availability contract.** Every warm-index metric carries `availability`, `value`, `unit`, `source`, `reason`, and `tokenCountMethod`:

- `available`: `value` is a finite number and `reason` is `null`. Zero is a valid available value.
- `unavailable`: `value` is `null` and `reason` explains the missing or invalid evidence. Missing evidence is never reported as zero, and a non-finite upstream number becomes `unavailable` with an invalid-input reason.
- `not-applicable`: `value` is `null` and `reason` explains why the metric does not apply. The contract supports it; the current warm-index metrics do not emit it.

Units are `ms`, `characters`, `estimated-tokens`, `tokens`, and `score`; the affected-neighborhood metrics below add `count` and `percent` in v0.6.1. Sources are `measured`, `derived`, `estimated-chars-div-4`, and `agent`. `tokenCountMethod` is set only for estimated-token metrics (currently `estimated_chars_div_4`).

**Task ordinal.** Tasks keep their filtered source order inside each benchmark project and are numbered `1, 2, 3, …` per project. Ordinals, amortization, and every cumulative sum restart for each benchmark project.

**Direct measurements (per task):**

- Raw context characters / warm retrieved context characters (`characters`, `measured`)
  Meaning: characters in the raw full-file context and in the retrieved my-dev-kit context.
  Caveat: unavailable when that side produced no evidence (for example, a raw baseline failure, or no warm retrieval because the project index was not prepared).
- Raw estimated context tokens / warm estimated context tokens (`estimated-tokens`, `estimated-chars-div-4`)
  Meaning: the character-based context-size estimate, `ceil(characters / 4)`.
  Caveat: a context-size estimate, not provider token usage and not fake-agent token usage.
- Raw context-construction duration (`ms`, `measured`)
  Meaning: time to build the raw full-file context for the task. It is not agent duration.
- Warm retrieval duration (`ms`, `measured`)
  Meaning: search, lookup, slice, and source against the already prepared index. It never includes the index build.
  Caveat: a skipped retrieval (no usable context) still reports its measured duration and sizes; its outcome remains `skipped`.
- Index build duration (per project, `ms`, `measured`)
  Meaning: the measured duration of the project's single my-dev-kit `index` command.
  Caveat: available whenever a build was attempted and measured, even if the build failed. Unavailable, never zero, when the project group was structurally inconsistent and no index setup was attempted.

**Derived measurements (per task):**

- Amortized index build duration (`ms`, `derived`)
  Formula: `amortizedIndexBuildDurationMs(N) = indexBuildDurationMs / N` for task ordinal `N`, without rounding.
  Caveat: available only when the project prepared a valid index session. A failed or never-attempted index is not amortized.
- Cumulative raw component duration (`ms`, `measured`)
  Formula: sum of raw context-construction durations for tasks `1..N`.
- Cumulative warm component duration (`ms`, `derived`)
  Formula: `indexBuildDurationMs` (counted once) plus the warm retrieval durations for tasks `1..N`. At `N = 1` this is the cold-start warm cost: index build plus the first retrieval.
  Caveat: requires a prepared index session. It is a sum of measured components, not wall-clock or end-to-end latency, and it is not a speedup claim.
- Cumulative raw / warm estimated context tokens (`estimated-tokens`, `estimated-chars-div-4`)
  Formula: sum of that side's estimated context tokens for tasks `1..N`. No index-token cost is added; indexing is a local repository operation, not model context.
  Caveat: if different token-count methods appear within one prefix, the cumulative value is unavailable rather than summed.

**Strict-prefix rule.** A cumulative metric at ordinal `N` is available only when every task `1..N` has the required input. After the first missing or invalid input, that cumulative metric stays unavailable for every later task in the project, with a reason naming the first incomplete task. The later tasks' direct metrics remain available.

**Fake-agent evidence (per task side):**

The plugin evaluates each task side that has context evidence once with the deterministic fake agent, through the existing prompt generator, answer parser, run classifier, and correctness scorer. A side with no context evidence is not evaluated, and its agent metrics are unavailable with that reason.

- Fake-agent correctness score (`score`, `agent`)
  Meaning: `correctnessScore` from the existing benchmark answer-key scorer (see "Experiment and run metrics" above).
  Caveat: available only when the fake-agent answer was scoreable (classified `completed` or `invalid-output`); a failed agent run reports `unavailable` with its status and error. It is deterministic benchmark-harness evidence, not real-model correctness, and retrieval success is never used as correctness.
- Fake-agent total tokens (`tokens`, `agent`)
  Meaning: `tokenUsage.totalTokens` exactly as reported by the fake agent (its prompt estimate plus a fixed simulated output count), with the reported token-usage source and reliability kept in the agent evidence.
  Caveat: simulated harness telemetry, not provider billing telemetry. When the fake agent reports no total (for example `FAKE_AGENT_MODE=missing-token-usage`), the value is unavailable; estimated context tokens are never substituted.
- Cumulative fake-agent total tokens (`tokens`, `agent`)
  Formula: sum of fake-agent total tokens for tasks `1..N` on that side, under the strict-prefix rule.

**Generic outcome metrics.** Available values also appear as `ExperimentMetric` entries on each outcome, with `variantId`, `caseId`, `unit`, and `description`. Both the `raw-full-file` and `warm-index-reuse` outcomes can carry `context-character-count`, `context-estimated-token-count`, `operation-duration-ms` (raw context construction or warm retrieval), `cumulative-component-duration-ms`, `cumulative-context-estimated-token-count`, `agent-correctness-score`, `agent-total-tokens`, and `cumulative-agent-total-tokens`. The warm outcome also carries `amortized-index-build-duration-ms` and the six released v0.6.1 affected-neighborhood metrics listed below. Unavailable metrics are omitted rather than emitted as zero. Run-level metrics are limited to `warm-index-project-count`, `warm-index-task-count`, and `warm-index-session-prepared-project-count`.

**Interpretation.** The report separates the one-time index cost from per-task retrieval cost and shows the fixed cost falling per task as more tasks reuse the index. It calculates no token-savings percentage, duration-reduction percentage, break-even task, composite score, winner, or ranking. Warm-index plots map the same precomputed values: amortized index build duration, raw versus retrieved estimated context tokens, fake-agent correctness (or campaign agent correctness for a `--campaign` run), and cumulative fake-agent total tokens. Unavailable values become skipped plot points with their reason.

### Warm-index real-agent campaign metrics (v0.5.2, released)

Available in the installed v0.5.2 CLI. A `--campaign` run replaces the deterministic fake-agent evaluation described above with one real Codex or Claude provider evaluation per task side with context evidence; every direct measurement, derived measurement, and the strict-prefix rule above are unchanged and reused as-is. Only the per-side agent evidence and its rollup are additive.

- `presetId`, `agentId`, `timeoutMs`, `selectedCaseCount`
  Meaning: which campaign preset ran, which single provider (`codex` or `claude`) it used, its resolved timeout, and how many cases were selected.
- `scheduledSideCount`, `executedSideCount`, `notRunForMissingContextCount`
  Meaning: how many task sides were scheduled for real-agent evaluation, how many actually ran, and how many were not run because that side had no context evidence (for example, a warm side with no prepared index).
- `outcomeCounts` (`completed`, `failed`, `timeout`, `invalidOutput`, `agentUnavailable`, `agentLimitReached`, `skipped`)
  Meaning: exact counts of each real-agent outcome across executed sides, from `classifyAgentRunOutcome`'s status mapping. None of these are folded into a single pass/fail count.
- `agentEvidenceStatus` (`complete`, `partial`, `unavailable`)
  Meaning: `complete` when every scheduled side executed and every executed side reported `completed`; `unavailable` when no side executed; `partial` otherwise.
  Interpretation: this is infrastructure/provider evidence completeness, not correctness. A campaign can report `agentEvidenceStatus: "partial"` while the underlying index/execution infrastructure completed normally — infrastructure status and provider status are reported separately, never conflated.
- `tokenEvidenceStatus` (`complete`, `partial`, `unavailable`)
  Meaning: `complete` when every executed side reports a finite total-token count; `unavailable` when no executed side does; `partial` otherwise.
  Caveat: Claude and Codex token exposure depends on that provider's actual CLI output for the run; token evidence is reported as `unavailable`/`partial` explicitly rather than assumed. No fixed claim that either provider always or never exposes a token total is made — `tokenEvidenceStatus` is the authoritative, per-run signal.

No token-savings percentage, break-even task, winner, ranking, or provider billing metric is calculated for a campaign run, matching the fake-agent path above.

### Index freshness evidence (v0.6.0)

Status: released in v0.6.0 and present in the current package. The freshness values below are report evidence, not metric formulas: no `ExperimentMetric` ID, plot, or gallery item is added for them.

Before each task's warm retrieval, the warm-index run compares the files the index snapshot proves were indexed against their current state and persists one assessment per task (`indexFreshness` in `warm-index-execution.json`). The report only presents that persisted assessment; it never re-reads the filesystem, re-hashes files, or invokes my-dev-kit.

- **Snapshot-scoped comparison.** Only files listed by the index snapshot are compared. Freshness does not establish that the whole repository is unchanged.
- **SHA-256 is the authority.** A file is modified when its current SHA-256 differs from the snapshot's, or missing when it no longer exists. A changed modified time with identical content is not a change; timestamps are diagnostic metadata only.
- **New and non-indexed files.** A file that was not represented in the snapshot is outside the comparison and is not, by itself, evidence that the index is stale. Lab does not guess which files my-dev-kit would index.
- **Four statuses.**
  - `fresh`: the snapshot was complete, every represented file was compared, and every content identity still matches.
  - `stale`: a complete comparison confirmed at least one represented file is modified or missing.
  - `partially-stale`: at least one represented file is confirmed changed, but comparison evidence is incomplete (a partial snapshot or unresolved comparisons).
  - `unknown`: no confirmed change established staleness, but evidence is insufficient to prove freshness (an unavailable or partial snapshot, or an unresolved comparison). It is never treated as `fresh`.
- **`unknown` versus not assessed.** `unknown` means an assessment ran and could not prove freshness. A task with no assessment (for example a report from before v0.6.0) is shown as `not assessed` and counted as unassessed, never as `unknown`.
- **Report-level counts.** `report.warmIndexReuse.indexFreshnessSummary` holds direct presentation counts of assessed, unassessed, `fresh`, `stale`, `partially-stale`, and `unknown` tasks (assessed equals the sum of the four statuses). They are counts, not `ExperimentMetric` formulas: no percentage, score, or ranking is calculated. Each task's `indexFreshness` lists at most 20 changed files and 10 unresolved comparisons, with the persisted totals and the omitted count; hashes stay in `warm-index-execution.json`.
- **Observational only.** Freshness does not trigger reindexing, suppress or alter warm retrieval, or change execution status, correctness, provider or agent outcome status, or token evidence. v0.6.0 makes no reindex recommendation.

### Affected-neighborhood metrics (v0.6.1)

Status: released in v0.6.1. This evidence extends the warm-index evidence above without a new command, flag, plugin, plot, or gallery item.

For each task, after that task's freshness assessment and before its warm retrieval, the run maps the confirmed changed indexed files, and the baseline symbols they contain, onto the baseline my-dev-kit graph of the prepared warm index, takes the exactly one-hop neighborhood, maps the task's `expectedFiles` and `expectedSymbols` onto the same graph, and compares them. The assessment is persisted as the per-task `affectedNeighborhood` in `warm-index-execution.json`. The metric owner (`metrics.ts`) converts that persisted assessment into the six warm-side metrics below exactly once; the report renders the metric owner's objects and never recomputes them.

All six metrics are warm-side only (they are not on the raw-full-file side, because raw context construction does not own baseline index graph evidence), have source `derived`, and carry the standard availability contract: `available` with a finite value (zero is a valid available value) or `unavailable` with a reason. An absent or `null` assessment makes all six unavailable with the reason "No affected-neighborhood assessment was recorded for this task."; a `null` field in a performed assessment is unavailable with a reason naming the assessment, seed-mapping, graph, neighborhood, and task-mapping statuses. Missing evidence is never reported as zero.

- `changedFileCount` (`count`)
  Meaning: the number of unique confirmed modified or missing files that the index snapshot represents.
  Availability: available (including 0 for a fresh index) when freshness gave a basis for a changed-file list; unavailable when freshness is `unknown`.
  Limitations: files the snapshot does not represent, including new files, are not counted.
- `changedSymbolCount` (`count`)
  Meaning: the number of unique baseline symbol identities (file path plus symbol name) that belong to confirmed changed indexed files, read from the baseline symbol index.
  Limitations: it does not prove that any individual counted symbol's own source text changed; it means the symbol was present in a changed indexed file. A symbol counts even when its graph node cannot be resolved, so mapping completeness is separate from this count. Duplicate same-file, same-name records count once. It is unavailable when the baseline symbol index is unavailable.
- `affectedNodeCount` (`count`)
  Meaning: the number of unique graph node IDs among the resolved seed nodes plus their direct one-hop neighbors.
  Formula: exactly one hop, bidirectional (either endpoint of an edge may be the seed), over every structurally valid retained edge kind, with no weighting by kind. Unresolved seed identities are not counted as affected nodes.
  Availability: 0 for a complete empty seed set (for example a fresh index); unavailable when the seed mapping or graph evidence is unavailable.
- `affectedEdgeCount` (`count`)
  Meaning: the number of unique baseline graph edges incident to at least one resolved seed node (the edges actually followed by the one-hop expansion).
  Limitations: it is not the number of edges among all affected nodes; an edge between two non-seed neighbors is not counted.
- `taskOverlapCount` (`count`)
  Meaning: the number of unique graph nodes that are both in the affected neighborhood and among the task's resolved task nodes.
  Availability: evaluable only when both the neighborhood and the task mapping are usable.
- `taskOverlapPercent` (`percent`)
  Formula: `taskOverlapCount / resolvableTaskNodeCount * 100`, unrounded.
  Denominator: `resolvableTaskNodeCount` is the number of unique graph nodes resolved from the task's `expectedFiles` (exact `file:<path>` nodes) and its unambiguous `expectedSymbols`. An expected symbol resolves only within the task's own expected files, only when exactly one candidate exists (zero is unresolved, several is ambiguous), and never by a global lookup. Unresolved and ambiguous metadata are excluded from the denominator.
  Availability: unavailable, never zero, when there are no resolvable task nodes or overlap cannot be evaluated. When task mapping is partial, the percentage covers only the resolvable subset.

**Generic outcome metrics.** Available values appear as `ExperimentMetric` entries on the warm outcome only: `affected-neighborhood-changed-file-count`, `affected-neighborhood-changed-symbol-count`, `affected-neighborhood-node-count`, `affected-neighborhood-edge-count`, `affected-neighborhood-task-overlap-count`, and `affected-neighborhood-task-overlap-percent`. Unavailable metrics stay explicit in the structured metrics and the report but are omitted from these entries rather than emitted as zero. There is no run-level aggregate, average, ranking, or score for this evidence.

**Categorical evidence (not metrics).** The assessment also records, and the report presents, two categories that are deliberately not numeric `ExperimentMetric` entries:

- `relationship`: `related` when the confirmed overlap is greater than zero (even when other evidence is partial); `unrelated` only when the seed mapping, neighborhood, and task mapping are all complete and the overlap is zero; `unknown` for zero observed overlap under incomplete or unavailable evidence (for example partially-stale freshness, an unresolved changed file or symbol, a partial graph, an unresolved or ambiguous expected file or symbol, or no resolvable task nodes).
- `reindexRecommendation`: `recommended` for `related`, `not-indicated` for `unrelated`, and `unknown` for `unknown`. There is no freshness-only shortcut: a fresh index with an empty affected neighborhood and incomplete task mapping is `unknown` / `unknown`. `not-indicated` means only that this bounded analysis found no evidence supporting reindexing for that task; it does not mean skipping a reindex is universally safe, that the whole repository is fresh, that no new non-indexed file exists, or that reindexing could never help.
- The assessment `status` (`complete`, `partial`, or `unavailable`) says how complete the evidence was. A `partial` assessment can still be `related` and `recommended`. A `null` per-task value means no assessment was performed, an absent value means a pre-v0.6.1 artifact, and an assessment whose status is `unavailable` means it was performed but the evidence could not establish a usable result; these are reported separately.

**Report presentation.** `report.warmIndexReuse.affectedNeighborhoodSummary` holds presentation counts (assessed and unassessed tasks; complete, partial, and unavailable assessments; related, unrelated, and unknown relationships; recommended, not-indicated, and unknown recommendations). They are counts, not metric formulas. Each task's `affectedNeighborhood` block shows the statuses, the six metric objects, the relationship, the recommendation with a fixed explanation, and bounded lists (at most 20 affected node IDs, 20 edge IDs, 10 unresolved and 10 ambiguous task mappings, and 10 warnings, each with its total and omitted count). The full identity arrays stay in `warm-index-execution.json`.

**Observational only.** The evidence never triggers reindexing, suppresses or alters warm retrieval, or changes execution, provider, agent, correctness, or token-evidence status. It uses only the baseline graph of the prepared index: there is no graph-diff, refreshed-index, or stale-versus-refreshed comparison.

## Context-window scaling evidence (v0.7.0)

Status: **released in v0.7.0**. The `context-window-scaling` plugin compares `raw-full-file` and `my-dev-kit-guided` treatment contexts against selected estimated-token budgets. By default it runs the bundled case catalog against the fixed self target; the v0.7.1 `--synthetic-config` input runs the same metrics over deterministic generated repositories without changing any formula below.

### Measurement and budget-cell semantics

- **Estimated tokens:** context construction records character count and an estimated token count using the Lab's deterministic `ceil(characters / 4)` heuristic. It is not a provider tokenizer result, model-window measurement, or billing telemetry.
- **Budget values:** defaults are 8192, 16384, 32768, and 65536 tokens (shown as 8k, 16k, 32k, and 64k). Users can select other positive safe integers. Duplicate values after normalization are rejected; accepted budgets are sorted ascending.
- **Context fit:** `fits` when estimated context tokens are less than or equal to the selected budget; `context-too-large` when they exceed it; `unavailable` when context measurement is unavailable. This classification does not truncate or reconstruct the context. Each treatment's context is built once, independent of its budgets.
- **Budget utilization:** `contextBudgetUtilizationPercent = estimatedContextTokens / budget * 100`. It is not capped at 100 percent, so an over-budget context can have utilization greater than 100. It is unavailable when context size is unavailable.
- **Correctness:** the existing deterministic fake-agent answer-key evaluator runs no more than once per treatment and is shared by every budget cell where that treatment's context fits. Correctness is unavailable for a `context-too-large` cell and is not converted to zero. This harness's evaluation is context-independent; it does not estimate how a real model's correctness would change with the supplied context.
- **Success:** success is true only when the context fits and the available correctness evidence passes. A too-large context is an available unsuccessful cell with reason `context-too-large`, even though no evaluation ran. Operational or evidence-unavailable cells remain unavailable and are excluded from success-rate denominators. Thus context-too-large cells count as not successful, while unavailable cells do not.
- **Omitted relevant files:** benchmark-expected relevant files absent from the treatment's observed context provenance. This is an evidence count/list, not retrieval precision, recall, or an irrelevant-context ratio. The report bounds displayed omitted paths and retains total/displayed/omitted counts.

### Aggregate and per-cell metrics

`aggregateContextWindowScaling` in `src/experiments/plugins/contextWindowScaling/metrics.ts` owns the per-budget and run summaries. `buildContextWindowScalingReport.ts` presents these results without recalculating fit, utilization, success, or correctness.

For each budget and treatment, aggregate evidence includes `fitCount`, `contextTooLargeCount`, `contextUnavailableCount`, `successfulCellCount`, `notSuccessfulCellCount`, success-evidence availability counts, `successRatePercent`, correctness availability counts and `meanCorrectnessScore`, and availability counts plus mean/min/max context-budget utilization. Success rate is successful cells divided by success-evidence-available cells; it is null when none are available. Mean correctness averages only available scores and is null when none are available. Utilization summaries include only measured values and remain uncapped.

The generic `ExperimentMetric` projection emits run-level case and budget counts, plus per-budget/per-treatment fit count, too-large count, successful count, success rate, mean correctness, and mean utilization. Per-case treatment outcomes carry context estimated tokens, omitted relevant file count when available, and budget-scoped utilization, correctness score, and success evidence. Unavailable values remain null/unavailable with their evidence status; no value is fabricated as zero.

The report artifact schema is `my-dev-kit-lab-context-window-scaling-report-v1`. It includes run summaries, budget-treatment summaries, per-treatment context measurements, budget cells, relevant-file summary, and fixed interpretation limits. The execution artifact is `context-window-scaling-execution.json` (`my-dev-kit-lab-context-window-scaling-execution-v1`) and does not embed context text.

**Synthetic-repository runs (v0.7.1).** The synthetic input introduces no new scientific metric: fit, utilization, correctness, success, and omitted-relevant-file semantics, the execution artifact schema, the report schema, and the plot set are identical to the bundled-corpus run. Each generated repository's `synthetic-repository-manifest.json` records generation evidence (per-file byte length, character count, SHA-256, generated-content estimated tokens, aggregate totals, and `repositoryContentIdentity`); these are reproducibility measurements, not context-window outcome metrics. The raw-full-file treatment context is measured by the existing baseline, which adds file headers and separators, so its estimated tokens differ from the manifest's generated-content estimate. Retrieval precision/recall is documented separately in the v0.8.0 section below.

**Local-repository runs (v0.7.2).** Running over an explicitly selected local Git repository introduces no new scientific metric: fit, utilization, correctness, success, and omitted-relevant-file semantics, the execution artifact and report schemas, and the plot set are the same. In this mode file identity lists are replaced by numbered placeholders (`<redacted file N>`) with the same length as the real list, and each treatment carries `fileIdentityRedaction: "redacted"`; a placeholder is a withheld identity, not an empty result, and an empty list or `null` keeps its usual meaning. Operational compatibility with a repository, the 1 MiB file-size limit, and the Git-ignore exclusions are safety policy, not quality measures: they do not imply retrieval precision, recall, ranking quality, or a retrieval winner.

There is no composite score, winner, or ranking. Budgets are experiment thresholds, not assertions about actual provider context-window capacities. See [COMMANDS.md](COMMANDS.md), [WORKFLOWS.md](WORKFLOWS.md), and [ARCHITECTURE.md](ARCHITECTURE.md).

## Incremental-change and staleness evidence (v0.6.2)

The `incremental-change-staleness` plugin reuses the six existing v0.6.1 affected-neighborhood numeric metrics unchanged (`changedFileCount`, `changedSymbolCount`, `affectedNodeCount`, `affectedEdgeCount`, `taskOverlapCount`, `taskOverlapPercent`; see "Affected-neighborhood metrics (v0.6.1)" above) and adds no new numeric formula.

**Correctness relation** (per scenario, comparing the `stale-index` and `full-refresh` treatments' deterministic fake-agent correctness):

- `stale-worse`: `stale-index` correctness is lower than `full-refresh` correctness.
- `same`: both treatments have available, equal correctness.
- `stale-better`: `stale-index` correctness is higher than `full-refresh` correctness.
- `unknown`: either treatment's correctness is unavailable.

**Required-file status** (per treatment, an answer-key file-presence check against that treatment's actual retrieved-files evidence — not retrieval precision, recall, F1, MRR, NDCG, or symbol recall):

- `present`: every required file was observed.
- `missing`: at least one required file was not observed, and the observed-files evidence was complete.
- `unknown`: the actual-files-read evidence was not complete enough to establish presence or absence.

**Required-file relation** (per scenario, comparing the two treatments' required-file status):

- `stale-worse`: `stale-index` is `missing` while `full-refresh` is `present`.
- `same`: both treatments have the same status, except that `missing`/`missing` is `unknown` (see the reference-adequacy gate below).
- `stale-better`: `stale-index` is `present` while `full-refresh` is `missing`.
- `unknown`: either treatment's status is `unknown`.

**Stale-risk classification** (per scenario, the frozen precedence over the two relations above):

1. `observed-stale-regression` — the correctness relation or the required-file relation is `stale-worse`.
2. `inconclusive` — otherwise, if the correctness relation or the required-file relation is `unknown`.
3. `no-observed-stale-regression` — otherwise.

`staleRiskClassification` is not a numeric risk score, not a winner, not a ranking, and not an automatic reindex decision. `no-observed-stale-regression` means only that this matched scenario did not observe a stale-specific regression under these two frozen evidence dimensions; it does not establish that stale indexes are generally safe. `reindexRecommendation` (the released v0.6.1 categorical evidence) remains separate observational evidence about the affected-neighborhood analysis; it does not select or trigger either treatment and is not an input to the stale-risk classification above.

**Report presentation.** `report.incrementalChangeStaleness` holds `scenarioCount`, `readyScenarioCount`, `failedScenarioCount`, `observedStaleRegressionCount`, `noObservedStaleRegressionCount`, `inconclusiveCount`, per-scenario evidence (lifecycle, both treatments in order, and the comparison), and fixed limitations text. There is no overall score, grade, winner, best-treatment, or safe-to-skip-reindex field anywhere in the report or the persisted execution artifact.

### Partial-refresh treatment evidence (v0.6.3, retained in current release)

The `incremental-change-staleness` plugin now compares four treatments (`stale-index`, `changed-files-refresh`, `affected-neighborhood-refresh`, `full-refresh`). It defines no new formula. Two evidence families must not be merged:

- **Lab task-relationship affected-neighborhood evidence** (released v0.6.1, unchanged): the six numeric metrics `changedFileCount`, `changedSymbolCount`, `affectedNodeCount`, `affectedEdgeCount`, `taskOverlapCount`, `taskOverlapPercent`, plus the categorical `relationship` and `reindexRecommendation`. They describe the baseline graph neighborhood of the controlled change relative to the task. `changedSymbolCount` still means baseline symbol identities belonging to confirmed changed indexed files, not proof that any symbol body changed, and `reindexRecommendation` stays observational: it selects and executes no treatment.
- **Upstream refresh execution evidence** (new): what my-dev-kit actually did during a partial refresh invocation. It does not depend on the task and is not a task-relevance measure.

**Numeric upstream-refresh metrics** (unit `count`; emitted as `ExperimentMetric` entries on the outcome of an incremental treatment, `changed-files-refresh` or `affected-neighborhood-refresh`, and never on `stale-index` or `full-refresh`):

| Metric ID | Meaning |
|---|---|
| `upstream-refresh-fresh-extraction-file-count` | Files upstream freshly re-extracted during the refresh invocation. |
| `upstream-refresh-reused-file-count` | Files upstream reused from the previous index. |
| `upstream-refresh-forced-neighbor-reanalysis-file-count` | Neighboring files upstream forced to re-analyze during the refresh. |
| `upstream-refresh-seed-file-count` | Seed files upstream selected for the affected-neighborhood refresh. |
| `upstream-refresh-seed-symbol-count` | Seed symbols upstream selected. |
| `upstream-refresh-affected-node-count` | Graph nodes upstream treated as affected. |
| `upstream-refresh-affected-edge-count` | Graph edges upstream treated as affected. |

Availability: the first three are always present for a validated incremental treatment. The seed, node, and edge counts appear only when upstream supplied a non-null value; a `null` upstream value is unavailable evidence and the metric is omitted, never emitted as zero. These counts describe upstream execution only: they do not prove a treatment is better, faster, safer, or more accurate, and they are distinct from the Lab `affectedNodeCount`/`affectedEdgeCount` above (different metric IDs).

**Categorical refresh evidence** (not numeric metrics, never converted to numbers): `requestedScope` (`changed-files` or `affected-neighborhood`), `appliedScope` (the scope upstream actually applied: `changed-files`, `affected-neighborhood`, `full`, or `none`), `selectionStatus` (`applied`, `fallback-full`, or `not-needed`), `fallbackReason` (an upstream reason or `null`), `forcedNeighborSample` (a bounded sample of path strings, capped by upstream, so its length can be less than the forced-neighbor count), and the Lab `refreshRealization` (`NO_REFRESH`, `APPLIED_PARTIAL`, `FALLBACK_FULL`, `FULL_REFRESH`). Only `changed-files-refresh` and `affected-neighborhood-refresh` can be `APPLIED_PARTIAL` or `FALLBACK_FULL`.

**Reference comparisons** (exactly three per ready scenario, each against `full-refresh`):

- `stale-index` vs `full-refresh` uses the v0.6.2 stale-risk vocabulary and precedence unchanged (`observed-stale-regression`, `no-observed-stale-regression`, `inconclusive`).
- `changed-files-refresh` vs `full-refresh` and `affected-neighborhood-refresh` vs `full-refresh` use neutral candidate relations (`candidate-worse`, `same`, `candidate-better`, `unknown`) for deterministic fake-agent correctness and for the required-file status, with the frozen precedence: (1) `not-comparable-as-partial-refresh` if the candidate fell back to a full rebuild (`FALLBACK_FULL`); (2) `observed-regression-relative-to-full` if correctness or required-file presence is `candidate-worse`; (3) `inconclusive` if either relation is `unknown`; (4) otherwise `no-observed-regression-relative-to-full`.

`no-observed-regression-relative-to-full` means only that the executed scenario showed no regression under those two evidence dimensions. It does not establish equivalence or safety and does not show that full refresh is unnecessary. `not-comparable-as-partial-refresh` says the run gives no evidence about the requested partial behavior. There is no winner, ranking, composite score, safety score, safe-to-skip-refresh flag, or stale-risk percentage. Ordinary per-treatment correctness `score` remains the existing deterministic fake-agent evidence.

**Evidence families and the reference-adequacy gate (v0.9.5).** The staleness experiment keeps five kinds of evidence distinct and never converts one into another:

- *Source read*: a file whose own `source` command succeeded under the bounded multi-source retrieval protocol (`bounded-multi-source-v1`: one `search` with an explicit limit, then at most 8 distinct candidate files in search rank order, each with one `source` command). `retrieval.filesRead` and `requiredFileEvidence.observedFiles` carry only these. Candidates come only from the actual search output; the answer key never selects them.
- *Surfaced*: a file or symbol that search, lookup or slice merely returned. It is not credited as read.
- *Expected but not observed*: `requiredFileEvidence.missingFiles`. `missing` is relative to the fixed candidate budget and is not an exhaustive source-set assessment; its reason states the budget and truncation flags. Unsourced required files are `unknown` (not `missing`) when the protocol cannot source as many files as are required, a bounded source command failed, or candidate identities were rejected.
- *Synthetic agent correctness*: the deterministic fake agent reports only two expected facts, so scenarios requiring three or more facts score 0.75 (0.70 for T1) and never pass. This is not measured my-dev-kit answer correctness, is identical across treatments, and cannot discriminate between them.
- *Candidate relative to full refresh*: the relation and classification fields. Full refresh is the reference, not an automatically adequate treatment: an equal required-file status supports `same` only when the full-refresh reference itself is `present`. `missing`/`missing` is reported as `unknown`, so an all-equal but insufficient experiment is `inconclusive`, never `no-observed-regression`.

**Bounded full-refresh reference adequacy (v0.9.6 implementation):** required-file presence is necessary evidence but does not establish complete source-content support. The bounded retrieval owner tracks successful source commands separately from verified numbered source intervals and fact support. Unknown evidence stays unknown. If the full-refresh reference lacks adequate content, equality or apparent correctness cannot authorize `no-observed-regression-relative-to-full`; the comparison remains `inconclusive`. A valid comparison may legitimately be inconclusive. Deterministic synthetic fake-agent correctness remains a separate evidence dimension and is not a measurement of retrieved-source correctness. This correction adds no metric, changes no formula, denominator, name, classification precedence, or result schema, and introduces no scalar winner or universal retrieval-quality score.

Fact-context-target coverage from `retrievalQuality` is not used here: five of the six frozen scenario answer keys carry no `factIds` mappings, so that metric would be unavailable.

**Report presentation.** `report.incrementalChangeStaleness` (schema `my-dev-kit-lab-incremental-change-staleness-report-v2`) holds the summary counts (including per-treatment applied-partial, fallback, and classification counts), per-scenario lifecycle, four treatments and three comparisons identified by explicit treatment IDs, and fixed limitations text. Unavailable evidence is written as `unavailable` or `not applicable`, never zero. Historical V1 reports keep their original two-treatment presentation.

## Retrieval precision/recall evidence (v0.8.0)

Status: released (v0.8.0). The `retrieval-precision-recall` plugin measures one retrieval per case (the existing my-dev-kit search, lookup, slice, and source lifecycle) against a deterministic answer key. It invokes no agent, and every value below is calculated by `calculateRetrievalQualityMetrics` and persisted in `retrieval-precision-recall-execution.json`; reports render only the persisted values.

**Availability.** Each ratio metric is in exactly one of three states. `available` carries a numerator, denominator, and value. `not-applicable` means the denominator is zero, so the metric does not describe that case. `unavailable` means required evidence was missing, partial, or invalid, and carries a fixed reason. Unavailable and not-applicable are never converted to zero, and an `available` zero is a real measured zero.

**File precision.** `relevant retrieved files / retrieved files`. Available when the retrieval evidence is trustworthy and at least one file was retrieved. When no file was retrieved it is `not-applicable`, not zero.

**File recall.** `relevant retrieved files / expected files`. An available retrieval that returned nothing against a nonempty expected set has recall `0`. With no expected files it is `not-applicable`.

**Symbol precision and recall.** The same set formulas over exact, case-sensitive unique symbol names: precision is `relevant retrieved symbol names / retrieved symbol names`, and recall is `relevant retrieved symbol names / expected symbol names`. There is no fuzzy or semantic matching, and several retrieved identities with the same name count once.

**Fact coverage.** `covered expected facts / all expected facts`, unweighted. A fact is covered only through the answer key's explicit `factIds`-to-context mappings (`expectedContextTargets` entries that list the fact IDs they support): a target is satisfied when its file was retrieved and each of its symbols was retrieved from that file. A fact mapped to several required targets is covered only when all of them are satisfied (conjunctive). There is no fact-prose matching, no embeddings, and no model judge. If a required fact has no usable mapping, coverage is `unavailable` rather than guessed.

**Irrelevant context ratio.** `irrelevant retrieved files / retrieved files`. It is calculated over file identities only. When both are available it is the diagnostic complement of file precision, so it is not an independent ranking metric. It makes no claim about which tokens were relevant.

**Retrieved token count.** The existing selected retrieval context's `totalEstimatedTokens`, calculated with the repository's character-based estimator (`ceil(characters / 4)`). It is not provider telemetry, not billing tokens, and not a per-file relevant-token attribution.

**Missed context.** Reported as three separate lists, never combined into a mixed-unit score: missed files, missed symbols, and uncovered fact IDs (each with a count).

**Aggregation.** `aggregateRetrievalPrecisionRecall` takes macro means over available per-case values only. An available zero stays in the mean; unavailable and not-applicable cases are counted separately and excluded from it. The aggregate has no weighting, score, winner, ranking, or threshold.

**External-local runs.** Numeric values and counts are identical in external-local mode. File, symbol, and fact identity lists are replaced by numbered placeholders of the same length (`<redacted file N>`, `<redacted symbol N>`, `<redacted fact N>`), case titles and retrieval warning text are replaced by fixed placeholders, and the artifact carries a fixed identity-redaction marker. A placeholder is a withheld identity, not an empty result.

**Not implemented in v0.8.0.** Ranked retrieval metrics such as MRR, NDCG, MAP, and ranked precision; retrieval-strategy comparison and winners; and query-strategy comparison. Strategy comparison was later added by the separate `retrieval-query-strategy-comparison` plugin documented below; ranked metrics remain outside the Lab's scope.

**Sources.** Standard set-based precision and recall come from established information-retrieval evaluation: Manning, Raghavan, and Schütze, *Introduction to Information Retrieval*, "Evaluation of unranked retrieval sets" (Stanford online edition, <https://nlp.stanford.edu/IR-book/html/htmledition/evaluation-of-unranked-retrieval-sets-1.html>), and the National Institute of Standards and Technology's Text REtrieval Conference (TREC) material on relevance judgments, which treats relevance as a judged, answer-key property of a test collection (<https://trec.nist.gov/data/reljudge_eng.html>; program overview at <https://trec.nist.gov/>). Applying those formulas to file identities and exact symbol-name identities is this Lab's deterministic operationalization. Fact coverage (through the Lab's explicit `factIds` mapping contract) and irrelevant context ratio are Lab-specific deterministic diagnostics, not standardized TREC ranking metrics, and neither source defines the `factIds` contract.

See [COMMANDS.md](COMMANDS.md#retrieval-precision-recall-v080), [WORKFLOWS.md](WORKFLOWS.md#retrieval-precision-recall-experiment-v080), and [ARCHITECTURE.md](ARCHITECTURE.md#retrieval-precisionrecall-architecture-v080).

## Retrieval query strategy comparison metrics (v0.8.1)

Status: released (v0.8.1). The `retrieval-query-strategy-comparison` plugin runs seven fixed retrieval strategies for each case, with no agent, and compares them. This section is the authoritative definition of its scientific values. Every value is calculated once by the plugin's analysis and persisted in `retrieval-query-strategy-comparison-analysis.json`; reports and generic metrics present those precomputed values and never recalculate them.

The seven strategies, in canonical order, are `keyword-search`, `symbol-lookup`, `graph-neighborhood`, `source-slice`, `data-model-graph`, `model-view-lineage`, and `combined-graph-guided`.

### Inherited retrieval-quality metrics

v0.8.1 reuses, without change, the v0.8.0 definitions (see [Retrieval precision/recall evidence](#retrieval-precisionrecall-evidence-v080)):

- File precision `|R_file ∩ E_file| / |R_file|` and file recall `|R_file ∩ E_file| / |E_file|`.
- Symbol precision `|R_symbol ∩ E_symbol| / |R_symbol|` and symbol recall `|R_symbol ∩ E_symbol| / |E_symbol|`, over exact, case-sensitive unique symbol names.
- Fact coverage: covered expected facts divided by expected facts, using only the answer key's explicit `factIds`-to-context mappings.
- Irrelevant context ratio `|R_file - E_file| / |R_file|`.
- Retrieved token count: the measured retrieval payload size, `ceil(character count / 4)` through the existing estimator.

The strategy-neutral retrieval evidence is adapted to the same generic identity-evidence metric owner that scores the v0.8.0 retrieval evidence, so no command provenance changes any numerator, denominator, identity definition, fact mapping, zero-denominator rule, or availability rule. The ratio metrics keep the `available`, `unavailable`, and `not-applicable` states; unavailable and not-applicable values are never converted to zero.

### Balanced file F1

Let `TP_file` be the number of relevant retrieved files, `FP_file` the number of irrelevant retrieved files, and `FN_file` the number of missed files. Then:

```text
F1_file = 2 * TP_file / (2 * TP_file + FP_file + FN_file)
```

Availability: if any of the three identity sets is unavailable, F1 is `unavailable` with the reason `quality-identity-sets-unavailable`. If the denominator is zero (no relevant, irrelevant, or missed files at all), F1 is `not-applicable` with the reason `no-positive-or-retrieved-identities`. Otherwise it is `available`, with the numerator `2 * TP_file` and the denominator `2 * TP_file + FP_file + FN_file`.

An important edge case: when nothing is retrieved and the expected relevant set is nonempty, `TP = 0`, `FP = 0`, and `FN > 0`, so `F1 = 0` as an available value. It is not `not-applicable`, because retrieval performance against a nonempty relevant set is measurable. The Lab computes F1 from these counts, not by averaging stored precision and recall.

### Balanced symbol F1

```text
F1_symbol = 2 * TP_symbol / (2 * TP_symbol + FP_symbol + FN_symbol)
```

`TP_symbol`, `FP_symbol`, and `FN_symbol` are the numbers of relevant retrieved, irrelevant retrieved, and missed symbols, with the identical availability rules and the exact unique symbol-name identity inherited from v0.8.0. There is no fuzzy name matching, semantic matching, node-ID matching, alias handling, or case folding.

**Source for F1.** Manning, Christopher D.; Raghavan, Prabhakar; Schütze, Hinrich. *Introduction to Information Retrieval*. Cambridge University Press. Chapter 8, "Evaluation in information retrieval." <https://nlp.stanford.edu/IR-book/pdf/08eval.pdf>. The source establishes that balanced F1 is the harmonic mean of precision and recall, `F1 = 2PR / (P + R)`. The count form above is the equivalent implementation form the Lab uses so that an empty retrieval against a nonempty relevant set is well defined. The source does not specify the Lab's `unavailable` and `not-applicable` policy, which is project-owned.

### Matched complete cases

A case participates in cross-strategy aggregation for a scope only when all seven strategies have all four primary objectives available: file F1, symbol F1, fact coverage, and a valid retrieved token count. If any strategy lacks any one of them, the case is excluded from every strategy's aggregate for that scope, so no strategy averages over more cases than another. A treatment's own scientific evidence is still retained when its case is excluded; the rule applies only to cross-strategy aggregation and best-strategy interpretation.

### Macro means

For each scope and strategy, over the matched comparison cases only:

```text
meanFileF1              = sum(case file F1)           / matched comparison case count
meanSymbolF1            = sum(case symbol F1)         / matched comparison case count
meanFactCoverage        = sum(case fact coverage)     / matched comparison case count
meanRetrievedTokenCount = sum(case retrieved tokens)  / matched comparison case count
```

Stored values are not rounded. Every included task contributes equally: there is no denominator weighting, no micro averaging, and no weighting by expected files, expected symbols, facts, token count, or task locality.

### Task-type scopes

The scopes, in report order, are `overall`, `localized`, `cross-module`, and `broad-change`. `overall` contains every selected case; the other three reuse the existing `taskLocality` metadata (`localized`, `cross-module`, `broad-change`). A case with null or unknown `taskLocality` participates only in `overall`. The Lab does not infer task type from query text.

### Primary objective vector

For a strategy in a scope the objective vector is:

```text
O(strategy, scope) = {
  meanFileF1: maximize,
  meanSymbolF1: maximize,
  meanFactCoverage: maximize,
  meanRetrievedTokenCount: minimize
}
```

Only these four objectives determine dominance. File and symbol precision, recall, irrelevant context ratio, duration, and missed counts remain visible diagnostic metrics but are not additional dominance dimensions: F1 already combines precision and recall, and the irrelevant context ratio is algebraically coupled to file precision when both are defined.

### Pareto dominance

Strategy A dominates strategy B if and only if all of the following hold:

```text
A.meanFileF1 >= B.meanFileF1
AND A.meanSymbolF1 >= B.meanSymbolF1
AND A.meanFactCoverage >= B.meanFactCoverage
AND A.meanRetrievedTokenCount <= B.meanRetrievedTokenCount
AND at least one of those comparisons is strict
```

There is no epsilon, no tolerance band, no rounding, and no weighting. Two strategies with identical vectors do not dominate each other. The Pareto front of a scope is every strategy that no other strategy dominates.

**Source for Pareto dominance.** Emmerich, Michael T. M.; Deutz, André H. "A tutorial on multiobjective optimization: fundamentals and evolutionary methods." *Natural Computing* 17, 585–609 (2018). DOI 10.1007/s11047-018-9685-y. <https://link.springer.com/article/10.1007/s11047-018-9685-y>. It is cited only for the general multiobjective and Pareto framework. The Lab's exact four objectives and its unique-best interpretation are project-owned design choices.

### Best-strategy interpretation

This rule is project-owned:

- `comparisonCaseCount = 0`: the interpretation is `unavailable`, the Pareto front is empty, and `bestStrategyId` is `null`.
- The Pareto front has exactly one strategy: the interpretation is `unique-best` and `bestStrategyId` is that strategy.
- The Pareto front has more than one strategy: the interpretation is `tradeoff` and `bestStrategyId` is `null`.

No hidden tie breaker exists: token count, F1, strategy order, alphabetical order, and task locality never select a winner. "No single best strategy" is a valid result.

### No composite score or ranking

The plugin does not calculate a weighted composite score, a scalar winner score, a total ordinal ranking, MRR, NDCG, MAP, a statistical significance test, or a confidence interval. No scientifically justified weights exist for combining the four objectives, so the Lab exposes tradeoffs instead of hiding them in an arbitrary scalar. The Pareto-front array is emitted in canonical strategy order for deterministic serialization; that order is not a performance order, and the first entry is not the best strategy.

### External-local runs: science before redaction

In external-local mode the scientific analysis runs first, on the real in-memory file, symbol, and fact identities. Only afterward are file, symbol, fact, semantic-node, warning, and case-title identities replaced for persistence. Privacy placeholders are therefore never used to calculate precision, recall, F1, fact coverage, means, Pareto fronts, or `bestStrategyId`, and every numeric value and strategy interpretation is identical to the unredacted analysis.

### Token caveat

Retrieved token count is `ceil(character count / 4)` through the existing estimator. It is context-size evidence. It is not provider billing telemetry, not tokenizer-exact model usage, and not a relevant-token attribution.

### Where each value lives

`retrieval-query-strategy-comparison-execution.json` holds execution evidence only. `retrieval-query-strategy-comparison-analysis.json` is the scientific truth owner for the metrics, objective vectors, matched scopes, Pareto fronts, and best-strategy interpretation. `report.json`, `report.html`, and `report.txt` present the precomputed analysis and do not recalculate it. The generic experiment metrics (per-treatment values and per-scope objective means) are projections of the same precomputed values.

See [COMMANDS.md](COMMANDS.md#retrieval-query-strategy-comparison-v081), [WORKFLOWS.md](WORKFLOWS.md#retrieval-query-strategy-comparison-experiment-v081), and [ARCHITECTURE.md](ARCHITECTURE.md#retrieval-query-strategy-comparison-architecture-v081).

## Context-pack generation metrics (v0.8.2)

Status: released in v0.8.2. The `context-pack-generation` plugin runs the fixed paired treatments `raw-full-file` and `context-pack`. It calculates each treatment once and persists the execution and analysis artifacts; reports present those values without recalculating them.

### Reused retrieval-quality measures

The plugin reuses the v0.8.0 identity-based measures and availability semantics:

- fact coverage from the answer key's explicit fact-to-context mappings;
- file precision, recall, and balanced F1;
- symbol precision, recall, and balanced F1; and
- irrelevant-context ratio where the existing retrieval-quality calculation applies.

Precision, recall, F1, fact coverage, and irrelevant-context ratio retain their existing numerator, denominator, unavailable, and not-applicable behavior. There is no new composite quality score.

### Estimated size and paired comparison

Both treatments report estimated context size using the existing estimated-token semantics (`ceil(character count / 4)`), not a provider tokenizer or billing measurement. For each matched case, `tokensSaved = rawEstimatedTokens - packEstimatedTokens`; `percentSaved = tokensSaved / rawEstimatedTokens * 100`, with zero when the raw estimate is zero. Negative savings are valid and are not clamped.

For each case, the analysis reports pack-minus-raw objective deltas for file F1, symbol F1, fact coverage, and estimated tokens. A case contributes to scope means only when both treatments have all four required measures available. Scope summaries report included and excluded case counts, treatment objective means, mean tokens saved, and percent saved from the means. Existing task-locality scopes are `overall`, `localized`, `cross-module`, and `broad-change`.

There is no composite score, winner, or ranking. Tests and call relationships may be included descriptively in a context pack, but the frozen answer key does not provide expected test or call-edge identities; v0.8.2 therefore defines no test-coverage or call-edge-coverage score.

In external-local mode, analysis uses real identities before the privacy projection. Redacted placeholders never enter metric calculations. Durable external-local output has no pack body; the report preview presents redacted identities.

See [COMMANDS.md](COMMANDS.md#context-pack-generation-v082), [WORKFLOWS.md](WORKFLOWS.md#context-pack-generation-experiment), and [ARCHITECTURE.md](ARCHITECTURE.md#context-pack-generation-architecture-v082).

## Agent-success-rate metrics (v0.9.0)

Status: shipped in v0.9.0. The scientific owner of every per-treatment value is `analyzeAgentSuccessTreatment` in `src/experiments/plugins/agentSuccessRate/analysis.ts`; repair aggregation and paired differences are owned by `repairAnalysis.ts`. Values are persisted in `agent-success-rate-analysis.json` (schema `1.0.0`); `agent-success-rate-execution.json` holds the evidence they are computed from. `contextEffectEvaluated` is `false` in deterministic-fixture mode.

### Availability rules

Every metric is typed `available`, `unavailable`, or `not-applicable`, with a unit and, when not available, a reason.

- **Unavailable** means the evidence needed to compute the value does not exist (for example the provider reported no token usage, a check timed out, the patch was not applied, or the baseline was invalid). It is never converted to zero, never counted as a failure, and excluded from rates and means.
- **Not applicable** means the quantity is undefined by construction (for example a ratio whose denominator is zero, or `repairSucceeded` when no repair attempt ran).
- **Invalid baseline exclusion:** a treatment whose unmodified baseline is not evaluable (it needs at least one failing task check, all regression checks passing, and no check timing out or erroring) has no task-success verdict and is excluded from rates; this is a benchmark defect, not an agent failure.
- **Tri-state verdicts:** a verdict is true, false, or unknown. A failed check makes a conjunction false; otherwise a missing, timed-out, or errored check makes it unknown; only complete passing evidence makes it true.

### Task-success metrics

| Metric | Meaning and formula | Source, units, availability |
|---|---|---|
| `taskChecksPassed` | Every trusted task check passed on the changed state | boolean from post-edit verification; unknown if any task check is missing, timed out, or errored |
| `regressionSafe` | Every regression check that passed on the baseline still passes | boolean; only baseline-passing regression checks are considered |
| `requiredFactsSatisfied` | Every behavior fact marked required has all its verification checks passing | boolean |
| `protectedIntegrity` | Protected files are byte-intact after the patch | boolean from the protected-integrity comparison |
| `taskResolved` | `taskChecksPassed` AND `requiredFactsSatisfied` | boolean |
| `taskSuccess` | `taskResolved` AND `regressionSafe` AND `protectedIntegrity` intact. A patch that was rejected or not applied yields false; an uncomputable verdict yields unavailable | boolean; the only success verdict; agent prose is never evidence |
| `initialAttemptTaskSuccess` | `taskSuccess` of attempt 1 | boolean; real-agent repair evidence only |
| `finalTaskSuccess` | `taskSuccess` of the last attempt executed | boolean; equals `taskSuccess` |
| `repairSucceeded` | `initialAttemptTaskSuccess` is false AND `finalTaskSuccess` is true | boolean; not applicable when no repair attempt ran; unavailable if either verdict is unavailable |
| `repairSuccessRate` (aggregate) | repaired cases / repair-attempted cases with a determinate repair verdict | ratio; not applicable when no repair attempt ran for the treatment |
| `taskSuccessRate`, `initialAttemptSuccessRate`, `finalTaskSuccessRate` (aggregates) | successful cases / cases with a determinate verdict for that attempt basis | ratio; unavailable when no case has a determinate verdict |

First versus final attempt: `initialAttemptSuccessRate` and `finalTaskSuccessRate` are separate measurements. A repaired success raises the final rate and never the initial rate. Without repair evidence a single attempt makes the two equal.

### Check, fact, and edit-quality metrics

| Metric | Formula | Numerator / denominator | Notes |
|---|---|---|---|
| `taskCheckPassRate` | passed task checks / task checks | `taskCheckPassedCount` / `taskCheckTotalCount` | unavailable unless every task check has a complete result; not applicable with zero checks |
| `regressionCheckPassRate` | passed regression checks / regression checks | `regressionCheckPassedCount` / `regressionCheckTotalCount` | `regressionFailureCount` counts failed checks that passed on the baseline |
| `requiredFactCoverage` | satisfied required facts / required facts | `requiredFactsSatisfiedCount` / `requiredFactsTotal` | not applicable with no required facts |
| `factCoverage` | satisfied facts (required and optional) / all facts | satisfied / total facts | not applicable with no facts |
| `expectedEditCoverage` | changed files that were expected / expected edit files | `expectedEditFilesChangedCount` / `expectedEditFileCount` | ratio |
| `editScopePrecision` | changed files inside the allowed edit scope / changed files | `allowedEditChangedFileCount` / `changedFileCount` | not applicable when no file changed |
| `unexpectedChangedFileCount` | changed files minus changed files inside the allowed scope | count | files outside the allowed scope |
| `protectedMutationCount` | protected paths found mutated after the patch | count | unavailable if integrity could not be proven; `attemptedProtectedEditCount` counts protected paths a patch tried to edit |
| `changedFileCount`, `addedFileCount`, `modifiedFileCount`, `deletedFileCount` | counts of captured changed files by status | count | from the changed-file capture of the final attempt |
| `linesAdded`, `linesDeleted` | sums of per-file additions and deletions | lines | unavailable if any changed file has no line counts (binary); never estimated |
| `totalChurn` | `linesAdded` + `linesDeleted` | lines | the final patch's churn, not the churn accumulated over repair attempts |
| `relativeChurn` | `totalChurn` / `baselineTextLineCount` | ratio | unavailable when the baseline text-line count is unknown; not applicable at zero baseline lines |

Edit-quality and blast-radius metrics describe the final attempt only. A treatment that never applied a patch has these metrics unavailable, not zero.

### Time and token metrics

| Metric | Meaning | Source and caveat |
|---|---|---|
| `agentDurationMs` | Measured wall-clock duration of the provider attempt | unavailable in deterministic mode and when no provider ran; for repair runs, `firstAttemptProviderDurationMs`, `finalAttemptProviderDurationMs`, and `totalProviderDurationMs` are reported separately |
| `totalProviderDurationMs` | Sum of provider durations over attempts that ran | unavailable if any invoked attempt was not measured |
| `agentTotalTokens` (provider token usage) | Provider-reported total token usage for the attempt | unavailable when the provider reported none (source and reliability are recorded); `totalProviderTokens` sums over attempts and is unavailable if any invoked attempt lacks a total |
| `estimatedContextTokens` | Estimated size of the context supplied to the provider | a size estimate recorded in execution evidence, not provider-reported usage; never substituted for provider tokens |
| `baselineVerificationDurationMs`, `patchPipelineDurationMs`, `postEditVerificationDurationMs`, `evaluationDurationMs` | Measured durations of the evaluator's own stages | milliseconds; `totalEvaluationDurationMs` sums attempts |

Cumulative versus final: durations and tokens accumulate over all provider attempts (repair costs are included), while edit-quality and blast-radius metrics describe only the final patch.

### Paired comparisons and means

- Aggregate means (`meanTaskCheckPassRate`, `meanEditScopePrecision`, `meanTotalChurn`, and the other `mean*` entries) are unweighted arithmetic means over **matched** cases: cases for which the source metric is available in every treatment. Unavailable values are not converted to zero. A mean with no matched case is unavailable.
- The matched comparison counts, over cases with a determinate verdict in both treatments, `bothSucceeded`, `onlyRawFullFileSucceeded`, `onlyContextPackSucceeded`, and `neitherSucceeded`; incomplete cases are listed separately with the unavailable treatment IDs. With repair evidence a second matched comparison uses initial-attempt success.
- Paired differences report the mean of the `raw-full-file` values, the mean of the `context-pack` values, and the mean of `context-pack` minus `raw-full-file` over matched cases.
- These are **descriptive**. No weighted composite score, ranking, automatic winner, causal claim, or statistical-significance test is produced (`statisticalEffect` is `not-assessed`). The corpus is finite and controlled, so results do not generalize beyond it, and a single run carries no variance estimate.
- Provider telemetry can be unavailable, and in deterministic-fixture mode both treatments receive the same reference patch, so those results measure the pipeline only.


## Campaign progress evidence (v0.9.1 released)

Token evidence levels are `provider-reported`, `cli-reported`, `parsed-from-output`, `unavailable`, and `estimated`. The original telemetry source is retained. Numeric availability is recorded per token field, so partial measurements remain partial and normalization never fills missing fields or invents totals; unattributed OpenTelemetry evidence is unavailable. Duration provenance is `lab-wall-clock` for valid observed elapsed time and `unavailable` for missing or invalid values; campaign comparison time is Lab-measured wall-clock duration, not provider-native time.

The plugin-specific progress projection is `my-dev-kit-lab-agent-success-rate-campaign-progress-v1`; the writer publishes immutable revision-specific JSON, HTML, and text snapshots. It accounts for selected cases and treatment units, while execution epochs remain recovery history and are excluded from selected-unit counts. Paused provider-limit and uncertain states remain distinct. Partial progress is not a complete scientific analysis artifact.

Evidence quality is metric-specific: task outcomes, token measurements, and duration can have different strong, partial, or unavailable classifications. Strong describes the completeness and provenance of the available evidence; it is not statistical significance. Partial evidence does not mean task failure. Missing token evidence is unavailable, never zero; estimated tokens are not provider usage. Duration is Lab-measured wall-clock time, not provider-native time. Comparisons use matched completed cases and state their denominator and exclusions; the existing paired direction is preserved. These descriptive comparisons establish no causal effect, winner, p-value, or general provider performance.

## v0.9.3 report metric evidence and prompt comparison

The plugin report projects recorded metrics into value, unit, availability, reason, provenance, reliability, variant/case identity, and an optional glossary anchor. It adds deterministic caveats for unavailable/not-applicable values, estimates, unknown token provenance/reliability, partial campaign telemetry, and missing glossary metadata. These are presentation projections; the existing JSON report and scientific formulas are unchanged, and the text report presents the same caveats from the same projection. Unknown provenance remains unknown and is never promoted to high reliability.

The descriptor registry in `src/report/experiments/metricGlossary.ts` covers every metric id emitted by the registered experiment plugins. Static ids are listed explicitly; bounded dynamic families are matched by closed patterns: context-window per-budget ids (`budget-<tokens>-utilization/correctness/success` and `context-budget-<tokens>-fit/too-large/successful/success-rate/mean-correctness/mean-utilization`), per task-locality scope ids (`overall|localized|cross-module|broad-change`-prefixed comparison counts and means for retrieval-query-strategy-comparison and context-pack-generation) and per-comparison `-token-savings-percent` / `-correctness-delta` ids of the context-strategy comparison. Definitions are condensed from the calculation owners (and this document); an id outside the static and family sets is rendered without a definition or link and produces a missing-metadata caveat. Agent-success attempt, repair, optional-fact, `patchApplied` and per-attempt provider duration/token metrics are defined from `analysis.ts`/`repairAnalysis.ts`; incremental-change count, upstream-refresh and run-level metrics are defined from the plugin's own metric descriptions. Per-attempt token provenance and reliability are preserved where the execution evidence records them, an aggregate (`totalProviderTokens`, cumulative warm-index tokens) is attributed a provenance only when every contributing measurement is known and agrees, and an aggregate reliability only when all contributors share it.

The standalone prompt comparison reports matched first-attempt invalid-output rates and reports persisted task-success verdicts separately. The numerator requires persisted proof of a completed provider response that violated the prompt/response contract (`OUTPUT_CONTRACT_*` error, verified malformed diff, or a named empty completed answer); a bare provider `invalid-output` status, provider timeouts, unavailability, limits, transport/infrastructure failures, policy rejections and failed task checks are excluded or valid, never counted as invalid. The denominator is eligible completed first-attempt responses on units matched on both sides. Evidence is verified through the campaign store's complete checkpoint validation against trusted task definitions authenticated by task digest. A V1 identity does not bind a template, and a self-validating sidecar plus intact prompt hash is insufficient to prove historical template identity. Without independent trustworthy run-bound proof, V1 identity is `UNVERIFIED` and the comparison is `INCOMPARABLE`.

No matched paid Codex/Claude smoke was authorized. Observed invalid-output-rate improvement remains **NOT_VERIFIED** and must not be claimed. The v0.9.3 release gate covers reproducible prompt-contract classification, trustworthy run-bound identity, matched comparison eligibility/denominators, and report correctness; real-provider effectiveness is a separate, opt-in empirical objective, not a readiness dependency. Prompt comparison capability alone does not demonstrate improvement.


### Historical partial-source-evidence compatibility

The historical SW-123 checkpoint recorded the partial-source-evidence compatibility correction in a local checkout.

Its source baseline is published v0.10.0. Qualified partial imports retain diagnostics; independent qualified checks continue, unsupported absence/dead-code conclusions remain unavailable, and mandatory incomplete coverage returns exit 2 even with `--fail-on none`. That checkpoint used package metadata 0.10.0 and reserved a prospective patch version. Historical Kit provenance remains a separate mandatory protected gate. Coverage records describe unavailable predicates, not confirmed defects or a scientific score; complete inventory does not imply complete semantic coverage. See [current state](CURRENT_STATE.md#partial-source-evidence-compatibility-correction).

## LAB-FACTS-03 audit predicate-coverage metrics

An authenticated, non-text Android data specimen contributes a nonmandatory `NOT_APPLICABLE` content record. It does not increase mandatory qualification or mandatory gap counts. Applicable text keeps its command predicates, and unavailable byte authentication does not establish non-applicability. A qualified runtime-destination record accounts for the applicable test-rot predicate only. Compiler-inclusive selected-target bounds and dead-code obligations retain their own coverage. This interpretation uses the existing M01–M18 definitions, record and obligation identities, outer report schema 1.0 and nested `summary.predicateCoverage` schema 1.0.0.

These project-defined measurements describe reconciled audit evidence. `reconcileAuditCoverage` in `src/audits/core/auditCoverage.ts` owns the projection under `summary.predicateCoverage`. See the [report contract and identity formulas](ARCHITECTURE.md#nested-audit-predicate-coverage-report) and the [Kit v1.16.4 evidence contracts](https://github.com/dailephd/my-dev-kit/blob/v1.16.4/docs/CONTRACTS.md). With the Kit 1.16.5 configured-candidate profile, a physically present competitor outside selection leaves the selected destination bound open while independently qualified positive evidence can still count. The measurements do not estimate detector precision, recall, accuracy or release readiness.

In the table, **records** means projected native inputs, including repeats. **Mandatory gaps** are mandatory records with status UNAVAILABLE or UNDETERMINED. Grouped display rows can share a coverage record ID. Their `nativeRecordCount` preserves multiplicity. Unless marked as a top-level projection key, fields live in `metrics`.

| ID | Public field | Unit and formula | Interpretation and limits |
| --- | --- | --- | --- |
| M01 | `nativeCoverageRecordCount` | Number of native records. | Includes repeated observations. |
| M02 | `mandatoryCoverageRecordCount` | Number of records marked mandatory. | Includes mandatory records with non-applicable dispositions. |
| M03 | `mandatoryCoverageByDisposition` | Count mandatory records by QUALIFIED, FINDING_SUPPORTED, UNAVAILABLE, UNDETERMINED and NOT_APPLICABLE, with unexpected values counted separately. | Shows the observed status partition. |
| M04 | `mandatoryGapRecordCount` | Number of mandatory gaps. | Multiple records can concern one obligation. |
| M05 | `recordedMandatoryQualificationRate` | Numerator is mandatory QUALIFIED plus FINDING_SUPPORTED. Denominator is that numerator plus mandatory gaps. | Excludes non-applicable and unrecognized dispositions. Zero denominator is not-applicable, or unavailable when it also has unrecognized dispositions. |
| M06 | `attributableObligationCount` | Number of distinct non-null obligation IDs, with the number of records without an ID reported separately. | Scoped to the report's identity context. |
| M07 | `attributableMandatoryGapObligationCount` | Number of distinct obligations with at least one mandatory gap. | Mixed dispositions do not erase a gap. |
| M08 | `uniqueAuthenticatedFactCount` | Count unique context, origin and fact-ID tuples from exact fact and expression subjects and related facts. | Nonempty input requires authenticated context. Records without evidence provenance do not supply facts. |
| M09 | `sharedCrossDetectorFactCount` | Count M08 identities used by at least two distinct detector IDs. | Same context requirement as M08. Repeated use by one detector is insufficient. |
| M10 | `affectedCandidateCount` | Union of attributed candidate paths from records with candidate impact. | Reports unknown record count and completeness. An incomplete nonempty path set gives a lower bound. Incomplete attribution with no known paths yields unavailable. |
| M11 | `exactAttributionRate` | Numerator is mandatory gap records with EXACT_SUBJECT attribution. Denominator is all mandatory gap records. | Attribution resolution, with not-applicable for zero gaps. |
| M12 | `coverageByDetector` (projection) | M01–M05 grouped by detector ID, including configured detectors with no records. | Counts describe the selected detector lane. |
| M13 | `coverageByEvidenceProfile` (projection) | M01–M05 per profile membership, with unknown for records lacking a profile. | Membership overlaps. Group totals cannot be added as distinct records. |
| M14 | `coverageByReason` (projection) | Mandatory gap records counted by canonical structured reason class. | Counts are evidence gaps, independent of issue severity. |
| M15 | `unattributedCoverageRecordCount` | Count of native records with null obligation ID. | Includes records with some attribution that cannot construct a semantic obligation identity. |
| M16 | `originFileCount` | Distinct attributed origin paths for all records and separately for mandatory gaps. | Counts origins with attribution only. |
| M17 | `actualFindingCount` | Count supplied from actual audit findings. | Available independently of coverage inputs. |
| M18 | `coverageCompletenessStatus` (projection) | UNAVAILABLE when native records are missing, INCOMPLETE when a mandatory gap exists, UNAVAILABLE for otherwise unexpected mandatory dispositions, NOT_APPLICABLE when no applicable mandatory records remain, and COMPLETE otherwise. | A categorical outcome. |

Available counts can equal zero. Missing records yield unavailable coverage metrics with null counts where the field has a count value. Ratios carry numerator, denominator, rate and reason. Missing inputs yield null numerator, denominator and rate. Zero applicable denominator yields null rate even when numerator and denominator are measured. An available ratio with a nonzero denominator can equal zero.
