# Workflows

## Current workflow families

The repository supports experiment campaigns, evidence rendering, generic audits, automated security validation, Android validation, implementation verification, documentation reconciliation, and release operations. Cross-repository composition, including command-surface-derived handoffs not named below, is centralized in [my-dev-kit's command-surface compatibility map](https://github.com/dailephd/my-dev-kit/blob/main/docs/ECOSYSTEM_DEVELOPMENT_WORKFLOWS.md#915-command-surface-compatibility-map). Each workflow below states its goal, prerequisites, steps, outputs, failure handling, and completion condition. Exact options belong in [COMMANDS.md](COMMANDS.md).

Android defaults remain static and start zero Gradle, external tool, and network processes. Release chronology belongs in [CHANGELOG.md](../CHANGELOG.md); future scope belongs in [ROADMAP.md](ROADMAP.md).

## Installed-package workflow (v0.4.6)

This is the workflow for a user of the published package. It is separate from the contributor workflow below, which every other section in this document uses.

**Goal:** run supported my-dev-kit-lab commands against a project without cloning this repository.

**Steps:**

```
install or npx the package        (e.g. npm install -g @dailephd/my-dev-kit-lab, or npx @dailephd/my-dev-kit-lab@<version>)
  -> invoke the installed my-dev-kit-lab binary
  -> optionally pass --workspace <path> before the command to select a writable workspace (default: <home>/.my-dev-kit-lab)
  -> inspect an external target with --target <path> where the command supports it
  -> generated reports/experiment output are written under the workspace by default, never under the installed package or the target
```

See [COMMANDS.md](COMMANDS.md) for the full installed command tree and [ARCHITECTURE.md](ARCHITECTURE.md) for the `packageRoot`/`invocationCwd`/`workspaceRoot`/`resourceRoot`/`targetRoot` path model behind it.

**Failure handling:** an unrecognized top-level command or an unimplemented route (for example the low-level `security` helper commands, or `experiment list`/`describe`/`run` typos) returns a usage exit code rather than silently doing something else.

**Completion:** the invoked command exits, and (for commands with a writable output) the expected report/artifact files exist under the resolved output location (the workspace by default, or the explicit path supplied).

## Declarative tutorial generation

**Goal:** turn one validated local browser scenario into assertion-backed runtime evidence and synchronized human-facing artifacts without requiring a product-specific repository.

**Prerequisites:** install dependencies and build the checkout; use the packaged or checkout-owned generic example at `examples/tutorial-browser/`. Install the compatible Chromium browser separately when execution is desired:

```bash
npm install
npm run build
npx playwright install chromium
```

**Steps:**

1. Select or create a `TutorialScenarioV1` scenario (supporting actions such as `goto`, `click`, `fill`, `press`, `hover`, `drag`, `select-option`, `wait-for`, and locator-anchored `pointer-click`/`pointer-drag`) and a matching `TutorialTargetContractV1` target contract.
2. Validate the scenario:

   ```bash
   node dist/scripts/cli.js tutorial validate --scenario examples/tutorial-browser/scenario.json
   ```

3. Validate the scenario and target contract together:

   ```bash
   node dist/scripts/cli.js tutorial validate --scenario <scenario> --target-contract <target-contract> --json
   ```

4. Install Chromium when the local browser runtime is unavailable.
5. Run the tutorial with the installed CLI or built checkout CLI:

   ```bash
   my-dev-kit-lab tutorial run --scenario <scenario> --target-contract <target-contract> --out <run-root> --json
   ```

6. Inspect the JSON result for `status`, scenario/target identity, step results, warnings, and `cleanupErrors`.
7. Inspect `artifacts/tutorial.webm`, requested `screenshots/`, `artifacts/tutorial.srt`, `artifacts/tutorial.vtt`, `artifacts/tutorial.md`, and `artifacts/tutorial-manifest.json` beneath the run root.
8. Interpret assertions and cleanup as runtime evidence. Treat the WebM as a reviewable recording, not as proof of correctness by itself.

**Failure handling:** validation failures return usage/content errors without launching a browser. A missing Chromium runtime returns a nonzero `browser-unavailable` run with setup guidance; it does not trigger an automatic browser download. Assertion, process, target, artifact, and cleanup failures remain distinct in the result and manifest.

**Completion:** the run passes only when every executed step and required artifact succeeds, cleanup errors are empty, and the manifest records the expected scenario and target identity. Product-specific demo sites and scenarios remain owned by their product repositories; gallery consumption of tutorial manifests remains future scope.

## Executable-evidence workflow (v0.10.0 development)

**Goal:** capture or import bounded verification evidence and assess exact requirements, with optional scoped package certification. This is implemented development functionality, not a published v0.10.0 release or native Orchestrator acceptance.

**Prerequisites:** use a built development checkout/package, an explicit writable workspace separate from the inspected target, and a schema-`1.0.0` frozen plan. Select the source, package/lock, configuration, relevant ignored/untracked inputs, checks, required/optional requirements, and profile deliberately. See [commands](COMMANDS.md#my-dev-kit-lab-evidence-v0100-development) for exact syntax and [contracts](ARCHITECTURE.md#executable-evidence-foundation-v0100-development) for identity bounds.

1. For existing evidence, authorize its physical local root and supply its relative native artifact path, supported kind, and original digest to `evidence import`. Retain the original bytes; do not infer origin from a matching hash or execute imported instructions.
2. For trusted local tests, supply the canonical target, selected check, a new workspace evidence run path, and explicit `--allow-local-code-execution` to `evidence capture`. It uses the finite Node TAP profile in a disposable copy with bounded output/time, minimal environment, target comparison, and cleanup checks. Network isolation is not enforced and caller cancellation is unsupported; code can access account-accessible resources.
3. Inspect the complete run manifest, qualification, assessment, original native reference, report omission counts, and every blocking requirement ID. Required failure is not excused by optional passes. A completed write/import does not necessarily satisfy critical evidence requirements; CLI imports retain unverifiable historical identity.
4. For certification, prepare a trusted harness record manifest binding original native/package payloads, approved exact package combination, frozen specification/fixture, selected execution, and actual environment cell. Use `evidence certify` with the matching CLI/local-app profile and a different new run path. Local-app certification requires separately authorized native tutorial/browser and prepared-runtime evidence; CLI-only certification consumes no browser witness. Neither import nor certify runs target code.
5. Preserve `supported`, `tested`, and `certified` distinctions and the exact selected scope. Never treat certification as automatic activation, release readiness, or a replacement native Orchestrator judge.

**Failure handling:** usage, authorization, unsafe paths, integrity/schema violations, and infrastructure failures are explicit nonzero results. Partial writes retain an incomplete manifest, and existing run directories are not overwritten. Raw native artifacts are not automatically safe to publish. Unsupported Observer-native evidence remains unsupported.

**Completion:** all selected critical requirements are satisfied and required original/derived artifacts verify; certification additionally meets its exact profile/package/fixture/environment obligations. The current candidate passed the separate prospective acceptance route below. The original historical RSP-011 remains unsatisfied, as independently recorded in [CURRENT_STATE.md](CURRENT_STATE.md#v0100-development-lab-evidence-01).

**Adopted prospective acceptance route:** `V010-EVIDENCE-ACCEPTANCE-ROUTE-01`, version `1.0.0`, establishes a new current-candidate acceptance basis for LAB-EVIDENCE-01 through a distinct native `test` workflow with Semantic Continuity active (`proofOnly: false`). Its contract is `LAB-EVIDENCE-01-CURRENT-CANDIDATE-ACCEPTANCE/1.0.0`. This replaces the version-level dependency on successful completion of the original implementation run; it does not supersede or repair that run.

The original RSP-011 remains unsatisfied and its previous run remains unchanged and unaccepted. The original 14,347-byte report is unrecovered. New evidence must disclose this provenance discontinuity and cannot claim uninterrupted historical preservation, recovery of the missing bytes, or satisfaction of the original RSP-011.

Prospective acceptance requires the exact current source commit and package artifact SHA-256; deterministic CLI and real full-stack fixture acceptance; native evidence integrity and producer provenance; capture/import authorization; pure adapter acceptance; exact-package compatibility/certification; security and target/package/source containment and immutability; required-evidence failure propagation; historical-loss disclosure; current-source test-responsibility corroboration; full repository validation; genuine native verification; and an independently assessed native judge PASS. Every applicable critical responsibility must pass. The full suite follows valid focused, installed-package and native test-context prerequisites, before final judge assessment. Existing pre-release security and cross-platform gates remain separate and mandatory.

Use the existing implementation and test owners. Preserve historical runs and evidence, establish a new prospective preservation baseline, and give new evidence distinct identities and current timestamps. A new accepted run supports only its own approved current-candidate contract. The recorded prospective run `20261111T132003-v010-lab-evidence-prospective-acceptance` completed all nine test-mode artifacts, all fourteen current critical responsibilities, native verification and an accepted judge PASS. Its complete suite passed 8,714 tests with zero failures and nine skips on source `d6236759cebcdfa6ac029da583ec26ac62cdad95`; these are exact-candidate observations, not a fresh suite on later documentation commits. See [the canonical acceptance record](CURRENT_STATE.md#v0100-development-lab-evidence-01). Neither adoption nor the completed prospective acceptance authorizes release preparation or publication; standardized pre-release readiness remains separate.

## Contributor / source-checkout workflow

The remaining workflow sections in this document run from a cloned repository checkout with dependencies installed (`npm ci` or `npm install`). They remain the contributor/development path. The published installed CLI reaches the supported public command owners without a repository clone, while the `npm run` commands below use those same underlying command owners for contributor workflows.

## Fake-agent final demo

**Goal:** validate the complete experiment-to-gallery pipeline without external agent CLIs.

**Prerequisites and starting state:** install dependencies and run `npm run build`. The fixture command and example cases must be present in the checkout.

**Steps:**

```bash
npm run build
npm run run-final-demo -- --cases examples/token-savings-cases.json --out lab-output/final-demo --kit-command "node tests/fixtures/fake-my-dev-kit-cli.js" --agents fake-agent --complexities short --no-screenshot
```

**Expected outputs:**

- experiment summary artifacts
- HTML/JSON report
- plots
- visualization demo artifacts
- gallery artifacts

**Failure handling:** inspect the first failing stage and its stderr; keep partial artifacts for diagnosis. Rebuild after source changes.

**Completion:** the command exits successfully and the report, plots, visualization artifacts, and gallery are present beneath `lab-output/final-demo`.

## Context-strategy experiment run

**Goal:** compare `raw-full-file` and `my-dev-kit-guided` through the implemented `context-strategy-comparison` plugin.

**Prerequisites and starting state:** build the repository and choose either self mode or an existing local target. The target must remain unchanged during the run.

**Steps:**

```bash
npm run experiment:run -- --experiment context-strategy-comparison --target /path/to/local/project --agents fake-agent --complexities short --no-screenshot
```

**Expected behavior and outputs:**

- omitting `--target` uses self mode
- explicit targets are inspected without modifying target files
- normalized plugin and legacy experiment artifacts are written beneath the selected output root

**Failure handling:** invalid plugin IDs or options fail before the run. Agent-related partial outcomes remain structured results rather than being rewritten as successful comparisons.

**Completion:** both strategies have recorded outcomes and the target remains unchanged.

## Warm-index reuse experiment

Introduced in v0.5.0 and expanded in v0.5.1; see [CURRENT_STATE.md](CURRENT_STATE.md) for its lifecycle state.

The expanded benchmark corpus used below was released in v0.5.1; it reuses the v0.5.0 runtime unchanged. Selectable real-agent warm-index campaigns are available in the installed v0.5.2 CLI (see "Real-agent warm-index campaign" below).

**Goal:** measure how a one-time my-dev-kit index cost is amortized when the same prepared index is reused across several tasks, with a matched `raw-full-file` baseline for every task and deterministic fake-agent correctness and token evidence.

**Prerequisites:** install dependencies and run `npm run build`. Choose a my-dev-kit command: the default `npx @dailephd/my-dev-kit@latest`, a locally installed my-dev-kit, or the deterministic fixture `node tests/fixtures/fake-my-dev-kit-cli.js` in a source checkout. Choose a cases file with several tasks per benchmark project. The canonical multi-task corpus is the dedicated expanded benchmark suite `benchmarks/contracts/warm-index-benchmark-cases.json` released in v0.5.1: two benchmark projects, `task-workflow-medium-ts` and `task-analytics-large-mixed`, with six ordered tasks each, every task carrying an answer key, expected files and symbols, and task-locality metadata. It must be selected explicitly with `--cases`. The default `examples/token-savings-cases.json` remains a small compatibility corpus with one task per project, so it exercises index setup and one task per project rather than multi-task reuse. (`tests/fixtures/warm-index-reuse/multi-task-cases.json` is a compact developer test fixture, not the product corpus.)

**Task locality:** each corpus task is tagged `localized` (a narrow task surface in one owner), `cross-module` (the answer needs several owners or modules), or `broad-change` (a deliberately wide negative control that is not expected to fit a small localized context). Locality is benchmark metadata only; it does not change grouping, indexing, retrieval, metrics, reports, or plots, and there is no locality CLI filter.

**Starting state:** the output directory is new or empty, and any `--target` project is an existing local directory that must stay unchanged.

**Lifecycle:**

```
select cases (source order, optional --case / --benchmark-project filters)
  -> group by benchmark project (first-seen order)
  -> per project: build exactly one index (no per-task re-indexing, no retry)
  -> per task: one raw-full-file baseline + one warm retrieval against that project's index
  -> per task side with context evidence: one deterministic fake-agent evaluation
  -> metrics calculated once (amortized, cumulative, fake-agent correctness/tokens)
  -> bounded warm-index-execution.json + plugin report.json / report.txt / report.html
  -> optional: plots generate -> four warm-index SVG charts
```

**Steps:**

1. Run the experiment over the dedicated corpus. PowerShell (source checkout, deterministic fixture):

   ```powershell
   npm run experiment:run -- `
     --experiment warm-index-reuse `
     --cases benchmarks/contracts/warm-index-benchmark-cases.json `
     --kit-command "node tests/fixtures/fake-my-dev-kit-cli.js" `
     --out lab-output/warm-index-reuse
   ```

   This runs 12 tasks as two project groups: one index per project, task ordinals 1–6 in each project, one `raw-full-file` baseline and one warm retrieval per task, and deterministic fake-agent evidence for each side. Add `--benchmark-project task-workflow-medium-ts` (or `task-analytics-large-mixed`) to run one six-task project, or `--case <id>` for single tasks. The installed equivalent is `my-dev-kit-lab experiment run --experiment warm-index-reuse --cases benchmarks/contracts/warm-index-benchmark-cases.json [--benchmark-project <id>] --kit-command "<command>" --out <dir>`; the relative corpus path resolves against the installed package.

2. Generate the plots:

   ```bash
   npm run generate-experiment-plots -- --experiment lab-output/warm-index-reuse --out lab-output/warm-index-plots
   ```

   The installed equivalent is `my-dev-kit-lab plots generate --experiment <run dir> --out <plots dir>`.

3. Read the "Warm Index Reuse Evidence" section of `report.html` or `report.txt`, and use `report.json` (`report.warmIndexReuse`) for machine-readable review.

**Expected outputs:** `warm-index-execution.json`, `indexes/<project>/`, `commands/<project>/`, `agents/<project>/<case>/<variant>/`, `report.json`, `report.txt`, and `report.html` beneath the run output; `plot-data.json`, `plots-summary.json`, and `charts/warm-index-amortized-index-cost.svg`, `warm-index-context-size.svg`, `warm-index-correctness.svg`, and `warm-index-cumulative-token-usage.svg` beneath the plots output. Reports and plot data contain bounded measurements only, never context text, source contents, prompts, answers, or command output bodies.

**Failure handling:** unknown case or benchmark-project IDs, or a filter that matches nothing, fail the run with the reason in the report's failures. A project whose cases disagree on target or source roots is not indexed; its warm outcomes fail while raw baselines still run. A failed index keeps its measured command evidence and raw baselines, fails that project's warm outcomes, and does not stop other projects. A fake-agent failure leaves context and duration evidence unchanged and makes that side's correctness unavailable. Unavailable measurements stay unavailable in cumulative metrics and plots; they are never counted as zero.

**Completion:** the run reports `completed` (or an explicit `partial` state that has been reviewed), each benchmark project shows exactly one index setup, the report's warm-index section and limitations are present, the optional plots output contains four charts, and any `--target` project is unchanged. Interpret the results as scoped fake-agent evidence: the report calculates no token-savings percentage, break-even task, winner, or ranking.

### Index freshness extension (v0.6.0)

Released in v0.6.0 and available in the installed CLI. It extends the warm-index workflow above and the real-agent campaign below without any new command or flag: a normal warm-index run records the evidence automatically.

**Lifecycle (per benchmark project):**

1. Build exactly one my-dev-kit index.
2. Capture the index snapshot: the exact files the my-dev-kit index lists, each with SHA-256 identity, size, and modified-time metadata, plus the index-command and generated-artifact evidence.
3. Record the my-dev-kit tool version from one `--version` probe of the configured kit command (unsupported versions are recorded as unavailable, never fatal).
4. For each selected task:
   1. construct the matched raw baseline;
   2. validate session and target identity;
   3. assess index freshness immediately before warm retrieval;
   4. run the existing warm retrieval regardless of the freshness result;
   5. preserve the freshness assessment in that task's execution evidence.
5. Calculate the existing metrics unchanged.
6. Run the existing fake-agent or campaign provider path unchanged.
7. Build the existing reports.
8. Render the persisted freshness evidence in `report.json`, `report.txt`, and `report.html`.

**Statuses** (same meanings as [METRICS.md](METRICS.md#index-freshness-evidence-v060)): `fresh` — the snapshot was complete, every represented file was compared, and every content identity still matches; `stale` — a complete comparison confirmed at least one represented file is modified or missing; `partially-stale` — at least one represented file is confirmed changed, but comparison evidence is incomplete; `unknown` — no confirmed change established staleness, but evidence is insufficient to prove freshness. A task with no assessment is shown as not assessed, which is different from `unknown`.

**Boundaries:** freshness is observational. There is no automatic reindex, no reindex recommendation in v0.6.0 (the v0.6.1 extension below adds categorical evidence only), no retrieval suppression, and no status conversion (execution, provider, correctness, and token-evidence status are unchanged). It compares only files the snapshot lists, so it does not establish whole-repository freshness, and a new file is not by itself evidence of staleness. It adds no metric, plot, or gallery item.

**Where to read it:** `warm-index-execution.json` holds project `indexSnapshot` and task `indexFreshness` (with hashes); the report's "Index Freshness" summary and per-task entries show counts and at most 20 changed files and 10 unresolved entries per task, without hashes.

**Completion (additional):** when freshness evidence is present, the report contains the index freshness summary and per-task freshness entries, each benchmark project still shows exactly one index setup, and freshness has not changed any run, task, or provider status.

### Affected-neighborhood extension (v0.6.1)

Released in v0.6.1. It extends the warm-index workflow above without any new command or flag: a normal warm-index run records the evidence automatically.

**Lifecycle (per benchmark project):**

1. Build exactly one my-dev-kit index and capture the index snapshot (unchanged).
2. Load the baseline graph evidence once from the manifest-referenced symbol index and code graph of that same index, and retain it on the session. A missing or unusable graph degrades the evidence and never fails the session.
3. For each selected task:
   1. construct the matched raw baseline;
   2. validate session and target identity;
   3. assess index freshness for this task;
   4. map the confirmed changed indexed files, and the baseline symbols they contain, to graph nodes;
   5. assess the one-hop affected neighborhood and the task's overlap with it;
   6. run the existing warm retrieval regardless of the evidence quality;
   7. preserve the freshness and affected-neighborhood assessments in that task's execution evidence.
4. Calculate the existing metrics plus the six warm-side affected-neighborhood metrics.
5. Run the existing fake-agent or campaign provider path unchanged.
6. Build the existing reports and render the persisted affected-neighborhood evidence in `report.json`, `report.txt`, and `report.html`.

**Degraded behavior:** positive overlap can classify a task as `related` (and `recommended`) even when the assessment is partial; zero overlap under incomplete or unavailable evidence is `unknown` (recommendation `unknown`), never unrelated, including a fresh index with unresolved or ambiguous expected symbols. Only complete evidence with zero overlap is `unrelated` (`not-indicated`). A task with no valid session gets no assessment (`null`); an assessment can also be performed and be `unavailable`.

**Boundaries:** the analysis is observational. There is no automatic reindex, no retrieval suppression, no status conversion, no graph-diff or refreshed-index comparison, and no new plugin, plot, gallery item, or CLI surface. It uses only the baseline graph and the snapshot-represented files, so it does not establish whole-repository freshness, and `not-indicated` never means that skipping a reindex is safe.

**Where to read it:** `warm-index-execution.json` holds the per-task `affectedNeighborhood` assessment (full identity arrays, no graph); the report's affected-neighborhood summary and per-task entries show statuses, the six metrics, the relationship, the recommendation with its explanation, and bounded lists. See [METRICS.md](METRICS.md#affected-neighborhood-metrics-v061).

**Installed-package validation:** the exact-tarball packed-package gate (`npm run verify:packed-package`) additionally proves the installed CLI against the real registry package `@dailephd/my-dev-kit@1.12.5` (the pin of the current verifier) for a fresh case and a controlled changed-file case, keeping the canonical and installed benchmarks immutable.

**Completion (additional):** when the evidence is present, the report contains the affected-neighborhood summary and per-task entries, each benchmark project still shows exactly one index setup and one graph load, and the assessment has not changed any run, task, or provider status.

## Incremental-change and staleness experiment (introduced in v0.6.2; four-treatment workflow in v0.6.3)

This is the current source workflow. The v0.6.2 release ran two treatments (`stale-index`, `full-refresh`); the v0.6.3 release added two treatments, and the current package continues to run all four. See [ROADMAP.md](ROADMAP.md) for the preserved scope.

**Goal:** compare matched `stale-index`, `changed-files-refresh`, `affected-neighborhood-refresh`, and `full-refresh` treatment evidence after the same deterministic controlled source change, using the six frozen scenario families, without changing the released `warm-index-reuse` experiment. `full-refresh` is a comparison reference, not a preferred treatment.

**Prerequisites:** install dependencies and run `npm run build`. Choose a my-dev-kit command: the default `npx @dailephd/my-dev-kit@1.12.5` (network access required) or a locally installed my-dev-kit of version 1.12.5 or later, because the partial treatments need upstream `index --incremental --refresh-scope`. The `tests/fixtures/fake-my-dev-kit-cli.js` fixture does not emulate that evidence and cannot drive the four-treatment run. This plugin always runs against the lab's own bundled benchmark projects; it does not accept `--target`, and there is no Lab `--refresh-scope` option.

**Starting state:** the output directory is new or empty; the packaged scenario catalog and benchmark projects are unchanged.

**Lifecycle (per selected scenario):**

1. Choose the packaged six canonical scenarios, or a valid `--case` subset of `U1`, `L2`, `E1`, `P1`, `I1`, `T1`.
2. Create four independent disposable target copies (one per treatment) from the same immutable benchmark baseline, and prove they start from equivalent controlled source state.
3. Bootstrap a trusted baseline index/snapshot/graph for each treatment before any mutation, and clone each partial treatment's baseline index directory into its own refreshed index directory.
4. Mutation barrier: apply the scenario's frozen declarative bounded mutation to all four copies only after every baseline is ready, and prove post-mutation controlled-source equivalence.
5. `stale-index`: no refresh; no post-mutation index invocation. Retrieval uses the pre-mutation baseline.
6. `changed-files-refresh`: upstream refresh with `--refresh-scope changed-files` on the cloned baseline.
7. `affected-neighborhood-refresh`: upstream refresh with `--refresh-scope affected-neighborhood` (trusted prior index, one graph hop in both directions) on the cloned baseline.
8. `full-refresh`: build a new complete post-mutation index.
9. Fallback behavior: if upstream applies a full rebuild instead of a requested partial scope, the treatment is recorded as `FALLBACK_FULL` with the upstream reason and its comparison is `not-comparable-as-partial-refresh`; it is never counted as partial-refresh evidence.
10. Assess affected-neighborhood evidence (Lab task relationship) and confirm it is symmetric across treatments, then run retrieval and deterministic fake-agent correctness for each treatment.
11. Produce exactly three comparisons against `full-refresh`: `stale-index`, `changed-files-refresh`, and `affected-neighborhood-refresh`. Other treatment pairs are not compared.
12. Persist scenario/treatment/comparison evidence in `incremental-change-staleness-execution.json` (schema `my-dev-kit-lab-incremental-change-staleness-execution-v2`) and build `report.json`, `report.txt`, and `report.html` from that persisted evidence only.
13. Cleanup: the disposable targets and indexes live in the plugin's own gitignored runtime root and are removed by the generic runner after the run.

**Steps:**

1. Run the experiment over all six canonical scenarios. PowerShell (source checkout):

   ```powershell
   npm run experiment:run -- `
     --experiment incremental-change-staleness `
     --out lab-output/incremental-change-staleness
   ```

   This runs all six scenarios in their canonical order, each with the four treatments in fixed order. Add `--case U1,L2` to narrow the selection to a subset of the six frozen scenario IDs, and `--kit-command "<command>"` to use a different my-dev-kit 1.12.5-or-later command. The installed equivalent is `my-dev-kit-lab experiment run --experiment incremental-change-staleness --out <dir>`.

2. Read the incremental-change-staleness section of `report.html` or `report.txt`, and use `report.json` (`report.incrementalChangeStaleness`) for machine-readable review.

**Expected outputs:** `incremental-change-staleness-execution.json`, `report.json`, `report.txt`, and `report.html` beneath the run output. Reports and the execution artifact contain bounded measurements only, never full source contents, complete graph objects, or full retrieved-context bodies.

**Failure handling:** a scenario whose lifecycle cannot reach a ready state (for example a controlled-mutation, baseline-bootstrap, or baseline-symmetry failure) is recorded as that scenario's own failed status with an explicit failure reason; it does not fabricate treatment evidence and does not stop other scenarios. Missing or partial correctness/required-file evidence is classified `inconclusive`, never silently treated as no regression.

**Completion:** the run reports `completed` (or a reviewed `partial` state), each ready scenario shows four treatments in the persisted order and three reference comparisons, the report's incremental-change-staleness section and limitations are present, and the packaged benchmark projects and scenario catalog remain unchanged. Interpret the results as scenario-scoped evidence: an applied partial refresh in one run does not guarantee the next run cannot fall back, and there is no `graph-diff` dependency, no numeric stale-risk score, no treatment winner, and no global safety verdict. Historical V1 artifacts from the two-treatment release remain readable.

**Reading the evidence (v0.9.6 implementation):** the staleness-specific bounded source path preserves Kit search ranking, considers at most 20 ranked primary files after a search limit of 40, enriches headers for at most the first eight eligible ranked files through line 24, and follows query-anchored test dependency roots at most two edges and eight additional source calls (including dependency headers). Every source call is at most 160 lines. Numbered source intervals must be verified; equivalent covered content is reused. Search candidates, successful source commands, verified source-region content, and an adequate full-refresh reference are distinct evidence states. File presence alone does not prove complete source-content support. Insufficient content remains unknown/inconclusive, and an inadequate reference cannot support a no-regression conclusion. The standard top-one retrieval path for other callers is unchanged. Synthetic fake-agent correctness remains separate from retrieved evidence.

Command provenance and cost are measured through existing runtime owners. Normal disposable runtime cleanup removes command logs; persisted telemetry may identify run-owned command-log paths that no longer exist after cleanup. Diagnostic transcript retention used during R5/R6 acceptance is task-local validation infrastructure, not a public CLI option. A valid comparison may remain inconclusive when the evidence does not justify a stronger result. See [METRICS.md](METRICS.md#incremental-change-and-staleness-evidence-v062).

**Installed-package validation:** the exact-tarball packed-package gate (`npm run verify:packed-package`) proves the installed CLI against the real registry package `@dailephd/my-dev-kit@1.12.5` for all six scenarios with all four treatments, requires both partial treatments to be applied without fallback, checks operational discrimination between changed-files and affected-neighborhood refresh, and keeps the canonical benchmarks and both installed packages immutable. In v0.9.5, it also reuses the installed producer's reference-aware comparison builder for all 18 comparisons and ordered reason codes, alongside the unchanged production artifact validator. Inadequate full-refresh required-file evidence stays unknown/inconclusive; a verifier pass establishes agreement, not a stronger scientific result. Historical packed runs apply only to their tested source/delta. It introduces no new plot, screenshot, or gallery item.

## Kit schema-3 compatibility and package-verification workflow (v0.9.4)

**Goal:** run the existing staleness experiment against a my-dev-kit that writes symbol-index schema `3`, and verify the package with either npm 11 or npm 12, from the v0.9.4 package or source checkout.

**Prerequisites:** Node 24 or later, `npm ci` and `npm run build` completed, and a my-dev-kit command to test. A custom command must be my-dev-kit 1.12.5 or later.

**Steps:**

1. Run the experiment with the my-dev-kit candidate and an output directory outside the inspected sources. PowerShell:

   ```powershell
   npm run experiment:run -- `
     --experiment incremental-change-staleness `
     --kit-command "node C:\path\to\my-dev-kit\dist\cli.js" `
     --out lab-output\staleness-kit-candidate
   ```

   `C:\path\to\my-dev-kit` is a placeholder: substitute the directory of your built my-dev-kit checkout or installed `@dailephd/my-dev-kit` package. The executable is that package's `dist/cli.js` (its declared `bin` entry); there is no `bin/cli.js`. Check it first with `node <path>\dist\cli.js --version`.

   Schema `2` and `3` are detected from the built index; do not look for a schema option. The default `--kit-command` is unchanged.
2. Read `report.txt` or `report.json`. Confirm all selected scenarios are `ready`, each shows four treatments in the persisted order, and each partial treatment shows requested versus applied scope. A `FALLBACK_FULL` treatment is not partial-refresh evidence.
3. Interpret qualified identities: a `symbolq:` node ID is the persisted identity. Several same-name symbols in one file are separate seeds. An `ambiguous` mapping means a simple name matched several candidates; resolve it by naming the persisted node ID instead of choosing one. An unresolved symbol (missing identity, wrong node kind, wrong file, or absent from the graph) makes the seed-mapping status `partial` instead of `complete`; it is not a pass.
4. For a bounded compatibility smoke that does not touch your project, add `--case U1,L2` to step 1. The experiment is self-only and works on disposable copies of the bundled benchmark projects.
5. Validate the package contents: `npm run security:package`.
6. Run the exact-tarball gate and record both signals. PowerShell:

   ```powershell
   node scripts/verify-packed-package.mjs *> verify-packed.log
   $LASTEXITCODE
   Select-String -Path verify-packed.log -Pattern 'PACKED_PACKAGE_VERDICT'
   ```

   `npm run verify:packed-package` behaves the same. A pass is exit code 0 and `PACKED_PACKAGE_VERDICT: PASS`; anything else, including a FAIL marker with exit code 0, is a failing gate.

**Expected outputs:** the staleness execution artifact and reports (names and schemas unchanged); the verifier log with its final verdict line.

**Failures:** an unsupported symbol-index schema, a malformed or multi-package `npm pack` inventory, or an unsafe inventory path fails explicitly. A missing build fails the verifier with `FAILED_GATE: BUILD_REQUIRED`.

**Test environment:** use the task-authorized short temporary root and its canonical physical spelling for `TEMP`, `TMP`, and `TMPDIR`; keep package caches and command output in their approved locations. Disposable CommonJS scripts need their own package scope, and non-Git fixtures need bounded Git discovery. The v0.9.5 fixtures establish these boundaries; an in-checkout temporary root alone does not establish isolation. Very long Windows paths still fail closed.

For focused validation, select exact current test paths. Canonical Vitest configuration excludes generated `t/`, `tmp/`, workflow checkouts, reports and other existing output roots while retaining canonical `tests/benchmarks` tests. Benchmark-project test files are corpus inputs, not Lab test modules. Use `--no-cache --configLoader runner` when required to prevent generated runner state outside the authorized task output. Verify the complete collection before calling a run canonical; focused selection is not a full-suite substitute. Preserve each run's actual source SHA, command, collection and result; never attribute ancestor results to a later documentation commit.

The accepted Gate 5 infrastructure uses command-local `git -c core.longpaths=true` for local repository and target-snapshot reads, without changing global Git configuration. Synthetic staging handles Windows namespace paths through its existing allocator. Campaign sandboxes use compact project-contained runtime paths while durable epoch identity and recovery references remain intact. These corrections do not remove Windows path limits. Keep test-generated output, npm cache/logs, and `TEMP`/`TMP`/`TMPDIR` within the authorized project-owned task boundary; retain earlier evidence and do not set npm `logs-max` to zero.

Adversarial `--out`/`--index` witnesses must remain inside disposable project-contained enclosures, including intentionally unsafe destinations and protected sentinels. Inspect the current test source before launching validation; do not probe drive-root/system paths or execute historical test copies to establish containment.

**Completion:** staleness reports show the schema-3 identities as described above, `npm run security:package` passes, and the packed-package verifier ends with exit code 0 and `PACKED_PACKAGE_VERDICT: PASS`.

## Context-window scaling experiment (v0.7.0)

**Status:** released in v0.7.0; the synthetic-repository input (`--synthetic-config`) was added in v0.7.1, and the local-repository mode was added in v0.7.2 and remains available in the current release. By default this plugin uses a bundled four-case catalog and fixed self target and does not accept real-agent campaign options; an external `--target` is accepted only together with `--local-subject-config`.

**Goal:** compare the measured raw-full-file and my-dev-kit-guided contexts at the same selected estimated-token budgets, and preserve fit, deterministic correctness/success, and omitted expected relevant-file evidence.

**Steps (source checkout):**

```powershell
npm run experiment:run -- `
  --experiment context-window-scaling `
  --context-budgets 8k,16k,32k,64k `
  --kit-command "npx @dailephd/my-dev-kit@latest" `
  --out lab-output/context-window-scaling

npm run generate-experiment-plots -- `
  --experiment lab-output/context-window-scaling `
  --out lab-output/context-window-scaling-plots
```

To run the same experiment over caller-supplied deterministic synthetic repositories instead of the bundled corpus, add `--synthetic-config <path>` (a `SyntheticRepositoryConfigV1` JSON file; relative paths resolve against the invocation directory; mutually exclusive with `--case`). The synthetic workflow is: config -> deterministic planning -> deterministic materialization -> per-case manifest verification -> `EvaluationCase` construction -> the existing raw-full-file and my-dev-kit-guided context construction -> existing budget evaluation -> the existing artifact, reports, and plots. An invalid or infeasible config or a materialization collision exits 1 before any artifact or report is written. Repositories are generated beneath `<run output>/synthetic-repositories/<case-id>/` (`repository/` plus `synthetic-repository-manifest.json`) and are disposable runtime output (re-running with the same config and output directory reuses an identical materialization and fails on a conflicting one); the bundled fixed corpus is untouched and the scientific semantics below are unchanged. The installed equivalents are `my-dev-kit-lab experiment run --experiment context-window-scaling [--case <ids> | --synthetic-config <path>] [--context-budgets <values>] [--kit-command <command>] [--out <dir>]` and `my-dev-kit-lab plots generate --experiment <run dir> --out <plots dir>`. The default budget set is 8k/16k/32k/64k; positive integer custom values are accepted. Duplicates after normalization are rejected.

**Local-repository workflow (v0.7.2):** to run the same experiment over your own local Git repository:

1. Choose a local Git worktree root with at least one commit. The Lab will not modify it.
2. Write a `LocalRepositorySubjectConfigV1` JSON file with a `subjectId` and one or more cases (see [COMMANDS.md](COMMANDS.md#context-window-scaling-released-in-v070---synthetic-config-added-in-v071-local-repository-mode-added-in-v072)). Keep it outside the repository.
3. Choose an output directory outside the repository.
4. Run the experiment:

```powershell
my-dev-kit-lab experiment run `
  --experiment context-window-scaling `
  --target <local-git-repository> `
  --local-subject-config <path-to-local-subject-config.json> `
  --out <run-directory-outside-the-repository>
```

5. Inspect `local-repository-subject-manifest.json`, `report.json`, `report.txt`, `report.html`, and `context-window-scaling-execution.json`.
6. Read file identities correctly: `<redacted file N>` means a file identity existed and was intentionally withheld from durable output. It does not mean zero files; counts are exact, an empty list still means no files, and `null` still means unavailable.

**Local-repository failure semantics:** a failed run exits nonzero and prints a bounded error with no repository path or file names. It writes no report, execution artifact, or manifest, and the private scratch state is removed. If the run detects that the repository changed, it fails and does not revert the change, so you can inspect it.

**Expected outputs:** `context-window-scaling-execution.json` and the plugin `report.json`, `report.txt`, and `report.html` beneath the run output. Plot output contains `plot-data.json`, `plots-summary.json`, and exactly `context-window-scaling-context-size.svg`, `context-window-scaling-success-rate-by-budget.svg`, and `context-window-scaling-correctness-by-budget.svg` under `charts/`.

**Interpretation and limits:** each treatment context is constructed once. Budgets classify that measured context; they do not truncate or rebuild it, change retrieval, or configure a model. Estimated tokens use `ceil(characters / 4)`. `context-too-large` is an expected unsuccessful budget cell, not an operational run failure; correctness is unavailable for that cell and the cell remains in the success-rate denominator. Deterministic fake-agent correctness is context-independent, so the run does not demonstrate semantic sensitivity to context differences or real-provider behavior. Omitted relevant files are benchmark expected files not observed in a treatment's context; this is not precision/recall. The plugin adds no dedicated gallery or screenshot integration.

**Plot input selection:** `plots generate` detects `context-window-scaling-execution.json`. If both that artifact and warm-index evidence appear in one directory, generation fails as ambiguous; it does not choose a plugin by precedence.

**Completion:** review fit and unavailable counts, per-budget success/correctness/utilization, omitted-file evidence and fixed limitations in the report. Confirm all three plots exist and treat their values as scoped deterministic benchmark evidence.

## Retrieval precision/recall experiment (v0.8.0)

**Status:** released in v0.8.0. This workflow is available from the source checkout and the installed package.

**Goal:** measure, without any agent, whether my-dev-kit retrieval returns the files, symbols, and facts a case requires and how much irrelevant context it returns with them.

**Bundled workflow (source checkout):**

1. Optionally choose case or benchmark-project filters (`--case`, `--benchmark-project`); the default is the bundled 12-case corpus over two benchmark projects.
2. The run builds one my-dev-kit index per benchmark project.
3. For each case it executes the existing search, lookup, slice, and source lifecycle for the top search candidate.
4. It compares the retrieved files and symbols with the case answer key.
5. It calculates the deterministic metrics (file and symbol precision and recall, fact coverage, irrelevant context ratio, retrieved token count, and the missed files, symbols, and facts).
6. It aggregates the available per-case evidence.
7. It writes `retrieval-precision-recall-execution.json`.
8. It renders `report.json`, `report.html`, and `report.txt` from that persisted evidence.

```powershell
npm run experiment:run -- `
  --experiment retrieval-precision-recall `
  --kit-command "npx @dailephd/my-dev-kit@latest" `
  --out lab-output/retrieval-precision-recall
```

No agent is invoked, so the result does not depend on a provider. For a deterministic offline check, pass `--kit-command "node tests/fixtures/fake-my-dev-kit-cli.js"` and one `--case`; that confirms the command and output shape, not retrieval quality.

**External-local workflow:** to run the same measurement over your own local Git repository, write a `LocalRepositorySubjectConfigV1` file whose cases carry a complete answer key (see [COMMANDS.md](COMMANDS.md#retrieval-precision-recall-v080)) and run:

```powershell
npm run experiment:run -- `
  --experiment retrieval-precision-recall `
  --target <local-git-repository> `
  --local-subject-config <path-to-local-subject-config.json> `
  --out <run-directory-outside-the-repository>
```

The run proceeds in this order:

1. Load the subject and validate each case's ground truth.
2. Check that the output root is outside the repository.
3. Capture a before snapshot of the eligible files.
4. Create private scratch outside the repository and derive safe index exclusions (Git-ignored and oversized files).
5. Build one index per case from its exact `sourceRoots`.
6. Run the retrieval lifecycle.
7. Check that retrieval stayed inside the eligible file universe.
8. Calculate the metrics.
9. Capture an after snapshot and compare it with the first.
10. Remove the private scratch.
11. Project durable output to redacted identities.
12. Persist the execution artifact, `local-repository-subject-manifest.json`, and the reports.

**Failure semantics:** if any case fails a safety or execution check, the entire run fails and exits nonzero; no normal artifact, report, or manifest family is written, and the scratch is removed. The repository is never modified, and a detected change fails the run and is not reverted.

**Interpretation and limits:** the measures are set-based, not ranked. They are evidence about the executed cases only. The lifecycle expands only the top search candidate. No retrieval-strategy comparison, ranking, winner, or composite score exists in v0.8.0. In external-local output, `<redacted file N>`, `<redacted symbol N>`, and `<redacted fact N>` mean an identity existed and was withheld, not that the list is empty. The console summary of a successful run can still show the physical output directory even though durable files redact it. Very long platform paths can fail cleanly instead of running.

**Completion:** review the available, unavailable, and not-applicable counts, the per-case missed files, symbols, and facts, and the irrelevant context ratio in the report. See [METRICS.md](METRICS.md#retrieval-precisionrecall-evidence-v080) for exact definitions.

## Retrieval query strategy comparison experiment (v0.8.1)

**Status:** released in v0.8.1. This workflow is available from the source checkout and remains available in the current installed package.

**Goal:** compare deterministic ways of asking my-dev-kit for relevant repository context without invoking coding agents, using the `retrieval-query-strategy-comparison` plugin.

**Bundled workflow (source checkout):**

1. Optionally choose case or benchmark-project filters (`--case`, `--benchmark-project`); the default is the bundled 12-case corpus. Filters narrow cases or projects and preserve corpus order; they never narrow strategies, and there is no `--strategies` option.
2. The run selects the bundled cases and groups them by benchmark project.
3. It builds one base index per benchmark project.
4. For each case it executes all seven strategies in canonical order: `keyword-search`, `symbol-lookup`, `graph-neighborhood`, `source-slice`, `data-model-graph`, `model-view-lineage`, and `combined-graph-guided`.
5. The two semantic treatments (`data-model-graph`, `model-view-lineage`) each use a private copy of the project's base index, so one treatment cannot change another's index.
6. It collects strategy-neutral identity evidence for every treatment.
7. It calculates retrieval quality and balanced F1 for each treatment.
8. It requires matched complete cases for any aggregate comparison: a case contributes only if all seven strategies have file F1, symbol F1, fact coverage, and a token count.
9. It aggregates by the `overall`, `localized`, `cross-module`, and `broad-change` scopes.
10. It calculates the Pareto front for each scope.
11. It writes `retrieval-query-strategy-comparison-execution.json`.
12. It writes `retrieval-query-strategy-comparison-analysis.json`.
13. It writes `report.json`, `report.txt`, and `report.html` from the already-calculated analysis.

```powershell
npm run experiment:run -- `
  --experiment retrieval-query-strategy-comparison `
  --case warm-medium-complete-idempotent `
  --kit-command "npx @dailephd/my-dev-kit@latest" `
  --out lab-output/retrieval-query-strategy-comparison
```

No agent is invoked, so the result does not depend on a provider.

**External-local workflow:** to run the same comparison over your own local Git repository, write a `LocalRepositorySubjectConfigV1` file whose cases carry a complete answer key (see [COMMANDS.md](COMMANDS.md#retrieval-query-strategy-comparison-v081)) and run:

```powershell
npm run experiment:run -- `
  --experiment retrieval-query-strategy-comparison `
  --target <local-git-repository> `
  --local-subject-config <path-to-local-subject-config.json> `
  --out <run-directory-outside-the-repository>
```

The run proceeds in this order:

1. Validate the subject and the output root, which must be outside the repository.
2. Derive the exact exclusions (Git-ignored and oversized files).
3. Validate each case's ground truth.
4. Capture a before snapshot of the eligible files.
5. Create private scratch outside the repository.
6. Build one private base index per configured case from that case's exact `sourceRoots`.
7. Execute the seven treatments for that case from its base index; the semantic treatments use isolated copies.
8. Check that every exposed file identity is inside the eligible file universe.
9. Capture an after snapshot and compare it with the first.
10. Remove the private scratch.
11. Calculate the scientific analysis using the real identities.
12. Project the durable evidence to redacted identities and assert that no private value survived.
13. Persist the execution artifact, the analysis artifact, and `local-repository-subject-manifest.json`, then render the reports.

External mode differs from bundled mode in one important way: it builds one base index per configured case, not one per project, because each case owns its exact `sourceRoots`. Cases are never grouped by subject or project name.

**Failure semantics:** if any safety, immutability, or privacy gate fails, the run exits nonzero with a bounded safe description and writes no normal artifact, report, or manifest family; the scratch is removed, the repository is never modified, and a detected change is not reverted. A single treatment that fails or returns partial evidence is recorded as measurement evidence and does not fail the run.

**Interpreting results:** each scope receives one interpretation.

- `unique-best`: exactly one strategy is the only nondominated strategy on the four primary objectives (mean file F1, mean symbol F1, mean fact coverage, and mean retrieved tokens).
- `tradeoff`: several strategies remain nondominated, so there is no single best strategy. Compare them on the four objectives instead.
- `unavailable`: the scope has no matched complete cases.

The Pareto-front list is in canonical strategy order. Do not treat the first entry as the best strategy. The measures are evidence about the executed cases only; the retrieved token count is a context-size estimate.

**Validation boundary:** the v0.8.1 implementation, its release-transition proof, pre-release readiness, and release preparation are complete. This experiment workflow is a measurement procedure, not a release gate.

**Completion:** review the per-scope interpretation, the Pareto fronts, the matched and excluded case counts, and the per-case treatment metrics in the report. See [METRICS.md](METRICS.md#retrieval-query-strategy-comparison-metrics-v081) for exact definitions.

## Context-pack generation experiment

**Status:** released in v0.8.2 and available in the current package.

**Goal:** measure reproducible, auditable task-specific context packs against raw full-file context using the registered `context-pack-generation` experiment plugin. Both treatments (`raw-full-file`, `context-pack`) always run in that order for every selected case.

**Bundled workflow:**

1. Load the frozen 12-case corpus and selected benchmark project profiles; `--case` and `--benchmark-project` only narrow the cases.
2. Build a call-graph-enabled my-dev-kit index per benchmark project.
3. Run the raw-full-file baseline for each selected case.
4. Retrieve bounded evidence and compose the context pack from task summary, relevant files and symbols, bounded source slices, call relationships, tests, and evidence notes.
5. Calculate existing retrieval coverage metrics, estimated context size, and paired raw-versus-pack tokens saved, percent saved, and objective deltas.
6. Persist execution and analysis artifacts, per-case context-pack artifacts, and JSON/text/HTML reports with a bounded pack preview.

Example:

```powershell
npm run experiment:run -- `
  --experiment context-pack-generation `
  --case warm-medium-complete-idempotent `
  --kit-command "npx @dailephd/my-dev-kit@latest" `
  --out lab-output/context-pack-generation
```

**External-local workflow:** supply `--target <local-git-repository>` and `--local-subject-config <path>` together; output must be outside the target repository. The configured cases provide their ground truth. Execution follows this order:

```text
validate safe seam
  -> target snapshot
  -> private scratch
  -> real-identity science
  -> eligible-universe check
  -> target immutability check
  -> privacy projection
  -> privacy assertion
  -> projected persistence
  -> redacted report preview
```

The repository remains read-only. Privacy projection happens after metrics are calculated on real identities. External-local runs persist no pack body; durable output and report previews redact private identities. A safety, execution, immutability, or privacy failure fails the run without writing the normal durable artifact/report family.

**Interpretation:** coverage uses the existing fact, file, and symbol measures; estimated tokens are a context-size estimate. The report compares paired raw and pack size and objectives without a composite winner or ranking. Tests and call relationships are descriptive because the frozen answer key does not provide expected test or call-edge identities. See [COMMANDS.md](COMMANDS.md#context-pack-generation-v082) and [METRICS.md](METRICS.md#context-pack-generation-metrics-v082).

## Agent-success-rate evaluation (v0.9.0)

**Status:** shipped in v0.9.0. These workflows run from the installed CLI (`my-dev-kit-lab experiment run --experiment agent-success-rate ...`) or from a built source checkout (`npm run build` first, then `node dist/scripts/cli.js experiment run --experiment agent-success-rate ...`).

**Goal:** measure whether an implementation patch resolves a controlled benchmark task, under two source-context treatments (`raw-full-file` and `context-pack`), using trusted checks on the actual changed repository state. Command syntax is in [COMMANDS.md](COMMANDS.md#agent-success-rate-v090); metric definitions are in [METRICS.md](METRICS.md#agent-success-rate-metrics-v090).

### A. Deterministic evaluation (default)

**Prerequisites:** a built checkout; no provider, network, or agent installation is needed.

```text
node dist/scripts/cli.js experiment run --experiment agent-success-rate --out lab-output/agent-success-rate
node dist/scripts/cli.js experiment run --experiment agent-success-rate --case asr-board-title-normalization --out lab-output/agent-success-rate-one
```

1. Select tasks from the bundled six-task catalog (two localized, two cross-module, two broad-change tasks over the `agent-success-task-board-node` and `agent-success-inventory-node` projects). `--case` and `--benchmark-project` narrow the selection without reordering it.
2. For each task and each treatment, create a fresh disposable copy of the benchmark project with a throwaway Git baseline; the canonical project is never modified.
3. Verify the unmodified baseline: it is evaluable only when at least one task check fails (there is something to fix), every regression check passes, and no check timed out or errored. A task whose baseline is not evaluable is excluded from rates and reported as such.
4. Apply the task's reference patch through the same patch pipeline that real-agent patches use, capture the changed files, and run the trusted task and regression checks.
5. Write the execution and analysis artifacts, the patch artifacts under `diffs/`, and the JSON, HTML, and text reports; remove the disposable copies.

**Outputs:** `agent-success-rate-execution.json`, `agent-success-rate-analysis.json`, `report.json`, `report.html`, `report.txt`, and `diffs/`.

**Interpretation:** both treatments receive the same reference patch, so the run validates the evaluation pipeline and the benchmark corpus only. It does not measure agent ability or context effectiveness; `contextEffectEvaluated` is `false`, agent duration and provider tokens are unavailable, and any difference between the treatments is a pipeline diagnostic.

### B. Real-agent evaluation (explicit opt-in)

**Prerequisites:** a locally installed and authenticated `codex` or `claude` command and a resolvable my-dev-kit command for `context-pack` retrieval (default `npx @dailephd/my-dev-kit@latest`). A real run can consume paid provider quota; the Lab never selects a provider on its own.

```text
node dist/scripts/cli.js experiment run --experiment agent-success-rate --agent codex --include-real-agents --case asr-board-title-normalization --out lab-output/agent-success-rate-codex
node dist/scripts/cli.js experiment run --experiment agent-success-rate --agent claude --include-real-agents --repair-attempts 2 --timeout-ms 600000 --out lab-output/agent-success-rate-claude
```

1. Select exactly one provider and pass both `--agent` and `--include-real-agents`.
2. Generate each treatment's source-only context in the disposable copy: the raw treatment supplies full files, and the `context-pack` treatment supplies a bounded pack selected through my-dev-kit retrieval. Tests, trusted checks, behavior-fact definitions, reference patches, and fixture notes are never supplied.
3. Invoke the provider in an empty neutral temporary directory with the prompt on standard input. The provider returns a proposed unified diff; it does not edit the benchmark project.
4. Extract the diff, validate it against the patch policy (allowed paths only, no protected files), check it with Git, and apply it to a fresh disposable copy. A rejected patch is an implementation failure, distinct from an infrastructure failure.
5. Run the trusted task and regression checks, verify protected-file integrity, capture the changed files, and compute edit-scope, blast-radius, duration, and (when reported by the provider) token metrics.
6. With `--repair-attempts 1` or `2`, a repair attempt follows an evaluable implementation failure only. It uses a **new clean disposable copy**, a fixed-category outcome description, and the untrusted previous diff; test output, check names, and expected edits are not echoed. The total never exceeds three attempts per treatment.
7. Inspect `agent-success-rate-analysis.json` and the report: initial-attempt success and final success are separate measurements, and a repaired success is never counted as an initial success.

**Failures that do not trigger a repair:** provider unavailable, limit reached, timeout, failure, or empty answer; an unavailable context; an invalid baseline; sandbox, cleanup, or integrity-proof failures; and any other infrastructure failure. These leave the treatment's verdict unavailable rather than counting it as a failed attempt.

**Preserved evidence:** `contexts/` (the supplied context), `agents/` (per-attempt provider evidence), and `diffs/` (proposed and applied patches). The Lab removes only the disposable directories it created, after checking that it owns them; a cleanup failure is reported rather than hidden.

**Unavailable metrics:** a measurement that could not be made (for example provider tokens when the provider reports no usage) is recorded as unavailable with a reason, never as zero.

**Paths and non-destructive behavior:** artifacts and disposable copies live beneath the output directory (beneath the workspace for an installed CLI). A very long output path can make the operating system refuse to start Git or checks in the disposable copy; the run then ends as a controlled infrastructure failure that reports the working-directory length and never reports success. Choose a shorter `--out` in that case. The Lab does not shorten or relocate a path you supplied.

**Campaign extension (v0.9.1):** explicit campaign creation, one-case execution, validated resume, verified completed-unit reuse, provider-limit pause, and explicitly authorized bounded continuation are available through the agent-success-rate campaign command. See the campaign lifecycle below. Automatic background scheduling and quota-reset polling are not provided.

**Completion:** the run is complete when the reports and both scientific artifacts exist and the process exits `0`. Results are descriptive for a finite controlled corpus; no winner, ranking, composite score, or significance claim is produced.

### Prompt-template comparison (v0.9.3 release)

Run two real-agent campaigns that differ only in prompt template (for example `legacy-diff-v1` and `strict-diff-v1`) with the same provider, corpus, treatments, repair allowance and timeout, then compare the persisted outputs:

```bash
my-dev-kit-lab report compare-prompts --baseline <baseline-run-root> --candidate <candidate-run-root> --out <comparison-root>
```

Open `prompt-template-comparison.html`, or add `--source <comparison-root>` to `gallery build`. A `NOT_VERIFIED` behavioral-improvement status is expected until a separately authorized paired real-provider smoke has produced compatible evidence; this empirical outcome is not a v0.9.3 release-readiness gate. The comparison itself performs no provider call.

### Campaign lifecycle (v0.9.1)

Select cases and the fixed raw-full-file/context-pack treatments, then choose deterministic fixture execution or explicitly opt into Codex/Claude with `--include-real-agents`. A new campaign validates inputs and provider authorization, establishes content-based campaign identity, and writes an initial checkpoint before dispatch. Execute a selected workload or one case; each treatment is durably completed with its evidence and supporting artifacts before later work proceeds.

For continuation, invoke explicit resume with the expected checkpoint revision. The runner validates identity, immutable history, completed evidence, and artifact digests, then reuses verified completed units and continues pending work. A known provider limit pauses the campaign; continuation requires explicit authorization for the exact case, treatment, epoch, and revision. At most two execution epochs are supported per treatment. An uncertain invocation is not automatically replayed; resolve it through the supported explicit recovery contract. Version 1 checkpoints remain readable but unfinished v1 campaigns are not automatically migrated.

Review the versioned campaign progress JSON/HTML/text snapshots for operational counts and metric-specific evidence quality. They do not claim complete scientific results. After all selected work is validated and finalized, review the existing execution, analysis, and `report.json`/`report.html`/`report.txt` scientific outputs. Missing telemetry is unavailable evidence, not a task failure; a completed trusted-check failure remains a valid task outcome. There is no background scheduling or quota-reset polling.

## Real-agent warm-index campaign (v0.5.2)

Available in the installed v0.5.2 CLI. This is a distinct campaign path through the `warm-index-reuse` plugin, separate from the generic `context-strategy-comparison` campaign described in "Real-agent campaign" above; it reuses the warm-index runtime described in "Warm-index reuse experiment" above rather than the agent-matrix path.

**Goal:** run the bundled production warm-index corpus against a single real Codex or Claude provider, reusing one prepared index per benchmark project, and produce the resulting report, plots, screenshot, and gallery presentation from a single command.

**Prerequisites:** install dependencies, run `npm run build`, and configure the local Codex or Claude CLI required by the selected preset. Confirm provider usage capacity before running a full campaign.

**Starting state:** the output directory is new or empty; no `--target` is supplied (campaigns run only against the bundled synthetic benchmark projects, not an explicit local project).

**Lifecycle:**

```
select preset (codex-full | claude-full | codex-timeout-isolation)
  -> preset resolves corpus, single agent, and timeout policy
  -> per project: build exactly one index (unchanged v0.5.0 execution layer)
  -> per task side with context evidence: one real-agent evaluation (Codex JSONL / Claude JSON stdin transport)
  -> outcome classification (completed / failed / invalid-output / agent-unavailable / agent-limit-reached / timeout)
  -> metrics calculated once (unchanged metrics owner)
  -> on a completed run: report -> plots -> screenshot -> gallery presentation
```

**Steps:**

```text
my-dev-kit-lab experiment run --experiment warm-index-reuse --campaign codex-full --include-real-agents --out lab-output/warm-index-campaign
```

Use `--campaign claude-full` for the Claude preset, or `--campaign codex-timeout-isolation` to exercise bounded-timeout behavior. `--case <ids>` narrows the run to specific tasks within the preset's corpus; `--target`, `--cases`, and `--project-profiles` are rejected because the preset owns the corpus and project profiles.

**Expected outputs:** the same `warm-index-execution.json`, `indexes/<project>/`, `commands/<project>/`, and plugin reports as an ordinary warm-index run, plus — only when the run status is `completed` — the standard report/plots/screenshot pipeline and a bounded 3-item campaign gallery (report, plots, bounded `warm-index-execution.json` evidence) with relative paths and no raw agent stdout/stderr/telemetry. The report screenshot is best-effort presentation evidence: when captured, it is attached to the report gallery item; when skipped or failed, no screenshot path is claimed and the warning/error is retained.

**Failure handling:** each task side's agent outcome is classified explicitly; `failed`, `invalid-output`, `agent-unavailable`, `agent-limit-reached`, and `timeout` are all reported rather than defaulted to success or silently dropped, and unavailable or partial token evidence is reported separately from the outcome status. A `partial` or `failed` run status does not trigger presentation (report/plots/screenshot/gallery); presentation runs only for a `completed` run. Screenshot status remains `captured`, `skipped`, or `failed`; skipped or failed screenshot capture is nonfatal by itself and does not change an otherwise successful campaign's exit code. A failed capture remains visibly failed with its error preserved and no fabricated PNG. Report, plot, gallery, execution, or campaign failures remain fatal.

**Completion:** the run reports `completed`, the warm-index section and campaign agent evidence are present in the report, and — for a completed run — the campaign gallery exists with its three expected items.

## Stage-context strategy evaluation (v0.4.3)

**Goal:** deterministically evaluate one of the six new stage-context strategies against explicit artifact inputs and an explicit expectation fixture, through the same `context-strategy-comparison` plugin.

**Prerequisites and starting state:** build the repository; supply explicit `v043StrategyInputs` programmatic configuration (expectations fixture path plus the artifact paths the selected strategy requires) — there is no CLI flag for these paths.

**Steps (implemented sequence):**

1. Read explicit artifact inputs (context capsule, retrieval-audit record, and/or `WorkflowInstructionPacket`) through the exact readers in `src/evaluation/upstreamArtifacts`.
2. Validate exact artifact schemas; unsupported schema majors or malformed input fail explicitly rather than being silently reinterpreted.
3. Validate the `StageContextExpectationFixtureV1` expectation fixture.
4. Execute the selected strategy and assemble its payload.
5. Collect observed evidence from the payload.
6. Match observed evidence against the expectation fixture's required/allowed/forbidden evidence.
7. Calculate evidence-centered metrics (recall, coverage, inclusion, responsibility mapping, state comparisons, context size).
8. Capture target-immutability before/after snapshots when target-immutability configuration is supplied.
9. Repeat runs (1 through 10) when a `repeatCount` greater than 1 is configured.
10. Calculate repeated-run determinism from the repeated runs.
11. Build the bounded `report.json`, `report.html`, and `report.txt` reports through the existing plugin report system.

**Expected behavior and outputs:** the target is never modified; missing upstream evidence is reported as `unavailable`, never coerced to zero; the report contains no composite score, grade, ranking, or winning strategy.

**Failure handling:** malformed artifacts or unsupported schema majors fail clearly. A detected target mutation is reported as a mutation, not auto-repaired or reset.

**Completion:** the bounded report reflects the selected strategy's execution, evaluation, and (when configured) run-assurance results. This workflow does not have a CLI entrypoint; all inputs are supplied programmatically. `v0.4.3` published this workflow and completed the pre-release readiness, cross-platform, security, and code-rot workflow before publication; see [ROADMAP.md](ROADMAP.md).

## Producer-readiness bridge evaluation (v0.4.4)

**Goal:** deterministically evaluate owner, allocation, truncation-cause, supplemental/raw agreement, readiness-agreement, and criticality-overlay evidence for the `combined-bounded-stage-context` strategy, without reproducing upstream producer or orchestrator-readiness policy.

**Prerequisites and starting state:** build the repository; supply the same `combined-bounded-stage-context` strategy input as `v0.4.3`, optionally extended with the implementation/test-context packet and retrieval-report file paths and a readiness plain object — there is no CLI flag for any of these inputs.

**Steps (implemented sequence):**

1. Load the same raw `ContextCapsule`/`RetrievalAuditRecord`/`WorkflowInstructionPacket` artifacts as `v0.4.3`.
2. When supplied, read the implementation/test-context packet and retrieval-report files through the `v0.4.4` supplemental readers (`src/evaluation/upstreamArtifacts`); when supplied, validate the readiness plain object through `validateOrchestratorContextReadinessResultV1` — never from a file, since the frozen orchestrator commit exposes no on-disk readiness artifact.
3. Run the existing `v0.4.3` stage-context evaluation unchanged.
4. Run the additive producer-readiness bridge evaluator (`evaluateProducerReadinessBridge`) once per run, composing the `v0.4.4` metric calculators over already-loaded evidence.
5. Capture target-immutability and repeated-run determinism exactly as `v0.4.3` does, now also covering the bridge result.
6. Build the same bounded `report.json`, `report.html`, and `report.txt` reports, with an additive, optional producer-readiness bridge section.

**Expected behavior and outputs:** absent supplemental/readiness inputs leave the bridge section reporting `not-applicable`/`unavailable` per metric rather than inventing evidence; existing `v0.4.3` strategies and reports are unaffected when no bridge inputs are supplied; the report contains no composite score, grade, ranking, or winning strategy; readiness, producer parity, owner selection, and allocation are never recomputed.

**Failure handling:** a supplied-but-unreadable supplemental path or an invalid readiness object fails the strategy execution clearly, the same way a malformed raw artifact does.

**Completion:** the bounded report reflects the selected strategy's execution, evaluation, and producer-readiness bridge evaluation. This workflow is released in v0.4.4 after upstream verification, PR, CI, merge, tag, GitHub Release, and npm publish. All release documentation is in final post-publication state. See [CURRENT_STATE.md](CURRENT_STATE.md) and [ROADMAP.md](ROADMAP.md).

## Context-integrity evaluation (v0.4.5)

**Goal:** deterministically evaluate agreement between condition-aware producer evidence (mirrored from the published `my-dev-kit` `v1.10.4` contract) and orchestrator run-integrity evidence (mirrored from the published `my-dev-kit-orchestrator` `v1.2.3` contract) for a fixed request/target/index identity, using a frozen regression fixture pair, without reimplementing either upstream project's policy.

**Prerequisites and starting state:** build the repository. This workflow has no configurable CLI entrypoint; it runs through tests and through `npm run report:context-integrity-smoke` (a fixed, argument-less script that calls the underlying evaluation functions directly with the frozen fixture paths for manual report inspection).

**Steps (implemented sequence):**

1. Load the fixture manifest (`failed-run` or `corrected-replay`) and verify tracked fixture file SHA-256 hashes against the manifest through `src/evaluation/ecosystemFixtures`.
2. Parse the condition-aware `ContextCapsule`/`RetrievalAuditRecord` producer evidence through the exact `v0.4.5` readers in `src/evaluation/upstreamArtifacts`.
3. Validate the loaded capsule/audit evidence against the same consistency selectors `v0.4.3`/`v0.4.4` use.
4. Calculate allocation, spillover, and condition-coverage metrics from the parsed producer evidence.
5. Parse the mirrored orchestrator run-integrity evidence (`RunIntegrityGateResult`, `JudgeIntegrityResult`, `FinalReportEligibilityResult`, and the `artifact-state.json` lifecycle record) through the `v0.4.5` orchestrator readers and selectors.
6. Calculate agreement between the producer evidence and the run-integrity evidence for each defined comparison pair, using the shared `AgreementOutcomeV1` vocabulary (`agreement` / `contradiction` / `insufficient-evidence` / `unsupported-legacy-evidence` / `not-applicable`).
7. Calculate the end-to-end agreement category from the individual agreement results.
8. Verify determinism by repeating the evaluation (reusing `calculateStageContextDeterminism`) and comparing canonicalized results.
9. Verify fixture self-immutability by re-running hash verification against the frozen fixture bytes.
10. Build the bounded `ContextIntegrityReportV1` JSON, text, and HTML reports through `buildContextIntegrityReport` and the corresponding renderers in `src/report/experiments`.

**Expected behavior and outputs:** the `failed-run` fixture evaluates to `contradiction-present` end-to-end and preserves real evidence of judge/lifecycle contradictions; the `corrected-replay` fixture evaluates to `full-agreement`; missing or legacy-incompatible evidence (e.g. no `roleConditionCoverage` on the failed-run producer) is reported as `unsupported-legacy-evidence`/`unavailable`, never coerced into agreement or zero; no composite score, grade, ranking, or winner is produced. The corrected-replay fixture and any report or document describing it must state that it is a hand-distilled representation of the validated `v1.10.4`/`v1.2.3` contracts, not a live capture of a complete ten-stage workflow and not proof that every future run will behave identically.

**Failure handling:** a hash-verification failure or malformed fixture manifest fails the load step clearly rather than falling back to unverified bytes. A missing or malformed piece of evidence produces an `unavailable`/`insufficient-evidence` agreement result rather than a fabricated agreement or contradiction.

**Completion:** the bounded report reflects hash-verified, deterministic evaluation of the selected fixture, and the underlying fixture bytes and recorded hashes are unchanged by evaluation. This workflow was released in v0.4.5 after individual readiness, coordinated cross-repository validation, published-upstream revalidation, release validation, tagging, GitHub Release creation, and npm publication. See [CURRENT_STATE.md](CURRENT_STATE.md) and [ROADMAP.md](ROADMAP.md).

## Real-agent campaign

**Goal:** run matched Codex or Claude trials while preserving partial outcomes.

**Prerequisites and starting state:** configure the selected local CLIs, confirm usage capacity, build the repository, and choose a bounded case set.

**Steps:**

```bash
npm run run-controlled-experiment -- --cases examples/real-agent-campaign-cases.json --agents codex,claude --strategies raw-full-file,my-dev-kit-guided --complexities medium,multi-step --out lab-output/real-agent-campaign --include-real-agents --continue-on-failure --timeout-ms 240000
```

**Expected outputs:**

- partial outcomes are preserved
- missing token totals and timeouts are reported explicitly

**Failure handling:** use `--continue-on-failure` for campaigns where one provider failure should not discard other runs. Treat provider limits and unavailable token totals as evidence limitations, not product regressions.

**Completion:** every scheduled run has a completed or explicit partial outcome and the campaign artifacts are available for rendering.

## Report, plots, and gallery

**Goal:** render existing experiment artifacts into reports, plots, and a browsable gallery.

**Prerequisites and starting state:** complete an experiment and verify the input artifact directories shown below exist.

**Steps:**

```bash
npm run render-experiment-report -- --experiment lab-output/controlled-experiment-fake --out lab-output/experiment-report-fake --no-screenshot
npm run generate-experiment-plots -- --experiment lab-output/controlled-experiment-fake --out lab-output/experiment-plots
npm run build-gallery -- --report lab-output/experiment-report-fake --plots lab-output/experiment-plots --visualizations lab-output/visualization-demos --out lab-output/gallery
```

**Expected outputs:** JSON/HTML reports, plot data and SVG charts, a gallery manifest, and `gallery-index.html`.

`generate-experiment-plots` (installed: `plots generate`) accepts warm-index output directories and writes their four charts, or context-window-scaling run directories and writes their three charts; legacy controlled-experiment directories keep the existing plot path. The generic `gallery build --plots` workflow can include a plots directory, but context-window-scaling has no dedicated gallery integration. Ordinary non-campaign warm-index outputs also have no dedicated gallery integration. A completed real-agent warm-index `--campaign` run is the exception: it automatically writes the bounded v0.5.2 campaign gallery described above.

**Failure handling:** correct the missing or mismatched input directory reported by the failing renderer. Do not fabricate absent artifacts.

**Completion:** open `lab-output/gallery/gallery-index.html` and confirm its relative links resolve.

## Automated security validation

**Goal:** collect standalone automated CLI/package security evidence and a structured verdict.

**Prerequisites and starting state:** build the repository; choose self mode or an existing local target. Optional scanners may be unavailable.

**Steps:**

```bash
npm run security:validate
```

Targeted example:

```powershell
npm run security:validate -- --target "Z:\Users\newuser\Projects\my-dev-kit-v1"
```

**Expected behavior and outputs:**

- optional tools are skipped, not treated as passed
- target files are not modified by default
- this is automated validation, not manual pentest

Reports are written beneath `reports/security/` unless `--out` is supplied.

When the selected checks include `cli-adversarial`, inspect the required nested `npm run test:security` result as well as its test summary. Printed passing tests alone do not establish success: a timeout, nonzero or null exit, start error, or reported process-tree cleanup failure remains failed evidence and a blocking major finding. Timeout handling terminates the process tree with bounded cleanup; the deadline and verdict severity are unchanged. See the [security framework](security-validation-framework.md#target-aware-validation) for the process-result contract.

**Failure handling:** treat unavailable optional tools as `skipped`, not passed. Investigate failed checks and inconclusive environments from the generated report; do not weaken thresholds to hide findings.

**Completion:** the selected checks finish, the report records every pass/failure/skip, and the target mutation evidence shows no unintended change.

## Code-rot audit

**Goal:** inspect repository-health signals with the implemented code-rot detector family.

**Prerequisites and starting state:** build the repository and choose a local target. TypeScript/JavaScript, Python, Java, Kotlin and Rust evidence is static and conservative. In v0.10.0, source-dependent selections use the qualified published Kit 1.15.0 runtime dependency; public Kit 1.14.0 does not satisfy that contract and no automatic install occurs. Rust uses the same command and bridge, subject to [existing policy and capability limits](ARCHITECTURE.md#rust-source-evidence-reuse). See [the audit command prerequisites](COMMANDS.md#npm-run-audit). Non-source-only detector selections and selections with no applicable source paths operate without Kit. An include area alone does not establish independence: `--include package` can select source-dependent duplicate-implementation checks.

**Steps:**

```bash
npm run audit
```

Targeted example:

```powershell
npm run audit -- --target "./path/to/project" --types code-rot --fail-on none
```

**Expected behavior and outputs:**

- `code-rot` runs in this workflow; `security` runs through the security-validation audit adapter below
- audit is independent from `security:validate`
- audit findings are heuristic candidates and do not auto-fix anything
- source-facts evidence (TypeScript/JavaScript, Python, Java, Kotlin and Rust) is conservative static-analysis evidence, not proof of dead code, semantic duplicate implementation, complete test coverage, full module resolution, runtime reachability, or language-specific semantic correctness
- for Java/Kotlin targets, the workflow reads files and static Gradle/Maven/source-set metadata only; it does not execute Gradle, Maven, compilers, Android tooling, or target tests

Generated report location: `reports/audits/code-rot/code-rot-audit.txt` / `.json` (or `--out <path>` when supplied).

**Failure handling:** exit code `1` means an issue met the selected threshold; exit code `2` means invalid configuration, target resolution failure, or runtime failure. Required Kit acquisition failures remain exit `2` even with `--fail-on none`; inspect the explicit category rather than treating missing evidence as a clean audit. Review candidates before treating them as defects.

**Completion:** reports are written, target files remain unchanged, and every issue is interpreted as evidence rather than proof.

### Planned immediate SW-123 repair and whole-source audit replay (v0.10.1)

This section preserves the **historical corrective procedure** and the
failed Step 5 SW-123 candidate. An original-scope replay uses its full
selection, required detector set and recorded producer contract. The
[coordinated acceptance policy](#coordinated-product-acceptance-and-target-certification)
governs whether target certification is a release prerequisite. Replay
retains mandatory coverage and the original evidence identity.

Correct Kit v1.15.2 lexical import capability and Lab v0.10.1 applicability/acquisition/adapter/detector/reporting separately at their existing owners. Test capability-specific positive and negative qualifications, real test versus configuration-fixture roles, mixed complete/partial files, dependent cross-file absence, documentation findings alongside unavailable declarations, tampered evidence, source freshness and unchanged complete-evidence outputs. Freeze exact package, source, revision, CLI digest and selection identities for each coordinated run. When Kit's producer is corrected, qualify its exact packed candidate independently before updating Lab's production dependency; no sibling checkout or moving `@latest` substitute.

A valid partial file may yield independently qualified findings and `PARTIAL_COVERAGE UNAVAILABLE` records together. Required unavailable coverage returns exit 2 even with `--fail-on none`. Integrity/acquisition defects remain fatal; applicable incomplete predicates never become PASS or automatically NOT_APPLICABLE. Replay the unchanged whole-source audit after correction, retaining original failure evidence and the separate new validation identity. Perform full documentation reconciliation and a new exact-candidate pre-release readiness; no release, tag, package bump or publication occurs in this repair workflow. See [v0.10.1 scope](ROADMAP.md#v0101--partial-source-evidence-and-predicate-coverage-correction) and [planned architecture](ARCHITECTURE.md#planned-v0101-predicate-scoped-source-evidence-compatibility-correction-sw-123).

### Unreleased partial-import coverage correction

After an audit, inspect coverage as well as findings/severity. Qualified partial import records remain partial. Independent checks continue only with sufficient evidence; affected missing-import, dead-code and fixture-absence predicates retain file, capability, diagnostic and detector reasons in `PARTIAL_COVERAGE UNAVAILABLE` errors. Mandatory incomplete coverage returns exit 2 even with `--fail-on none`; retain findings and JSON/text reports. Complete inventory is not complete semantic coverage.

Malformed, stale, corrupted, untrusted or unselected evidence still fails closed. A missing report after acquisition failure is not an empty successful audit. A retained report may expose both exit 2 and a severity breach. Missing qualified evidence must be recovered or handled by an explicitly applicable policy disposition; unavailable conclusions never become PASS. Schema 1.0 and existing flags are unchanged.

Preserve failed attempts and retry logs. The reported SW-118 timeouts and unchanged retries are historical observations, not a clean full-suite result. Step 5 separately applies standardized flake adjudication. Missing originals remain evidence gaps. Surviving transcript excerpts may authenticate an observation without reconstructing a complete original file. Keep transcript record hashes/timestamps separate from newly generated validation identities; never backdate regenerated evidence or manufacture a historical ownership/qualification marker.

## Security-validation audit adapter

**Goal:** include standalone security-validation results in the shared audit report.

**Prerequisites and starting state:** use the same target requirements as standalone security validation. This adapter does not replace `security:validate`.

**Steps:**

```bash
npm run audit -- --types security --fail-on none
```

Targeted example:

```powershell
npm run audit -- --target "Z:\Users\newuser\Projects\my-dev-kit-v1" --types security --fail-on none
```

```mermaid
flowchart LR
  Command[npm run audit --types security] --> Adapter[audits/security adapter]
  Adapter --> Validation[securityValidation.runSecurityValidation]
  Validation --> Checks[deps / package / static / cli-adversarial / fuzz]
  Checks --> Findings[SecurityFinding list + verdict]
  Findings --> Mapped[Mapped audit issues]
  Findings --> OriginalReports[reports/security/*.txt / *.json - unchanged]
  Mapped --> AuditReport[Audit report: issues + securitySummary]
  OriginalReports -. linked from .-> AuditReport
```

**Expected behavior and outputs:**

- reuses the same default check groups `security:validate` runs with no flags; there is no `--checks`/`--profile` passthrough on `npm run audit` yet
- adds a `securitySummary` field to the audit JSON/text report (verdict, check counts, finding counts, and links to the original security report)
- skipped optional security checks are represented only in `securitySummary`'s counts — never as a passed check, never as an audit issue
- the original `reports/security/` report family is generated exactly as `security:validate` would generate it
- generated report location: audit report under `reports/audits/security/code-rot-audit.txt` / `.json`; original security report under `reports/security/<prefix>-security-validation.txt` / `.json`

**Failure handling:** optional-tool skips remain summary data; they never become audit issues or passes. Use the original security report for complete evidence.

**Completion:** both report families exist, the audit report links to the security report, and mapped issues correspond only to confirmed findings.

## Combined code-rot and security audit

**Goal:** run both implemented audit types and apply one fail-on threshold to their combined issue list.

**Prerequisites and starting state:** satisfy the code-rot and security-audit prerequisites above.

**Steps:**

```bash
npm run audit -- --types code-rot,security --fail-on none
```

```mermaid
flowchart LR
  Command[npm run audit --types code-rot,security] --> CodeRot[10 code-rot detectors]
  Command --> SecAdapter[Security audit adapter]
  CodeRot --> Issues[Combined issues list: code-rot first, then security]
  SecAdapter --> Issues
  Issues --> FailOn[--fail-on threshold applied to combined list]
  FailOn --> Report[Audit report: issues + securitySummary]
```

**Expected behavior and outputs:**

- code-rot issues are ordered first (detector registry order), followed by mapped security issues, deterministically
- `--fail-on` applies to the combined issue list

**Failure handling:** distinguish detector errors from threshold-triggering findings in the report. Preserve the standalone security report for diagnosis.

**Completion:** deterministic combined issues and the security summary are written without modifying the target.

## External-target package-content correction (v0.9.2 implementation completed)

**Goal and implemented behavior:** correct external npm package validation without weakening the strict Lab self inventory, forbidden-file validation, or the existing security verdict policy. External packages use their declared entrypoints; missing required entrypoints, invalid or incomplete metadata, failed package evidence, and forbidden contents remain blockers. The nine inherited Lab-only Orchestrator false positives are eliminated. Semgrep failures and incomplete scans cannot produce a false `PASS`; unavailable optional scanners remain explicitly `SKIPPED`.

**Implementation evidence:** implementation commit `21453d5301568cb8b89afebe9362f90313403e8c` passed 7,590 full-suite tests with zero failures and eight existing conditional skips, 615 security tests, documentation checks, build, typecheck, verify, and packed-package checks. Lab self-security had no blocker or major findings and retained 160 minor findings. Orchestrator package validation passed; Orchestrator remains **NOT READY** with 21 major and 86 minor target-owned findings. Its immutability check passed across 11,074 files. These results belong to the implementation SHA and are not exact-SHA validation of a documentation-reconciled candidate. The separate readiness attempt failed on candidate `128aceda255218ce27d198b4187660c6f545c870`; a new exact-SHA readiness cycle is required after correction.

The v0.9.3 prompt, report, and gallery feature requirements and acceptance criteria remain intact in [ROADMAP.md](ROADMAP.md). No package version bump, release, tag, merge, or publication is part of implementation or documentation reconciliation.

## Implementation completion

Every implementation version ends with these stages before pre-release readiness:

1. implementation-completeness review
2. documentation source-of-truth reconciliation
3. validation commands
4. pre-release readiness review

Documentation reconciliation is a required workflow stage. It is not its own semantic version.

## Documentation reconciliation

Use this workflow after implementation work and before pre-release readiness.

Required actions:

1. reconcile README, roadmap, architecture, workflows, commands, and current-state docs with the checked-in implementation
2. confirm current versus planned behavior is clearly separated
3. remove stale roadmap assignments or relabel them as future/historical as appropriate
4. run the required validation commands for the repository

This workflow does not create a separate product version.

The v0.9.2 implementation-stage evidence is documented separately from pre-release readiness. Its implementation SHA is `21453d5301568cb8b89afebe9362f90313403e8c`; those test and package results are not validation of a later documentation-reconciled SHA.

The validated implementation SHA is `d6289600273a0d573f8d71dcdd975546c683dc6b`; inherited readiness was accepted as PASS_READY_FOR_RELEASE_PREP. Earlier failed readiness attempts remain historical and are superseded by the accepted exact-SHA result. Release preparation applies package version `0.9.2`, final release documentation, and the approved Node 24 CI policy on `release/v0.9.2`; hosted release-PR validation is a separate gate. The full v0.9.3 feature milestone is preserved. This workflow does not authorize merge, tagging, GitHub Release creation, or npm publication.

## Pre-release readiness

Use this workflow after implementation completion and documentation reconciliation.

Typical commands:

```bash
npm run typecheck
npm run build
npm run test
npm run verify
npm run docs:check
```

Run safe command discovery/help smokes for changed command families and any release-specific fixture checks. Android releases must preserve project detection, manifest and advanced-security checks, report-schema stability, non-destructive target evidence, and optional-tool skip handling. Required CI must pass on the repository's configured operating-system matrix before publication work begins.

**Completion:** the worktree is clean, package/release metadata is internally consistent, required checks pass, and no generated report or local artifact is staged.

The inherited readiness report for the v0.9.2 implementation was accepted by the global planner and includes exact-SHA hosted CodeQL analyses for both `javascript-typescript` and `actions`, with applicable alert review. For current release-PR validation, require the Node 24 three-OS standard CI matrix and both hosted CodeQL analyses plus applicable Code Scanning alert review. The manual Node-latest workflow is optional diagnostics only. Historical release records that required the earlier readiness workflow families remain unchanged.

## Release preparation and publication

These are separate from implementation and documentation reconciliation.

Release preparation includes:

- changelog verification
- package/release hygiene checks
- final readiness review
- version change from the previous release to the target release version

Publication includes:

- publish/tag/release steps when explicitly authorized

Do not collapse these stages into implementation work.

### Current workflow applicability and validation identity

The planner determines applicable workflows from the checked-in triggers before issuing an execution prompt. The current workflow files define:

| Workflow | Automatic branch pushes | Pull requests | Manual dispatch | Tag pushes |
|---|---|---|---|---|
| `ci.yml` | `main`, `feature/**`, `fix/**` | `main` | Yes | None |
| `pre-release-latest-node-readiness.yml` | None | None | Yes (manual diagnostic only) | None |
| `codeql.yml` | `main`, `feature/**`, `fix/**`, `release/**`, `validation/**` | `main` | Yes | None |

Mandatory hosted release-PR validation consists of standard CI on Ubuntu, macOS, and Windows with Node 24 and hosted CodeQL analyses for `javascript-typescript` and `actions`, followed by applicable Code Scanning alert review. The redundant Node-latest readiness workflow is available only through manual dispatch for explicitly requested diagnostics and has no release-branch push trigger. Local release validation uses Node latest; the package engine remains `>=24`. Exact-SHA results may be reused only when their execution contract matches the required gate. The full test suite runs once per CI job; `npm run verify` builds and verifies benchmark contracts before the suite, and package verification follows. Historical releases that required the former six-cell matrix or latest-Node workflow retain their original evidence unchanged.

When release preparation writes its historical report in a report-only child commit, retain separate identities: `RELEASE_PREPARED_PRODUCT_SHA` owns product validation, while `RELEASE_BRANCH_TIP` identifies the child containing the report. Verify that the child changes only the release-preparation report, merge the child tip so the report reaches main, and never attribute product validation to that child. Exact-main validation belongs to the resulting merged main commit.

For a suspected transient local full-suite timeout, inspect the failed test/job and run the affected file alone before deciding on a retry. Allow exactly one full-suite rerun when that evidence supports a transient load issue. A repeated failure is a blocker; do not rerun until green, increase global timeouts, or add sleeps/retries to hide unfinished asynchronous work.

The publication sequence remains: release preparation -> release PR -> required PR checks -> merge main -> exact-main local and hosted validation -> annotated tag -> tag-specific validation only when defined by repository policy -> GitHub Release -> final release-channel/package parity -> npm publication last. Execution-permission denial is distinct from release authorization and does not change this order.

### Historical v0.4.4 release preparation and publication procedure

This subsection is preserved as historical release-procedure evidence for v0.4.4. It is not the current release procedure and must not be copied forward as a version-specific template. Current and future releases use the generic release-preparation/publication invariants in this document plus the repository's current release workflow. Completing implementation, correction, or readiness work never authorizes publication.

1. Require published `my-dev-kit@1.10.3`.
2. Require published `my-dev-kit-orchestrator@1.2.2`.
3. Revalidate lab compatibility against both published upstream packages.
4. Verify the corrected `v0.4.4` candidate commit and clean candidate branch.
5. Confirm that `@dailephd/my-dev-kit-lab@0.4.4` is available on npm.
6. Create `release/v0.4.4` from the verified candidate.
7. Update `package.json` and both package-lock root version fields to `0.4.4`.
8. Update the changelog and release-state documentation for the release.
9. Run the complete configured repository validation suite.
10. Run self-security and target-aware security validation.
11. Run the code-rot audit and package-content security checks.
12. Run the corrected full-bridge JSON, text, and HTML report smoke.
13. Inspect the complete `npm pack --dry-run` inventory.
14. Commit the exact release files and push `release/v0.4.4`.
15. Create a pull request targeting `main`.
16. Require passing CI, review, and the repository's approved pull-request gate.
17. Merge only through that approved pull-request gate.
18. Verify the merged release commit on `main`.
19. Create and push tag `v0.4.4` at the verified merged commit.
20. Create the GitHub Release for `v0.4.4` and verify its tag and commit.
21. Verify npm authentication, registry state, and version availability again.
22. Run `npm publish --access public` as the final publication command because
    it requires the user's passkey.
23. Verify the published package and that npm `latest` resolves to `0.4.4`.
24. Run read-only post-publication CLI, report, and compatibility smoke tests.

### Publication-order invariant

`npm publish --access public` must be the final state-changing command of the full release workflow. Release documentation must already describe the target version in its final post-publication state before the release commit is merged, tagged, turned into a GitHub Release, or packed for npm, so publication does not knowingly create documentation drift. All GitHub repository work must finish before npm publication. Specifically, the following must all complete before `npm publish` runs:

- release docs (CHANGELOG, README, docs) committed
- release-prep and merge commits made
- the default/publication branch pushed
- required GitHub Actions passed
- the git tag in place, local and remote
- a GitHub Release in place and verified against that tag/commit
- `npm pack --dry-run` inspected
- the release-channel parity gate below verified

After `npm publish` succeeds, only read-only verification commands are allowed:

- `npm view <package>@<version> version`
- `npm view <package> versions --json`
- `gh release view <tag>`
- `git status --short`

No commits, tags, pushes, GitHub Release creation or edits, release-documentation edits, cleanup, tests, package packing, installs, or other state-changing commands may happen after `npm publish` within that release workflow. A release workflow must not intentionally publish stale documentation and plan to repair it afterward. If a documentation defect is discovered only after publication, handle it as a new, explicit correction workflow rather than as a planned continuation of the release.

### Release-channel parity gate

Before any future `npm publish`, verify:

- package.json target version
- package-lock.json target version (and `packages[""].version`, if applicable)
- the npm target version does not already exist on the registry
- the default/publication branch is pushed
- required GitHub Actions passed
- the local and remote git tag exist (or are created before `npm publish`, per repo policy)
- a GitHub Release is in place and points to the correct tag/commit before `npm publish`
- `npm pack --dry-run` passes with expected contents
- `git status --short` is clean

Do not treat a GitHub Release as optional when the GitHub CLI is authenticated and available — create it and verify it before publishing.

## Android validation

**Goal:** statically validate an existing Android project and produce security evidence.

**Prerequisites and starting state:** choose an Android project and keep all Gradle, external-tool, and network opt-ins disabled unless the review explicitly requires them.

**Steps:**

Current command:

```bash
npm run security:validate -- --target /path/to/android/project --profile android
```

**Expected behavior and outputs:**

- validate existing Android projects
- preserve non-destructive target handling
- include report/schema stability inside each Android implementation version

The default run executes nineteen checks and starts zero Gradle, external-tool, and network processes. Reports remain under the security report root.

**Failure handling:** unavailable optional tools are skipped. Report target mutations; never clean or reset the target to hide them.

**Completion:** the report records Android applicability, findings, CandidateEvidence, skips, verdict, and unchanged-target evidence.

## Android extension of the security audit adapter

**Goal:** add confirmed Android findings and bounded Android summaries to the existing security audit adapter.

**Prerequisites and starting state:** choose an Android project and include `security` in `--types`. The audit command exposes no Gradle, external-tool, or network opt-ins.

**Steps:**

Current command (published):

```bash
npm run audit -- --target /path/to/android/project --types security --android --format text,json --fail-on none
```

**Expected behavior and outputs:** confirmed Android findings use the existing mapping path; `CandidateEvidence` remains separate; the report links to the full standalone Android evidence. Omitting `--android` preserves the non-Android audit path.

**Failure handling:** Android validator failures are contained and reported without discarding already collected non-Android issues.

**Completion:** Android status, completeness, verdict, report references, mapped counts, and review-only evidence summaries appear in the audit output.

## v0.10.0 public and protected verification lanes

`npm run test:public` runs the public lane against the pinned published Kit
provider (1.16.1 for Lab v0.11.1 and 1.16.0 for the historical v0.11.0 candidate), public schemas,
and the committed 150-decision oracle. Historical producer differential and
reader-replacement suites are assigned to the separate mandatory protected
lane; they are not reported as passed or optional skips by public CI.
The canonical `npm test` remains complete Vitest discovery for the qualified
local environment. CI preserves that command with explicit historical-file
exclusions matching the public lane; it reports the protected gate as separately
required, never passed by exclusion.

For a source-archive readiness run, verify archive provenance against the
exact candidate Git tree and preserve the checkout bytes required by
`.gitattributes` in the test materialization. Verify converted text against
its Git blob separately and retain the actual archive file hashes. In
particular, the warm-index catalog and several staleness fixtures have
checkout-form CRLF SHA-256 identities. Run the suite with those identities
intact. Set `TSX_DISABLE_CACHE=1` and point `TEMP`, `TMP`, and `TMPDIR` to
the task-approved physical test directory before starting Vitest. Provision
the pinned Playwright Chromium runtime in the approved browser cache before
running the canonical packed verifier. A complete run also needs its
authenticated historical test inputs.

`npm run verify:provenance -- --inputs <private-input-map> --public-result <public-result> --out <private-binding>`
examines the actual historical artifact bytes against the committed size and
SHA-256 inventory, validates Candidate 05 qualification and all 150 decisions,
and executes the preserved historical suites. Inputs map opaque artifact IDs
to protected local files and supply the qualified historical launcher settings.
They, the generated JSON binding, and its text report must remain unpublished.
Missing or altered required evidence fails the gate. The verifier never
regenerates original evidence. Original artifact hashes are unchanged.

Set `LAB_PUBLIC_VERIFICATION_RESULT` to a fresh authorized private output file
when running public tests. The observed result records exact source identity,
command, scope and exit. A focused correction result is not a full-suite pass.
After committing unchanged tested source bytes, `--rebind <prior-binding>` can
bind the final SHA only after reexamining all private bytes and proving the
complete public source inventory and verifier are unchanged.

The original historical acceptance route requires three separate results: PUBLIC_LANE PASS,
PRIVATE_LANE PASS, and BINDING_VERIFICATION PASS. Run
`npm run verify:readiness-binding -- --inputs <private-input-map> --out <private-binding>`
against the exact candidate. This reexamines private bytes and rejects a stale
commit, source, verifier, oracle, failed lane, or focused-only public result.
`--correction` checks a focused binding for correction acceptance only; it does
not satisfy release readiness. Bindings are unsigned local observations, not
cryptographic attestations. Exact-SHA Windows/Linux/macOS CI, CodeQL,
independent security, packed acceptance and other readiness gates remain
mandatory. Public CI alone never authorizes release preparation.

The original RSP-011 remains unsatisfied and its payload unrecovered. It is
separate from Candidate 05 verification; current LAB-EVIDENCE-01 acceptance
uses V010-EVIDENCE-ACCEPTANCE-ROUTE-01/1.0.0 without claiming historical recovery.

## Manual pentest

Manual pentest is deferred until after `v1.0.0`.

It is a human-led workflow and is not required for automated Android security validation.

The reader performs bounded, read-only evidence validation and delegates complete checkpoint-store validation to the campaign owners against trusted task definitions authenticated by persisted task digests. If required historical corpus or artifact evidence is unavailable, that side is unverifiable and the comparison is `INCOMPARABLE`; checkpoint hashes alone do not establish semantic validity. V2 prompt-contract integrity is validated. V1 identity does not bind a prompt template: sidecar self-consistency or an intact prompt-artifact hash alone cannot prove historical template identity, so unsupported V1 evidence remains `UNVERIFIED`/`INCOMPARABLE`, without a winner or improvement rate. Only a completed provider response with persisted evidence of a response-contract violation enters the invalid-output numerator; bare `invalid-output` status and infrastructure outcomes are excluded from both numerator and denominator. Task-success and repair outcomes remain separate. Real-provider improvement remains `NOT_VERIFIED` pending authorized smoke evidence.

### Authorized current LAB-KIT-01 acceptance

User decision SW-121 adopts **V010-KIT-CURRENT-ACCEPTANCE-ROUTE-01/1.0.0**, contract **LAB-KIT-01-CURRENT-CANDIDATE-ACCEPTANCE/1.0.0**, against proposal SHA-256 `f4595f2b0f9ac0a56d96a8c22b6f78f2cec24b8d6c4f6030e11dd8b3a166a36e`. This is a separate current-product acceptance basis; adoption is not verification PASS. Its governance record and sixteen current disposition reviews are retained in `tests/fixtures/audits/currentKitAcceptance.v010.json`. The three incomparable profiles remain incomparable. The Python review preserves the historical broad-M13 warning while distinguishing bounded file-level candidates from unknown-export declaration claims; it does not retroactively resolve that historical warning.

The source-checkout verifier collects finite public/current-protected/platform/packed lanes through existing native process and evidence owners. A separate verification process reopens native outputs, derives the test responsibility list from the current source, rejects missing/filtered/failed assertions, and compares all 150 current finding records and 121 fixture hashes against the unchanged oracle. The packed lane rebuilds, installs and executes the exact package. Native Windows/Linux/macOS evidence is mandatory; live exact-candidate CI run/job/artifact corroboration is required for hosted cells. Caller-authored OS or PASS labels and unsigned receipts alone are insufficient.

An exact qualified Kit profile can supply the optional schema 1.2.0 direct
modifier completeness claim. Lab uses that claim for the direct executable
`.skip` and `.only` predicate after exact-file identity and fact-page validation.
The broader observation family can remain partial. The historical v0.11.0 provider
migration bound its prospective acceptance to exact published Kit 1.16.0 while retaining
the original authorization and historical Kit 1.15.0 evidence. That scope required six qualified incomplete fixtures to retain their exact mandatory
gaps and natural exit 2, and complete coverage for the other fixtures. The verifier
independently replayed the affected fixtures and authenticated the JVM proofs
and direct modifier controls. Lab v0.11.1 uses the separately qualified registry Kit 1.16.1 scope, which records four mandatory gaps across three finite fixture groups and preserves the 150-decision historical oracle and its fixture hashes.

Collect and independently verify the protected lane before starting the
canonical public lane. A protected failure pauses dependent expensive work.
Reuse canonical public and packed executions for readiness and final binding.

At SW-121 authorization the route recorded **BLOCKED_REQUIRED_EVIDENCE**. The [historical v0.11.0 record](CURRENT_STATE.md#v0110-source-evidence-and-current-product-acceptance) records the later pass for that candidate. Each applicable route requires complete public, current-protected, package, native platform and independent binding evidence. The local original historical gate remains available unchanged. Historical provenance stays **UNVERIFIED**; original private verification and original readiness binding stay **NOT_PASSED**. LAB-EVIDENCE-01 adoption does not substitute for this contract. Current acceptance establishes neither Step 5 readiness nor publication authority.

### Formal current public compatibility prerequisites

Use the existing SW-121 collector and independent verifier with a current Lab build. Set the following to absolute physical locations under Lab ownership. Keep authenticated archives and the independently owned installed packages as Tier 2 live inputs. The FACTS02 variables must name the designated physical consumer-copy paths. Keep the original receipt, byte ledgers, custody qualification, consumer manifest and lockfile, installed runtime closure and A5 rejection control available.

| Campaign | Required environment |
| --- | --- |
| R3 | `LAB_R3_KIT_ARCHIVE`, `LAB_R3_INSTALLED_KIT` |
| B5 P1 R7B | `LAB_B5_P1_R7B_KIT_ARCHIVE`, `LAB_B5_P1_R7B_KIT_ROOT` |
| R8 R6 R2 | `LAB_R8_R6_R2_KIT_ARCHIVE`, `LAB_R8_R6_R2_KIT_PACKAGE` |
| SW123 P6 R8 | `LAB_SW123_P6_R8_PACKAGE_ROOT` |
| FACTS02 historical consumer copy | `LAB_FACTS02_KIT_ARCHIVE`, `LAB_FACTS02_KIT_PACKAGE_ROOT` |
| FACTS03 local correction | `LAB_FACTS03_LOCAL_ARCHIVE`, `LAB_FACTS03_LOCAL_PACKAGE_ROOT`, `LAB_FACTS03_LOCAL_PAIR=1` |
| FACTS03 C4 final pair | `LAB_FACTS03_LOCAL_ARCHIVE`, `LAB_FACTS03_LOCAL_PACKAGE_ROOT`, `LAB_FACTS03_LOCAL_PAIR=1`, `LAB_FACTS03_FINAL_PAIR=1` |
| FACTS03 baseline | `LAB_FACTS03_KIT_ARCHIVE`, `LAB_FACTS03_KIT_ROOT` |
| Historical published 1.16.1 | `LAB_HISTORICAL_1_16_1_ARCHIVE`, `LAB_HISTORICAL_1_16_1_PACKAGE_ROOT` |

The collector independently admits the FACTS02 closure before native listing and execution. It checks the exact 21-test FACTS02 responsibility inventory and retains the A5 negative control and its rejection. The independent verifier reopens the actual resource closure. The existing focused public test lane and hosted platform qualification have their own prerequisites. Keep the original SW-121 authorization, oracle, protected fixtures and exact current binding contract. Full current collection and binding on the hardened candidate remain outstanding.

A project can import authenticated archives from another project. Active execution uses its own mutable installation, caches and temporary directories. Retained historical results, byte authentication, independent current verification and historical replay are four distinct retention capabilities.

## Coordinated product acceptance and target certification

The 2026-11-23 decision supersedes the original requirement for both SW-123
and iworkhere.space to have complete mandatory source coverage before
Kit v1.16.0 and Lab v0.11.0 qualify for release. The original requirement and
[historical outcomes](CURRENT_STATE.md#historical-target-audit-results)
remain part of the governance and audit record.

**Product acceptance** requires correct approved capabilities, authenticated
positive and negative proofs, conservative treatment of partial or unknown
evidence, the exact producer-consumer pairing, correct reports and exit codes,
and passing required regression, security, package, native and hosted
platform, current-candidate binding and documentation gates. A demonstrated
supported-capability, evidence-integrity or proof-soundness defect blocks
release. A disclosed target evidence gap on its own leaves the target
uncertified and permits product acceptance once the product gates pass.

**Target certification** requires authenticated source selection, qualified
evidence for every applicable mandatory predicate, complete coverage, actual
findings and severity review, and a terminal result meeting that target's
contract. Mandatory incomplete coverage returns exit 2. A complete audit
still applies its existing exit 0/1 severity threshold. Both historical
targets remain uncertified.

For the historical Kit 1.16.0 and Lab 0.11.0 transition, the documented sequence began by freezing clean committed candidates after documentation reconciliation.
Use the SW-121 current public collector as the canonical complete Lab public
execution. Use its protected and packed lanes and independently bind the
required receipts and hosted native cells. The same authenticated packed
execution can serve each gate whose exact package and invocation requirements
it meets. Preserve predecessor receipts under their original identities.
Observe required Kit regression, security and exact package checks, and
qualify the exact hosted platform and Lab CodeQL results. Keep Step 5
readiness and release preparation separate. After authorized Kit v1.16.0
publication, qualify the actual registry artifact before migrating the Lab
production dependency and qualifying Lab publication.

## Coordinated binding and computed-import correction

Follow the [v0.11.1 roadmap](ROADMAP.md#v0111--predicate-scoped-audit-qualification-correction-lab-facts-02) and the current [managed audit command](COMMANDS.md#managed-audit-with-the-qualified-local-kit-producer). Lab 0.11.1 integrates the correction. Steps 1–3 below describe the completed implementation-stage process. Step 4 documentation reconciliation and exact-pair Step 5 readiness are complete. Step 6A prepared Lab metadata and documentation while keeping the Kit 1.16.0 pin. Step 6B authenticated and admitted the registry Kit 1.16.1 producer, bound final validation to the resulting candidate, and qualified its archive.

1. Authenticate original local receipts, actual producer and source selection, then reproduce against the current qualified pair and independent synthetic oracle. Private target evidence stays local. Distinguish unsupported proof from a demonstrated defect; if existing behavior suffices, avoid redundant patch work.
2. Freeze affected detector/predicate responsibilities, owner/test paths, prerequisites, acceptance matrix, compatibility and resource budgets. Use targeted Kit retrieval and direct implementation by default; full stage context only for an actual unresolved architecture conflict or prior failure requiring it.
3. Qualify exact local packed candidates through paired archive and isolated producer installation options. Check normal/destructured declarations, literal/computed imports, complete and expected-incomplete controls. Retain original raw outcomes; no target rewrite, narrowed audit or forged evidence.
4. Run focused affected gates, individual product readiness, then coordinated readiness. Reuse a prior receipt only when its identity, relevant dependency closure, scope and governing contract permit. Parallelize independent checks within aggregate resources; correct and rerun only failed/invalidated lanes where permitted. Preserve mandatory exact-candidate gates, independent oracle and historical provenance distinctions.
5. Publish separately only under explicit release authorization and compatible rollout order. Verify the supported pair and authorized unchanged external target; product acceptance does not certify an incomplete target.
6. Assign resource owner, function, consumer, retention and retirement rule at creation; reuse qualified tools, installations and indexes, use short project-contained paths, preserve essential raw failures and sealed evidence, and retire qualified obsolete scratch. Follow separate post-release closeout/cleanup after publication, which retains npm-last. Do not repeat unaffected target builds, browser tests or hosted checks merely because the validator changed.

### Transition to the released producer

Qualify the actual release-prepared and registry Kit 1.16.1 archive and installed runtime. Under separate authorization, align Lab's published producer expectation, capability admission, exact dependency and lockfile, prospective acceptance policy and verifier scope, then run current identity and final packed-consumer checks with the actual published dependency. Historical oracle and provenance retain their original identity and outcome. Preserve the native result of each downstream audit. Any effective incomplete-audit disposition requires separate release authority and an independent review of residual risk. For a downstream gate that requires the published pair, audit the same authenticated source with `--fail-on blocker` after binding the actual registry archives, tag and source provenance, installed modules, and resolved dependency. Review residual finite-expression and blocked-candidate obligations and carry forward previously sealed evidence only within its original premises. A security exception has its own scope and cannot authorize a code-rot disposition.

## Coordinated FACTS03 corrective verification

Decision and execution order

1. Complete the K1/L1 corrective implementation (complete).
2. Complete H1–H4 architecture and applicability hardening (complete).
3. Reconcile final documentation and verify the affected implementation responsibilities (Step 4-R3).
4. Finalize and freeze all Kit package-producing inputs, including packaged documentation.
5. Produce and qualify one exact local Kit candidate distribution.
6. Import the authenticated distribution into independently owned Lab custody.
7. Bind its exact authorized distribution identity through Lab's producer admission catalog.
8. Freeze the corresponding Lab candidate.
9. Run individual readiness and coordinated exact-pair qualification.
10. Adjudicate release and activation order using the actual release-prepared producer and supported consumer compatibility.
11. Release Kit 1.16.5 when its applicable gates qualify.
12. Authenticate Kit 1.16.5 from the registry.
13. Migrate Lab's exact producer dependency and lockfile, then requalify the final published-default candidate.
14. Complete the Lab 0.11.2 release process under its applicable gates.
15. Perform post-release closeout separately.

The activation condition is `CONSUMER_FIRST_REQUIRED` for affected readers that negotiate P03 and reject the corrected configured family. Published Lab 0.11.1 pins Kit 1.16.1 and does not negotiate P03. Qualify the actual prepared producer and supported consumer pair before activation and use those results to adjudicate publication order.

Follow the [Kit ecosystem sequence](https://github.com/dailephd/my-dev-kit/blob/main/docs/ECOSYSTEM_COORDINATED_ROADMAP.md#kit-v1165-and-lab-v0112-corrective-sequence). Record exact artifact digests in private qualification evidence. The Lab catalog binding is a separate assignment. Changes to any Kit packaging input after qualification produce a new distribution identity, including changes to packaged documentation. Matching executable or runtime bytes do not authenticate a different archive.

Historical application replays retain their earlier producer and reader identities and uncertified outcomes. Refresh affected P03 premises and bounds, detector attributions and coverage findings on the immutable replay subjects during coordinated qualification.

Use the existing [managed audit options](COMMANDS.md#managed-audit-with-the-qualified-local-kit-producer) for the exact local archive and installed root. The normal default is published Kit 1.16.5. The corrective local pair qualified the corrected P03 route. See the [historical local audit and focused results](CURRENT_STATE.md#corrective-implementation-and-local-pair-qualification). The final candidate needs a fresh applicable full audit.

## LAB-FACTS-03 prospective verification

The current route uses `LAB-KIT-01-CURRENT-CANDIDATE-ACCEPTANCE/1.0.0` and `V010-KIT-CURRENT-ACCEPTANCE-ROUTE-01/1.0.0` with the exact published Kit 1.16.5 provider. It verifies the mixed docs-claims JVM export provenance, mixed Java/Kotlin lexical type qualification, mixed TS/Python/JVM role and import evidence, and the mixed Python/TS Calculator candidacy and export origin. The differential route checks all 150 approved decisions and all 121 committed fixture identities. Public regression excludes the two established private historical test files and the protected lane records its own outcomes.

The original SW-121 authorization and oracle retain their historical scope. Historical provenance remains UNVERIFIED. Original private verification and historical readiness binding remain NOT_PASSED. Original Gate4 and Candidate05 executions remain BLOCKED by unavailable inputs. The original failure accounting records 117 corrected tests that passed and four historical tests still blocked. The four current reader controls verify current responsibilities under a separate route.

Keep each execution and receipt tied to its subject. The prior local public, protected and installed-package results retain their original identities. Changes to packaged documentation change the archive bytes. Formal hosted Windows, Linux and macOS qualification and exact candidate binding remain separate readiness requirements.
