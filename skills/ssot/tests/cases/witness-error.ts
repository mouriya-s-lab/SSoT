import type { Mutation } from "../mutations";

export const mutations: readonly Mutation[] = [
  {
    id: "witness-runtime-error",
    expect: "behavior.run",
    description: "覆盖目标求值时遇到 Quint 运行时错误，报 behavior.run 并附原始错误，不误报为未到达",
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
