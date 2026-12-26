import { load, parse, typecheck } from "../node_modules/@informalsystems/quint/dist/src/cliCommands.js";
import { mkErrorMessage, toExpr } from "../node_modules/@informalsystems/quint/dist/src/cliHelpers.js";
import { outputJson } from "../node_modules/@informalsystems/quint/dist/src/cliReporting.js";
import { parseJsonBig, reviveQuintError } from "../node_modules/@informalsystems/quint/dist/src/jsonHelper.js";
import { compactSourceMap } from "../node_modules/@informalsystems/quint/dist/src/parsing/quintParserFrontend.js";
import { quintRepl } from "../node_modules/@informalsystems/quint/dist/src/repl.js";
import { getRustEvaluatorPath } from "../node_modules/@informalsystems/quint/dist/src/rust/binaryManager.js";
import { rustEvaluatorReplacer } from "../node_modules/@informalsystems/quint/dist/src/rust/helpers.js";
import jsonBig from "json-bigint";

export const quintRuntime = {
  load, parse, typecheck, toExpr, mkErrorMessage, outputJson, compactSourceMap, getRustEvaluatorPath,
  rustEvaluatorReplacer, parseJsonBig, reviveQuintError, quintRepl,
  stringifyBig: jsonBig.stringify,
};
