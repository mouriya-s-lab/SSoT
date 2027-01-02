import { SIMULATION } from "./behavior";
import { SIMULATION_SHARDS } from "./compile/quint";
import { HOTSPOTS_TOP } from "./hotspots";

export type HelpTopic = "setup" | "gen" | "check" | "render" | "serve" | "gherkin" | "explain" | "diff" | "eval" | "status" | "changes" | "hotspots";

interface CommandHelp {
  readonly usage: readonly string[];
  readonly summary: string;
  readonly details: readonly string[];
  readonly options: readonly (readonly [string, string])[];
  readonly exits: readonly (readonly [string, string])[];
}

const PRECISIFICATION_OPTION = [
  "--precisification <name>, --prec <name>",
  "Select a single precisification (--precisification=<name> and --prec=<name> are equivalent); passing both or using it on a plain design exits 2",
] as const;
const PRECISIFICATION_REQUIRED = [
  "--precisification <name>, --prec <name>",
  "Required when the design defines @<precisification> variants (missing lists all available precisifications); --precisification=<name> and --prec=<name> are equivalent",
] as const;
const SIGNAL_EXITS = ["130 / 143", "Terminated by SIGINT / SIGTERM"] as const;

export const HELP_TOPICS: readonly HelpTopic[] = ["setup", "gen", "check", "render", "serve", "gherkin", "explain", "diff", "eval", "status", "changes", "hotspots"];

const HELP: { readonly [T in HelpTopic]: CommandHelp } = {
  setup: {
    usage: ["setup"],
    summary: "Sync all 20 global SSoT skills and install the prebuilt VDM program (VDMJ and QuickCheck), rendering program, and Quint Rust evaluator",
    details: [
      "Syncs the 20 pure-Markdown SSoT skills into ~/.agents/skills/ and symlinks them into detected global agent skill directories.",
      "Auto-detects skill language from locale (SSOT_LANG > LC_ALL > LC_MESSAGES > LANG > LANGUAGE: zh* installs skills-zh/, other locales install skills/; override via SSOT_LANG=en|zh or SSOT_SKILLS_SOURCE).",
      "Downloads the programs built for this version of ssot; requires a supported platform (see skills/ssot/references/setup.md).",
      "If adeck is missing from PATH, prints a hint pointing to https://artideck.dev without failing.",
    ],
    options: [],
    exits: [
      ["0", "Installation succeeded and PATH resolves ssot to this install"],
      ["1", "A download failed, the platform is not supported, or another ssot binary shadows PATH"],
      ["2", "Usage error (accepts no arguments, including --precisification / --prec), or the downloaded rendering program or VDM program cannot be opened"],
      SIGNAL_EXITS,
    ],
  },
  gen: {
    usage: ["gen <design>"],
    summary: "Regenerate .gen/structure*.json and .gen/contract*.qnt from structure, theory, and contract sources",
    details: [
      ".gen/contract.qnt includes reachable theory types via on-demand lowering, generated function graph types FnGraph_<fn> for implicit/unlowered functions, and lowered explicit functions/values (law_* algebraic laws are verified by VDMJ QuickCheck only); unlowered explicit definitions emit gen.function (info).",
      "When the design defines precisification variants, writes .gen/structure@<name>.json and .gen/contract@<name>.qnt for every precisification; otherwise writes plain files and prunes stale @<name> outputs.",
      "Does not accept --precisification / --prec.",
    ],
    options: [],
    exits: [
      ["0", "Generation completed"],
      ["1", "Compilation, vdm.import-cycle, or lowering error"],
      ["2", "Usage error, <design> is not an existing directory, design is not git-protected, or toolchain not installed"],
      SIGNAL_EXITS,
    ],
  },
  check: {
    usage: ["check <design> [--view <view-id> [--guard-base <rev>]] [--samples N] [--steps K] [--seed S] [--deadline <sec>] [--precisification <name> | --prec <name>]"],
    summary: "Full verification: requirements, 3-carrier compilation, .gen staleness (gen.stale), cross-carrier rules, simulation, witnesses, replay (including FnGraph_<fn> and epoch_<id>), proof obligations, and looseness",
    details: [
      "Verdict line is PASS (0 errors), FAIL (>= 1 error), or INCOMPLETE (0 errors, exceeded --deadline).",
      "--view <V> still compiles all carriers, but runs simulation, replay, and QuickCheck only within logical view V's slice closure, reporting diagnostics for V, transitively imported theory modules, and global rules; unknown view id exits 2.",
      "--guard-base <rev> additionally reports out-of-view changes since <rev> with their owning skill and target; structure diffs compare model objects rather than raw text; .gen/, explain/, diff/, and requirements.md are ignored; deployment changes belong to no logical view and are always listed.",
      "When the design defines precisifications and neither --precisification nor --prec is passed, runs every precisification, merges identical diagnostics with [all precisifications] or [precisifications: ...], and takes the severest exit code.",
      "When independent choices are multiplied into more than two choices or more than six precisifications, reports that and exits 1 before expanding any of them; --precisification / --prec still checks a single one.",
      "Temporary work directories are deleted on exit unless output cites a retained ITF trace (safety violation or replay error).",
      "A view listed in <design>/.view-size-waiver (one view id per line; surrounding whitespace and blank lines are ignored) is not reported as struct.view-size; other views and diagnostics are unaffected.",
    ],
    options: [
      ["--view <view-id>", "Restrict simulation, replay, and QuickCheck to logical view <view-id>'s slice closure"],
      ["--guard-base <rev>", "With --view, list out-of-view changes since git revision <rev>; invalid without --view"],
      ["--samples N", `Simulation trace count, positive integer, default ${SIMULATION.samples}; directed witness search uses N * 10`],
      ["--steps K", `Maximum steps per trace, positive integer, default ${SIMULATION.steps}`],
      ["--seed S", `Simulation RNG seed, unsigned 64-bit decimal integer, default ${SIMULATION.seed}; simulation traces are split across ${SIMULATION_SHARDS} random sequences whose seeds derive from S, so the same S gives the same traces on any machine`],
      ["--deadline <sec>", `Total verification deadline in seconds, positive number, default ${SIMULATION.deadlineMs / 1000}; emits resource.deadline on timeout`],
      PRECISIFICATION_OPTION,
    ],
    exits: [
      ["0", "PASS"],
      ["1", "FAIL: at least one error diagnostic"],
      ["2", "Usage error, unknown --view id, design not git-protected, or toolchain not installed"],
      ["3", "INCOMPLETE: 0 errors, verification did not finish before --deadline"],
      SIGNAL_EXITS,
    ],
  },
  render: {
    usage: ["render <design> [--out <dir>] [--precisification <name> | --prec <name>]"],
    summary: "Export PNG diagrams for all C4 logical and deployment views and print <path>\\t<view-id>\\t<relation-count> lines",
    details: [
      "Compiles and validates structure/*.c4 only; does not compile theory, contract, or behavior modules and does not require the VDM program.",
      "Order: logical views (index top-down) followed by deployment views; exits 1 without writing files on structure errors.",
      "A view that draws more than 30 relations is a structure error (struct.view-size), so nothing is exported, unless <design>/.view-size-waiver lists its view id (one per line; surrounding whitespace and blank lines are ignored); <relation-count> is the number of relations drawn in that view.",
      "Writes and lists each PNG as soon as its view is drawn; an interrupted run keeps the PNGs already listed.",
      "A view too large to lay out is reported on stderr with the relation or element that does not fit; in structure/*.c4 redraw the parts it shows, or draw the same element as several views (index is unique, so only the former applies to it). The other views are still exported and the command exits 1.",
    ],
    options: [["--out <dir>", "Output directory (default: temporary directory)"], PRECISIFICATION_REQUIRED],
    exits: [
      ["0", "All C4 diagrams exported non-empty"],
      ["1", "Structure compilation or rule error, a view too large to lay out, or empty diagram"],
      ["2", "Usage error, <design> is not an existing directory, design is not git-protected, or toolchain not installed"],
      SIGNAL_EXITS,
    ],
  },
  serve: {
    usage: ["serve <design> [--lang zh|en] [--precisification <name> | --prec <name>]"],
    summary: "Render interactive Artideck workbench pages and watch design files until SIGINT or SIGTERM",
    details: [
      "Writes pages under <repo>/html/ssot-<design> (appending --<slug> for precisifications and --en for --lang en) and prints the URL, project directory, and diagram index.",
      "Auto-detects default --lang from locale (SSOT_LANG > LC_ALL > LC_MESSAGES > LANG > LANGUAGE: zh* -> zh, other locales -> en; override via SSOT_LANG or --lang); --lang en switches UI labels and derived descriptions to English and overlays explain/en/.",
      "Routes use #/<diagram-id>, node anchors #node-<id>, and edge anchors #edge-<src>--<dst>[--n]; comments are managed via adeck comment.",
      "Requires adeck on PATH. On partial compilation failure, skips only the failing layer and downstream layers; on structure failure, retains the previous render.",
      "While no page has been rendered yet, the URL shows build progress, or the errors when that build fails.",
      "Views listed in <design>/.view-size-waiver are exempt from struct.view-size; adding, editing, or removing that file rebuilds the page.",
      "On SIGINT or SIGTERM, stops watching, terminates child Quint/VDMJ processes, removes temp directories, and exits 0.",
    ],
    options: [["--lang zh|en", "Page language; auto-detected from locale (zh* -> zh, otherwise en; override via SSOT_LANG or --lang)"], PRECISIFICATION_REQUIRED],
    exits: [
      ["0", "Clean exit on SIGINT / SIGTERM"],
      ["1", "adeck start failed"],
      ["2", "Usage error, <design> is not an existing directory, design is not git-protected, or toolchain not installed"],
    ],
  },
  gherkin: {
    usage: ["gherkin <design> [--out <dir>] [--module <name>] [--json] [--lang zh|en] [--precisification <name> | --prec <name>]"],
    summary: "Derive Gherkin specs one-way from compiled theory, contract, and behavior modules plus explain/ overlays",
    details: ["Uses version-anchored authored Gherkin from explain/ (or explain/en/ for --lang en) when present, otherwise derives scenarios automatically in the selected language."],
    options: [
      ["--out <dir>", "Write <dir>/<theory|contract|behavior>/<module>.feature files"],
      ["--module <name>", "Process only the named module"],
      ["--json", "Emit JSON summary"],
      ["--lang zh|en", "Overlay and scenario language; auto-detected from locale (zh* -> zh, otherwise en; override via SSOT_LANG or --lang)"],
      PRECISIFICATION_REQUIRED,
    ],
    exits: [
      ["0", "Derivation or export succeeded"],
      ["1", "Compilation failed or a layer was skipped"],
      ["2", "Usage error, unknown module, design not git-protected, or toolchain not installed"],
      SIGNAL_EXITS,
    ],
  },
  explain: {
    usage: [
      "explain check <design> [--pending] [--json] [--module <name>] [--lang zh|en] [--precisification <name> | --prec <name>]",
      "explain write <design> <theory|contract|behavior> <module> (--stdin | --file <json>) [--json] [--lang zh|en] [--precisification <name> | --prec <name>]",
      "explain prune <design> [--json] [--lang zh|en] [--precisification <name> | --prec <name>]",
    ],
    summary: "Check, write, or prune <design>/explain/ overlays with AST/IR freshness and explain.jargon enforcement",
    details: [
      "check: reports missing, stale, orphaned, and jargon-violating overlay entries using comment-stripped AST/IR hashes, and types declared @same-as whose titles or shared quote labels differ in this language; --pending filters items to actionable entries only and lists, per type, the names already given to its same-concept and imported types.",
      'write: writes a module\'s overlay JSON under explain/[en/]<theory|contract|behavior>/<module>[@<prec>].json, rejecting layer mismatches and explain.jargon hits with exit 2. Input JSON must be a bare item map { "<key>": { "title", "summary"?, "description"?, "concern"?, "section"?, "quotes"?, "gherkin"? } } with no outer { schema, carrier, module, items } wrapper and no version fields (keys: module, type:<name>, value:<name>, state:<name>, field:<name>, inv:state, op:<name>, fn:<name>, participant:<id>, var:<name>, action:<name>, property:<name>, target:<name>, gherkin).',
      "prune: removes orphaned entries, misplaced overlay files, and empty files.",
    ],
    options: [
      ["--pending", "For explain check: output only missing (required), stale, orphaned, jargon-violating, or conflictingly named items, with known names per type"],
      ["--json", "Emit JSON for check, write, or prune"],
      ["--module <name>", "Restrict explain check to one module"],
      ["--stdin | --file <json>", "Input source for explain write (mutually exclusive, one required)"],
      ["--lang zh|en", "Overlay language; auto-detected from locale (zh* -> zh, otherwise en; override via SSOT_LANG or --lang)"],
      PRECISIFICATION_REQUIRED,
    ],
    exits: [
      ["0", "check: all required items fresh with 0 orphans, 0 jargon hits, and 0 naming conflicts; write / prune: completed"],
      ["1", "check: missing, stale, orphaned, or explain.jargon entries, or naming conflicts between @same-as types"],
      ["2", "Compile/validation/usage/jargon-write error, design not git-protected, or toolchain not installed"],
      SIGNAL_EXITS,
    ],
  },
  diff: {
    usage: [
      "diff <design> --base <rev> (--stdin | --file <json> | --plan [--json]) [--lang zh|en] [--precisification <name> | --prec <name>]",
      "diff <design> --clear [--lang zh|en] [--precisification <name> | --prec <name>]",
    ],
    summary: "Probe (--plan), write, or clear tri-state visual comparison snapshots under <design>/diff/",
    details: [
      "--plan [--json] compares git revision <rev> against HEAD and outputs { base, head, diagrams: { '<diagram-id>': { removed, added, changed } } } without modifying files.",
      "Writing requires a clean worktree (ignoring diff/ and dotfiles) and validates that { removed, added, changed } unit lists are pairwise disjoint and match actual unit fingerprint deltas before writing <design>/diff/[en/]diff[@<prec>].json.",
      "--clear removes the active diff snapshot for the selected locale and precisification.",
    ],
    options: [
      ["--base <rev>", "Baseline git revision to compare against HEAD"],
      ["--plan", "Probe tri-state diagram unit diffs between <rev> and HEAD without writing"],
      ["--json", "Emit structured JSON (valid with --plan only)"],
      ["--stdin | --file <json>", "Tri-state diff manifest input for writing (mutually exclusive)"],
      ["--clear", "Delete the diff snapshot file (mutually exclusive with --base, --stdin, --file, --plan, --json)"],
      ["--lang zh|en", "Snapshot language; auto-detected from locale (zh* -> zh, otherwise en; override via SSOT_LANG or --lang)"],
      PRECISIFICATION_REQUIRED,
    ],
    exits: [
      ["0", "--plan / write / --clear completed"],
      ["1", "Manifest does not match actual before/after unit diffs, or no unit changes exist"],
      ["2", "Usage/JSON/disjointness error, design not git-protected, dirty worktree on write, invalid <rev>, or compilation failure"],
      SIGNAL_EXITS,
    ],
  },
  eval: {
    usage: ["eval <design> <module> <expression> [--bind name=<module>:<expr>:<typeModule>:<typeName>]... [--precisification <name> | --prec <name>]"],
    summary: "Evaluate a VDM-SL expression directly in a theory or contract module; always outputs JSON to stdout",
    details: [
      "Used to construct counterexamples, check explicit function outputs, and test law_* algebraic laws.",
      "JSON error kinds use kebab-case: usage-error, refused, compile-error, unknown-module, invalid-expression, runtime-error (and VDM evaluation error kind: error).",
      "A missing VDM program emits runtime-error JSON and exits 1.",
    ],
    options: [
      ["--bind name=<module>:<expr>:<typeModule>:<typeName>", "Evaluate <expr> with the given type and bind it to name (repeatable; names must be unique)"],
      PRECISIFICATION_REQUIRED,
    ],
    exits: [
      ["0", "Evaluation succeeded (kind: value)"],
      ["1", "compile-error, VDM evaluation error (kind: error), or runtime-error"],
      ["2", "usage-error, refused (not git-protected), unknown-module, or invalid-expression"],
      SIGNAL_EXITS,
    ],
  },
  status: {
    usage: ["status <design> [--json] [--deadline <sec>] [--precisification <name> | --prec <name>]"],
    summary: "Run full verification and report the highest-priority frontier {kind, skill, target, reason}",
    details: [
      "Priority: requirement errors -> LikeC4 errors and structure.json gen.stale -> theory errors -> contract errors and contract.qnt gen.stale -> behavior errors -> leaf #contract elements missing contract/<fqn>.vdmsl.",
      "With a pending frontier, prints single-line JSON {\"kind\":\"frontier\",\"skill\":...,\"target\":...,\"reason\":...} (adding \"precisifications\":\"all\" or \"precisifications\":[...] when the design has precisification variants, and \"warnings\":[...] when the set of variants itself has warnings).",
      "With no pending frontier, prints 'frontier: none (...)', followed by one 'warning ...' line per warning about the set of variants, or with --json {\"kind\":\"none\",\"frontier\":null,\"note\":...}.",
      "On timeout (exit 3), prints 'frontier: blocked (incomplete: ...)' or with --json {\"kind\":\"incomplete\",\"frontier\":null,\"reason\":...}.",
    ],
    options: [
      ["--json", "Always emit structured JSON for frontier, none, and incomplete states"],
      ["--deadline <sec>", `Total verification deadline in seconds, positive number, default ${SIMULATION.deadlineMs / 1000}`],
      PRECISIFICATION_OPTION,
    ],
    exits: [
      ["0", "Reported frontier or none"],
      ["2", "Usage error, <design> is not an existing directory, design is not git-protected, or toolchain not installed"],
      ["3", "No higher-priority errors, but verification hit resource.deadline (incomplete)"],
      SIGNAL_EXITS,
    ],
  },
  changes: {
    usage: ["changes <design> --base <rev> [--json] [--precisification <name> | --prec <name>]"],
    summary: "Compare git revision <rev> against the working tree, classify VDM refinement relations, and list affected downstream modules",
    details: [
      "Classifies changes into refinement, weakening, equivalent, sampled-equivalent, incomparable, breaking, inconclusive, precisification-resolved, precisification-added, concept-relation, added, and removed.",
      "Checks pre_old => pre_new, pre_old /\\ post_new => post_old, and inv_new => inv_old with VDMJ QuickCheck; weakening, incomparable, breaking, inconclusive, and removed list affected downstream VDM and behavior modules.",
      "When neither --precisification nor --prec is passed, compares all precisifications present on either side.",
    ],
    options: [
      ["--base <rev>", "Required baseline git revision"],
      ["--json", "Emit structured JSON"],
      ["--precisification <name>, --prec <name>", "Compare only the named precisification; omit to compare all precisifications"],
    ],
    exits: [
      ["0", "Comparison completed"],
      ["1", "Baseline or working-tree VDM compilation or synthesis failed"],
      ["2", "Usage error, design not git-protected, or invalid <rev>"],
      SIGNAL_EXITS,
    ],
  },
  hotspots: {
    usage: ["hotspots <path> [--top N] [--since <date>]"],
    summary: "Analyze git churn, fix commits, co-change pairs, and linked issues/PRs under <path>; always outputs JSON",
    details: [
      "Usage errors (missing path, nonexistent path, invalid --top/--since, unknown option) output JSON with kind 'usage-error' and exit 2; git runtime failures output kind 'runtime-error' and exit 1.",
      "Set SSOT_GH_DISABLED=1 to skip gh issue/PR lookups. Does not accept --precisification / --prec.",
      "Terminates child git processes on SIGINT or SIGTERM without printing partial output.",
    ],
    options: [
      ["--top N", `Maximum entries per section, positive integer, default ${HOTSPOTS_TOP}`],
      ["--since <date>", "Include only commits after this git-recognized date"],
    ],
    exits: [
      ["0", "Analysis succeeded (kind: ok)"],
      ["1", "Not inside a git repository or git history read failed (kind: runtime-error)"],
      ["2", "Usage error or nonexistent path (kind: usage-error)"],
      SIGNAL_EXITS,
    ],
  },
};

export const isHelpTopic = (value: string | undefined): value is HelpTopic => HELP_TOPICS.some((t) => t === value);

export const USAGE = `Usage: ssot ${HELP_TOPICS.flatMap((t) => HELP[t].usage).join(" | ")} | help [<command>] | --version | -V`;

const displayWidth = (text: string): number => [...text].reduce((n, c) => n + (c.codePointAt(0)! >= 0x2e80 ? 2 : 1), 0);

const table = (rows: readonly (readonly [string, string])[]): readonly string[] => {
  const width = Math.max(...rows.map(([k]) => displayWidth(k)));
  return rows.map(([k, v]) => `  ${k}${" ".repeat(width - displayWidth(k))}  ${v}`);
};

const GLOBAL_HELP = [
  "ssot: SSoT formal design generator, verifier, renderer, and workbench CLI.",
  "",
  "Usage:",
  "  ssot <command> [args]",
  "  ssot <command> --help | ssot <command> -h | ssot help <command>",
  "  ssot --version | ssot -V",
  "",
  "Commands:",
  ...table(HELP_TOPICS.map((t) => [t, HELP[t].summary])),
  "",
  "Argument validation:",
  "  All commands validate arguments before compiling and exit 2 without diagnostics on error.",
  "  General commands print 'usage error: <reason>' followed by the usage line; eval and hotspots emit JSON with kind 'usage-error'.",
  "  Each command accepts only its documented options; unknown options and extra positional arguments exit 2.",
  "  When a design has @<precisification> variants, render, serve, eval, gherkin, explain, and diff require --precisification <name> (or --prec <name>); passing both exits 2.",
  "  If the VDM program is not installed, gen, check, status, and serve print a hint pointing to skills/ssot/references/setup.md and exit 2 (render does not require it).",
  "",
  "Git protection:",
  "  All commands except setup and hotspots require <design> to be inside a git worktree and not git-ignored; otherwise they exit 2 (printing 'refused: <reason>', or JSON kind 'refused' for eval).",
  "",
  "Exit codes:",
  ...table([
    ["0", "Success"],
    ["1", "Error diagnostic, command failure, or skipped layer"],
    ["2", "Usage error, unknown view id, not git-protected, or toolchain not installed"],
    ["3", "check / status: 0 errors, verification did not finish before --deadline (incomplete)"],
  ]),
  "  See 'ssot <command> --help' for command-specific exit codes.",
  "",
  "Temporary work directories:",
  "  check and status delete temporary work directories on exit unless output cites a retained ITF trace (safety violation or replay error).",
  "  Diagnostics, locations, and pages map temporary paths back to source files in <design>.",
  "",
  "Signals:",
  "  SIGINT exits 130 and SIGTERM exits 143 after terminating child Quint and VDM processes and removing temporary directories.",
  "  serve cleans up and exits 0 on SIGINT or SIGTERM.",
].join("\n");

function commandHelp(topic: HelpTopic): string {
  const h = HELP[topic];
  return [
    `ssot ${topic}: ${h.summary}`,
    "",
    "Usage:",
    ...h.usage.map((u) => `  ssot ${u}`),
    ...(h.details.length > 0 ? ["", "Details:", ...h.details.map((d) => `  ${d}`)] : []),
    ...(h.options.length > 0 ? ["", "Options:", ...table(h.options)] : []),
    "",
    "Exit codes:",
    ...table(h.exits),
  ].join("\n");
}

export const helpText = (topic: HelpTopic | null): string => (topic === null ? GLOBAL_HELP : commandHelp(topic));
