import type { Mutation } from "../mutations";

export const mutations: readonly Mutation[] = [
  {
    id: "witness-runtime-error",
    expect: "behavior.run",
    description: "Quint runtime error during witness evaluation reports behavior.run with original error instead of unreachable witness",
    edits: [{
      file: "behavior/flow.qnt",
      find: "val witnessBothClosed = ledger.closed.size() == 2",
      replace: 'val witnessCrash = Map("a" -> 1).get("missing") == 1',
    }],
    regen: true,
    args: ["--samples", "5", "--steps", "5"],
    outputIncludes: ["witnessCrash", "Called 'get' with a non-existing key"],
    outputExcludes: ["/behavior.witness]", "/replay.incomplete]"],
  },
];
