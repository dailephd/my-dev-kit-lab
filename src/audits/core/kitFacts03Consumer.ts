import { isValidatedFacts03Acquisition, KitSourceEvidenceAcquisitionError,
  type Facts03ValidationResult, type ValidatedFacts03Proof } from "./kitSourceEvidence.js";
import type { Facts03SupplementRequest, Facts03SupplementSelection } from "./kitSourceProvider.js";

export type Facts03TargetBound =
  | { readonly kind: "OPEN" }
  | { readonly kind: "FINITE"; readonly paths: readonly string[] };

function targetBound(paths: readonly string[] | null): Facts03TargetBound {
  return paths === null ? Object.freeze({ kind: "OPEN" }) : Object.freeze({ kind: "FINITE", paths });
}

export function facts03LegacyOptionalBound(bound: Facts03TargetBound): readonly string[] | undefined {
  return bound.kind === "FINITE" ? bound.paths : undefined;
}

type Proof<M extends ValidatedFacts03Proof["member"]> = Extract<ValidatedFacts03Proof, { member: M }>["proof"];
type PackageEvidence = Proof<"packageReferenceProof">;
type ResourceEvidence = Proof<"resourceReferenceProof">;
type Alternative = Proof<"destinationDomainProof">["alternatives"][number];
type Modifier = Proof<"testModifierChainProof">;
type ScriptObservation = Proof<"powerShellReferenceOriginProof">["observations"][number];
type QualifiedRoute = Extract<PackageEvidence["routes"][number], { status: "qualified" }>;
type SelectedRoute = Extract<QualifiedRoute, { path: string }>;
type SelectedScript = NonNullable<ScriptObservation["target"]>;
type PhysicalEvidence =
  | { readonly kind: "PRESENT"; readonly target: NonNullable<ResourceEvidence["target"]> }
  | { readonly kind: "ABSENT"; readonly path: string }
  | { readonly kind: "UNQUALIFIED" };

type PackageView = {
  readonly compilerRoutes: readonly Extract<QualifiedRoute, { role: "compiler" }>[];
  readonly valueRoutes: readonly Extract<QualifiedRoute, { role: "value" }>[];
  readonly selectedSourceWitnesses: readonly SelectedRoute[];
  readonly selectedTargetBound: Facts03TargetBound;
};
type ResourceView = {
  readonly physicalEvidence: PhysicalEvidence;
  readonly executableDomainRelation: "EXCLUDED" | "UNDETERMINED";
  readonly executableTargetBound: Facts03TargetBound;
};
type AlternativeView = {
  readonly observation: Alternative;
  readonly selectedTargetBound: Facts03TargetBound;
  readonly route: ({ readonly kind: "package" } & PackageView) |
    ({ readonly kind: "resource" } & ResourceView) | null;
};

type Projections = {
  packageReferenceProof: PackageView;
  resourceReferenceProof: ResourceView;
  destinationDomainProof: {
    readonly alternatives: readonly AlternativeView[];
    readonly selectedTargetBound: Facts03TargetBound;
  };
  declarationCompletenessProof: { readonly residualLegacyScope: "REQUIRES_ORDINARY_EVIDENCE" };
  testModifierChainProof: {
    readonly observations: readonly {
      readonly observation: Modifier["observations"][number];
      readonly chain: Modifier["chains"][number];
    }[];
  };
  powerShellReferenceOriginProof: {
    readonly observations: readonly {
      readonly observation: ScriptObservation;
      readonly selectedTargetBound: Facts03TargetBound;
      readonly selectedSourceWitness: SelectedScript | null;
    }[];
    readonly selectedTargetBound: Facts03TargetBound;
  };
};

export type Facts03NormalizedProof = {
  [M in ValidatedFacts03Proof["member"]]: Extract<ValidatedFacts03Proof, { member: M }> & Readonly<Projections[M]>;
}[ValidatedFacts03Proof["member"]];

type Unavailable = Extract<Facts03ValidationResult, { status: "UNAVAILABLE" }>;
export type Facts03AvailableEvidence<P extends Facts03NormalizedProof = Facts03NormalizedProof> = {
  readonly status: "AVAILABLE";
  readonly selection: Readonly<Facts03SupplementSelection>;
  readonly request: Readonly<Facts03SupplementRequest>;
  readonly value: P;
};
export type Facts03ConsumerResult = Facts03AvailableEvidence | {
  readonly status: "UNAVAILABLE";
  readonly selection: Readonly<Facts03SupplementSelection>;
  readonly reason: Unavailable["reason"];
  readonly request?: Readonly<Facts03SupplementRequest>;
  readonly detail?: string;
};

function packageView(proof: Pick<PackageEvidence, "routes" | "selectedTargetUpperBound" | "reasonCodes">): PackageView {
  const qualified = proof.routes.filter(route => route.status === "qualified");
  return {
    compilerRoutes: Object.freeze(qualified.filter(route => route.role === "compiler")),
    valueRoutes: Object.freeze(qualified.filter(route => route.role === "value")),
    selectedSourceWitnesses: Object.freeze(qualified.filter((route): route is SelectedRoute =>
      "path" in route && route.selectedDomainRelation === "selected" &&
      !proof.reasonCodes.includes("RECORDED_TARGET_CONFLICT"))),
    selectedTargetBound: targetBound(proof.selectedTargetUpperBound),
  };
}

function resourceView(proof: Pick<ResourceEvidence, "physicalState" | "target" | "candidateObservations" |
  "selectedExecutableTargetUpperBound">): ResourceView {
  const physicalEvidence: PhysicalEvidence = proof.physicalState === "present"
    ? { kind: "PRESENT", target: proof.target! }
    : proof.physicalState === "absent"
      ? { kind: "ABSENT", path: proof.candidateObservations.at(-1)!.path }
      : { kind: "UNQUALIFIED" };
  const executableTargetBound = targetBound(proof.selectedExecutableTargetUpperBound);
  return { physicalEvidence: Object.freeze(physicalEvidence),
    executableDomainRelation: executableTargetBound.kind === "FINITE" ? "EXCLUDED" : "UNDETERMINED",
    executableTargetBound };
}

function alternativeView(observation: Alternative): AlternativeView {
  const route = observation.routeEvidence;
  return Object.freeze({
    observation,
    selectedTargetBound: targetBound(observation.selectedTargetUpperBound),
    route: route === null ? null : route.kind === "package"
      ? Object.freeze({ kind: "package", ...packageView(route) })
      : Object.freeze({ kind: "resource", ...resourceView(route) }),
  });
}

function normalize(value: ValidatedFacts03Proof): Facts03NormalizedProof {
  switch (value.member) {
    case "packageReferenceProof":
      return Object.freeze({ ...value, ...packageView(value.proof) });
    case "resourceReferenceProof":
      return Object.freeze({ ...value, ...resourceView(value.proof) });
    case "destinationDomainProof":
      return Object.freeze({ ...value,
        alternatives: Object.freeze(value.proof.alternatives.map(alternativeView)),
        selectedTargetBound: targetBound(value.proof.selectedTargetUpperBound),
      });
    case "declarationCompletenessProof":
      return Object.freeze({ ...value, residualLegacyScope: "REQUIRES_ORDINARY_EVIDENCE" });
    case "testModifierChainProof": {
      const chains = new Map(value.proof.chains.map(chain => [chain.chainIndex, chain]));
      return Object.freeze({ ...value, observations: Object.freeze(value.proof.observations.map(observation =>
        Object.freeze({ observation, chain: chains.get(observation.chainIndex)! }))) });
    }
    case "powerShellReferenceOriginProof":
      return Object.freeze({ ...value,
        observations: Object.freeze(value.proof.observations.map(observation => Object.freeze({
          observation,
          selectedTargetBound: targetBound(observation.selectedTargetUpperBound),
          selectedSourceWitness: observation.evaluationProfile === "literal" &&
            observation.target?.selectedInventoryRelation === "selected" &&
            observation.selectedTargetUpperBound?.includes(observation.target.path) ? observation.target : null,
        }))),
        selectedTargetBound: targetBound(value.proof.selectedTargetUpperBound),
      });
  }
}

// Scoped declaration qualification authenticates the handoff by object identity.
const declarationViews = new WeakSet<Facts03AvailableEvidence>();
export type Facts03DeclarationEvidence = Facts03AvailableEvidence<
  Extract<Facts03NormalizedProof, { member: "declarationCompletenessProof" }>>;
export function isFacts03DeclarationEvidence(evidence: Facts03AvailableEvidence): evidence is Facts03DeclarationEvidence {
  return declarationViews.has(evidence);
}

export function normalizeFacts03Evidence(
  selection: Readonly<Facts03SupplementSelection>, validated: Facts03ValidationResult,
): Facts03ConsumerResult {
  if (validated.status === "UNAVAILABLE") {
    return Object.freeze({ status: "UNAVAILABLE", selection, reason: validated.reason,
      ...("request" in validated ? { request: Object.freeze({ ...validated.request }) } : {}),
      ...("detail" in validated ? { detail: validated.detail } : {}) });
  }
  const request = validated.request;
  if (!isValidatedFacts03Acquisition(validated) || request.member !== selection.member ||
      (request.selector === "audit-file" ? !("path" in selection) || selection.path !== request.path
        : !("factId" in selection) || selection.factId !== request.factId)) {
    throw new KitSourceEvidenceAcquisitionError("invalid-request", "FACTS03 normalization requires the exact C03 result and selection.");
  }
  const result = Object.freeze({ status: "AVAILABLE", selection, request, value: normalize(validated.value) });
  if (result.value.member === "declarationCompletenessProof") declarationViews.add(result);
  return result;
}
