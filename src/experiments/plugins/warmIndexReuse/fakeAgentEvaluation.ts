// v0.5.2 Batch 3 -- thin compatibility re-export. The shared bounded evidence types,
// scoring/classification pipeline, and both the fake-agent and real-agent campaign evaluators now
// live in one owner: ./agentEvaluation.ts. This file preserves the previous import path
// and is required by the packed-package verifier.
export {
  evaluateWarmIndexFakeAgents,
  type WarmIndexAgentSideEvidenceV1,
  type WarmIndexAgentVariantId,
  type WarmIndexProjectAgentEvidenceV1,
  type WarmIndexTaskAgentEvidenceV1,
} from "./agentEvaluation.js";
