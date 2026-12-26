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
    description: "1ms deadline terminates witness search and reports runtime/resource.deadline without claiming sample budget exhaustion",
    edits: initial,
    regen: true,
    args: ["--samples", "10", "--steps", "12", "--seed", "20261103", "--deadline", "0.001"],
    outputIncludes: ["warning [runtime/resource.deadline] global", "witnessBothClosed", "deadline"],
    outputExcludes: ["/behavior.witness]", "/replay.incomplete]", "error [quint/behavior.run]"],
  },
  {
    id: "resource-deadline-normal",
    expect: "-",
    description: "same samples, steps, and seed reach witness under normal deadline",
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
    description: "3-step bound cannot finish two orders under normal deadline and reports behavior.witness",
    edits: initial,
    regen: true,
    args: ["--samples", "10", "--steps", "3", "--seed", "20261103", "--deadline", "60"],
    outputIncludes: ["witnessBothClosed", "not reached within 100 x 3"],
    outputExcludes: ["/resource.deadline]"],
  },
];
