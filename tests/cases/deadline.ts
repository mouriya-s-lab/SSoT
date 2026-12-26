import type { Edit, Mutation } from "../mutations";

const initial: readonly Edit[] = [{
  file: "behavior/flow.qnt",
  find: "ledger' = L::initial,",
  replace: "ledger' = L::initial,",
}];

export const mutations: readonly Mutation[] = [
  {
    id: "resource-deadline",
    expect: "resource.deadline",
    description: "1ms 保险丝终止覆盖搜索，报告 runtime/resource.deadline，不声称样本预算已耗尽",
    edits: initial,
    regen: true,
    args: ["--samples", "10", "--steps", "12", "--seed", "20261103", "--deadline", "0.001"],
    outputIncludes: ["warning [runtime/resource.deadline] global", "witnessBothClosed", "deadline"],
    outputExcludes: ["/behavior.witness]", "/replay.incomplete]", "error [quint/behavior.run]"],
  },
  {
    id: "resource-deadline-normal",
    expect: "-",
    description: "相同样本数、步数与种子使用正常保险丝，覆盖目标照常到达",
    edits: initial,
    regen: true,
    args: ["--samples", "10", "--steps", "12", "--seed", "20261103", "--deadline", "60"],
    expectPass: true,
    outputIncludes: ["witnessBothClosed"],
    outputExcludes: ["/resource.deadline]", "/behavior.witness]", "/replay.incomplete]"],
  },
  {
    id: "resource-sample-budget",
    expect: "behavior.witness",
    description: "正常保险丝下三步不可能完成两张订单，仍按完整样本预算报告 behavior.witness 未到达",
    edits: initial,
    regen: true,
    args: ["--samples", "10", "--steps", "3", "--seed", "20261103", "--deadline", "60"],
    outputIncludes: ["witnessBothClosed", "not reached within 100 x 3"],
    outputExcludes: ["/resource.deadline]"],
  },
];
