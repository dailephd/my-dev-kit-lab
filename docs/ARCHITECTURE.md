# Architecture

Verification uses two mandatory lanes without adding a product evidence
framework. `scripts/run-verification-lane.mjs` selects current public tests;
`scripts/verify-private-provenance.mjs` authenticates protected historical bytes,
executes the preserved historical test owners and binds observed results to the
current source and public oracle. The committed historical identity fixture
contains opaque IDs, byte sizes and digests, never private locations or payloads.
The local binding is unsigned and fails closed when a lane, source identity or
required artifact is unavailable. Public CI does not perform private historical
authentication. Release readiness requires both lanes and an exact-candidate
binding, in addition to hosted and other readiness gates; see
[WORKFLOWS.md](WORKFLOWS.md#v0100-public-and-protected-verification-lanes).

## Android architecture

`src/mobile/android` adds Android validation to the existing security, audit, and evidence systems. Validation is non-destructive and static by default. Gradle operations, external tools, and network requests require explicit opt-in.

`src/audits/security` adds Android summaries and report references to the existing security audit adapter through `--android`. It does not create a parallel adapter or map `CandidateEvidence` to `AuditIssue`.

## Current implemented architecture

my-dev-kit-lab is the experiment, evidence, audit, and validation companion for my-dev-kit. The generic experiment-plugin architecture is implemented rather than being a migration in progress. The audit framework provides `code-rot` and `security`, including the Android-aware extension, over language-aware source facts for TypeScript/JavaScript, Python, Java, and Kotlin.

### Module map

```text
src/
  core/                                      shared process, path, token, and target utilities
  runtime/                                   v0.4.6 execution-context foundation: package-root discovery, LabExecutionContext (invocationCwd/packageRoot/workspaceRoot/resourceRoot), package-resource resolution
  cli/                                       v0.4.6 installed CLI router (runLabCli) and its help renderers; owns argument/command routing only, delegates to command owners under src/commands/
  commands/                                  shared command owners (argument parsing, target/output resolution, exit-code mapping) called by both the installed CLI router and the contributor npm-script thin adapters under scripts/ -- one implementation per capability, not two
  experiments/                               plugin runtime
    config.ts                                shared configuration loading
    defaultRegistry.ts                       built-in plugin registration
    registry.ts                              plugin lookup and uniqueness
    runner.ts                                generic execution lifecycle
    target.ts                                self/external-local target resolution
    types.ts                                 plugin contracts and normalized results
    plugins/contextStrategyComparison/       first implemented plugin; also owns the six v0.4.3 stage-context strategies
    plugins/warmIndexReuse/                  v0.5.0 warm-index-reuse plugin: config, case selection/grouping, warm index session (carrying the v0.6.0 index snapshot and the v0.6.1 baseline graph evidence), execution (with the v0.6.0 per-task freshness assessment and the v0.6.1 per-task affected-neighborhood assessment), bounded execution artifact, fake-agent evaluation, metrics
    plugins/incrementalChangeStaleness/      v0.6.2 plugin; four-treatment V2 execution and report extension in released v0.6.3
    plugins/contextWindowScaling/             released v0.7.0 plugin: fixed self-target catalog, budget evidence, V1 execution artifact, deterministic evaluation, metrics
    plugins/retrievalPrecisionRecall/         v0.8.0 plugin: bundled and external-local retrieval-quality execution, aggregation, execution artifact, external privacy projection
    plugins/retrievalQueryStrategyComparison/ v0.8.1 plugin: seven-strategy matched execution, scientific analysis, separate execution and analysis artifacts, external-local safety lifecycle and privacy projection
    plugins/contextPackGeneration/           v0.8.2 plugin: fixed raw-versus-pack execution, retrieval-quality analysis, pack artifact, report preview, external-local privacy projection
  evaluation/                                benchmark, controlled-run, scoring, and metrics logic
    indexSnapshot.ts                         v0.6.0 (released; retained): interprets bounded my-dev-kit manifest/symbol-index evidence; records indexed-file identity (SHA-256, size, modified time), the my-dev-kit tool-version evidence, index-command evidence, and the generated-artifact inventory
    indexFreshness.ts                        v0.6.0 (released; retained): read-only comparison of snapshot-listed files with their current state; owns the four-state freshness classification; never reindexes
    affectedNeighborhood.ts                  v0.6.1 (released; retained): baseline graph evidence loader, changed-file/symbol seed mapping, one-hop neighborhood traversal, task mapping, overlap, relationship, and recommendation (one cohesive owner; pure analysis)
    runMyDevKitRetrieval.ts                  index invocation (buildMyDevKitIndex), retrieval against an existing index, and the configured-kit --version probe (probeMyDevKitVersion)
    upstreamArtifacts/                       exact ContextCapsule/RetrievalAuditRecord/WorkflowInstructionPacket mirrors, validators, and readers (v0.4.3); plus exact supplemental implementation/test-context packet/retrieval-report readers and a bounded plain-object readiness adapter (v0.4.4); plus exact condition-aware producer evidence mirrors (roleConditionCoverage, allocation/spillover GroupTruncationEntry fields, truncation.requiredEvidenceLost) and exact orchestrator run-integrity mirrors (RunIntegrityGateResult, JudgeIntegrityResult, FinalReportEligibilityResult, artifact-state.json lifecycle records) (v0.4.5)
    stageContextSelectors/                   selectors and consistency diagnostics over exact reader output (v0.4.3); plus orchestrator run-integrity selectors (v0.4.5)
    stageContextExpectations/                StageContextExpectationFixtureV1 contract and validation (v0.4.3); additive, optional producer-readiness expectations (v0.4.4)
    stageContextMetrics/                     evidence-centered evaluation metrics (v0.4.3); additive owner/allocation/truncation/agreement/criticality calculators plus evaluateProducerReadinessBridge, which composes them once per run over already-loaded evidence (v0.4.4); plus additive allocation/spillover/condition-coverage/producer-condition-agreement metrics and run-integrity agreement calculators, composed into the same bridge (v0.4.5)
    targetImmutability/                      read-only target snapshot and mutation comparison (v0.4.3)
    stageContextDeterminism/                 canonicalization and repeated-run digest comparison (v0.4.3)
    ecosystemFixtures/                       frozen ecosystem regression fixture manifest types, hash verification, and fixture loading (v0.4.5)
  agents/                                    fake-agent, Codex, and Claude adapters
  prompts/                                   prompt variant generation and prompt complexity metrics
  audits/                                    generic audit framework (code-rot and security audit types implemented)
    core/                                    target resolution, config, registry, inventory, source-of-truth, Kit source-evidence provider/validation/adapter, source facts model, Python + JVM project metadata, exit-code policy, runner
    codeRot/                                 code-rot audit type
      detectors/                             10 code-rot detector families (TS/JS-, Python-, and Java/Kotlin-aware where source facts are available)
      utils/                                 shared detector helpers (bounded reads, doc-claim/command-reference parsing, JVM source-facts helpers, text-line utilities)
    security/                                security audit adapter: adapts securityValidation results into audit issues/report summary, including the Android-aware extension
    report/                                  audit report model, JSON/text renderers, writer, text sanitizer
  report/
    experiments/                             plugin-aware JSON/HTML/text report support (text renderer and the v0.4.3 stage-context section); plus the bounded ContextIntegrityReportV1 JSON/text/HTML report layer (v0.4.5), reusing V043BoundedReportListV1/V043ReportAvailability rather than duplicating them
    ...                                      shared and legacy report infrastructure
  mobile/android/                            Android detection, manifest parsing, static Gradle metadata, and advanced security checks
  securityValidation/                        automated security validation
    dependencies/                            npm and OSV checks
    packageChecks/                           npm package-content inspection
    cliAdversarial/                          CLI/path/read-only/malformed/subprocess checks
    attackScenarios/                         adversarial scenario contracts, profiles, runner, scenarios, schema guard
    staticScans/                             CodeQL and Semgrep integration
    fuzz/                                    bounded deterministic fuzz smoke
    validate/                                targets, orchestration, and verdicts
    report/                                  text and JSON security reports; buildSecurityReport.ts assembles the report object shared by scripts/security/validate.ts and the audits/security adapter
  plots/ screenshot/ gallery/                evidence presentation (plots/ also maps warm-index-reuse report metrics to four charts in v0.5.0)
  visualizationDemos/                        my-dev-kit visualization runs

scripts/
  cli.ts                                     installed my-dev-kit-lab bin entrypoint (v0.4.6); thin process adapter over src/cli/runLabCli.ts, contains no routing/product logic itself
  experiments/                               thin npm-script adapters (experiment:list, experiment:describe, experiment:run) over src/commands/runExperimentListCommand.ts / runExperimentDescribeCommand.ts / runExperimentRunCommand.ts
  security/                                  security:validate thin adapter over src/commands/runSecurityValidationCommand.ts, plus source-checkout-only helpers (security:deps/package/codeql/semgrep, fuzz smoke) with no installed-CLI equivalent
  audits/                                    runAudit.ts — npm run audit thin adapter over src/commands/runAuditCommand.ts
  ...                                        legacy/demo/report/plot/gallery entrypoints, each a thin adapter over the matching src/commands/ owner
```

The supporting ownership roots are `src/agents` for provider adapters, `src/prompts` for prompt variants/complexity, and `src/visualizationDemos` for visualization runs. They remain shared by the experiment/report flow rather than becoming separate pipelines.

### System diagram

```mermaid
flowchart TD
  CLI[scripts/experiments] --> Registry[default plugin registry]
  Registry --> Runner[src/experiments runner]
  Runner --> Target[self or external-local target]
  Runner --> Plugin[context-strategy-comparison plugin]
  Runner --> WarmPlugin[warm-index-reuse plugin]
  Runner --> ScalingPlugin[context-window-scaling plugin]
  Runner --> IncrementalPlugin[incremental-change-staleness plugin]
  WarmPlugin --> Evaluation
  WarmPlugin --> Results
  Plugin --> Evaluation[src/evaluation]
  Evaluation --> Agents[fake-agent / Codex / Claude]
  Plugin --> Results[normalized plugin result + legacy artifacts]
  Results --> PluginReports[src/report/experiments]
  Results --> SharedReports[shared reports / plots / screenshots]
  PluginReports --> Gallery[gallery and evidence outputs]
  SharedReports --> Gallery

  SecurityCLI[scripts/security] --> Security[src/securityValidation]
  Security --> SecurityReports[automated validation reports and verdict]
  Security --> Android[src/mobile/android]

  AuditCLI[scripts/audits] --> AuditRunner[src/audits/core auditRunner]
  AuditRunner --> CodeRotDetectors[src/audits/codeRot detectors]
  AuditRunner --> SecurityAdapter[src/audits/security adapter]
  SecurityAdapter --> Security
  SecurityAdapter --> Android
  CodeRotDetectors --> AuditReportModel[src/audits/report]
  SecurityAdapter --> AuditReportModel
  AuditReportModel --> AuditReports[Audit text/JSON reports incl. securitySummary]
  SecurityAdapter -.reuses/links.-> SecurityReports
```

### Subsystem responsibilities and boundaries

| Subsystem | Responsibility | Inputs | Outputs | Primary owners | Extension points | Invariants and failure boundary |
|---|---|---|---|---|---|---|
| Core and target model | Resolve commands, paths, tokens, and local targets | CLI values and local paths | Normalized process/path/target metadata | `src/core` | Shared target helpers | Tool and target roots stay distinct; target source is not modified by default |
| Experiment runtime | Select and execute experiment plugins | Plugin ID, target, configuration, benchmark cases | Normalized results and legacy-compatible artifacts | `src/experiments` | Plugin registry and plugin contracts | One runner; invalid plugin/configuration fails before execution |
| Evaluation, prompts, and agents | Build trials, prompts, scores, and agent outcomes | Benchmarks, strategies, prompt variants, adapter output | Runs, correctness, token/duration/status metadata | `src/evaluation`, `src/prompts`, `src/agents` | New metrics and adapters | Partial outcomes remain explicit; missing telemetry is not fabricated |
| Reports and presentation | Render evidence for review | Normalized experiment and validation artifacts | JSON/HTML/text reports, plots, screenshots, gallery | `src/report`, `src/plots`, `src/screenshot`, `src/gallery`, `src/visualizationDemos` | Additive report sections and gallery entries | Presentation does not reinterpret missing data as success |
| Generic audit | Collect project facts and run registered audit types | Local target, audit configuration | Audit issues, summaries, text/JSON reports | `src/audits` | Detector and audit-type registries | Findings are conservative; no auto-fix; invalid configuration exits cleanly |
| Security validation | Run automated CLI/package checks and scenarios | Local target, checks/profile/options | `SecurityFinding` records, skips, verdict, security reports | `src/securityValidation`, `scripts/security` | Check/scenario/profile registries | Optional tools may skip; bounded evidence is not exhaustive proof |
| Android validation | Detect and statically inspect Android targets | Android project plus explicit opt-ins | Android checks, findings, CandidateEvidence, report sections | `src/mobile/android` | Closed checks and opt-in operations | Zero Gradle, external-tool, and network processes by default; CandidateEvidence is review-only |
| Security audit adapter | Reuse security results in audit output | Security-validation result and optional Android result | Mapped issues, summaries, report links | `src/audits/security` | Finding-to-issue mappings | One adapter; `security:validate` remains separate and authoritative for full evidence |
| Documentation preservation | Enforce required structure and lifecycle facts | Preservation manifest and tracked documentation | Actionable consistency errors | `scripts/check-docs.mjs`, `tests/scripts/checkDocs.test.ts` | Manifest structural requirements | Checks may be strengthened, not weakened to hide contradictions |

## Experiment-plugin runtime

`src/experiments/defaultRegistry.ts` registers eight plugins: `context-strategy-comparison`, `warm-index-reuse`, `incremental-change-staleness`, the released v0.7.0 `context-window-scaling`, the released v0.8.0 `retrieval-precision-recall`, the released v0.8.1 `retrieval-query-strategy-comparison`, the released v0.8.2 `context-pack-generation`, and the v0.9.0 `agent-success-rate` (the eighth plugin; the seven earlier IDs and their order are unchanged). `src/experiments/runner.ts` resolves the requested plugin and target, validates configuration, executes the plugin, normalizes output, and invokes plugin-aware report generation.

The `context-strategy-comparison` plugin delegates trial execution and comparison logic to the established controlled-experiment infrastructure. This preserves:

- `raw-full-file` and `my-dev-kit-guided` variants
- benchmark cases and answer-key correctness
- fake-agent and real-agent adapters
- partial-outcome handling
- legacy experiment summary, run, and comparison artifacts
- `run-controlled-experiment` compatibility

```mermaid
sequenceDiagram
  participant User
  participant Command as experiment:run
  participant Runtime as Plugin runtime
  participant Plugin as context-strategy-comparison
  participant Legacy as Controlled experiment foundations
  participant Report as Plugin report support

  User->>Command: experiment id, target, options
  Command->>Runtime: runExperiment(...)
  Runtime->>Runtime: resolve plugin, target, config
  Runtime->>Plugin: execute context strategy comparison
  Plugin->>Legacy: run raw and guided trials
  Legacy-->>Plugin: runs, comparisons, artifacts
  Plugin-->>Runtime: normalized result
  Runtime->>Report: write JSON and HTML reports
  Report-->>User: plugin-aware and legacy outputs
```

## Warm-index reuse architecture (v0.5.0)

Released in v0.5.0 and retained in the current package. `warm-index-reuse` is a second plugin on the same generic runner; it adds no runner, report writer, plot writer, retrieval runner, or agent adapter of its own.

```mermaid
flowchart TD
  Runner[generic experiment runner] --> Plugin[warm-index-reuse plugin]
  Plugin --> Select[selection: filter cases, group by benchmark project]
  Select --> Session[prepareWarmIndexSession: exactly one index per project]
  Session --> Build[buildMyDevKitIndex]
  Select --> Raw[runRawFullFileBaseline per task]
  Session --> Warm[runMyDevKitRetrievalFromIndex per task, after assertWarmIndexSessionMatchesTarget]
  Raw --> Exec[in-memory execution + bounded warm-index-execution.json]
  Warm --> Exec
  Exec --> Agent[agentEvaluation: existing prompts, runAgentPrompt, parser, classifier, scorer]
  Exec --> Metrics[metrics.ts: calculateWarmIndexMetrics once]
  Agent --> Metrics
  Metrics --> Run[WarmIndexReuseRun: projectExecutions, agentEvidence, warmIndexMetrics, outcome metrics]
  Run --> Report[generic plugin report + buildWarmIndexReuseReport section]
  Report --> Plots[plots generate: buildWarmIndexPlotData]
```

Owners in `src/experiments/plugins/warmIndexReuse/`:

- `config.ts` — closed `WarmIndexReuseConfig` (`casesPath`, `projectProfilesPath`, `outDir`, `kitCommand`, `caseIds`, `benchmarkProjects`); agent-matrix fields are rejected. The default `kitCommand` is `npx @dailephd/my-dev-kit@latest`.
- `selection.ts` — source-order filtering, first-seen benchmark-project grouping, structural checks (one target root and one ordered source-root list per project), and path-safe output segments.
- `warmIndexSession.ts` — `prepareWarmIndexSession` and `assertWarmIndexSessionMatchesTarget`; a frozen `WarmIndexSession` carries only the index directory, build duration/command, target root, and ordered source roots (plus, in the v0.6.0 implementation, the index snapshot described below).
- `execution.ts` — `executeWarmIndexReuse`: one index setup attempt per valid project (no per-task re-indexing, no retry), then one raw baseline and one asserted warm retrieval per task, with explicit failed/skipped/partial status.
- `executionArtifact.ts` — the bounded `warm-index-execution.json` (schema `my-dev-kit-lab-warm-index-execution-v1`) and the bounded project summaries carried on the run.
- `agentEvaluation.ts` — bounded fake and supported real-agent campaign evaluation through the existing prompt generator, `runAgentPrompt`, `parseAgentAnswer`, `classifyAgentRunOutcome` and `scoreCorrectness`. The plugin, metrics and public plugin barrel use this owner. `fakeAgentEvaluation.ts` re-exports the compatibility surface and the packed-package verifier requires both files.
- `metrics.ts` — the single metric owner: availability primitives, direct metrics, amortization, strict-prefix cumulative sums, fake-agent correctness and token metrics, and the generic `ExperimentMetric` mapping.
- `plugin.ts` — plugin metadata (`experimental`; targets `self`/`external-local`; outputs `json`, `html`, `text`, `plot`, `artifact`; variants `raw-full-file` and `warm-index-reuse`) and assembly of the `WarmIndexReuseRun`.

The lower-level lifecycle lives in `src/evaluation/runMyDevKitRetrieval.ts`: `buildMyDevKitIndex` runs one measured `index` command, `runMyDevKitRetrievalFromIndex` runs search/lookup/slice/source against an existing index without indexing, and the legacy per-case `runMyDevKitRetrieval` composes the two.

Invariants and boundaries:

- One reusable index per benchmark-project group per run; cases that disagree on target or source roots fail structurally instead of choosing one configuration.
- Metrics are calculated once in the warm-index domain layer. `src/report/experiments/buildWarmIndexReuseReport.ts` and `src/plots/buildWarmIndexPlotData.ts` only present precomputed values.
- Estimated context tokens (character-based context size) and fake-agent total tokens (simulated harness telemetry) are separate evidence families; neither is provider billing telemetry.
- The run, `warm-index-execution.json`, reports, and plot data are bounded: no context text, source contents, prompts, answers, or stdout/stderr bodies. Per-command and per-agent files hold the raw evidence beneath the output root.
- Agent evaluation never changes the execution status; its status is reported separately.
- `plots generate` detects `context-window-scaling-execution.json` or a `warm-index-reuse` `report.json` and uses the corresponding plugin plot-data builder plus the existing `renderSvgChart`/`writePlotArtifactsFromData`; directories without either recognized plugin source keep the legacy controlled-experiment plot path. Mixed context-window-scaling and warm-index evidence fails as ambiguous.

## Index snapshot and freshness architecture (v0.6.0, released; retained)

Released in v0.6.0 and retained in the current package. The extension reuses the `warm-index-reuse` runner, session, execution artifact, and report pipeline; it adds no experiment runner, plugin, CLI surface, metric, plot, or gallery item. Freshness is observational evidence: it does not gate retrieval, does not reindex, and does not participate in status aggregation.

```mermaid
flowchart TD
  Build[build one index per project: buildMyDevKitIndex] --> Version[probeMyDevKitVersion once, outside the measured build]
  Version --> Snapshot[captureIndexSnapshot: IndexSnapshotV1 carried by WarmIndexSession]
  Snapshot --> Task[for each task]
  Task --> Raw[raw baseline]
  Raw --> Fresh[assessIndexFreshness: IndexFreshnessAssessmentV1]
  Fresh --> Warm[warm retrieval, always executed]
  Warm --> Persist[persist execution evidence: projects[].indexSnapshot, projects[].tasks[].indexFreshness]
  Persist --> Metrics[metrics and agent evaluation, unchanged]
  Metrics --> Report[buildWarmIndexReuseReport consumes persisted freshness]
```

Owners:

- `src/evaluation/indexSnapshot.ts` — `IndexSnapshotV1` (schema `my-dev-kit-lab-index-snapshot-v1`; status `complete`, `partial`, or `unavailable`). It interprets the my-dev-kit manifest and the symbol index it names, records only the files the index lists (never a directory walk) with SHA-256, size, and modified-time metadata, validates every path against the target and source roots (including symlink targets), inventories the generated index artifacts, and records index-command and tool-version evidence. Uninterpretable input produces explicit unavailable or partial evidence rather than guessed values, and no source contents are persisted.
- `src/evaluation/runMyDevKitRetrieval.ts` — index invocation and `probeMyDevKitVersion`, which runs the configured kit command with `--version` once per prepared session through the shared measured-command runner; an unsupported or failing probe is non-fatal and recorded as unavailable.
- `src/evaluation/indexFreshness.ts` — `IndexFreshnessAssessmentV1` (schema `my-dev-kit-lab-index-freshness-v1`). It compares the files in the snapshot with their current SHA-256 (modified time is diagnostic only), confirms modified and missing files, keeps unreadable or unresolvable files as unresolved evidence, ignores files absent from the snapshot, is read-only, and classifies exactly `fresh`, `stale`, `partially-stale`, or `unknown`. It bounds its change and unresolved lists and never invokes my-dev-kit.
- `warmIndexSession.ts` — `prepareWarmIndexSession` attaches the snapshot and the version evidence to the one frozen session; existing target/session validation is unchanged.
- `execution.ts` — `executeTask` assesses freshness after the raw baseline and immediately before that task's warm retrieval, then runs the retrieval regardless of the result. Without a prepared session the assessment is `unknown`; a session refused for a target mismatch records no assessment.
- `executionArtifact.ts` — persists `projects[].indexSnapshot` and `projects[].tasks[].indexFreshness` additively; the execution schema `my-dev-kit-lab-warm-index-execution-v1` is unchanged.
- `src/report/experiments/buildWarmIndexReuseReport.ts` (with `warmIndexReuseReportModel.ts`, `renderPluginExperimentReportText.ts`, `renderWarmIndexReuseHtml.ts`, and `buildPluginExperimentReport.ts`) — consumes the persisted freshness evidence into `indexFreshnessSummary` (direct assessed, unassessed, fresh, stale, partially-stale, and unknown task counts) and per-task `indexFreshness`, bounded to 20 changes and 10 unresolved entries without hashes. The report schema `my-dev-kit-lab-warm-index-report-v1` is unchanged. Report code never inspects the target filesystem, re-hashes files, invokes my-dev-kit, or recalculates freshness; a task with no persisted assessment is reported as not assessed, distinct from `unknown`.

Invariants:

- Freshness never changes `ExperimentRunStatus`, provider or agent outcome status, correctness, or token evidence, and v0.6.0 makes no reindex recommendation.
- The metric owner (`metrics.ts`), the four warm-index plots, the three-item campaign gallery, and the provider architecture are unchanged; freshness counts are report presentation, not `ExperimentMetric` entries.
- The exact packed package is validated to ship the snapshot and freshness runtime and to produce the evidence and report presentation in an installed run.

## Affected-neighborhood architecture (v0.6.1, released; retained)

Released in v0.6.1. It extends the `warm-index-reuse` runner, session, execution artifact, metric owner, and report pipeline; it adds no experiment runner, plugin, CLI surface, plot, or gallery item. The analysis is observational: it does not gate retrieval, does not reindex, and does not participate in status aggregation.

```mermaid
flowchart TD
  Build[one index per project] --> Snapshot[IndexSnapshotV1 on the WarmIndexSession]
  Snapshot --> Graph[loadAffectedNeighborhoodGraphEvidence once per session: symbol index and code graph named by the manifest]
  Graph --> Task[for each task]
  Task --> Raw[raw baseline]
  Raw --> Fresh[assessIndexFreshness for this task]
  Fresh --> Seeds[mapAffectedNeighborhoodSeeds: confirmed changed files and their baseline symbols to graph nodes]
  Seeds --> Assess[assessAffectedNeighborhood: one-hop neighborhood, task mapping, overlap, relationship, recommendation]
  Assess --> Warm[warm retrieval, still always executed]
  Warm --> Persist[persist tasks[].affectedNeighborhood additively]
  Persist --> Metrics[metrics.ts converts the persisted assessment into six warm-side metrics once]
  Metrics --> Report[report code presents persisted evidence and metric-owner values]
```

Owners:

- `src/evaluation/affectedNeighborhood.ts` — the single evaluation-layer owner. `AffectedNeighborhoodGraphEvidenceV1` (schema `my-dev-kit-lab-affected-neighborhood-graph-evidence-v1`; `complete`, `partial`, or `unavailable`) is read only through the manifest-named artifacts inside the index directory (path containment enforced; no directory walking; only symbol-index schema 2 and code-graph 1.x are understood) and preserves nodes by their upstream IDs (`file:<path>`, `symbol:<path>#<name>`) and edges by id, source, target, and kind without an edge-kind allowlist. `AffectedNeighborhoodSeedMappingV1` (schema `my-dev-kit-lab-affected-neighborhood-seed-mapping-v1`) maps confirmed modified or missing snapshot-represented files, and the baseline symbols belonging to them, to same-file graph nodes. `AffectedNeighborhoodAssessmentV1` (schema `my-dev-kit-lab-affected-neighborhood-assessment-v1`) holds the one-hop neighborhood (exactly one hop, either edge direction, every valid edge kind, unweighted), the task mapping, overlap, `relationship`, and `reindexRecommendation`. Evidence status composition is conservative: partial or unavailable inputs degrade the result and never become zero counts.
- `warmIndexSession.ts` — `prepareWarmIndexSession` loads the graph evidence once, after the snapshot, and retains it on the frozen session as `affectedNeighborhoodGraph`. A missing or unusable graph degrades the evidence and never fails the session; graph artifacts are not reread per task.
- `execution.ts` — `executeTask` runs seed mapping and the assessment after that task's freshness assessment and before its warm retrieval, from in-memory evidence only (no my-dev-kit call, no source parsing, no filesystem scan). Without a valid session, or after a refused session/target identity check, no assessment is performed and the task records `null`; an assessment whose own status is `unavailable` is a different state.
- `executionArtifact.ts` — persists the assessment as `projects[].tasks[].affectedNeighborhood` under the unchanged execution schema `my-dev-kit-lab-warm-index-execution-v1`: an object means an assessment was performed, `null` means none was performed, and absence means a pre-v0.6.1 artifact. The graph, symbol index, and source contents are never persisted.
- `metrics.ts` — the sole owner of the six warm-side metrics (`changedFileCount`, `changedSymbolCount`, `affectedNodeCount`, `affectedEdgeCount`, `taskOverlapCount`, `taskOverlapPercent`), each a `WarmIndexNumberMetricV1` (`available` with a finite value including zero, or `unavailable` with a reason). Only available values become `ExperimentMetric` entries, on the warm outcome only; raw metrics and run-level metrics gain nothing.
- `src/report/experiments/buildWarmIndexReuseReport.ts` (with `warmIndexReuseReportModel.ts`, `buildPluginExperimentReport.ts`, `renderPluginExperimentReportText.ts`, and `renderWarmIndexReuseHtml.ts`) — presentation only. It copies persisted statuses, relationship, and recommendation, reuses the metric owner's metric objects, adds fixed neutral recommendation explanations and summary counts, and bounds displayed lists (20 affected node IDs, 20 edge IDs, 10 unresolved and 10 ambiguous task mappings, 10 warnings). It never traverses the graph, remaps seeds, recomputes overlap, hashes files, reads index artifacts, or invokes my-dev-kit. A task with no persisted assessment is shown as not assessed. The report schema `my-dev-kit-lab-warm-index-report-v1` is unchanged.

Invariants:

- The graph belongs to the already prepared index; there is no second current-state index, no graph-diff, and no stale-versus-refreshed comparison.
- The assessment never changes `ExperimentRunStatus`, provider or agent outcome status, correctness, or token evidence, and never triggers a reindex.
- The categorical relationship and recommendation are not `ExperimentMetric` entries and there is no composite score.
- `scripts/verify-packed-package.mjs` (with `scripts/verifyPackedPackageHelpers.ts`) proves the exact packed tarball in a clean consumer against the real registry package `@dailephd/my-dev-kit@1.12.5` (the pin of the current verifier), including a fresh case and a controlled changed-file case, and keeps the canonical and installed packages immutable. The controlled case uses a disposable second install of the same tarball as its only mutable sandbox.

## Incremental-change and staleness architecture (v0.6.2, released)

Status: **published**.

The `incremental-change-staleness` experiment plugin (`src/experiments/plugins/incrementalChangeStaleness/`) is implemented as a new experiment plugin layered on the existing generic experiment framework. It does not replace or change the released `warm-index-reuse` plugin. The plugin owns its own controlled-change scenarios, disposable treatment targets, stale/full-refresh index lifecycle, persisted comparison evidence, and plugin report model, while reusing established evaluation owners where their released contracts apply. It is the released two-treatment baseline that v0.6.3 extends.

### Ownership

- **Scenario catalog and validation:** `scenarioTypes.ts` defines the scenario contract; `scenarioCatalog.ts` loads and `scenarioValidation.ts` strictly validates the separate versioned catalog `benchmarks/contracts/incremental-change-staleness-scenarios.json` (schema `1.0.0`), which references existing benchmark projects/cases and declares bounded deterministic source changes. Existing `warm-index-benchmark-cases.json` semantics are unchanged.
- **Disposable treatment targets:** `disposableTarget.ts` creates independent disposable copies derived from the same immutable benchmark baseline. Each treatment retains its own target identity, and an index from one disposable target is never reused for another target root.
- **Bounded mutation owner:** `scenarioMutation.ts`/`mutationExecution.ts` apply mutations using target-relative file paths, expected pre-mutation SHA-256, ordered literal exact-preimage replacements, exactly-one-match validation, and expected post-mutation SHA-256. Arbitrary shell/script/callback/regex execution remains outside the contract.
- **Source-state equivalence evidence:** `sourceState.ts` establishes equivalent pre-mutation controlled source state and equivalent post-mutation controlled source state across the treatment copies from normalized target-relative indexed-file path/SHA-256 evidence.
- **Index lifecycle:** `lifecycle.ts`, `lifecyclePolicy.ts`, and `treatmentSession.ts` reuse the existing full-index construction owner in `src/evaluation/runMyDevKitRetrieval.ts` rather than adding a parallel index runner.
- **Snapshot/freshness:** reuses `IndexSnapshotV1`, `captureIndexSnapshot`, `IndexFreshnessAssessmentV1`, and `assessIndexFreshness` unchanged.
- **Affected-neighborhood evidence:** reuses the v0.6.1 graph-loading, seed mapping, one-hop traversal, task mapping, relationship, recommendation, and six numeric metric semantics unchanged. The six-metric conversion itself is now shared through `src/evaluation/affectedNeighborhoodMetrics.ts`, used by both `warmIndexReuse/metrics.ts` and this plugin.
- **Correctness/evidence:** `execution.ts` reuses existing benchmark answer-key correctness and generic experiment outcome/status infrastructure; scenario-specific post-mutation answers use the existing answer-key vocabulary.
- **Persistence/comparison:** `comparison.ts` is the sole pure classifier (`compareCorrectness`, `compareRequiredFileEvidence`, `classifyStaleRisk`); `executionArtifact.ts` owns a separate versioned execution/comparison artifact (`incremental-change-staleness-execution.json`, schema `my-dev-kit-lab-incremental-change-staleness-execution-v1`) rather than overloading `warm-index-execution.json`.
- **Report section registry (v0.9.3):** `src/report/experiments/reportSectionRegistry.ts` defines the typed `ReportSectionDescriptorV1` contract and an immutable, deterministic registry; `specializedReportSections.ts` registers the eight existing specialized families (`context-strategy.v043`, `warm-index.reuse`, `incremental-change.staleness`, `context-window.scaling`, `retrieval.precision-recall`, `retrieval.query-strategy-comparison`, `retrieval.context-pack-generation`, `agent-success.rate`) by adapting their existing builders and renderers. `buildPluginExperimentReport.ts`, `renderPluginExperimentReportText.ts`, and `renderPluginExperimentReportHtml.ts` use it for specialized section selection and ordering; core sections, report schemas, and output files are unchanged.
- **Reporting:** `src/report/experiments/incrementalChangeStalenessReportModel.ts`, `buildIncrementalChangeStalenessReport.ts`, and `renderIncrementalChangeStalenessHtml.ts` project the persisted artifact into `report.json`/`report.txt`/`report.html` through the existing plugin report architecture (`buildPluginExperimentReport.ts`, `renderPluginExperimentReportText.ts`, `renderPluginExperimentReportHtml.ts`). Report builders remain presentation-only and never inspect or recompute target/index state.
- **Command surface:** `src/commands/runExperimentRunCommand.ts` accepts `--kit-command` for this plugin in addition to `warm-index-reuse`; the plugin's own config validation still rejects unsupported fields, and no new top-level command or flag was added.
- **Packed-package acceptance:** `scripts/verify-packed-package.mjs` (with `scripts/verifyPackedPackageHelpers.ts`) extends the existing packed-package verifier pattern with the exact Lab tarball, disposable installations, the real published upstream package (`@dailephd/my-dev-kit@1.12.4` for the released v0.6.2; the current source pins `1.12.5`), installed-binary execution of all six scenarios, bounded mutable benchmark copies inside the plugin's own gitignored runtime root (removed by the generic runner's `cleanup()` phase after every run), and the existing immutability boundaries.

### Control flow

```text
immutable benchmark baseline
  -> equivalent disposable treatment copies
      -> treatment-specific baseline index
      -> IndexSnapshotV1 capture
      -> baseline graph-evidence capture
      -> validated deterministic mutation
      -> verify equivalent post-mutation controlled source state
      -> branch

stale-index
  -> keep using the pre-mutation index
  -> freshness / affected-neighborhood / retrieval / correctness evidence

full-refresh
  -> build a new complete post-mutation index
  -> freshness / affected-neighborhood / retrieval / correctness evidence

matched treatment evidence
  -> persisted incremental-change-staleness execution artifact
  -> comparison / metric owner
  -> report model
  -> JSON / text / HTML presentation
```

The mutation occurs only after the treatment's baseline index has completed and Lab has captured its baseline snapshot (and required baseline graph evidence). The v0.6.1 packed acceptance proved that mutation immediately after the upstream index subprocess exits can be too early because snapshot capture happens after the index command returns; the implemented v0.6.2 lifecycle enforces the same ordering.

### Frozen scenario dimensions

The production scenario catalog implements six selected benchmark changes:

- **Unrelated file change (U1):** Python quality threshold `80 -> 81` followed by the independent TypeScript leaderboard task.
- **Local implementation change (L2):** `completeTask` fixed completion timestamp `2026-02-01T00:00:00.000Z -> 2026-03-01T00:00:00.000Z`, with callable contract unchanged.
- **Exported symbol change (E1):** exported Python `determine_quality_label` healthy threshold `80 -> 85`, with symbol identity/signature unchanged.
- **Public API change (P1):** Python `calculate_project_metrics` gains optional `stale_day_threshold` defaulting to `STALE_DAY_THRESHOLD`, preserving old-call default behavior.
- **Import-graph change (I1):** TypeScript `buildAnalyticsSnapshot` removes its dependency on `listTasksByProject` and performs equivalent filtering through the existing store API.
- **Test-only change (T1):** in `py/tests/test_quality.py`, the first completed row (`task-1`) changes `updated_day` from `8 -> 9`; both rows remain completed, so completion rate stays `100.0`, stale tasks stay `0`, and the asserted `"healthy"` label plus production source/answer remain unchanged.

These labels identify the experimental dimension being changed; they are not assertions that the underlying source edits are structurally exclusive.

### Compatibility boundaries

v0.6.2 preserves all of these released contracts:

- `warm-index-reuse` remains unchanged, including its one-index-per-project model and existing artifacts.
- The six v0.6.1 numeric affected-neighborhood metrics remain exactly `changedFileCount`, `changedSymbolCount`, `affectedNodeCount`, `affectedEdgeCount`, `taskOverlapCount`, and `taskOverlapPercent`.
- `relationship` and `reindexRecommendation` remain categorical evidence.
- `changedSymbolCount` remains the count of unique baseline symbol identities belonging to confirmed changed indexed files; it is not true source-symbol diff evidence.
- Confirmed positive overlap remains `related`; complete zero overlap remains `unrelated`; zero observed overlap with incomplete/unavailable evidence remains `unknown`.
- Incomplete zero overlap must never be promoted to `unrelated`.
- `reindexRecommendation` remains observational and cannot automatically trigger or select a treatment.
- Missing, unavailable, `null`, and absent evidence remain distinct.
- Reports must consume persisted runtime evidence rather than read files, hash targets, load indexes, or retraverse graphs.

### Explicitly outside the v0.6.2 architecture

- partial refresh or simulated partial refresh
- changed-files refresh
- affected-neighborhood refresh
- my-dev-kit `graph-diff` dependency
- a true changed-symbol metric
- redefinition of `changedSymbolCount`
- automatic reindex policy
- treatment selection driven by `reindexRecommendation`
- retrieval precision/recall metrics (outside v0.6.2; later released in v0.8.0)
- coding-agent edit-quality scoring
- universal stale-risk scoring
- mandatory real-agent campaigns
- treatment rankings or winner selection

The v0.6.3 extension of this plugin to four treatments is described in the next section.

### Performance boundary

The implementation intentionally inherits the current implementation costs unless measurement proves optimization is necessary: freshness re-hashes represented files at task boundaries; affected-neighborhood assessment scans approximately all retained graph edges per assessment; matched stale/full-refresh treatments multiply retrieval and evidence work; and the full-refresh treatment adds complete index builds. v0.6.2 measures/reports existing cost evidence rather than adding caches or altering released semantics.

## Four-treatment partial-refresh architecture (v0.6.3)

Status: **released/current**.

v0.6.3 extends the `incremental-change-staleness` plugin from two treatments to four. It adds no experiment plugin and no top-level command, keeps one experiment runtime, and reuses the v0.6.2 scenario catalog, bounded mutation owner, snapshot/freshness evidence, affected-neighborhood evidence, correctness scoring, and plugin report architecture.

### Ownership boundary

- **my-dev-kit** owns indexing and real refresh execution. `index --incremental --refresh-scope changed-files` and `--refresh-scope affected-neighborhood` (my-dev-kit 1.12.5) refresh a trusted prior index in place. The affected-neighborhood scope uses the trusted prior index, exactly one graph hop in both directions with no recursive expansion, and freshly re-extracts otherwise-unchanged selected neighboring files. Upstream verifies its own trusted-baseline state and reports whether the requested scope was applied or fell back to a full rebuild.
- **my-dev-kit-lab** owns treatment orchestration, evidence comparison, persistence, and reporting. Lab never hand-edits index artifacts, cache metadata, or hashes, and never bypasses upstream baseline-integrity checks. The refresh scope is chosen internally by the treatment; there is no Lab-level `--refresh-scope` flag.

### Ownership

- **Upstream execution contract:** `src/evaluation/runMyDevKitRetrieval.ts` and `src/evaluation/types.ts` build indexes in a typed `MyDevKitIndexBuildMode` (`full`, or `incremental` with a refresh scope) and parse the per-invocation upstream `incrementalRefresh` object into validated `MyDevKitIncrementalRefreshEvidence`. Missing or invalid evidence is `null`, never fabricated.
- **Lifecycle:** `disposableTarget.ts` (treatment ids and intents), `lifecycleV2.ts`, `lifecyclePolicyV2.ts`, `treatmentSessionV2.ts`, and `indexClone.ts` (containment-checked whole-directory index clone).
- **Execution and comparison:** `executionV2.ts` reuses the shared treatment-evaluation owner; `comparisonV2.ts` is the pure partial-refresh classifier, and the unchanged `comparison.ts` still classifies `stale-index` against `full-refresh`.
- **Persistence:** `executionArtifactV2.ts` owns the V2 execution artifact and its contradiction validator; V1 and V2 are discriminated by `schemaVersion`, and historical V1 evidence is never converted.
- **Presentation:** `buildIncrementalChangeStalenessReportV2.ts`, `incrementalChangeStalenessReportModelV2.ts`, `incrementalChangeStalenessReportRowsV2.ts`, and the V2 text/HTML renderers project the persisted artifact; `buildIncrementalChangeStalenessPluginReport.ts` dispatches V1 or V2 by artifact schema. Report code is presentation-only.
- **Plugin mapping:** `plugin.ts` maps executed V2 evidence into the generic `ExperimentRun` (four outcomes per scenario) and adds the additive upstream-refresh metrics.
- **Packed acceptance:** `scripts/verify-packed-package.mjs` and `scripts/verifyPackedPackageHelpers.ts` prove the exact tarball in a clean consumer against the real registry package `@dailephd/my-dev-kit@1.12.5`.

### Control flow

```text
canonical benchmark (immutable)
  -> four isolated disposable targets
  -> equivalent trusted baselines (each bootstrapped into a new index directory)
  -> partial treatments: untouched baseline cloned into its own refreshed index directory
  -> barrier: same controlled mutation applied to all four only after every baseline is ready
  -> stale-index: no post-mutation index invocation; retrieval uses the pre-mutation baseline
  -> changed-files-refresh: upstream --refresh-scope changed-files on the clone
  -> affected-neighborhood-refresh: upstream --refresh-scope affected-neighborhood on the clone
  -> full-refresh: new complete post-mutation index
  -> per-treatment freshness, retrieval, deterministic fake-agent evaluation
  -> persisted V2 execution evidence
  -> presentation-only JSON / text / HTML reports
```

Baseline bootstrap is requested as an incremental changed-files build into a brand-new index directory; upstream truthfully reports a full fallback with reason `cache-missing`, and Lab treats that only as expected bootstrap evidence, never as an experimental partial-refresh fallback. Cloning the whole baseline directory keeps upstream's trusted-baseline state intact so the later in-place refresh operates on a valid prior index.

### Refresh realization and comparison

- Each partial treatment records the upstream `requestedScope`, `appliedScope`, `selectionStatus`, `fallbackReason`, and counts, and a Lab `refreshRealization`: `APPLIED_PARTIAL` (upstream applied the requested scope) or `FALLBACK_FULL` (upstream rebuilt fully). `stale-index` is `NO_REFRESH` and `full-refresh` is `FULL_REFRESH`, neither carrying incremental-refresh evidence.
- Exactly three comparisons against `full-refresh` are persisted: `stale-index` (v0.6.2 stale-risk semantics), `changed-files-refresh`, and `affected-neighborhood-refresh` (neutral partial-refresh reference semantics). A `FALLBACK_FULL` partial treatment is `not-comparable-as-partial-refresh`. No winner, ranking, safety score, or automatic refresh policy exists.
- Two evidence families stay separate: Lab task-relationship affected-neighborhood evidence (`changedFileCount`, `changedSymbolCount`, `affectedNodeCount`, `affectedEdgeCount`, `taskOverlapCount`, `taskOverlapPercent`, `relationship`, `reindexRecommendation`) and upstream refresh execution evidence (what my-dev-kit actually refreshed). `reindexRecommendation` remains observational and selects no treatment.

### Compatibility and exclusions

- New runs write `my-dev-kit-lab-incremental-change-staleness-execution-v2` (same `incremental-change-staleness-execution.json` file name) and report schema `my-dev-kit-lab-incremental-change-staleness-report-v2`; historical V1 artifacts and reports remain readable with their v0.6.2 semantics. The persisted V2 evidence is bounded and never embeds raw retrieved context bodies or full graphs.
- `warm-index-reuse`, the released v0.6.1 affected-neighborhood semantics, and `changedSymbolCount` are unchanged. The plugin remains self-only.
- Not added: a new plugin, `graph-diff` dependency, true-symbol-diff metric, multi-hop traversal, automatic refresh policy, treatment ranking, safety score, real-agent campaign requirement, new plot/screenshot/gallery item, external-target support, or a public Lab `--refresh-scope` flag.

## Kit schema-3 and package-inventory compatibility architecture (v0.9.4)

Status: final release-document state for v0.9.4. This adds no component, graph engine, experiment runner, or report schema. It changes how two existing owners read external formats.

**Producer/consumer flow for the `incremental-change-staleness` experiment.** `src/evaluation/affectedNeighborhood.ts` is the existing owner of symbol-index interpretation; the experiment plugin and its reports consume its output unchanged.

```text
my-dev-kit artifact (symbol index schema 2 or 3, code graph major 1)
  -> existing Lab symbol-index interpretation (affectedNeighborhood.ts)
  -> persisted symbol and graph identities (schema 3: the persisted nodeId, e.g. symbolq:...)
  -> affected-neighborhood seed mapping (changed file/symbol -> graph nodes)
  -> existing experiment treatments (stale-index, changed-files-refresh,
     affected-neighborhood-refresh, full-refresh)
  -> existing evaluation, comparisons, and reports
```

Invariants:

* Schema `2` and `3` are the only accepted symbol-index schemas; any other value is rejected rather than interpreted. Schema-2 evidence keeps its original shape and results.
* A schema-3 symbol's identity is its persisted `nodeId`. It is never rebuilt from a file path and a simple name, so two symbols with the same name in one file (for example a trait declaration and its implementation) are two identities.
* A symbol resolves only when its node exists in the graph, is a `symbol` node, and (when the graph states a path) belongs to the same file. Missing, empty, non-string, kind-mismatched, path-mismatched, or absent identities stay unresolved with an explicit reason; they are never guessed.
* A simple expected name that matches several identities in the expected files is reported ambiguous with its candidate identities. An exact persisted node ID selects one.
* Only files selected by the scenario become indexed members or seeds.
* Code graph `1.1.0` is read through the existing major-one reader. Version compatibility is not proof that each relationship is correct, and the analysis is not compiler-level resolution.
* Graph and seed-mapping evidence carry a `complete`, `partial`, or `unavailable` status. Any unresolved or ambiguous symbol makes the seed mapping `partial`, and unusable graph evidence is `unavailable`; incomplete evidence is never reported as complete.

**Package verification flow.** `src/securityValidation/packageChecks/parseNpmPackDryRun.ts` owns inventory normalization; the verifier reuses it rather than adding a parser.

```text
npm pack JSON (npm 11: array; npm 12: object keyed by package identity)
  -> validated single-package inventory (parseNpmPackJsonEntry)
  -> package security checks (required public files, forbidden private files)
     and the packed-package verifier (identity, tarball filename, installed-consumer gates)
  -> existing security verdict (verdict policy unchanged)
```

Invariants:

* Exactly one package entry with a nonempty `files` list is required. Empty, multiple, bare-object, malformed, or truncated input is an error, never an empty success.
* Paths must be relative and safe; traversal, absolute, drive, UNC, control-character, and empty-segment paths are rejected. The archive root is added once.
* `scripts/verify-packed-package.mjs` additionally requires the expected package name and version and a filename equal to the single tarball on disk. Package-content checks and every installed-consumer gate, including `AGENT_SUCCESS_OUTPUT_ROOT`, run as before.
* The verifier resolves the entry script through real paths so a symlink or junction invocation still executes, and a failure before its normal gate handling still prints `PACKED_PACKAGE_VERDICT: FAIL`. A valid result needs exit code 0 and `PACKED_PACKAGE_VERDICT: PASS`.
* No second graph engine, second experiment runner, report-schema change, or security-policy change exists.

## Historical v0.9.6 source-completeness design

This section preserves the pre-implementation design record for historical context; the final implemented v0.9.6 architecture is documented below.

The intended Lab-only flow is:

```text
verified scenario post-mutation index + original query
  -> Kit search (limit 40; returned order unchanged)
  -> first 20 eligible distinct file identities, in stable search order
  -> actual source --node (one per selected file; reuse the selected primary result)
  -> bounded missing module headers for at most first eight ranked eligible files
  -> for test-source imports only: bounded unique local dependency closure (depth <= 2, <= 8 extra source calls, <= 160 lines per call)
  -> deduplicated successful source transcript/region provenance
  -> existing staleness evidence and comparisons, with insufficient full-reference content classified inconclusive
  -> existing V1/V2 artifacts and reports, without embedding new raw source bodies
```

Planned invariants:

- The selection phase sees the original query, returned search candidates, verified index and actual source/import facts only. Expected files and correctness assertions may evaluate evidence afterward, never direct candidate selection or expansion.
- A successful source command is **file observation**, not proof that every required fact is supported. Partial module headers, unresolved imports, incomplete negative assertions or missing production calculations must not justify `no-observed-regression` relative to `full-refresh`.
- For a primary source excerpt beginning after line one, a single optional header request covers only the uncovered range within lines 1–24; a previously equivalent transcript is reused, never rerun. Source regions use canonical file/node identity and explicit line ranges; failed, unsafe, unavailable or ambiguous source requests are reported, not guessed.
- The test dependency path follows only explicitly identified safe project-local imports and grounded direct edges; cycles, duplicates, outside-root paths, third-party modules, unresolved links and caps stop expansion. Dependency order and tie-breaking are deterministic and independent of answer keys.
- Existing `MyDevKitBoundedSourceOptions` defaults, historical first-candidate retrieval, public command surface, V1/V2 serialized shapes, synthetic-agent evidence, four treatments and refresh-realization classifications remain unchanged unless a separate migration is explicitly approved.
- Existing source/process measurement owners retain call/latency/output accounting; shared source results count once, and any diagnostic-only assertion-to-line witnesses must remain outside persisted V1/V2 schema.
- The numerical caps are a **fixed correction candidate** justified by D3/D4 observations, not independently proven adequate. Six-scenario real-Kit source-content acceptance must establish adequacy before release readiness. D4's two invalid traces remain invalid and cannot be reused as accepted proof.

No second index engine, source retriever, evaluation framework, report writer, new CLI flag or cross-repository implementation is authorized. The planned patch does not implement Lab v0.10.0's executable-evidence foundation or Kit v1.15.0/v2.0.0 architecture.

## Context-window scaling architecture (v0.7.0)

Status: **published in v0.7.0**.

The `context-window-scaling` plugin is registered with the generic experiment runtime and runs only against its bundled self-target case catalog. It compares the existing `raw-full-file` and `my-dev-kit-guided` treatment owners. The budget axis is an evidence classification over each treatment's single constructed context: a context is measured once, then compared to each selected budget. Budgets do not enter raw-context construction, my-dev-kit retrieval, or the evaluator; the system does not truncate or rebuild the context per budget.

### Ownership and lifecycle

- `plugin.ts` owns plugin metadata, bundled case/profile resolution, execution orchestration, the bounded `context-window-scaling-execution.json` artifact, and mapping into the shared `ExperimentRun` contract.
- `execution.ts` calls the existing raw-full-file baseline and my-dev-kit retrieval owners once per case/treatment. `evaluation.ts` uses the deterministic fake-agent answer-key evaluator once for a treatment when at least one budget fits; that correctness evidence is reused for every fitting budget cell.
- `contextBudget.ts` owns positive-integer budget validation, the standard 8192/16384/32768/65536 budgets, exact fit boundary (`estimatedTokens <= budget`), and uncapped utilization calculations. `successEvidence.ts` preserves `context-too-large` as an expected, available unsuccessful cell with no evaluation, rather than an operational execution failure.
- `relevantFiles.ts` compares benchmark-expected relevant files with the observed treatment context provenance. It records omitted-file evidence; it does not calculate retrieval precision, recall, or irrelevant-context ratio.
- `metrics.ts` owns aggregate and per-outcome budget metrics. `buildContextWindowScalingReport.ts` presents aggregate evidence as bounded JSON, text, and HTML reports; report rendering does not remeasure context or recalculate fit, success, or correctness.
- `buildContextWindowScalingPlotData.ts` reads and validates `context-window-scaling-execution.json`, rebuilds the aggregate with the existing metric owner, and defines exactly three chart IDs. `writePlotArtifacts.ts` routes this artifact through the normal SVG writer. If a directory contains both context-window-scaling and warm-index evidence, the router fails as ambiguous; it applies no precedence rule.
- `scripts/verify-packed-package.mjs` proves the installed package can discover, run, report, and plot this plugin from a clean consumer while leaving the bundled case contract and fixed project unchanged.

### Evidence semantics and boundaries

- Estimated tokens use `ceil(characters / 4)`, a Lab heuristic. Budgets are experiment thresholds, not claims about provider tokenizer output or actual model context-window limits. Utilization is unbounded and can exceed 100 percent.
- Deterministic fake-agent correctness tests the existing answer-key/evaluation pipeline and is context-independent in this harness; it does not measure semantic model sensitivity to different context content. Success is true only when the context fits and correctness passes. Too-large cells count as unsuccessful in the success-rate denominator; unavailable operational/evaluation evidence is excluded and counted separately.
- A budget does not physically constrain retrieval or the fake evaluator. There are no provider runs, campaign mode, external targets, or synthetic-repository generator in v0.7.0; the v0.7.1 synthetic generator described next is an optional input source for the same plugin.
- The artifact and report contain measurements and bounded identifiers, not context text. The plugin adds no dedicated screenshot or gallery integration.

## Synthetic large-repository generation architecture (v0.7.1)

Status: **published in v0.7.1**.

v0.7.1 extends the existing evaluation/benchmark layer rather than adding a new experiment runner or a fifth experiment plugin. The generated repositories are internal run-owned benchmark subjects for the existing self-only `context-window-scaling` plugin. They are not external user repositories and do not widen the generic experiment target model.

```mermaid
flowchart TD
  CLI[runExperimentRunCommand] --> Args[parse --synthetic-config / --case]
  Args --> RunRoot[resolve runId + final outputRoot]
  RunRoot --> Config[read + JSON-parse config from invocationCwd; the planner validates it]
  Config --> Plan[src/evaluation/syntheticRepository pure deterministic plan]
  Plan --> Materialize[contained synthetic-repositories subtree]
  Materialize --> Manifest[generation manifest + SHA-256 identities]
  Materialize --> Cases[in-memory EvaluationCase values]
  Cases --> Profiles[resolveScalingProjectProfiles]
  Profiles --> Plugin[existing context-window-scaling plugin]
  Plugin --> Raw[existing raw-full-file owner]
  Plugin --> Guided[existing my-dev-kit retrieval owner]
  Plugin --> Evidence[unchanged V1 scaling evidence / metrics / reports / plots]
```

Implemented ownership graph: `SyntheticRepositoryConfigV1` -> pure planner (`planSyntheticRepositories`, identity + PRNG owners) -> deterministic TypeScript/Python renderer -> filesystem materializer (`materializeSyntheticRepository`, staged write, collision/path-safety checks) -> per-repository generation manifest + read-only verifier (`verifySyntheticRepositoryMaterialization`) -> in-memory `EvaluationCase` adapter -> `syntheticInputs.ts` bridge (`prepareSyntheticContextWindowScalingInputs`) -> the existing `context-window-scaling` plugin, execution, scoring, reports, and plots. Each run writes `<experiment-output>/synthetic-repositories/<case-id>/repository/` plus a sibling `synthetic-repository-manifest.json`; the manifest records deterministic generation evidence and is separate from the scientific execution artifact. There is no second retrieval engine, experiment runner, or plugin.

Ownership:

- `src/evaluation/syntheticRepository/` owns the versioned synthetic configuration, strict validation, seed-to-generator identity, deterministic PRNG contract, pure topology/repository planning, TypeScript/Python rendering, contained materialization, generation manifest, file hashes, and generated `EvaluationCase`/answer-key construction.
- `src/commands/runExperimentRunCommand.ts` owns the public `--synthetic-config <path>` option, invocation-CWD resolution of that read-only user input, rejection of `--case` combined with it, and the preparation order that resolves the run/output root before materialization.
- `src/experiments/plugins/contextWindowScaling/` remains the scientific experiment owner. Its `ContextWindowScalingConfig` stays limited to `contextBudgets` and `kitCommand`; budget validation, treatment IDs, token estimator, context construction, deterministic fake-agent evaluation, metrics, V1 execution evidence, reports, and plot definitions remain unchanged.
- `src/experiments/plugins/contextWindowScaling/projectProfile.ts` remains the profile adapter: generated cases supply an actual `absoluteTargetRoot`, and missing profiles are derived in memory from the existing `buildProjectFileTree` and `computeProjectComplexityMetrics` owners.
- `src/evaluation/readEvaluationCases.ts` remains the bundled/static catalog reader. Its repository/package-root containment rule is not widened for v0.7.1.
- `src/core/pathSafety.ts` remains the path-containment primitive. The generator adds no general arbitrary-path deletion API.
- The existing security-fuzz PRNG under `src/securityValidation/fuzz/randomInput.ts` is not a benchmark dependency. v0.7.1 uses a generator-owned, explicitly versioned deterministic PRNG contract so evaluation does not depend on the security-validation subsystem.

Generated-case identity boundary:

- Each synthetic case specification produces one generated repository and one ordinary in-memory `EvaluationCase`.
- `EvaluationCase.targetRoot` is a stable platform-neutral logical identity suitable for persisted evidence; `absoluteTargetRoot` is the run-owned physical path used by raw context and my-dev-kit indexing.
- Generated profiles are never added to `REQUIRED_BENCHMARK_PROJECT_IDS` or `benchmark-project-profiles.json`.
- The frozen v0.7.0 `context-window-scaling-cases.json` and `context-window-scaling-fixed-ts` tree remain package resources and immutable regression evidence.
- Generated repositories live below the experiment output root, are not package resources, are not tracked benchmark fixtures, and are not included in the npm package.
- Generation manifests are separate reproducibility artifacts. The v0.7.0 context-window execution schema does not need to be widened merely to represent generator configuration.

Integration-order invariant:

Synthetic materialization needs the final output root, so `runExperimentRunCommand` now orders work as: parse arguments and execution context -> create run id -> resolve the output root -> load plugin inputs -> call the generic runner. Explicit `--out` (resolved against the invocation directory) and the installed workspace default are unchanged. For a `--synthetic-config` run without either, the command computes the same `buildDefaultExperimentOutputRoot` value the runner would, and passes that one root both to `prepareSyntheticContextWindowScalingInputs` and to `runExperiment`; runs without `--synthetic-config` keep the runner's own default untouched. `--synthetic-config` is parsed as a command-level field (`syntheticConfigPath`) and is never forwarded to the plugin's `validateConfig`. The command only reads and JSON-parses the file; schema validation stays with the synthetic planner. `--case` is mutually exclusive with `--synthetic-config`: the bundled catalog is the only `--case` domain. The v0.7.2 external-local mode and the v0.8.0 retrieval precision/recall plugin are described in their own sections below.

Determinism boundary:

- Generation identity excludes timestamps, host paths, platform separators, locale, process state, and filesystem enumeration order.
- All generated text uses explicit UTF-8/LF bytes.
- Generated relative paths use POSIX separators.
- Requested dimensions are checked for feasibility before materialization.
- The pure planner determines all file identities, directory depth, symbols, import edges, repeated-pattern placement, task-locality target selection, and answer-key references before filesystem writes.
- Materialization is a rendering/verification stage, not a second source of random or topology decisions.
- Same configuration + seed must yield the same logical plan, generated bytes, file hashes, answer keys, and character/token measurements across supported operating systems.

## Expanded warm-index benchmark suite (v0.5.1)

Released in v0.5.1. v0.5.1 extends the benchmark/evaluation contract layer; it does not change the warm-index runtime described above, which stays authoritative and handles any ordered set of tasks grouped by project.

```mermaid
flowchart LR
  Corpus[benchmarks/contracts/warm-index-benchmark-cases.json] --> Validate[benchmarkMetadata.ts strict corpus, suite-coverage, and profile-stat validation]
  Profiles[benchmark-project-profiles.json] --> Validate
  Validate --> Verifier[scripts/verify-benchmarks.ts]
  Corpus -->|explicit --cases| Reader[readEvaluationCases]
  Reader --> Runtime[unchanged v0.5.0 warm-index-reuse runtime]
```

- `src/evaluation/types.ts` defines `TASK_LOCALITIES` (`localized`, `cross-module`, `broad-change`) and an optional `EvaluationCaseInput.taskLocality`. `readEvaluationCases` validates a supplied value and still accepts cases without it, so existing generic case files are unchanged.
- `src/evaluation/benchmarkMetadata.ts` owns the dedicated-corpus policy. `validateWarmIndexBenchmarkCases` requires locality, a matching profile reference, target and source roots consistent with the profile (one ordered layout per project), a valid answer key whose expected files and symbols exactly mirror the case, and existing expected files. `validateWarmIndexBenchmarkSuiteCoverage` requires at least five tasks and every locality category for each of `task-workflow-medium-ts` and `task-analytics-large-mixed`. `deriveWarmIndexTaskStats` derives task statistics that must match each profile's `complexityMetrics`; `calculateProjectComplexityScore` in `src/evaluation/projectComplexity.ts` remains the only complexity formula and supplies the shared `roundToTwo`.
- `scripts/verify-benchmarks.ts` runs both validators beside the existing Todo benchmark checks. The policy applies only to the dedicated corpus, not to arbitrary case files.
- Locality is benchmark metadata. It is not a runtime input, metric, report field, or plot dimension.
- Runtime, report, and plot owners are reused unchanged: the 12-case corpus runs as two project groups with one index each and ordinals 1–6 per project; the report schema stays `my-dev-kit-lab-warm-index-report-v1`; and the four plot families are unchanged.
- `scripts/verify-packed-package.mjs` adds an additive resource check: the corpus is present in the tarball (it ships under the existing `benchmarks/` package entry), it can be read from a clean install, and the installed CLI can select a case from it through the existing `--cases` option.

## Real-agent warm-index campaign architecture (v0.5.2, released)

Released in v0.5.2. The implementation extends the `warm-index-reuse` plugin and the existing presentation/gallery pipeline; it does not add a second experiment runner, a second report writer, or a second gallery writer.

```mermaid
flowchart LR
  CLI[experiment run --campaign preset --include-real-agents] --> Presets[campaignPresets.ts]
  Presets --> Plugin[warmIndexReuse/plugin.ts campaign branch]
  Plugin --> RealEval[agentEvaluation.ts evaluateWarmIndexRealAgentCampaign]
  RealEval --> Prompt[realAgentPrompt.ts buildWarmIndexRealAgentPrompt]
  RealEval --> Agents[src/agents adapters: Codex JSONL / Claude JSON stdin transport]
  Plugin --> Orchestrate[runExperimentRunCommand.ts]
  Orchestrate --> Presentation[runWarmIndexCampaignPresentation.ts]
  Presentation --> Report[report] --> Plots[plots] --> Screenshot[screenshot]
  Presentation --> Gallery[writeWarmIndexCampaignGallery.ts]
```

- `campaignPresets.ts` owns campaign policy: `WARM_INDEX_CAMPAIGN_PRESET_IDS` (`codex-full`, `claude-full`, `codex-timeout-isolation`), preset-to-agent mapping, and `resolveWarmIndexCampaignTimeoutMs`. A campaign preset selects the bundled production corpus and a single provider; it cannot be combined with `--target`, `--cases`, or `--project-profiles`, and `--include-real-agents` is required to run real providers rather than the deterministic fake agent.
- `plugin.ts` gains a campaign branch: when `config.campaignPreset` is set, it runs `evaluateWarmIndexRealAgentCampaign` instead of the existing `evaluateWarmIndexFakeAgents` fake-agent path; the unchanged index/execution layer (`warmIndexSession.ts`, `execution.ts`, `executionArtifact.ts`) and metrics owner (`metrics.ts`) are reused unmodified.
- `agentEvaluation.ts` — `evaluateWarmIndexRealAgentCampaign` is the campaign agent-evidence owner: one real-provider run per task side with context evidence, using a neutral temporary working directory (cleaned up best-effort in a `finally` block) so the provider process cannot see the target's own working tree.
- `realAgentPrompt.ts` — `buildWarmIndexRealAgentPrompt` builds the single real-agent prompt from already-computed warm-index context evidence; it does not itself call a provider or parse output.
- `src/agents` owns the frozen Codex/Claude stdin transport (Codex JSONL `exec --json --ephemeral ...`; Claude JSON `--restricted -p --output-format json ...`) and `classifyAgentRunOutcome`'s outcome mapping (`completed`, `failed`, `invalid-output`, `agent-unavailable`, `agent-limit-reached`, `timeout`; token availability is reported separately as token evidence, not as an outcome status); the campaign path reuses these adapters rather than duplicating provider transport.
- `runExperimentRunCommand.ts` is the orchestration boundary: it parses `--campaign`/`--include-real-agents`, rejects incompatible flags, runs the plugin, and — only for a completed campaign run — invokes `runWarmIndexCampaignPresentation.ts` with the run's execution-artifact path and campaign agent id. The warm-index plugin itself does not call report, plot, screenshot, or gallery code; cross-presentation orchestration stays a command-layer responsibility, not a plugin responsibility.
- `runWarmIndexCampaignPresentation.ts` sequences the existing, unmodified report → plots → screenshot pipeline for a completed campaign run, then calls `writeWarmIndexCampaignGallery.ts`.
- `writeWarmIndexCampaignGallery.ts` (`src/gallery/`) builds a bounded, 3-item campaign gallery (report, plots, bounded `warm-index-execution.json` evidence) with relative POSIX paths and no links to raw agent stdout/stderr/telemetry, reusing `writeGalleryManifest.ts` rather than a parallel gallery contract. A captured report screenshot is optional metadata on the report gallery item; it is not a fourth gallery item and does not replace the execution-evidence item.
- Infrastructure status and provider status remain distinct: a run can complete its index/execution infrastructure while its per-task agent evidence is `partial` or `unavailable` (e.g. `agent-limit-reached`, `timeout`); the campaign path reports this explicitly rather than treating infrastructure completion as provider success.
- No real Codex or Claude process is ever invoked from automated tests or the packed-package acceptance gate; deterministic local fixture binaries stand in for both providers there.

## Stage-context evaluation architecture (v0.4.3)

Implemented and published. It extends the `context-strategy-comparison` plugin and its report layer rather than creating a parallel runner, evaluation system, or report system.

```mermaid
flowchart TD
  Readers[src/evaluation/upstreamArtifacts\nexact ContextCapsule / RetrievalAuditRecord / WorkflowInstructionPacket readers] --> Selectors[src/evaluation/stageContextSelectors\nselectors and consistency diagnostics]
  Selectors --> Expectations[src/evaluation/stageContextExpectations\nStageContextExpectationFixtureV1]
  Expectations --> Execution[contextStrategyComparison plugin\nsix v0.4.3 strategy executions]
  Readers --> Execution
  Execution --> Metrics[src/evaluation/stageContextMetrics\nevidence-centered metrics]
  Execution --> Assurance[src/evaluation/targetImmutability\n+ src/evaluation/stageContextDeterminism\nrun assurance]
  Metrics --> Reports[src/report/experiments\nbounded report.json / report.html / report.txt]
  Assurance --> Reports
```

Dependency direction is one-way: readers depend on nothing else in this list; selectors depend on readers; expectations depend on selectors; strategy execution depends on readers, selectors, and expectations; metrics depend on strategy execution output; run assurance depends on strategy execution and evaluation; reports depend on execution, evaluation, and assurance results and do not feed back into any earlier layer.

This architecture does not introduce a normalized upstream observation layer — readers preserve exact upstream field names, nesting, optionality, nullability, array order, and unknown additive fields, and never merge or reshape `ContextCapsule`/`RetrievalAuditRecord`/`WorkflowInstructionPacket` objects. Metrics are not upstream artifact properties; they are a separate, additive evaluation layer computed from reader output plus expectation fixtures. Reports do not recalculate execution results, metrics, target immutability, or determinism; the report layer only renders a bounded, deterministic view of already-computed results and never reruns a strategy.

The released compatibility behavior recognizes my-dev-kit's additive retrieval-audit `index.projectRoot` and `index.manifestSchemaVersion` fields within schema major 1. The exact reader retains these fields when present and leaves them absent for legacy audits; it never derives repository identity. The existing capsule/audit consistency selector compares project root and manifest schema alongside active index, before/after freshness identity, and the established shared summaries. It evaluates producer evidence but does not reimplement orchestrator readiness.

## Context-integrity evaluation architecture (v0.4.5)

Released in v0.4.5 after individual readiness, coordinated cross-repository validation, and published-upstream revalidation. It extends the existing producer-readiness bridge (`evaluateProducerReadinessBridge`) and the existing bounded report primitives additively; it does not introduce a parallel evaluation runner or a parallel report system.

```mermaid
flowchart TD
  ProducerReaders[src/evaluation/upstreamArtifacts\nexact condition-aware producer mirrors\nmy-dev-kit v1.10.4] --> Bridge[evaluateProducerReadinessBridge]
  RunIntegrityReaders[src/evaluation/upstreamArtifacts\nexact orchestrator run-integrity mirrors\nmy-dev-kit-orchestrator v1.2.3] --> Selectors[src/evaluation/stageContextSelectors\norchestratorRunIntegritySelectors]
  Selectors --> Bridge
  Metrics[src/evaluation/stageContextMetrics\nallocation / spillover / condition-coverage\n+ run-integrity agreement calculators] --> Bridge
  Fixtures[tests/fixtures/ecosystem/context-integrity/v0.4.5\nfailed-run + corrected-replay] --> Loader[src/evaluation/ecosystemFixtures\nmanifest + hash verification + loader]
  Loader --> Bridge
  Bridge --> Reports[src/report/experiments\nContextIntegrityReportV1: JSON / text / HTML]
  Loader --> Determinism[src/evaluation/stageContextDeterminism\nreused, not duplicated]
  Determinism --> Reports
```

Ownership and boundaries:

- The published `my-dev-kit` `v1.10.4` and `my-dev-kit-orchestrator` `v1.2.3` contracts are mirrored exactly (field names, nesting, optionality) by dedicated readers in `src/evaluation/upstreamArtifacts`, following the same exact-mirror discipline as the `v0.4.3`/`v0.4.4` readers. There is no single combined upstream run-integrity JSON artifact — `RunIntegrityGateResult`, `JudgeIntegrityResult`, and `FinalReportEligibilityResult` are in-memory orchestrator computation results, mirrored as plain-object inputs, plus a separate on-disk `artifact-state.json` lifecycle record that is read directly.
- `evaluateProducerReadinessBridge` remains the single composition point for all condition-aware producer and run-integrity metrics; `v0.4.5` extends it additively with a `runIntegrityEvidence` input and `runIntegrityEvaluation`/agreement outputs, without changing its `v0.4.3`/`v0.4.4` behavior.
- Agreement calculators compare producer evidence against run-integrity evidence and report one of a shared outcome vocabulary (`agreement`, `contradiction`, `insufficient-evidence`, `unsupported-legacy-evidence`, `not-applicable`) rather than re-deriving or overriding either upstream project's own policy. The lab does not reimplement upstream owner-selection, allocation, readiness, or run-integrity policy at any point in this flow.
- The orchestrator does not expose a literal upstream `promptMode` field. `stageMayRenderNormalPrompt`, derived from structured blocked-stage evidence, is the bounded substitute the lab reads and reports instead.
- `src/evaluation/ecosystemFixtures` validates the fixture manifest, verifies SHA-256 hashes against tracked fixture bytes, and loads the fixture pair through bounded, traversal-safe path resolution. The frozen `failed-run` fixture is a byte-exact copy of a real historical `my-dev-kit` `v1.11.0` Batch 1 failed run. The `corrected-replay` fixture is a hand-distilled representation of the exact validated local `my-dev-kit` `v1.10.4` and `my-dev-kit-orchestrator` `v1.2.3` contracts, applied to the same request, target, and active-index identity as the paired failed-run fixture — it is not a live capture of a complete ten-stage AI-authored implementation workflow, and it is not proof that every future run against these contracts will behave identically.
- Determinism reuses `calculateStageContextDeterminism`/`canonicalizeStageContextRun` from `src/evaluation/stageContextDeterminism`. Fixture self-immutability is verified by re-running hash verification against the frozen fixture bytes rather than by mutating a live target, since no live target repository is exercised in this evaluation path.
- `src/report/experiments/contextIntegrityReportModel.ts` and `buildContextIntegrityReport.ts` define and populate `ContextIntegrityReportV1` as a pure, bounded reshaping of already-computed bridge results — the builder performs no recomputation. It reuses `V043BoundedReportListV1`/`V043ReportAvailability` from the existing `v0.4.3` report model rather than duplicating bounded-list or availability primitives. JSON, text, and HTML renderers follow the same conventions as the existing `v0.4.3` report renderers. No composite score, grade, ranking, or winner is computed or rendered anywhere in this layer.

See [context-integrity-fixtures.md](context-integrity-fixtures.md) for the frozen fixture pair's full provenance, tracked/excluded-artifact inventory, and hash-verification model, and [context-integrity-report-schema.md](context-integrity-report-schema.md) for the `ContextIntegrityReportV1` JSON/text/HTML report shape.

## Local-repository subject architecture (v0.7.2)

`context-window-scaling` can run over an explicitly selected local Git repository. This is a third subject mode of the existing plugin, not a new plugin or a generic external-repository framework. The subsystem is split by responsibility:

- `src/evaluation/localRepositorySubject/` loads and validates a subject. `config.ts` parses `LocalRepositorySubjectConfigV1`; `gitRepository.ts` resolves the physical worktree root and Git identity (full commit, branch or null, dirty state) and classifies ignore status through Git; `inventory.ts` walks the declared source roots into counts and the validated eligible-file list; `loadLocalRepositorySubject.ts` composes them; `manifest.ts` builds and serializes the privacy-safe `local-repository-subject-manifest.json`; `evaluationCase.ts` and `expectedFiles.ts` adapt cases to ordinary `EvaluationCase` values.
- Logical and physical identity are separate. Persisted evidence uses the logical target root `local-repository:<subjectId>`; the physical repository path exists only at run time.
- The eligible-file list is the safety boundary. Regular files at most 1 MiB (default), not Git-ignored, not symbolic links, and inside a declared source root are eligible; `.git` is never traversed. The eligible-file list is the allowlist for the raw treatment: raw context construction reads only eligible files. The subject's runtime safety exclusions contain only the Git-ignored and oversized files. For the guided treatment, `localSubjectExclusions.ts` turns those two lists into exact, safe `--exclude` paths for the my-dev-kit index (a fully excluded directory becomes one entry, and the call fails rather than truncating if the list would exceed its limits). Other unsafe material, such as symbolic links and other non-eligible entries, is controlled by subject validation and the inventory rather than by index exclusions. Guided execution also fails closed: if retrieval returns any file outside the eligible-file list, the case fails.
- `src/experiments/plugins/contextWindowScaling/localSubjectExecution.ts` owns the lifecycle: capture a target snapshot, create private scratch under the output root, run both treatments, remove the scratch, capture a second snapshot, and compare. Scratch is always removed. `src/evaluation/targetImmutability/` provides the snapshot and comparison; in this mode a file above the size bound is fingerprinted by size and modification time without reading its content, and Git-ignored paths are recorded by name only. That fingerprint is weaker than a content hash: a same-size, same-timestamp rewrite of a large file would not be detected. A detected change fails the run and is not reverted.
- Output containment is checked before anything is created: an output root equal to or inside the target is rejected, and the exact physical target identity is re-verified before execution.
- `localSubjectPrivacy.ts` is the privacy projection boundary. Before any report or artifact is serialized it replaces file identity lists with numbered placeholders of the same length, scrubs known private roots and file paths from free text, projects the target to its logical identity, full commit, and branch, and reduces output paths to bare file names. Reports mark the projection with `privacyProjection: "external-local-redacted"` and treatments with `fileIdentityRedaction: "redacted"`.
- A failed local run persists nothing. The command prints a bounded error (issue codes, case and treatment identifiers, and mutation kinds only) and returns a nonzero exit code.
- The plugin keeps its scientific semantics unchanged: treatments, budgets, token estimator, correctness, and success are shared with the bundled and synthetic modes. The execution artifact reader and report builders consume the projected artifact without schema changes beyond the additive privacy fields.
- Installed-package boundary: the compiled local-subject runtime ships in `dist/`, and the packed-package gate exercises the installed CLI against a disposable local repository using the real published my-dev-kit.

## Retrieval precision/recall architecture (v0.8.0)

Status: released (v0.8.0).

`retrieval-precision-recall` measures whether the existing my-dev-kit retrieval lifecycle returns the required files, symbols, and facts without returning irrelevant files. It is a plugin on the existing experiment runtime, not a second runner, and it invokes no agent.

### Ownership

- Retrieval observation: `src/evaluation/retrievalQuality/`. `buildRetrievalEvidence` normalizes recorded search, lookup, slice, and source command output into `retrieval-evidence-v1` (retrieved files and symbols, per-command provenance, and `available`, `partial`, or `unavailable` status). Parsing fails closed, paths must be safe repository-relative paths, and source bodies are never scraped. `corpusCompleteness.ts` and `factContextTargets.ts` validate ground truth and interpret the explicit `factIds`-to-context mappings.
- Retrieval execution: `src/evaluation/runMyDevKitRetrieval.ts` (`runMyDevKitRetrievalFromIndex`) runs the existing search, lookup, slice, and source commands against a prepared index. The lifecycle expands only the top search candidate.
- Scientific metric calculation: `calculateRetrievalQualityMetrics` in `src/evaluation/retrievalQuality/metrics.ts` is a pure comparison of retrieval evidence with the answer key. It performs no I/O and no ranking.
- Experiment owner: `src/experiments/plugins/retrievalPrecisionRecall/` (metadata, config, `execution.ts`, `localSubjectExecution.ts`, `localSubjectPrivacy.ts`, `executionArtifact.ts`). One variant, `my-dev-kit-retrieval`.
- Aggregation owner: `aggregateRetrievalPrecisionRecall` computes macro means over available per-case values only and counts unavailable and not-applicable cases separately.
- Reporting: the existing plugin-aware report architecture in `src/report/experiments/` with a typed retrieval precision/recall section (`buildRetrievalPrecisionRecallReport`, with HTML and text renderers). It renders only persisted evidence.
- External subject owner: `src/evaluation/localRepositorySubject/` and the existing local-subject scratch, exclusion, privacy, and immutability helpers (`assertWorkRootOutsideTarget`, `deriveGuidedIndexExclusions`, `captureTargetSnapshot`, `compareTargetSnapshots`). No second subject loader or config schema exists.
- Command boundary: `runExperimentRunCommand` parses and routes, enforces the plugin's flag set and ground-truth completeness, and delegates execution to the plugin.

### Bundled flow

```text
bundled cases (frozen 12-case warm-index corpus)
  -> group by benchmark project
  -> one index per project
  -> one retrieval per case
  -> retrieval-evidence-v1
  -> deterministic metric engine
  -> aggregate
  -> execution artifact
  -> generic and specialized reports
```

### External-local flow

```text
explicit target + LocalRepositorySubjectConfigV1
  -> load subject and validate ground truth
  -> output root checked to be outside the target
  -> before snapshot
  -> private scratch outside the target
  -> one index per case from its exact sourceRoots (Git-ignored and oversized files excluded)
  -> retrieval
  -> eligible-universe gate
  -> metrics
  -> after snapshot and comparison
  -> scratch cleanup
  -> privacy projection
  -> artifact + manifest + reports
```

This is the existing local-subject lifecycle applied to retrieval quality, not another experiment runtime. Retrieval that exposes any file outside the eligible file universe fails the case, and a detected target change fails the run.

### Privacy boundary

Runtime-only evidence in external mode: the physical target root, eligible file names, source text, raw command stdout and stderr, scratch and index paths, and the real file, symbol, and fact identities. Durable evidence: the logical subject identity, the Git metadata the manifest allows, counts, numeric metrics, numbered placeholders (`<redacted file N>`, `<redacted symbol N>`, `<redacted fact N>`, a fixed redacted case title, and warning placeholders), and a fixed identity-redaction marker. Counts and exact numeric evidence are preserved. The process still observes real identities in memory and in private scratch while it runs; the guarantee covers durable scientific output, not console output (a successful run can print the physical output directory).

Failure is atomic: a safety or execution failure writes no normal artifact, report, or manifest family, and private scratch is removed.

### Packed-package boundary

The compiled runtime ships in `dist/`. The exact-tarball gate proves installed plugin discovery and description, bundled execution, external-local execution, privacy, failure paths, and package and target immutability.

### Non-goals

Outside v0.8.0: ranked retrieval metrics (such as MRR or NDCG), retrieval-strategy comparison, context packs, real-agent evaluation, winner selection, and automatic strategy selection. Retrieval-strategy comparison was later added by the separate v0.8.1 plugin described below; the other items remain later roadmap work.

## Retrieval query strategy comparison architecture (v0.8.1)

Status: released (v0.8.1).

`retrieval-query-strategy-comparison` compares seven fixed retrieval strategies for each case using deterministic my-dev-kit workflows. It is a plugin on the existing experiment runtime, not a second runner, and it invokes no agent. It reuses the v0.8.0 retrieval-quality evidence semantics and the existing `LocalRepositorySubject` architecture instead of duplicating either.

### Ownership

The plugin lives in `src/experiments/plugins/retrievalQueryStrategyComparison/`:

- `metadata.ts` owns the plugin identity and the seven variants in canonical order.
- `config.ts` owns the closed plugin configuration (`outDir`, `kitCommand`, `caseIds`, `benchmarkProjects`); there is no strategy field.
- `execution.ts` owns the matched seven-treatment execution, including `executeRetrievalQueryStrategyComparison` (bundled grouping and base-index preparation) and `executeRetrievalQueryStrategyCaseFromPreparedIndex`, the single owner of the per-case seven-treatment loop that both bundled and external-local modes delegate to.
- `executionArtifact.ts` owns the execution-only artifact.
- `analysis.ts` owns the scientific calculation: per-treatment quality, balanced F1, matched-complete-case scope aggregation, Pareto dominance, and the unique-best rule.
- `analysisTypes.ts` owns the analysis contracts: scopes, treatment and case analyses, objective vectors, and scope interpretation.
- `analysisArtifact.ts` owns the scientific-analysis artifact and the single shared methodology constant used by both the artifact and the report.
- `metrics.ts` owns only the projection of already-calculated values onto generic `ExperimentMetric` objects; it contains no formulas.
- `localSubjectExecution.ts` owns the external-local safety lifecycle.
- `localSubjectPrivacy.ts` owns the durable identity and privacy projection and its leak assertion.
- `plugin.ts` owns orchestration: execution, then analysis, then persistence, then mapping onto `ExperimentRun`.

Supporting owners outside the plugin directory: `src/evaluation/retrievalQueryStrategies.ts` (the strategy identifiers and their canonical order), `src/evaluation/retrievalQueryStrategyEvidence.ts` (the strategy-neutral `RetrievalQueryStrategyEvidenceV1`), `src/evaluation/runMyDevKitRetrieval.ts` (`runMyDevKitRetrievalStrategyFromIndex` for the five core strategies), `src/evaluation/runSemanticRetrievalStrategy.ts` (`runSemanticRetrievalStrategyFromIndex` for the two semantic strategies), `src/evaluation/retrievalQuality/metrics.ts` (the single metric owner), and `src/report/experiments/` (the typed report section).

### Retrieval execution flow

```text
EvaluationCase
  -> prepared base index
  -> five core search / lookup / slice / source strategy treatments (keyword-search, symbol-lookup, graph-neighborhood, source-slice, combined-graph-guided)
  -> two isolated semantic strategy copies of the base index (data-model-graph, model-view-lineage)
  -> RetrievalQueryStrategyEvidenceV1
  -> execution artifact
```

The core strategies run through `runMyDevKitRetrievalStrategyFromIndex`; the semantic strategies run through `runSemanticRetrievalStrategyFromIndex` and use `data-model` commands. The seven strategies do not all use the same command family. In bundled mode the plugin builds one base index per benchmark project; in external-local mode it builds one private base index per configured case, because each case owns its exact `sourceRoots`. The semantic strategies receive a fresh recursive copy of the case's base index because the upstream `data-model` command writes derived artifacts into the index directory; a cleanup failure of such a copy is recorded as a path-free warning when a measurement exists and as a fixed error when none does.

### Scientific analysis flow

```text
RetrievalQueryStrategyEvidenceV1
  -> generic RetrievalQualityIdentityEvidence
  -> calculateRetrievalQualityMetricsFromIdentityEvidence
  -> balanced file / symbol F1
  -> per-case treatment analysis
  -> matched complete-case scope aggregation
  -> Pareto front
  -> analysis artifact
  -> report projection
```

`calculateRetrievalQualityMetrics` (v0.8.0) is now a thin adapter over `calculateRetrievalQualityMetricsFromIdentityEvidence`, so both evidence contracts are scored by one metric owner and command provenance never changes a formula. The report does not recalculate science: `buildRetrievalQueryStrategyComparisonReport` copies the precomputed analysis and reads persisted execution status and evidence availability only.

### Execution and analysis separation

`retrieval-query-strategy-comparison-execution.json` holds bounded treatment execution evidence (statuses, strategy-neutral identities, steps, errors, and token estimates) and no scientific ranking. `retrieval-query-strategy-comparison-analysis.json` holds the calculated per-treatment metrics, objective vectors, matched scopes, Pareto fronts, and `bestStrategyId` where unique. Neither artifact contains raw source, context text, stdout, or stderr.

### External-local flow

```text
validate subject / work root
  -> exact exclusions
  -> validate ground truth
  -> before snapshot
  -> private scratch
  -> one base index per configured case
  -> seven treatments
  -> eligible-universe check
  -> after snapshot
  -> immutability comparison
  -> scratch cleanup
  -> scientific analysis using real identities
  -> privacy projection
  -> privacy assertion
  -> durable execution artifact
  -> durable analysis artifact
  -> manifest
  -> reports
```

This is the existing local-subject lifecycle applied to the seven-strategy comparison. No durable output is written before every safety and privacy gate has succeeded; a target mutation is never reverted, and a run-level scratch cleanup failure is a safety failure.

### Privacy boundary

Durable external-local output withholds the physical repository root, physical output and scratch paths, file identities, symbol identities, fact IDs, semantic node IDs, warning text, case titles, raw source, and raw stdout and stderr. It preserves strategy IDs, logical case and subject IDs, numeric metrics, task locality, scope counts, objective vectors, Pareto fronts, `bestStrategyId`, and the Git identity that the existing manifest allows. Because the analysis runs on real identities before projection, privacy placeholders are never used to calculate any metric.

### Packed-package boundary

The compiled runtime ships in `dist/`. The exact-tarball gate proves installed plugin discovery and description (seven variants, closed config), a bundled run with one index, seven ordered treatments, and semantic `data-model` commands, the execution and analysis artifacts and typed reports, the external-local rejection and failure paths, external-local execution with privacy redaction and target immutability, and compatibility with the real published `@dailephd/my-dev-kit@1.12.5` on an external Git repository. The deterministic fake my-dev-kit used for the bundled run and the failure injection is test infrastructure and is never packaged.

### Non-goals

v0.8.1 did not add context packs; the separate v0.8.2 experimental plugin is described below. It did not add coding agents, learned judges, automatic retrieval selection, a scalar or composite score, an ordinal ranking, MRR, NDCG, MAP, plots, or screenshots.

## Context-pack generation architecture (v0.8.2)

Status: released in v0.8.2.

`context-pack-generation` is an experimental Lab plugin on the existing experiment runtime. It is not a replacement production context API. The Lab owns experimental context-pack composition policy, the controlled `raw-full-file` versus `context-pack` experiment, scientific measurement, experimental artifacts, report presentation, and the external-local privacy projection. `my-dev-kit` continues to own production indexing, source retrieval, graph evidence, and production context capabilities. `my-dev-kit-orchestrator` continues to own workflow orchestration.

The plugin composes packs from existing my-dev-kit index, retrieval, and graph evidence, with bounded source slices and task-specific evidence notes. The shared `buildMyDevKitIndex` helper has an additive `callGraph` option used here to request call-relationship evidence for the experiment; this remains an index-build input, not a new upstream ownership boundary.

Bundled execution loads the frozen corpus, builds a call-graph-enabled index per benchmark project, runs both fixed treatments for every selected case, calculates analysis, then persists artifacts and reports. The paired analysis reuses existing retrieval coverage metrics and estimated-token semantics, adds raw-versus-pack savings and objective deltas, and has no composite winner or ranking. The report preview reads the persisted experimental pack artifact within fixed presentation bounds.

External-local execution uses the existing local repository subject safety boundary. It snapshots the target, stages private scratch, calculates science with real identities, checks the eligible universe and target immutability, projects identities for privacy, asserts the projection, and then persists projected artifacts and redacted report previews. It never persists a durable external-local pack body. A failure in safety or privacy checks prevents normal durable output.

The frozen answer key has no expected call-edge or test identities. Accordingly, call relationships and tests may appear descriptively in a pack; v0.8.2 does not score call-edge coverage or test coverage.

## Agent-success-rate evaluation architecture (v0.9.0)

Status: shipped in v0.9.0.

`agent-success-rate` is an experimental Lab plugin on the existing experiment runtime (`src/experiments/plugins/agentSuccessRate/`). It does not add a parallel runner: `src/experiments/runner.ts` resolves it like any other plugin, and its typed report section is projected by `src/report/experiments/buildAgentSuccessRateReport.ts` and `agentSuccessRateReportModel.ts` into the shared JSON, HTML, and text reports.

### Ownership

| Responsibility | Owner |
|---|---|
| Task contract (`AgentSuccessTaskV1`): instruction, trusted task and regression checks, behavior facts, edit scopes, protected files, deterministic reference patch | `src/evaluation/agentSuccess/taskTypes.ts`, `validateAgentSuccessTask.ts`, `taskPaths.ts` |
| Corpus reading and validation; resource resolution from the package root, not the working directory | `readAgentSuccessCorpus.ts`, `validateAgentSuccessCorpus.ts`, `benchmarks/contracts/agent-success-rate-tasks.json`, `agent-success-rate-project-profiles.json` |
| Disposable benchmark copies with an ephemeral Git baseline, ownership-checked creation and removal | `src/evaluation/benchmarkSandbox/` |
| Patch extraction, unified-diff parsing, patch path policy, `git apply --check` then apply | `extractPatchCandidate.ts`, `parseUnifiedDiff.ts`, `validatePatchPolicy.ts`, `applyPatchToSandbox.ts` |
| Changed-file capture (added/modified/deleted files, line counts) | `src/evaluation/changeSet/` |
| Trusted check execution and baseline validity | `runVerificationCheck.ts`, `assessBaseline.ts` |
| Source-only task projection and treatment contexts (`raw-full-file`, `context-pack`) | `agentTaskProjection.ts`, `contextGeneration.ts`, `realAgentPrompt.ts` |
| Provider invocation, attempt evidence, repair lifecycle | `realAgentExecution.ts`, `repairExecution.ts`, `repairPolicy.ts`, `repairFeedback.ts`, `attemptEvidence.ts` |
| Execution artifact and scientific analysis (separate modules and artifacts) | `execution.ts`, `executionArtifact.ts`, `analysis.ts`, `repairAnalysis.ts`, `metrics.ts`, `analysisArtifact.ts` |
| Process execution with bounded output, timeout, and process-tree termination | `src/core/runMeasuredCommand.ts`, `src/core/processTree.ts` |

### Data flow

1. The plugin validates its configuration (deterministic-fixture by default; real-agent only with an explicit provider and authorization) and reads the bundled corpus from the package root.
2. For each selected task and each treatment, a fresh disposable copy is created and a throwaway Git baseline is recorded. The baseline is verified first; a task whose baseline is not evaluable is excluded from rates.
3. Deterministic mode feeds the task's reference patch into the same patch pipeline a real patch uses. Real-agent mode builds a source-only prompt, invokes the provider with the prompt on standard input in an empty neutral working directory, and extracts the proposed diff.
4. The patch policy and Git check run before the diff is applied. The changed files are captured, trusted checks run on the changed state, and protected-file integrity is verified. Task success is derived only from these checks.
5. On an evaluable implementation failure with repair enabled, a new clean disposable copy is created and a bounded repair prompt (fixed-category feedback plus the untrusted previous diff) is sent. At most three attempts run per treatment; the final edit-quality metrics use only the final attempt, while durations and tokens are accumulated across attempts.
6. Execution evidence is persisted (`agent-success-rate-execution.json`), analysed by a separate pure module (`agent-success-rate-analysis.json`), and projected into the reports. Disposable copies and provider working directories are removed after ownership checks.

### Boundaries

- **The provider proposes; the Lab applies.** Providers never edit the benchmark project. A rejected patch (an implementation failure) is distinct from an infrastructure failure, and a provider failure is distinct from an implementation failure; only evaluable implementation failures are repair-eligible.
- **Trusted checks stay evaluator-side.** Tests, check commands, behavior facts, edit scopes, and reference patches are removed from the provider-facing projection and are checked structurally by tests; repair feedback uses a fixed vocabulary.
- **Canonical benchmark projects are immutable.** All execution happens in disposable copies beneath the output directory; the installed package is never written to.
- **Cleanup requires ownership.** The Lab removes only sandbox and attempt directories it created, and reports a removal failure instead of hiding it; a failed removal prevents a clean success.
- **The neutral working directory is not an operating-system sandbox.** It keeps the provider out of the benchmark and repository directories, but a provider process can still use the host as its own account permits. Provider invocation uses fixed restricted argument lists, but the provider inherits the host environment and the Lab does not claim to prevent every malicious provider action.
- **Deterministic fixtures do not measure agent performance.** They validate the pipeline and the corpus.
- **Unavailable evidence is never zero.** Metrics carry an explicit availability (`available`, `unavailable`, `not-applicable`) and a reason.

### Shared process-runner change

`src/core/runMeasuredCommand.ts` now attaches error handlers to the child's `stdout` and `stderr` streams. When the operating system refuses to start a process (for example because of a very long working-directory path on Windows), it can also report the never-connected pipes as errors; previously that surfaced as an unhandled `ENOTCONN` error that ended the whole process. The first cause is now recorded once on the command result, an `ENOENT` on an existing working directory carries the directory length in its message, and the existing timeout, output-limit, and process-tree behavior is unchanged. Long Windows paths are not made to work: the affected treatment ends as a controlled infrastructure failure (never a success).

### Installed-package boundary

The bundled corpus, project profiles, and canonical projects ship in the package and are resolved from the package root. The packed-package verifier (`scripts/verify-packed-package.mjs` with `scripts/verifyPackedPackageAgentSuccess.mjs`) packs once, installs the exact tarball in a clean consumer, runs the installed CLI against the corpus, simulates Codex/Claude providers with fake executables (no paid provider is ever launched), exercises repair campaigns, and checks immutability and package hygiene.

### Non-goals

v0.9.1 adds campaign scheduling, resume, verified completed-unit reuse, provider-limit pause handling, and normalized provider telemetry. The v0.9.3 release adds strict prompt modes and persisted prompt identity, a report-section registry, metric evidence projection, generalized gallery readers, and prompt comparison; see the v0.9.3 architecture section below. Real-provider effectiveness remains NOT_VERIFIED; the plugin does not add a weighted score, an automatic winner, or statistical-significance testing.

## Target model

Experiment and security commands distinguish the tool root from the target root. Omitting `--target` selects self mode. Supplying `--target <path>` selects an external local project only for commands and plugins that support it. `incremental-change-staleness` rejects an explicit `--target`. `context-window-scaling` rejects an explicit `--target` in bundled and synthetic mode (generated scaling repositories are run-owned inputs within self mode) and accepts one only together with `--local-subject-config`, which selects the external local-repository subject lifecycle described in the local-repository subject section (v0.7.2). Experiment outputs remain in lab-controlled output directories by default; security reports use `reports/security` beneath the installed workspace or contributor tool root unless an explicit output directory is provided.

`src/core/localProjectTarget.ts` supplies shared local-project metadata. Experiment target resolution lives in `src/experiments/target.ts`; security target resolution lives in `src/securityValidation/validate/resolveTarget.ts`.

## Installed-package architecture (v0.4.6)

This section documents the current installed-package architecture, shipped in v0.4.6.

### Path model

`src/runtime/labExecutionContext.ts` defines `LabExecutionContext`, a read-only structure with four distinct roots. Callers never collapse these into one path:

- **packageRoot** — the installed or checked-out my-dev-kit-lab package root. Discovered by `src/runtime/packageRoot.ts` by walking up from the executing module's own location (never from `process.cwd()`) until it finds the `package.json` whose `name` is `@dailephd/my-dev-kit-lab`. Treated as read-only by every command's default behavior.
- **invocationCwd** — the directory the user launched the command from (`process.cwd()` unless overridden for testing). User-owned relative paths such as `--out`, `--target`, and an explicit relative `--workspace` resolve from the invocation directory according to their command contracts. Experiment resource paths are the deliberate exception: explicit relative `--cases` and `--project-profiles` resolve against the tool/package root so bundled resources such as `benchmarks/contracts/warm-index-benchmark-cases.json` remain addressable from an installed package.
- **workspaceRoot** — the writable location my-dev-kit-lab owns. Defaults to `<home>/.my-dev-kit-lab`; an explicit `--workspace` overrides it (absolute used as-is, relative resolved against invocationCwd). The installed `audit`, `security validate`, `experiment run`, and `tutorial run` commands root implicit/default writable output beneath workspaceRoot. The contributor `npm run audit`, `npm run security:validate`, and `npm run experiment:run` scripts keep their existing tool-root-relative defaults; tutorial runs use the tutorial owner's workspace default. Explicit output paths retain their command-specific resolution rules.
- **resourceRoot** — the root bundled runtime resources are resolved from. Equal to packageRoot in the current package layout, kept as a distinct field because it has a different responsibility. `src/runtime/packageResource.ts` resolves a package-relative resource path against resourceRoot with path-semantics containment (not string-prefix matching), rejecting empty, absolute, or traversal-escaping inputs.

A fifth root, **targetRoot** (the inspected external project, or packageRoot itself in self mode), is unrelated to and never conflated with workspaceRoot — target directories remain non-destructive/read-only by default regardless of workspace configuration.

### Router → command owners → subsystem owners

The installed bin (`dist/scripts/cli.js`, source `scripts/cli.ts`) is a thin process adapter: it reads `process.argv`, calls `src/cli/runLabCli.ts`'s `runLabCli()`, and sets `process.exitCode` from the returned number. It owns no routing or product logic itself.

`runLabCli()` owns: global `--workspace` parsing (must precede the command), top-level `--help`/`--version`, command-family routing, bounded family/command-level help rendering, and explicit legacy-final-demo flag detection (an allowlist of the exact flags `demo final` accepts — never a catch-all "unknown input must be final-demo" rule). It does not own experiment execution, security/audit logic, or report/plot/gallery generation; each route delegates to an existing `src/commands/` owner.

`src/commands/` owners (e.g. `runAuditCommand.ts`, `runSecurityValidationCommand.ts`, `runExperimentListCommand.ts`/`runExperimentDescribeCommand.ts`/`runExperimentRunCommand.ts`, `runControlledExperimentCommand.ts`, `renderExperimentReportCommand.ts`, `generateExperimentPlotsCommand.ts`, `buildGalleryCommand.ts`, `runFinalDemoCommand.ts`) own CLI-level argument parsing, target/output-path resolution, and exit-code mapping for one capability each, then call the existing subsystem owner (`src/audits/`, `src/securityValidation/`, `src/experiments/`, `src/report/`, `src/plots/`, `src/gallery/`) for the actual work. Subsystem behavior (detector logic, security checks, experiment scoring, report schemas) is unchanged by this layer.

The contributor `scripts/*.ts` npm-script entrypoints are thin adapters over the same `src/commands/` owners — there is one implementation per capability, not a separate one for `npm run` versus the installed CLI. A command owner that needs execution-context information accepts it through an optional parameter (e.g. `{ context, defaultOutRoot }`) rather than requiring every existing caller to construct one immediately.

### Packed-package acceptance boundary

`scripts/verify-packed-package.mjs` (`npm run verify:packed-package`) is a permanent, Node-only, cross-platform gate that builds, packs, installs the exact tarball into a clean temporary consumer, invokes the consumer-local binary, and checks package and target immutability. It proves all seven plugins are registered, exercises installed context-pack discovery, description, bundled and external-local runs, report preview, privacy, unsupported-flag rejection, and immutability, and checks real published my-dev-kit 1.12.5 compatibility. It also retains the established installed-package checks for prior experiment, audit, security, workspace, plot, and tutorial routes. The gate does not require `tsx`, TypeScript, Vitest, or Playwright in the consumer for the routes it exercises.

## Automated security-validation architecture

The current security framework is automated CLI/package validation. It combines dependency and package inspection, adversarial CLI tests, static-tool integrations, bounded fuzz smoke, attack-scenario execution, and report/verdict generation. It is target-aware and preserves `npm run security:validate` self mode.

```mermaid
flowchart LR
  Command[security:validate] --> Resolve[Resolve self or external target]
  Resolve --> Deps[Dependency checks]
  Resolve --> Package[Package checks]
  Resolve --> Static[CodeQL / Semgrep]
  Resolve --> CLI[Security test suite]
  Resolve --> Fuzz[Bounded fuzz smoke]
  Resolve --> Scenarios[Attack scenarios + profiles]
  Deps --> Verdict[Normalize findings and verdict]
  Package --> Verdict
  Static --> Verdict
  CLI --> Verdict
  Fuzz --> Verdict
  Scenarios --> Verdict
  Verdict --> Reports[Text + JSON reports]
```

For an external target, dependency, package, and supported static checks use the target project. If the target declares `test:security`, validation runs that script in the target root. The framework records command cwd, exit status, and bounded output summaries. Tool-specific self-tests remain clearly labeled.

`src/securityValidation/attackScenarios` is now part of the implemented validation layer. It contains the `AttackScenario` contract, `AttackResult` bridge model, reusable profiles, payload/evidence helpers, the integrated attack runner, and concrete scenarios for boundary, subprocess, secrets, and network checks.

`src/securityValidation/attackScenarios/reportSchemaGuard.ts` protects JSON report structure against payload-created top-level injection by comparing a clean baseline render with a payload-bearing render. This is schema/report hardening for the current report format, not a general renderer-safety proof.

`src/securityValidation/types.ts` defines `VerdictImpact`, which flows from `AttackScenario` to `AttackResult` to `SecurityCheckResult`. `src/securityValidation/validate/verdict.ts` reads that metadata directly when summarizing blocker categories, so the verdict layer no longer owns a hand-maintained scenario-impact map.

Profile behavior remains intentionally narrow in the current implementation: profiles drive default check selection and scenario applicability filtering, but they do not yet introduce deeper per-profile scenario branching beyond that selection metadata.

Optional local tools can be reported as skipped; absence alone does not make the framework crash. This automation is not equivalent to a manual pentest.

### External-target package-content correction (v0.9.2, final release-document state; registry publication is established separately)

`runPackageChecks.ts` keeps the strict `REQUIRED_PACKAGE_CONTENTS` inventory for Lab self-validation. External npm targets derive required package files from validated declared entrypoints (`bin`, `main`, and supported exact `exports` mappings), so unrelated Lab-only paths are not required. Missing declared external entrypoints, invalid or incomplete package metadata, failed or unparseable `npm pack` evidence, and forbidden contents remain blockers. The correction eliminates the nine inherited Lab-only Orchestrator false positives while keeping forbidden-file checks active. It uses the existing package-check runner, target resolver, report IDs, and verdict owner; security verdict policy is unchanged. See [ROADMAP.md](ROADMAP.md#v092--external-target-package-content-validator-correction) for the approved scope.

## Audit framework architecture

`src/audits/` is the implemented generic project-audit framework. `code-rot` (since `v0.3.0`) and `security` (since `v0.3.2`) are the currently implemented audit types. `quality`, `project`, and `all` audit types remain planned — supplying them to `--types` fails cleanly with exit code 2 and a clear message rather than running.

The audit framework and automated security validation (`src/securityValidation`) remain distinct systems. `src/audits/security` is an adapter, not another scanner family. It calls `runSecurityValidation()` directly, maps resulting `SecurityFinding` records into audit issues, and preserves the existing `reports/security/*.txt` and `.json` outputs.

The audit framework never invokes `security:validate` as a subprocess, and `security:validate` never calls the audit framework. The adapter only reuses exported security-validation functions.

```mermaid
flowchart LR
  Command[npm run audit] --> Config[Parse args / normalize config]
  Config --> Target[Resolve self or external target]
  Target --> Inventory[Project inventory scanner]
  Inventory --> Facts[Kit source evidence: selected-detector acquisition and Lab fact adaptation]
  Target --> SoT[Source-of-truth collector]
  Target --> PyMeta[Python project metadata collector]
  Target --> JvmMeta[JVM project metadata collector]
  Inventory --> Registry[Detector registry: 10 code-rot detectors]
  Facts --> Registry
  SoT --> Registry
  JvmMeta --> Registry
  Registry --> Runner[auditRunner]
  Runner -- "--types includes security" --> SecAdapter[audits/security adapter]
  SecAdapter --> SecValidation[securityValidation.runSecurityValidation]
  SecValidation --> SecReports[reports/security/*.txt / *.json]
  PyMeta --> Model[Audit report model]
  Runner --> Model
  SecAdapter --> Model
  Model --> Reports[Text + JSON audit reports incl. pythonProjectMetadata + securitySummary]
  Reports -. links to .-> SecReports
```

`src/audits/core/` supplies:
- `auditConfig.ts` — `--target`, `--types`, `--include`, `--format`, `--fail-on`, `--out` flag parsing and normalization
- `auditTarget.ts` — target resolution (self or external local project), non-destructive with respect to the target
- `projectInventory.ts` — project inventory scanner (files by category/extension, normalized language, file role, excluded directories)
- `sourceOfTruth.ts` — source-of-truth collector (package metadata, scripts, docs, CI, build tooling, tests, security, experiment truth)
- `sourceFacts.ts` — Lab source-facts consumer model for source/test files
- `kitSourceProvider.ts` / `kitSourceEvidence.ts` / `kitSourceAdapter.ts` — managed Kit acquisition and authenticated readers, evidence validation, and adaptation into the Lab consumer model; the native collector and language-analyzer modules were retired by LAB-KIT-01 Gate 5
- `pythonProjectMetadata.ts` — presence/simple-text-extraction collector for Python project/config files (`pyproject.toml`, `requirements.txt`, `setup.py`, `setup.cfg`, `tox.ini`, `pytest.ini`); never executes Python tooling
- `jvmProjectMetadata.ts` — static Gradle/Maven/wrapper/source-set presence detection and best-effort project-name extraction; never executes Gradle, Maven, compilers, or target tests
- `auditRegistry.ts` — `DEFAULT_AUDIT_REGISTRY`, detector contract, and `selectDetectors()` filtering by type/include area
- `auditRunner.ts` — executes selected detectors against the collected inventory/source-of-truth
- `auditExitCode.ts` — exit-code policy: `0` no issue met the `--fail-on` threshold, `1` at least one issue met or exceeded it, `2` invalid config/target or a runtime failure (never returned by the pure exit-code calculator itself; the CLI script's own try/catch blocks return it directly)

`src/audits/codeRot/detectors/` implements the 10 registered code-rot detector families, in registry order:
1. `stale-command-reference` — stale command/workflow references in docs
2. `docs-code-mismatch` — documentation/code mismatch
3. `package-release-rot` — package/release metadata rot
4. `duplicate-implementation-candidate` — duplicate or parallel implementation candidates
5. `dead-code-candidate` — dead-code candidates from deterministic evidence
6. `test-rot` — test rot signals
7. `architecture-drift` — architecture drift between docs and implemented modules
8. `dependency-environment-rot` — dependency/environment rot
9. `cross-platform-rot` — cross-platform rot
10. `security-validation-assumption-rot` — stale documentation *claims* about security-validation (this detector checks claims about security-validation; it does not itself perform security validation)

`src/audits/report/` builds and writes the stable, versioned report:
- `auditReportModel.ts` — pure `AuditResult -> AuditReportModel` transform; `AUDIT_REPORT_SCHEMA_VERSION = "1.0"`; the published `v0.3.2` package state includes 16 top-level fields (`schemaVersion`, `metadata`, `target`, `config`, `summary`, `inventory`, `sourceOfTruth`, `sourceFacts`, `pythonProjectMetadata`, `securitySummary`, `detectors`, `issues`, `skippedDetectors`, `detectorErrors`, `recommendations`, `exit`) — `v0.3.1` had 14 (no `pythonProjectMetadata`/`securitySummary`); `metadata.auditType` (joined string) and `metadata.auditTypes` (string array) are both present
- `renderAuditJsonReport.ts` / `renderAuditTextReport.ts` — JSON and text renderers; the text renderer sanitizes all issue/recommendation text through `sanitizeAuditText.ts` before printing and renders both an evidence message and excerpt when both are present
- `writeAuditReports.ts` — writes the selected `--format` outputs
- Reports are written under `reports/audits/code-rot/` by default (`code-rot-audit.json`, `code-rot-audit.txt`), or under `--out <path>` when supplied

`scripts/audits/runAudit.ts` is the thin source-checkout adapter over `src/commands/runAuditCommand.ts`, also used by the installed CLI. That command owner parses and normalizes arguments, resolves the target, invokes `runAudit()`, builds/writes the report and maps exit status. It does not duplicate standalone security validation.

Fail-on policy: `--fail-on blocker|high|medium|low|none` (default `blocker`; see `docs/COMMANDS.md` for full threshold semantics). External-target audits are non-destructive — target resolution and the runner do not write or delete files inside the target root; generated reports stay under the tool root's `reports/audits/` unless `--out` redirects them.

### Language-analyzer boundary

The historical Lab analyzer substrate supplied TypeScript/JavaScript, Python, Java, and Kotlin facts. In v0.10.0, Kit supplies these source facts and Lab retains detector policy. JVM project metadata remains static presence/text extraction rather than a report-schema field.

This is conservative candidate evidence. It does not provide type checking, full module or classpath resolution, runtime reachability, clone detection, coverage analysis, compiler execution, Gradle/Maven execution, target-test execution, or dependency-freshness proof. See [CHANGELOG.md](../CHANGELOG.md) for the release-by-release history of this substrate.

### Kit source authority (v0.10.0 development)

LAB-KIT-01 Gates 1 through 6 are complete in v0.10.0. Kit owns source discovery, parsing, source facts, authenticated content/occurrences, and import/source proofs. Lab owns the audit registry, selected-detector applicability, policy predicates, finding interpretation, severity, and reporting. The provider, validators, adapter, and per-audit reader reuse the existing runner; there is no second source-fact producer or production native fallback.

`runAudit()` defaults to `sourceProviderMode: "kit"`; `kit` is the only selectable programmatic mode. `legacy-comparison` throws a retirement `RangeError`, and other unsupported values throw explicitly before audit side effects. Historical snapshot serialization may still contain `legacy-comparison` or omit provider identity; those compatibility labels do not enable a current execution mode.

Detector selection and per-file applicability precede Kit acquisition. Only applicable source-dependent selections acquire Kit; non-source-only audits and selections with no applicable source paths do not resolve its package or build an index. Lab still owns filesystem inventory/classification, line/size metadata, package/configuration/documentation reads, and Python/JVM project metadata. Those reads are not replacement source parsers.

The managed provider resolves the installed package through Lab module resolution, verifies package and CLI identity/containment plus extractor revision, indexes outside the target, traverses complete inventory/fact pages, and authenticates artifact, snapshot, source selection, file hashes, capabilities, freshness, and required proofs. It never invokes an automatic install, a PATH Kit executable, a sibling checkout, or registry download. Acquisition failures (including malformed, stale, truncated, or unqualified insufficient evidence) raise `KitSourceEvidenceAcquisitionError`; the command returns 2 even with `--fail-on none`, before writing a success report.

Qualified partial imports from the pinned producer are retained with their diagnostics when unsupported dynamic import/require constructs prevent complete target evidence. Acquisition still verifies identities, selection, hashes, pages and freshness. Import-dependent missing-source and reverse-reference/dead-code predicates report `PARTIAL_COVERAGE UNAVAILABLE` through existing detector errors; independent qualified checks continue. Required incomplete coverage returns exit 2 even with `--fail-on none`, with findings and a report retained. Direct provider calls remain strict unless explicitly delegating partial-import qualification to consumers. No partial capability is promoted to complete. Kit bounded literal values (`value: null`, `valueTruncated: true`, validated `valueSha256`) remain explicitly unknown; the existing detectors use independently authenticated source queries rather than interpreting redacted observation values. In a partial-import run, authenticated inventory records that explicitly declare unsupported raw content with no content hash produce raw-content coverage gaps for affected test/fixture predicates; no unauthenticated content is read and no absence is inferred. Missing required inventory entries still abort. Malformed metadata, truncated pages/streams and failed integrity checks still fail closed.

Partial declaration evidence has one narrow positive route: qualified Java/Kotlin declaration evidence for `docs-code-mismatch` with an explicitly qualified producer profile. It cannot establish declaration absence; unmatched claims requiring unavailable evidence stay unavailable. Without an applicable qualified positive claim, insufficient required evidence remains fatal. Python dynamic exports remain unknown for declaration candidacy, while independent qualified file-level signals remain possible. Kotlin object/companion matching uses qualified owner identity rather than simple-name substitution. These are Lab policy qualifications, not compiler binding or runtime reachability.

The historical v0.10.0 release resolves the exact runtime dependency `@dailephd/my-dev-kit@1.15.0`, with source-audit schema `1.1.0`, extractor `source-audit-v1.5.0`, and CLI SHA-256 `ac66e5a4a06b48f7a7bbbf03734002bd6686cc6aa2343d097ff374f52fcb486f`. Its file evidence and coverage matched Candidate 05 across the 15 retained fixtures; its findings matched all 150 accepted Kit oracle decisions. Required artifact, pagination, capability, freshness, and source proof validation still apply. Installed-consumer qualification is recorded separately from this comparison.

Lab v0.11.0 resolves exact published Kit 1.16.0
from its own dependencies. Source-audit qualification binds the release archive
integrity and the installed CLI digest. Lab requests opt-in schema 1.2.0 with
extractor `source-audit-v1.6.0` and qualified batch and stream transport. Kit's
default schema remains 1.1.0. Older strict 1.2.0 readers can reject the optional
direct modifier proof. Lab requires that proof for predicate-specific
completeness when broader observations are partial. Historical and explicit
local archive qualifications retain their separate identities.

The historical accepted development producer is Candidate 05: package metadata `1.14.0`, source-audit schema `1.1.0`, extractor `source-audit-v1.5.0`, upstream cache schema `1.4.0`, and the exact CLI SHA-256 pinned by `QUALIFIED_KIT_CANDIDATE`. Package version alone does not establish compatibility. Public Kit 1.14.0 is a different build. At that historical acceptance, qualified Kit v1.15.0 publication was still required before Lab published-dependency qualification; Candidate 05 did not automatically qualify a future package.

`runAudit().sourceFacts` retains `provider`, optional `kitEvidence` producer/selection/snapshot/traversal provenance, and per-file evidence. The public audit report remains schema `1.0`: its `sourceFacts` section contains aggregate counts, diagnostics and warnings, not the complete internal provenance envelope. A complete selected inventory never implies complete parsing or global absence. See [COMMANDS.md](COMMANDS.md#npm-run-audit) for command and error behavior.

### Planned v0.10.1 predicate-scoped source-evidence compatibility correction (SW-123)

**Historical correction plan.** This scope followed the released v0.10.0 and inherited SW-119 partial-import implementation. A qualified Kit Kotlin Gradle script record can contain complete explicit imports alongside partial declaration and visibility evidence. The historical combined requirement could hide independent valid facts. The coordinated candidate enables predicate-scoped acquisition and qualifications through the owners below.

Keep the managed provider as the only Kit acquisition owner. The authenticated inventory/snapshot, manifest/artifact SHA-256, selected roots, paged facts, producer/package/extractor revision, freshness and file content are mandatory before any consumer qualification. Wrong identity, missing required inventory, malformed records, altered hashes and truncated page streams remain fatal, not ordinary predicate-unavailable warnings. The direct provider remains strict unless the audit runner explicitly delegates evidence adequacy to a policy consumer.

The audit registry owns **per-file and per-predicate** applicability; a file in `tests/fixtures/` is not automatically executable test code. Configuration role may remove only predicates whose semantic domain demonstrably excludes it; actual raw content, fixture and configuration checks remain applicable. The adapter preserves authenticated capability/fact data even when a general file parse status must remain `file-level-only`; no missing fact array is interpreted as absence. Detectors individually qualify positives and negatives, using complete relevant premises for missing-file, dead-code and declaration-absence claims. Partial declarations allow only specifically qualified positive observations, never global absence; one positive docs claim does not discharge another missing claim. Unresolved imports block cross-file negative reasoning where the selected reference domain could still target another file.

The existing runner preserves independent qualified findings and records required unavailable checks through the public schema-`1.0` `detectorErrors` / `PARTIAL_COVERAGE UNAVAILABLE` representation. Internally the required-coverage outcome, not a formatted message prefix alone, governs readiness: complete under-threshold=0, complete threshold breach=1, mandatory incomplete or acquisition failure=2, including `--fail-on none`. Deterministic coverage reasons identify file/domain, detector, predicate, required capability, actual status, Kit diagnostic and unsupported conclusion. The existing report and command contract remains unchanged.

A corrected Kit v1.15.2 **candidate** is qualified against these consumers before any production dependency/pin migration; the historical qualified Kit 1.15.0 and Candidate 05 identities are retained as history, not overwritten. Production Kit changes require an exact installed package, extractor-revision and CLI-hash qualification, full/incremental/freshness proof and installed-consumer integration. This policy does not create a Lab parser, second index, new audit type, runtime semantic proof, or successful audit verdict without sufficient evidence. See [v0.10.1 roadmap](ROADMAP.md#v0101--partial-source-evidence-and-predicate-coverage-correction).

### Rust source-evidence reuse

Rust `.rs` files use the same managed Kit bridge and normalized Lab evidence model, with Kit extraction method `rust-tree-sitter`. Ordinary declarations, imports and source ranges can be complete; exports remain partial. Identifier-literal, test-observation, fixture-reference and process-observation capabilities are unsupported. Capability status is checked per file, not inferred from the schema. Qualified trait, impl and method identities remain distinct.

Four existing source-policy families have accepted Rust examples: duplicate exported declarations, dead-code fixture-basename references, test-rot lexical strings such as `test.skip(`, and cross-platform raw newline-splitting predicates. These are the existing detector policies, not Rust test-ignore semantics or runtime claims. The other six detector families retain their conditional generic metadata/inventory policies; this does not make all ten Rust semantic analyzers.

Rust source-file absence is unavailable: the existing relative import/require basename heuristic does not cover `mod`/`use` references, so the dead-code detector explicitly excludes Rust from that policy. Rust unused-declaration, Cargo dependency/feature and semantic import-absence policies are not implemented. Macro, cfg, parser recovery, extern-crate or ambiguous selected-root evidence cannot prove absence; insufficient required evidence fails acquisition and returns exit 2 even with `--fail-on none`. Optional unsupported evidence stays explicit.

No Lab Rust parser, tokenizer, import resolver, separate collector, runner or report model is added. No Cargo, rustc, rust-analyzer, build script, macro expansion or Rust test is executed. Published Kit source/parser/resource bounds and diagnostics retain their meaning. Complete inventory/fact pagination and current content hashes remain mandatory. Installed acceptance verifies supported findings, immutable target/package resources and required-evidence exit 2. See [current acceptance evidence](CURRENT_STATE.md#v0100-development-lab-kit-01).

## Shared report and evidence infrastructure

`src/report` remains the shared report layer. `src/report/experiments` extends it for plugin metadata rather than creating a parallel reporting product. The v0.5.0 `warmIndexReuse` report section (`warmIndexReuseReportModel.ts`, `buildWarmIndexReuseReport.ts`, `renderWarmIndexReuseHtml.ts`, and the text renderer) is populated for `warm-index-reuse` runs and `null` for other plugins. Plots, screenshots, visualization demos, and gallery output consume experiment artifacts and remain reusable across future plugins.

## v0.9.6 bounded full-refresh reference adequacy

`src/evaluation/runMyDevKitRetrieval.ts` remains the shared retrieval owner. The incremental-change-staleness execution opts into a bounded multi-source/enrichment path; other callers retain historical top-one retrieval. The original query and returned Kit ranking are preserved. Staleness uses search limit 40 and up to 20 distinct ranked primary source files. Header enrichment visits at most the first eight eligible ranked files and ends no later than line 24. Each source call is capped at 160 lines.

Enrichment requires the active disposable treatment index identity independently supplied by execution, including its index directory, target root and ordered source roots; the canonical task identity is not used as a substitute. Test dependency roots must be query-anchored and eligible. Their safe project-local dependency closure is limited to two edges and eight additional source calls, including dependency headers. Unsafe, ungrounded or external imports do not expand. Source content is accepted only from verified numbered intervals; already covered intervals are reused across selectors, with equivalent requests deduplicated.

Measured source commands retain per-command provenance, duration, cost and coverage/uncertainty evidence in the existing run-owned command path. Successful search or source-file presence alone does not establish complete fact support. Failed, clipped, unresolved or insufficient regions remain unknown/inconclusive, and inadequate full-refresh evidence cannot authorize a no-regression conclusion. Answer-key facts are evaluated after retrieval and do not select candidates or dependencies.

Existing execution and comparison owners retain the four treatment order (`stale-index`, `changed-files-refresh`, `affected-neighborhood-refresh`, `full-refresh`), three comparisons against the full-refresh reference, and V1/V2 artifact/report readers and schemas. The R5/R6 task-local transcript-retention wrapper is validation infrastructure only; it does not add a public Lab CLI feature or raw transcript/source bodies to public artifacts. Normal disposable runtime cleanup removes command logs. No automatic refresh-selection policy, new experiment, metric, or public CLI flag was introduced.

## v0.9.5 implementation boundaries

The v0.9.5 candidate extends existing owners rather than adding a parallel runtime. `src/evaluation/runMyDevKitRetrieval.ts` retains the shared retrieval strategy contract; only the staleness experiment opts into its bounded multi-file evidence path. Its eight-file candidate budget is an implementation limit, not a coverage guarantee. Inadequate reference evidence remains inconclusive, and synthetic fake-agent scoring is labeled separately from observed Kit retrieval.

The benchmark sandbox owns repository-pinned Git execution. The CLI adversarial harness owns disposable traversal enclosures and verifies the tested command's actual output destinations before claiming containment. Tutorial and non-Git fixture isolation remains test infrastructure. Synthetic repository publication owns a Windows-only, finite retry for transient rename `EPERM`; cleanup diagnostics are appended without replacing the primary materialization error. The host source of `EPERM` is not identified, and this candidate has no dedicated POSIX retry run. See [CURRENT_STATE.md](CURRENT_STATE.md) for candidate and readiness status.

The installed-tarball verifier reuses `executionV2.ts#buildReferenceComparisons` from the installed consumer, rather than reconstructing comparison policy. It checks all three comparisons per scenario, including ordered reason codes, while retaining the production artifact validator.

`src/securityValidation/attackScenarios/boundedSourceScan.ts` remains the shared bounded collector for network and secret scans. It inspects path components before traversal/reads, refuses links and ambiguous physical provenance, and retains observed path spelling for exact reviewed-source classification. Generated-name exclusions apply to actual directories: an ordinary source file named `src/build` remains eligible under the configured globs, while a generated `build/` directory remains excluded.

`scenarios/networkAssumptionScenario.ts` recognizes only the two reviewed managed-process/tutorial HTTP sites with full CRLF-to-LF-normalized source identities, the expected single fetch match, and required tutorial caller identities. No other whitespace or content normalization is accepted. Case-aliased paths cannot acquire reviewed trust. Unexpected calls and reportable provenance refusals remain major findings under the existing verdict owner. These bounded static checks narrow filesystem races; they do not prove runtime network isolation. See [security-validation-framework.md](security-validation-framework.md#current-limitations).

## Current browser/tutorial architecture

### v0.4.7 browser/tutorial architecture

The v0.4.7 release adds a generic tutorial runtime without stretching the existing report screenshot owner, duplicating v0.4.6 process/path infrastructure, or embedding product-specific demo logic in my-dev-kit-lab.

Current ownership:

```text
src/
  browser/                   shared Playwright loading, browser availability, Chromium launch, common cleanup
  runtime/
    managedProcess.ts        long-running child process lifecycle, readiness, logs, stop/forced cleanup
  tutorial/
    types.ts                 versioned scenario, target-contract, run/result, step, locator, action, assertion types
    scenarioValidation.ts    deterministic JSON contract validation
    tutorialSession.ts       persistent browser/context/page lifecycle and step timeline
    tutorialActions.ts       bounded action execution
    tutorialAssertions.ts    bounded runtime/artifact assertions
    tutorialCursor.ts        tutorial-only visible synthetic pointer/click feedback
    tutorialOverlay.ts       tutorial-only callout/highlight overlays
    tutorialArtifacts.ts     run directory and artifact finalization
    subtitleWriter.ts        SRT/VTT generation from the recorded narration timeline
    markdownTutorialWriter.ts  Markdown generation from the same scenario source
    runTutorial.ts           generic orchestration over already-validated contracts
  commands/
    ...                      thin installed-CLI owners for tutorial validate/run
```

The exact filenames may be adjusted during implementation planning, but the responsibility boundaries are fixed:

* **Shared browser runtime, not screenshot ownership:** `src/browser` owns Playwright module loading, package/browser availability classification, Chromium launch defaults, and common cleanup. `src/screenshot` continues to own one-shot report screenshots. `src/tutorial` owns persistent tutorial sessions, actions, assertions, overlays, step screenshots, recording, and timing.
* **Managed processes reuse existing process rules:** `src/runtime/managedProcess.ts` reuses `resolveCommand`, `shell:false`, current Windows shim behavior, and existing process-tree cleanup conventions. It adds start-without-waiting, bounded stdout/stderr logs, readiness probes/timeouts, explicit stop, graceful/forced cleanup, and failure/abort cleanup without a second command resolver.
* **Scenario and process trust are separate:** a versioned declarative `TutorialScenarioV1` carries user-visible tutorial steps. A separate trusted target/demo contract carries materialization/start/readiness/application information. Tutorial steps cannot contain arbitrary shell commands or arbitrary JavaScript/page-evaluation callbacks.
* **Bounded action vocabulary:** the first version is expected to support `goto`, `click`, `fill`, `press`, `hover`, `drag`, and `wait-for`.
* **Bounded locators and assertions:** locators should cover accessible role/name, text, CSS, and stable test/demo identifiers. Assertions should cover visibility, text equality/containment, URL/path state, DOM attribute/state, HTTP JSON fields, local JSON artifact fields, and file existence.
* **One scenario is the text/timing source of truth:** narration in the scenario drives visible explanation plus generated SRT, VTT, and Markdown. The runner records actual step boundaries instead of maintaining independent subtitle timings.
* **Runtime evidence, not recording alone:** a required assertion failure makes the tutorial run unsuccessful even if a video file exists. Video is human-reviewable runtime recording, not a substitute for runtime verification.
* **Workspace separation:** source demo template, disposable target working copy, tutorial artifacts, logs, and temporary browser/video data are distinct. Generated tutorial output belongs under the configured lab workspace/output, never under the installed package or product source template.
* **Installed-package behavior:** the implemented commands are `my-dev-kit-lab tutorial validate --scenario <path>` and `my-dev-kit-lab tutorial run --scenario <path> ...`. Validation does not require Chromium. Recording requires the configured browser runtime and fails explicitly with setup guidance when unavailable rather than silently passing without video.
* **Playwright packaging:** Playwright is an exact runtime dependency of the package. Browser-binary presence is checked separately at runtime, with no package-install hook or automatic download. The current optional one-shot screenshot semantics do not define the tutorial command's required-browser behavior.
* **Canonical artifacts:** v0.4.7 produces `tutorial.webm`, named step screenshots, `tutorial.srt`, `tutorial.vtt`, `tutorial.md`, process logs, and a versioned `tutorial-manifest.json`. FFmpeg/MP4 and generated audio narration remain outside v0.4.7.
* **Gallery is downstream:** v0.4.7 produces a canonical tutorial manifest but does not require gallery integration. Later report/gallery generalization may consume that manifest; tutorial execution does not depend on gallery generation.

Cross-repository boundary:

```mermaid
flowchart LR
  Observer[my-frontend-observer<br/>deterministic demo template + product scenarios] --> Contract[trusted demo/target contract]
  Contract --> Lab[my-dev-kit-lab v0.4.9<br/>generic tutorial runtime]
  Lab --> Evidence[WebM + screenshots + SRT/VTT + Markdown + tutorial manifest]
```

`my-frontend-observer` owns its demo source, stable target identifiers, deterministic visual variants, reference images, materialization/reset behavior, readiness/start contract, and Observer-specific scenario files. my-dev-kit-lab must not encode Observer selectors or semantics in production code. The lab carries its own generic deterministic fixture, so normal lab CI and packed-package acceptance never require a sibling Observer checkout.

### Released v0.4.8 pointer-gesture extension

The v0.4.7 action model intentionally distinguishes browser elements but could not name two positions inside the same pointer-receiving element. The first Observer v0.9 integration exposed this as a generic capability gap for SVG/canvas drawing and similar editors. v0.4.8 releases an additive tutorial patch, not a product-specific workaround.

Implemented contract:

```ts
type TutorialFractionPointV1 = { x: number; y: number };

type TutorialPointerClickActionV1 = {
  type: "pointer-click";
  locator: TutorialLocatorV1;
  position: TutorialFractionPointV1;
  coordinateSpace: "fraction";
  timeoutMs?: number;
};

type TutorialPointerDragActionV1 = {
  type: "pointer-drag";
  locator: TutorialLocatorV1;
  from: TutorialFractionPointV1;
  to: TutorialFractionPointV1;
  coordinateSpace: "fraction";
  timeoutMs?: number;
};
```

Architecture rules and component ownership:

* **Browser runtime ownership (`src/browser/types.ts`):** `PlaywrightLikeTutorialPage` exposes minimal structural mouse input methods (`PlaywrightLikeMouse`: `move(x, y, options?)`, `down()`, `up()`). Browser abstraction and Playwright loading remain owned by `src/browser/`.
* **Tutorial runtime ownership (`src/tutorial/`):**
  - `src/tutorial/types.ts` defines `TutorialFractionPointV1`, `TutorialPointerClickActionV1`, and `TutorialPointerDragActionV1`.
  - `src/tutorial/scenarioValidation.ts` enforces closed validation, requiring `coordinateSpace: "fraction"`, bounding coordinates to `[0, 1]`, and rejecting zero-length pointer drags.
  - `src/tutorial/tutorialPointerGeometry.ts` converts validated locator-relative fraction points into absolute page coordinates within the locator bounding box.
  - `src/tutorial/tutorialActions.ts` executes real Playwright mouse input for `pointer-click` (`move`, `down`, `up`) and `pointer-drag` (sequence `mouse.move(start)`, `mouse.down()`, `mouse.move(end, { steps: 8 })`, `mouse.up()`), with `POINTER_DRAG_MOVE_STEPS = 8` and `mouse.up()` error cleanup.
  - `src/tutorial/tutorialSession.ts` and `src/tutorial/tutorialCursor.ts` manage non-authoritative synthetic cursor positioning and click feedback at resolved coordinates.
* **Preservation of existing contracts:**
  - Existing element-to-element `drag` remains unchanged and continues to use Playwright locator `dragTo`.
  - `TutorialScenarioV1`, `TutorialTargetContractV1`, `TutorialRunResultV1`, and `TutorialManifestV1` schemas remain version `1.0.0`.
  - Existing one-shot screenshot ownership, managed processes, target contracts, loopback policy, artifacts, video/subtitle/Markdown writers, and gallery boundaries remain unchanged.
* **Generic acceptance fixture (`examples/tutorial-browser/`):**
  - Lab-owned generic fixture carries an interactive SVG pointer surface, 9-step scenario, and pointermove tracking evidence.
  - Real Chromium integration (`tests/integration/tutorialRealBrowser.spec.ts`) and exact packed-package gate (`scripts/verify-packed-package.mjs`) exercise both actions against clean consumers.
* **Consumer boundary:**
  - Downstream `my-frontend-observer` is a read-only compatibility consumer; Observer-specific selectors, demo templates, and product behaviors remain outside the lab. Lab CI remains sibling-independent.

Explicit non-goals:

* No page-wide coordinates, element-pixel mode, configurable drag steps, touch/pen, alternate mouse buttons, arbitrary event payloads, JavaScript callbacks, or shell actions.
* No Observer-only selectors, fake drag handles, hidden tutorial controls, or alternate product interaction paths.
* No change to FFmpeg/MP4/audio/gallery scope and no warm-index work.

### Released v0.4.9 native-select extension

The v0.4.8 vocabulary could express keyboard input and pointer gestures, but had no way to say "choose the option whose value is X" in a native HTML `<select>`. Downstream consumers had to emulate selection with `ArrowDown` counts followed by `Enter`, which encodes a platform-sensitive navigation path instead of the intent. v0.4.9 added one additive, value-only action to close that gap; the extension remains part of the current architecture.

Ownership:

| Owner | v0.4.9 responsibility |
| --- | --- |
| `src/tutorial/types.ts` | `select-option` discriminator in `TutorialActionV1` and `TUTORIAL_ACTION_TYPES` |
| `src/tutorial/scenarioValidation.ts` | closed field set (`type`, `locator`, `value`, `timeoutMs`), required non-empty value, existing locator and timeout validators |
| `src/browser/types.ts` | narrow structural `selectOption({ value }, { timeout })` method on the minimal locator surface |
| `src/tutorial/tutorialActions.ts` | canonical locator resolution, `selectOption` execution, exact returned-value verification, bounded failure message |
| `src/tutorial/tutorialSession.ts` | pre-action synthetic-cursor routing to the select; no click ripple |
| `examples/tutorial-browser/` | ten-step generic fixture with a native `Operation` select and ordinary `change`-handler evidence |
| `tests/integration/tutorialRealBrowser.spec.ts` | real Chromium proof, including test-owned live DOM inspection |
| `scripts/verify-packed-package.mjs` | exact installed-tarball proof through the `TUTORIAL_SELECT_OPTION` gate |

Preserved boundaries:

* `TutorialScenarioV1`, `TutorialTargetContractV1`, `TutorialRunResultV1`, and `TutorialManifestV1` all remain schema `1.0.0`; the action is additive at every existing boundary.
* All nine existing actions are unchanged. `press` remains real keyboard input and `drag` remains element-to-element.
* No keyboard fallback, no retry, no arbitrary JavaScript, no scenario-reachable `page.evaluate` or event dispatch, and no new result type or tutorial runner.
* No Observer production dependency: the action API is generic and value-only.

The `page.evaluate` in the real-browser integration test is test instrumentation that wraps the page object; no scenario can reach it, so it is not a scenario capability.

The v0.5.1 expanded warm-index benchmark suite and v0.5.2 real-agent warm-index campaigns are released; see their current architecture sections above. Context-window scaling is released in v0.7.0, with optional synthetic input added in v0.7.1 and local-repository subjects added in v0.7.2. The released v0.6.0 freshness and v0.6.1 affected-neighborhood evidence remain available, and the v0.6.2 incremental-change baseline is extended by released v0.6.3. See the corresponding architecture sections above.

The following layers remain planned and must not be treated as current behavior:

- JVM package/environment rot or Gradle/Maven dependency freshness checks
- the `quality`, `project`, and `all` audit types, and any project-wide default audit behavior combining multiple audit types
- cross-type issue deduplication or release-readiness aggregation across audit families beyond the current per-type additive report fields
- a human-led manual pentest workflow after `v1.0.0`
- retrieval-quality plugins (v0.8.x) and agent-success plugins (v0.9.x)
- normalized telemetry, scheduling, prompt hardening, and generalized report/gallery publication
- later gallery consumption of the canonical tutorial manifest

`v0.4.3` stage-specific bounded-context and workflow-instruction evaluation is implemented and published (see "Stage-context evaluation architecture (v0.4.3)" above). `v0.4.5` context-integrity evaluation is implemented and published (see "Context-integrity evaluation architecture (v0.4.5)" above).

Future audit work should reuse `src/audits/core`, `src/audits/security`, target metadata, the normalized issue schema, and shared reports. It must not replace the experiment runtime, duplicate report/gallery systems, or absorb `security:validate` into the audit framework.

## Key contracts

### Executable-evidence foundation (v0.10.0 development)

LAB-EVIDENCE-01 is implemented with completed prospective native acceptance under the adopted route, while the original historical RSP-011 remains unsatisfied as recorded in [CURRENT_STATE.md](CURRENT_STATE.md#v0100-development-lab-evidence-01). `src/evaluation/executableEvidence/` owns plan/subject identity, passive import, authorized capture, pure native adapters, requirement evaluation, exact-artifact certification, and exclusive persistence. `src/commands/runEvidenceCommand.ts` composes these owners through the existing CLI router; `src/report/experiments/executableEvidenceReport.ts` builds bounded derived reports. Existing process execution, benchmark sandbox, target snapshot, native-artifact validation, and report primitives remain authoritative mechanisms.

Lab captures or imports verification evidence, qualifies its identity and applicability, evaluates selected requirements, and certifies exact artifact combinations. Kit retains canonical ECO-00 schema and source-evidence ownership; each native producer retains its own artifact semantics and result authority. Lab qualification and certification do not replace the Orchestrator judge or establish its final-report eligibility. LAB-KIT-01's [Kit-default source authority](#kit-source-authority-v0100-development) remains unchanged; this feature adds no alternate Lab source parser.

#### ECO-00 and Lab-owned contracts

The canonical ECO-00 subject identity, environment identity, native artifact reference, evidence envelope, evidence requirement, and compatibility bundle stay closed at schema version `1.0.0`. Kit owns their definitions. `eco00ContractValidation.ts` pins the registry and original schema hashes and validates the compatible closed shapes; the committed contract tests check the original bytes. No sibling Kit checkout is needed at runtime. Richer Lab policy and qualification data live in separate records rather than extra canonical fields or a forked canonical schema.

Lab's record identities, all schema version `1.0.0`, are:

- `lab-executable-evidence-plan-v1` / `LabVerificationPlanV1`: frozen selected inputs, checks, policy, profile, and requirements.
- `lab-executable-evidence-qualification-v1` / `LabEvidenceQualificationV1`: canonical envelope plus plan, source/environment/runtime binding, original digest, invocation, completeness, provenance, and limitations.
- `lab-executable-evidence-assessment-v1` / `LabEvidenceAssessmentV1`: plan and consumer-support digests, per-requirement statuses, and exact blocking IDs.
- `lab-executable-evidence-certification-v1` / `LabCertificationRecordV1`: canonical bundle plus exact package identities, specification, fixture, environment cell, assessment identity, references, and scoped status.

`LabSubjectBindingV1` records a bounded selected-content manifest, selection/exclusion policy, relevant ignored inputs, selected tracked/untracked bytes, available Git commit/dirty state, Node/platform/architecture environment, and explicit runtime corroboration. Existing root package/lock inputs must be selected; configuration inputs are caller-selected, not exhaustively discovered. Missing, oversized, unreadable, or incompletely selected inputs remain unverifiable. A complete scoped manifest is not proof about unselected files, every environment variable, or a prepared build; source-to-runtime verification requires separate corroboration for the local-app profile.

#### Capture, import, and native result boundaries

Passive import authorizes a physical local root and identity, accepts only safe relative path locators, reads bounded original bytes with handle/path/root consistency checks, verifies SHA-256, and validates the selected native kind/schema/capabilities. URI and opaque locators are unsupported by this initial consumer. Imported data never supplies executable authority. Caller-declared historical origin remains unverified; CLI import deliberately cannot attest the original source or environment.

Capture requires an independent trusted authorization and a selected `node-test-tap-v1` check. It invokes the current Node executable with `--test --test-reporter=tap -- <selected-test-file>` in an exclusively created disposable copy, reusing `runMeasuredCommand`, benchmark sandbox ownership, minimal child environment, target snapshots, timeout/output limits, and cleanup observations. Copyable inputs must be selected and bounded; credential-like inputs are denied. Canonical and disposable mutation evidence, nonzero exit, timeout, output limit, or failed cleanup remain blocking. This is a finite Node-test profile, not arbitrary command execution. Network isolation is not enforced, account-accessible resources remain reachable, and caller cancellation is unsupported.

Pure adapters support exactly `node-test-tap-v1`, `kit-context-capsule-v1`, `kit-retrieval-audit-v1`, `orchestrator-workflow-instruction-packet-v1`, and `orchestrator-run-integrity-v1`, with native reference schema `1.0.0`. Node TAP support is a strict finite TAP-13 subset with corroborated totals; unsupported structures and unknown totals do not imply success. Context/instruction existence is not executable success. The run-integrity projection retains native readiness, expected verdict, judge acceptance, and final-report eligibility. Observer-native adaptation is **not supported**. A Lab tutorial manifest is a separate local-app certification witness, not an Observer adapter.

#### Evaluation, certification, and persistence

Each frozen requirement retains criticality (required `critical`, optional `noncritical`), applicability, accepted kinds/schemas, capabilities, freshness policy, and native-success obligation. Evaluation checks availability, compatibility, plan/source/environment identity, native integrity, provenance, invocation, completeness, and producer outcome. Results remain `satisfied`, `failed`, `unavailable`, `incomplete`, `incompatible`, `stale`, `indeterminate`, or `not-applicable`; applicable critical results other than satisfied retain their blocking IDs. Optional passes cannot hide required failures, and contradictory failed witnesses for the same predicate are not masked by a pass.

Certification supports `cli-verification-v1` and `local-app-verification-v1` with profile version `1.0.0`. It requires an approved exact package combination, verified artifact/content identity, selected disposable execution binding, specification/fixture hashes, all critical requirements, and one actual environment cell. Equal package versions with different bytes are distinct. Local-app certification additionally requires authorized preparation, verified source/runtime/environment binding, and complete native tutorial/browser assertions for an explicit HTTP loopback session. Browser availability alone is insufficient; CLI-only certification consumes no browser witness. Results distinguish `supported`, `tested`, and `certified`; `active` is rejected. Certification never grants execution permission or supersedes native Orchestrator eligibility.

Persistence reserves a new direct child of `<workspace>/lab-output/evidence/`, refuses existing run directories, writes artifacts exclusively, and verifies their hashes before marking its manifest complete. Original bytes and derived qualification/assessment/certification/reports remain distinguished. Partial-write failure leaves an incomplete manifest. Reports use `lab-executable-evidence-v1`, schema `1.0.0`, with a shared 100-detail display budget and omission counts while preserving all blocking requirement IDs. Sanitized report previews do not make retained original native payloads safe for publication.

| Contract | Location |
|---|---|
| Plugin and result types | `src/experiments/types.ts` |
| Plugin registry | `src/experiments/registry.ts` |
| Generic runner | `src/experiments/runner.ts` |
| Current plugins | `src/experiments/plugins/contextStrategyComparison/plugin.ts`, `src/experiments/plugins/warmIndexReuse/plugin.ts`, `src/experiments/plugins/retrievalQueryStrategyComparison/plugin.ts` |
| Plugin report model | `src/report/experiments/experimentReportModel.ts` |
| Controlled experiment types | `src/evaluation/controlledExperimentTypes.ts` |
| Shared local target metadata | `src/core/localProjectTarget.ts` |
| Security result types | `src/securityValidation/types.ts` |
| Security orchestrator | `src/securityValidation/validate/runSecurityValidation.ts` |
| Audit issue / result types | `src/audits/core/auditIssue.ts` / `src/audits/core/auditRunner.ts` |
| Audit detector registry | `src/audits/core/auditRegistry.ts` |
| Audit report model | `src/audits/report/auditReportModel.ts` |
| Source facts model | `src/audits/core/sourceFacts.ts` |
| Kit source acquisition and authenticated readers | `src/audits/core/kitSourceProvider.ts` |
| Kit evidence validation and qualified predicates | `src/audits/core/kitSourceEvidence.ts` |
| Kit-to-Lab fact adaptation | `src/audits/core/kitSourceAdapter.ts` |
| Python project metadata | `src/audits/core/pythonProjectMetadata.ts` |
| JVM project metadata | `src/audits/core/jvmProjectMetadata.ts` |
| Security audit adapter | `src/audits/security/securityAuditAdapter.ts` |
| Security finding → audit issue mapping | `src/audits/security/mapSecurityFindingToAuditIssue.ts` |
| v0.4.3 upstream artifact readers | `src/evaluation/upstreamArtifacts/` |
| v0.4.3 strategy input contracts and IDs | `src/experiments/plugins/contextStrategyComparison/v043StrategyInputContracts.ts` / `v043StrategyIds.ts` |
| v0.4.3 expectation fixture contract | `src/evaluation/stageContextExpectations/types.ts` |
| v0.4.3 evidence-centered metrics | `src/evaluation/stageContextMetrics/` |
| v0.4.3 target immutability | `src/evaluation/targetImmutability/` |
| v0.4.3 repeated-run determinism | `src/evaluation/stageContextDeterminism/` |
| v0.4.3 bounded report model | `src/report/experiments/contextStrategyComparisonV043ReportModel.ts` |
| v0.4.4 supplemental packet/report readers and readiness adapter (released) | `src/evaluation/upstreamArtifacts/` (e.g. `readImplementationContextPacketV1.ts`, `orchestratorContextReadinessResultV1.ts`) |
| v0.4.4 producer-readiness metric calculators (released) | `src/evaluation/stageContextMetrics/` (`calculateOwnerMetrics.ts`, `calculateAllocationMetrics.ts`, `calculateTruncationClassification.ts`, `calculateSupplementalRawAgreement.ts`, `calculateReadinessAgreement.ts`, `calculateCriticalityMetrics.ts`) |
| v0.4.4 producer-readiness bridge evaluator (released) | `src/evaluation/stageContextMetrics/evaluateProducerReadinessBridge.ts` |
| v0.4.5 condition-aware producer / run-integrity readers (released) | `src/evaluation/upstreamArtifacts/` (e.g. `myDevKitContextArtifactsV1.ts`, `orchestratorRunIntegrityV1.ts`, `readOrchestratorRunIntegrityV1.ts`) |
| v0.4.5 allocation/condition-coverage/run-integrity-agreement metric calculators (released) | `src/evaluation/stageContextMetrics/` (`calculateAllocationMetrics.ts`, `calculateTruncationClassification.ts`, `calculateConditionCoverageMetrics.ts`, `calculateProducerConditionAgreement.ts`, `calculateReadinessAgreement.ts`, `calculateSupplementalRawAgreement.ts`, `calculateRunIntegrityAgreement.ts`) |
| v0.4.5 ecosystem regression fixture manifest / hash verification / loader (released) | `src/evaluation/ecosystemFixtures/` |
| v0.4.5 frozen failed-run and corrected-replay fixture pair (released) | `tests/fixtures/ecosystem/context-integrity/v0.4.5/` |
| v0.4.5 bounded context-integrity report model, builder, and renderers (released) | `src/report/experiments/contextIntegrityReportModel.ts`, `buildContextIntegrityReport.ts`, `renderContextIntegrityJsonReport.ts`, `renderContextIntegrityText.ts`, `renderContextIntegrityHtml.ts` |
| v0.4.7 tutorial contracts and types (released) | `src/tutorial/types.ts` |
| v0.4.7 persistent tutorial session and cursor overlay (released) | `src/tutorial/tutorialSession.ts` / `src/tutorial/tutorialCursor.ts` |
| v0.4.8 pointer actions and fraction point types (released) | `src/tutorial/types.ts` |
| v0.4.8 pointer geometry resolution (released) | `src/tutorial/tutorialPointerGeometry.ts` |
| v0.4.8 pointer action execution and move steps (released) | `src/tutorial/tutorialActions.ts` |
| v0.4.8 structural browser mouse interface (released) | `src/browser/types.ts` |
| v0.4.8 generic tutorial browser fixture (released) | `examples/tutorial-browser/` |
| v0.4.9 `select-option` action type and vocabulary (released) | `src/tutorial/types.ts` |
| v0.4.9 closed `select-option` validation (released) | `src/tutorial/scenarioValidation.ts` |
| v0.4.9 `selectOption` execution and returned-value verification (released) | `src/tutorial/tutorialActions.ts` |
| v0.4.9 structural browser `selectOption` interface (released) | `src/browser/types.ts` |
| v0.4.9 native-select cursor routing (released) | `src/tutorial/tutorialSession.ts` |
| v0.5.0 index build / retrieval-from-index lifecycle (released) | `src/evaluation/runMyDevKitRetrieval.ts` (`buildMyDevKitIndex`, `runMyDevKitRetrievalFromIndex`) |
| v0.5.0 warm index session (released) | `src/experiments/plugins/warmIndexReuse/warmIndexSession.ts` |
| v0.5.0 warm-index execution and execution artifact (released) | `src/experiments/plugins/warmIndexReuse/execution.ts` / `executionArtifact.ts` |
| v0.5.0 warm-index fake-agent evaluation (historical release) | Originally `src/experiments/plugins/warmIndexReuse/fakeAgentEvaluation.ts`. Current implementation in `agentEvaluation.ts` with the original path retained as a compatibility shim. |
| v0.5.0 warm-index metrics (released) | `src/experiments/plugins/warmIndexReuse/metrics.ts` |
| v0.5.0 warm-index report section (released) | `src/report/experiments/warmIndexReuseReportModel.ts`, `buildWarmIndexReuseReport.ts`, `renderWarmIndexReuseHtml.ts` |
| v0.5.0 warm-index plot data (released) | `src/plots/buildWarmIndexPlotData.ts` |
| v0.5.1 task-locality vocabulary and optional case field (released) | `src/evaluation/types.ts` (`TASK_LOCALITIES`, `TaskLocality`, `EvaluationCaseInput.taskLocality`) |
| v0.5.1 warm-index corpus, suite-coverage, and task-stat validation (released) | `src/evaluation/benchmarkMetadata.ts` (`validateWarmIndexBenchmarkCases`, `validateWarmIndexBenchmarkSuiteCoverage`, `deriveWarmIndexTaskStats`) |
| v0.5.1 dedicated warm-index benchmark corpus and project profiles (released) | `benchmarks/contracts/warm-index-benchmark-cases.json`, `benchmarks/contracts/benchmark-project-profiles.json` |
| v0.5.1 benchmark and packed-package acceptance (released) | `scripts/verify-benchmarks.ts`, `scripts/verify-packed-package.mjs` |
| v0.5.2 campaign preset policy (released) | `src/experiments/plugins/warmIndexReuse/campaignPresets.ts` |
| v0.5.2 real-agent campaign evaluation (released) | `src/experiments/plugins/warmIndexReuse/agentEvaluation.ts` (`evaluateWarmIndexRealAgentCampaign`) |
| v0.5.2 real-agent prompt construction (released) | `src/experiments/plugins/warmIndexReuse/realAgentPrompt.ts` |
| v0.6.0 index snapshot (released; retained) | `src/evaluation/indexSnapshot.ts` (`IndexSnapshotV1`, `captureIndexSnapshot`) |
| v0.6.0 index freshness assessment (released; retained) | `src/evaluation/indexFreshness.ts` (`IndexFreshnessAssessmentV1`, `assessIndexFreshness`, `classifyIndexFreshness`) |
| v0.6.0 my-dev-kit version probe (released; retained) | `src/evaluation/runMyDevKitRetrieval.ts` (`probeMyDevKitVersion`) |
| v0.6.0 freshness report presentation (released; retained) | `src/report/experiments/buildWarmIndexReuseReport.ts`, `warmIndexReuseReportModel.ts`, `renderPluginExperimentReportText.ts`, `renderWarmIndexReuseHtml.ts` |
| v0.6.1 baseline graph evidence and seed mapping (released; retained) | `src/evaluation/affectedNeighborhood.ts` (`AffectedNeighborhoodGraphEvidenceV1`, `loadAffectedNeighborhoodGraphEvidence`, `AffectedNeighborhoodSeedMappingV1`, `mapAffectedNeighborhoodSeeds`) |
| v0.6.1 affected-neighborhood assessment (released; retained) | `src/evaluation/affectedNeighborhood.ts` (`AffectedNeighborhoodAssessmentV1`, `assessAffectedNeighborhood`, `traverseAffectedNeighborhood`, `mapAffectedNeighborhoodTask`) |
| v0.6.1 session graph retention and per-task integration (released; retained) | `src/experiments/plugins/warmIndexReuse/warmIndexSession.ts`, `execution.ts`, `executionArtifact.ts` |
| v0.6.1 affected-neighborhood metrics (released; retained) | `src/experiments/plugins/warmIndexReuse/metrics.ts` |
| v0.6.1 affected-neighborhood report presentation (released; retained) | `src/report/experiments/buildWarmIndexReuseReport.ts`, `warmIndexReuseReportModel.ts`, `renderPluginExperimentReportText.ts`, `renderWarmIndexReuseHtml.ts` |
| v0.6.1 installed-package acceptance (released; retained) | `scripts/verify-packed-package.mjs`, `scripts/verifyPackedPackageHelpers.ts` |
| v0.5.2 campaign command orchestration (released) | `src/commands/runExperimentRunCommand.ts` |
| v0.5.2 campaign presentation sequencing (released) | `src/commands/runWarmIndexCampaignPresentation.ts` |
| v0.5.2 campaign gallery (released) | `src/gallery/writeWarmIndexCampaignGallery.ts` |


## v0.9.1 campaign architecture

Shared agent telemetry contracts live under `src/agents/`; Codex and Claude adapters feed the existing real-agent execution boundary in `src/experiments/plugins/agentSuccessRate/realAgentExecution.ts`. Campaign identity and deterministic selection are owned by `campaignIdentity.ts` and `campaignQueue.ts`. `campaignExecution.ts` reuses the treatment executor and persists each unit through the checkpoint store. Checkpoint v1 compatibility remains in `campaignCheckpoint.ts`; v2 epoch and recovery rules are owned by `campaignRecovery.ts`, with immutable generation and artifact ownership in `campaignCheckpointStore.ts`.

`runExperimentRunCommand.ts` routes the public campaign flags into the plugin. `timeoutPresets.ts` owns the Codex and Claude operational presets. `campaignProgress.ts` validates a closed progress projection; builders, renderers, and writer under `src/report/experiments/` publish JSON, static escaped HTML, and text snapshots. Partial progress files describe operational state and do not replace the complete execution/analysis artifacts. Final scientific artifact generation continues through the existing plugin and report owners. Provider identity observation binds supported executable forms to execution; it does not attest all transitive dependencies.

Checkpoint and progress identifiers are `my-dev-kit-lab-agent-success-rate-campaign-checkpoint-v1`, `my-dev-kit-lab-agent-success-rate-campaign-checkpoint-v2`, and `my-dev-kit-lab-agent-success-rate-campaign-progress-v1`. They are separate operational persistence contracts. Scientific outputs remain `agent-success-rate-execution.json` (`my-dev-kit-lab-agent-success-rate-execution-v1`) and `agent-success-rate-analysis.json` (`my-dev-kit-lab-agent-success-rate-analysis-v1`); checkpoints and partial progress do not substitute for them.

## v0.9.3 release architecture

Prompt settings and rendering are owned by `src/experiments/plugins/agentSuccessRate/realAgentPrompt.ts` and `promptContract.ts`; strict structured-diff parsing is in `strictDiffResponse.ts`. `campaignIdentity.ts` persists V2 prompt contracts when a prompt option is selected, and attempt artifacts include `prompt-contract.json`. Provider adapters remain unchanged. Prompt text expresses the bounded tool-use mode but does not enforce provider tool permissions.

The generic report family uses `src/report/experiments/reportSectionRegistry.ts` and `specializedReportSections.ts` to select existing family builders and renderers. `metricEvidence.ts` projects existing report metrics into availability/provenance/reliability views; `metricGlossary.ts` provides plugin-scoped descriptor mappings; `renderPluginExperimentReportHtml.ts` renders the evidence, caveats, registry sections, and available glossary entries in static HTML. It does not change scientific formulas or report JSON; the text report presents the same caveats from the same projection. Every metric id emitted by the registered plugins resolves to a descriptor, directly or through a closed bounded dynamic family (for example per-budget or per-scope ids); an id outside those sets stays unlinked with a missing-metadata caveat. Token provenance and reliability are preserved from producer telemetry where the evidence supports it (supplied to the renderers out of band, not added to report.json) and aggregates are attributed only when every contributor agrees.

`src/gallery/readGallerySources.ts` recognizes eight artifact families: plugin experiment report, warm-index campaign, controlled experiment, audit, security validation, Android validation, tutorial manifest, and prompt-template comparison. `galleryPathSafety.ts` validates contained relative artifact references and supported media. `buildGalleryCommand.ts` routes repeatable `--source` inputs through the existing gallery writer. Tutorial execution has no dependency on gallery generation. Security and Android producers remain JSON/text sources without an HTML report to link.

`report compare-prompts` is routed through the report command owner. `promptTemplateComparisonEvidence.ts` performs bounded, contained, change-detected read-only artifact reads and delegates checkpoint verification to the campaign store's complete read validation against authenticated trusted tasks; `promptTemplateComparisonModel.ts` projects matched persisted evidence; the renderer emits deterministic JSON/text/HTML. It invokes no provider and does not recompute task checks. V1 campaign identity does not bind a prompt template: a sidecar or prompt-artifact hash alone cannot prove historical template identity, so V1 evidence without independent run-bound proof is `UNVERIFIED` and `INCOMPARABLE`. V2 prompt-contract integrity is retained. Only persisted proof of a completed response with a contract violation counts as invalid output; when trusted corpus or required evidence is unavailable the comparison is `INCOMPARABLE`.

### Current Kit acceptance verification composition

`scripts/verify-private-provenance.mjs --current` delegates only the explicitly selected current route to its private companion `scripts/verifyCurrentKitAcceptance.mjs`. Historical verification and binding functions remain authoritative for the original contract. No alternate audit engine or source provider is introduced. The companion reuses `runMeasuredCommand`, executable-evidence `readEvidenceBytes`, source identities, the qualified Kit runtime, existing finite tests and packed-package verification. The Gate 5 test can emit a separate fresh current-decision artifact without changing its historical artifact channel.

Independent verification reopens original native bytes, checks selected responsibilities against a separately derived source test inventory, examines all assertion outcomes and all 150 complete findings, and retains coverage denials. The existing raw source identity controls local immutability; explicitly declared UTF-8 CRLF/LF normalization permits source-content comparison across actual OS cells while retaining each raw identity. Hosted qualification checks live exact-SHA CI metadata and retrieves the corresponding three native artifacts. Unsigned local observations are not authorship attestations. Current and historical verdicts remain separate; no historical failure is converted to current or historical PASS.

## Managed R3 evidence and durable audit execution

The managed provider authenticates the producer package and CLI, source
snapshot, selected inventory, page families, and origin/target content
identities. Artifact, inventory and file fact pages use 1.2.0 in the R3
route. Ordinary import-target and exact occurrence responses use 1.1.0.
Expression-domain and exact-byte responses use 1.0.0. The provider checks
each family against its own schema and provenance.

Kit is the sole source-fact and source-proof producer. Lab owns
applicability, detector execution, evidence consumption and reporting.
An observed candidate can support diagnostics. A positive ESM reference
requires a qualified witness. Lab continues checking separately qualified
exact witnesses after an extension alternative and can prove an applicable
relative exclusion alongside a known default-runtime built-in. A
profile-qualified missing re-export uses the same finding policy as an
ordinary missing import. Negative predicates require appropriate profile
premises, covered alternatives and all relevant origins.

The fixture-basename predicate can consume a qualified exact UTF-8 byte
occurrence from an unsupported text input. An authenticated match suppresses
the associated unused-fixture finding. A complete and exact zero supports
absence for that input and basename. Partial, stale or unauthenticated
negative evidence cannot support absence. The byte result leaves command
tokens, decoded lines, regex context, and syntax outside its claim. Runtime
and build-dependent alternatives with no qualified bound remain indeterminate.
The managed audit has no unqualified native source-analysis fallback.

Required files are checked against the selected inventory. A coverage gap
applies to its affected predicate, and independent findings can still be
reported. Mandatory incompleteness controls exit 2 ahead of issue thresholds.

An execution reserves an initial receipt and records checkpoints and
subprocess invocation, exit and artifact evidence. The terminal outcome or
failure refers to available checkpoint and report digests. Early failures
after reservation can have a terminal failure and zero reports. Retry
links preserve the earlier execution. The digest of an externally supplied
export identifies those bytes, while export-to-target provenance can remain
unknown.

## LAB-FACTS-02 extension boundary

The [0.11.1 correction](ROADMAP.md#v0111--predicate-scoped-audit-qualification-correction-lab-facts-02) uses Kit 1.16.1 through Lab's own installation. `kitSourceProvider.ts` binds the registry archive and installed executable to schema `1.2.0` and extractor `source-audit-v1.8.0`. The paired archive/root override selects an allowlisted local package. FACTS02 admission verifies archive, canonical installed CLI, source and receipt identity, and installed member bytes. Historical profiles retain their own narrower capabilities.

The exact NodeNext producer uses the existing ordinary reference validator.
Lab rechecks present and absent configuration, package and candidate
premises when it consumes a proof, including cached responses. A positive
source reference applies to the selected file. Reverse-reference coverage
also depends on all relevant origins, and immediate re-exports establish
only the direct target.

The provider independently admits ordinary-reference, computed-positive, Playwright provenance, and Playwright request capabilities. It explicitly requests the modifier proof on schema `1.2.0` page zero only for a qualified producer that supports negotiation and eligible source. Historical producers retain their own negotiation profiles. Direct external-reference evidence can exclude an edge from the selected local domain under its qualified premises. Arbitrary module resolution remains unsupported. Vendor/generated raw-only admission uses authenticated inventory and exact byte or line evidence, preserving scope, freshness and limits. Raw-only inputs contribute no semantic source facts.

`kitSourceEvidence.ts` validates the wire objects, premise and span identities, and selection and source bindings. The managed reader and `kitSourceAdapter.ts` keep observation completeness separate from destination and predicate qualification. `deadCodeCandidateDetector.ts` can discharge an individual candidate with independent qualified ordinary or computed positives. A file-level positive does not establish symbol-level use. A negative conclusion requires complete relevant-origin accounting and established exclusion for the candidate from every applicable origin. Complete finite domains can exclude disjoint candidates. Overlapping domains, unresolved destinations, or unaccounted partial observations can leave mandatory obligations open.

`testRotDetector.ts` consumes qualified ordinary imports, immediate re-export references, and computed evidence. A partial inventory may account for observed sites without qualifying their destinations. An exact positive discharges the supported obligation. Finite unresolved alternatives remain obligations when no applicable positive or absence proves the result. An empty selected-domain intersection can support exclusion under qualified premises. A physical missing-file finding requires applicable absence evidence.

The test-rot modifier predicate consumes qualified direct Playwright bindings, locally extended runners, and one-hop imported extended runners. It preserves conditional skip review and only observations independently when other coverage is partial. General diagnostic truncation is separate from modifier-specific completeness. A syntactic condition is not evaluated at runtime. Under `auditRunner.ts` and the CLI exit mapping, mandatory incomplete coverage or fatal acquisition takes precedence over the finding threshold, including `--fail-on none`.

The stale-command detector uses `docCommandReferences.ts` and `sourceOfTruth.ts` to resolve literal package context, including supported `npm --prefix` forms. The release-rot detector uses an exact semantic `CHANGELOG.md` heading match. Both retain existing finding IDs and policy. See [Audit commands](COMMANDS.md#lab-facts-02-compatibility-note).

### Deferred capability boundaries

General package and package-subpath resolution, arbitrary bundler plugins and package mapping, unsupported dotted source basenames, general JSON asset routing, PowerShell analysis, and global augmentation modeling remain deferred. Broader computed extensionless and alias destinations, runtime-generated module destinations, runtime temporary paths, `pathToFileURL` call results, worker-location-derived destinations, and unrestricted wrapper parameter analysis remain outside the qualified profile. Finite operand enumeration does not supply missing destination or exclusion premises.

## LAB-FACTS-03 extension

### Producer admission and historical custody

`kitSourceProvider.ts` supplies production distribution and runtime records to `kitProducerAdmission.ts`. Distribution identity authenticates an exact authorized archive. Runtime identity authenticates the executable, required packaged members, applicable dependencies and semantic capabilities. Multiple authorized archives can share one qualified runtime. Admission binds the selected distribution and runtime to the actual physical installation. Matching CLI bytes alone are insufficient to admit an archive.

Paired archive/root admission validates the archive and installed member inventory. The normal published-installation route checks the qualified installed runtime without requiring a tarball. It records the expected distribution separately from a physically observed archive. The immutable admitted producer travels through managed acquisition, reader construction, supplement requests, independent validation, revalidation, normalization and receipt and coverage attribution. FACTS03 does not reselect distribution by CLI digest. Corrected configured P03 behavior uses the qualified runtime capability.

The original corrective pair, the earlier final pair, and the corrected final pair each retain a distinct distribution record and share the configured candidate runtime. The C4 pair has its own distribution and runtime records, bound to the exact archive, source commit and tree, physical source identity, canonical member ledger, and stream executable. Published Kit 1.16.4 retains its historical predecessor runtime profile. Published Kit 1.16.5 has a distinct distribution and is the development default.

The historical FACTS02 managed route retains `ORIGINAL_RECEIPT_BOUND` with its original physical archive and installed-package paths. `FACTS02-CONSUMER-CUSTODY/1.0.0` adds `QUALIFIED_CONSUMER_COPY` for the designated historical profile and Lab-owned layout. The provider authenticates the original archive and receipt, member and dependency ledgers, consumer manifest and lockfile. It independently inventories the new installation and dependency routes under Node import and require conditions and checks the regenerated observation against the retained custody record. Historical paths in the imported receipt remain provenance. This qualification concerns the new installation and neither changes the original receipt nor recreates its original run or authorship.

### Reader and detector connections

The v0.11.2 development audit resolves published Kit 1.16.5 by default through `kitSourceProvider.ts` or explicitly admits the separately identified local corrective pair. The provider authenticates archive integrity and canonical installed member identities and binds the request to the admitted producer. `kitFacts03Structure.ts` independently checks the configured destination family against authenticated, current configuration and package premises and validates candidate observations, blockers, witnesses and bounds. For the configured-candidate profiles, physical presence outside selection keeps the selected destination bound open while independent positive evidence survives. `kitSourceEvidence.ts` authenticates the subject and rechecks the current premises before normalization and detector use. The provider owns the per-audit reader, binds acquisitions to the expected selection, deduplicates queries and recovers missing supplements through bounded requests. A successful batch or stream response alone does not establish completeness. Invalid evidence fails closed and independently qualified ordinary evidence has its own applicability.

Generated and vendor files explicitly selected for raw predicates use the same admitted producer capability during acquisition and reader consumption. The reader authenticates the current bounded bytes against the parsed inventory record for text predicates. Lab keeps these files outside semantic import and declaration coverage. Unsupported test data still follows its separate byte-evidence rules, including the non-text disposition for the Android data specimen contract.

The stream transport checks elapsed idle time before dispatch and starts a fresh authenticated session if the producer's idle interval has elapsed. It rejects unmatched responses and retains active failure and cancellation dispositions. Process cleanup confirmation requires verified termination of the owned process tree.

`kitFacts03Structure.ts` and `kitFacts03Wire.ts` check proof structure and wire identities. `kitSourceEvidence.ts` validates the evidence independently of transport. The provider revalidates current source premises and `kitFacts03Consumer.ts` supplies predicate-specific normalized evidence. `kitSourceAdapter.ts` and `sourceFacts.ts` carry scoped facts without globally promoting partially covered file records. The registry connects the applicable detector inputs and the runner reconciles mandatory coverage. `auditCoverage.ts` projects the reconciled records for `auditReportModel.ts` and the existing JSON and text renderers. The native exit result accounts for mandatory gaps independently of finding thresholds.

The six members use supplement schema `1.0.0` and `selected-source-path-v1` with source-audit artifact `1.2.0`. The producer's 8 MiB batch and stream budget includes the envelope and, for streams, framing and terminating LF. When only the expanded response exceeds that budget, the producer omits optional negotiated supplements as a set and preserves ordinary ordering, status and identity. Ordinary overflow reports `AUDIT_BATCH_OUTPUT_LIMIT`. Stream overflow marks the session incomplete. Recovery can use a smaller authenticated batch or standalone lookup.

The Windows-qualified PowerShell parser was Windows PowerShell Desktop 5.1.26100.10248. It parses selected authenticated `.ps1` bytes as data with a fixed bootstrap. Linux and macOS report `PARSER_UNAVAILABLE` even where `pwsh` is installed. The profile limits input to 200,000 bytes, paths to 4,096 bytes, observations to 1,024, parser time to 10 seconds and output to 1 MiB. See [Kit lookup](https://github.com/dailephd/my-dev-kit/blob/v1.16.4/docs/COMMANDS.md#kit-facts-03-lookup-commands-v1164) and [Kit component ownership](https://github.com/dailephd/my-dev-kit/blob/v1.16.4/docs/ARCHITECTURE.md#kit-facts-03-component-ownership-v1164).

| Contract | Profile | Member | Qualification boundary |
| --- | --- | --- | --- |
| FACTS03-PACKAGE-REFERENCE/1.0.0 | js-ts-package-reference-v1 | packageReferenceProof | Compiler and declaration routes are distinct from runtime and value routes. |
| FACTS03-RESOURCE-REFERENCE/1.0.0 | js-ts-resource-reference-v1 | resourceReferenceProof | Physical presence, physical absence and selected executable-domain membership are separate. Loader execution is outside this profile. |
| FACTS03-DESTINATION-DOMAIN/1.0.0 | js-ts-finite-destination-domain-v1 | destinationDomainProof | Operand alternatives and destination completeness are separate. Qualified positive destinations survive unresolved siblings. |
| FACTS03-DECLARATION-COMPLETENESS/1.0.0 | js-ts-top-level-declaration-completeness-v1 | declarationCompletenessProof | Scoped executable and exported named declarations qualify independently. Eligible interfaces, types and authenticated ambient residuals can remain useful while the legacy domain stays open. |
| FACTS03-PLAYWRIGHT-BINDING-CHAIN/1.0.0 | js-ts-playwright-binding-chain-modifiers-v1 | testModifierChainProof | Multi-hop static test-runner bindings qualify modifier observations. Runtime condition truth and executed tests are outside this profile. |
| FACTS03-POWERSHELL-REFERENCE-ORIGIN/1.0.0 | powershell-static-reference-origin-v1 | powerShellReferenceOriginProof | Bounded Windows native parse-only evidence preserves qualified literal positives. Nonempty aggregate reference domains remain open. |

The dead-code detector retains conservative candidates. A possible destination does not prove a positive reference. Open domains can leave an unwitnessed candidate unresolved. A qualified finite bound can exclude a particular candidate, and a later positive can discharge that candidate's obligation while other domains remain open. The test-rot detector uses ordinary dotted-stem references, applicable package and resource proofs, finite destinations and static Playwright modifier chains. It distinguishes physical absence from exclusion by selection and retains the existing missing-import, skip and only finding policies. The duplicate-implementation detector uses independently qualified declarations from partial JS/TS files and keeps analyzer, kind, name and distinct-file grouping. Groups of two to four files remain weak candidates. They do not demonstrate semantic equivalence.

### Nested audit predicate coverage report

The outer audit report stays at schema 1.0. `summary.predicateCoverage` adds schema 1.0.0 with `availability`, `coverageCompletenessStatus`, `context`, `metrics`, `coverageByDetector`, `coverageByEvidenceProfile`, `coverageByReason`, `affectedCandidatesByDetectorPredicate`, `obligations` and `records`. Historical reports may omit this object. The detector observations feed native reconciliation and the report projects the reconciled evidence. Existing `detectorErrors` and `PARTIAL_COVERAGE UNAVAILABLE` diagnostics continue to convey independent information.

A record retains its proof references, attribution precision, structured reason class and codes, and known affected candidate paths. Obligation rows group record identities and report observed dispositions, mixed dispositions and mandatory gaps. Canonical ordering sorts keyed groups and orders and deduplicates set-valued references and paths.

Both identities append a hex SHA-256 digest of the JavaScript JSON-serialized tuple to their respective prefixes. The context tuple is null or ordered as package name, version, artifact schema, extractor revision, snapshot ID, selection fingerprint, archive hash, CLI hash, supplement schema and path identity profile.

* `coverageRecordId`, prefix `coverage-record-v1:`, hashes context, detector ID, predicate, source kind, source identity, capability, actual status, status, mandatory flag, diagnostic, reason, proof and canonical attribution. Workspace spellings are replaced in source identity, diagnostic, reason and proof references before hashing.
* `obligationId`, prefix `coverage-obligation-v1:`, hashes context, detector ID, attribution predicate ID, capability, dimension, source kind, origin path (or source identity), subject tuple, alternative ID, region ID and candidate identity. Exact subjects use the tagged expression ID, fact ID, or observation ID and span, in that precedence. Aggregate subjects use the tagged scope. The identity is null without a subject and predicate ID. Producer and snapshot identities participate, so obligation IDs are not inherently portable across those contexts.

See [metric units and availability](METRICS.md#lab-facts-03-audit-predicate-coverage-metrics) and the [Kit v1.16.4 contracts](https://github.com/dailephd/my-dev-kit/blob/v1.16.4/docs/CONTRACTS.md#kit-facts-03-evidence-contracts-v1164).

### Runtime destinations and test-content applicability

`testRotDetector.ts` can qualify a validated value-bearing explicit Node built-in runtime route for the applicable runtime-destination predicate, even with an unresolved compiler route. P01 and P03 consume the same applicable runtime evidence. The qualified NodeNext ESM profile requires matching built-in identity, authenticated premises and absence of an applicable conflict. Unknown siblings, incomplete operand inventories and modeled runtime uncertainty remain unresolved. This qualification establishes neither compiler/declaration completeness, execution success nor a finite compiler-inclusive selected-source bound. Dead-code continues to consume the compiler-inclusive bound.

The audit registry and test-rot detector share the specific Android data-specimen applicability classification used in acquisition planning. The managed reader distinguishes `AUTHENTICATED_TEXT`, `AUTHENTICATED_NON_TEXT` and `UNAVAILABLE`. An authenticated non-text data specimen yields a nonmandatory `NOT_APPLICABLE` content record. Applicable text fixtures retain command checks. Unavailable, stale or changed bytes cannot discharge applicability. The result is specific to this data-specimen role and does not apply to every binary, fixture or `.properties` path.
