export const QUINT_RESERVED_WORDS: ReadonlySet<string> = new Set([
  "module", "const", "var", "assume", "val", "pure", "type", "def", "action", "run", "temporal", "nondet", "int", "str", "bool", "all", "any", "if", "else",
  "and", "or", "iff", "implies", "leadsTo", "match", "import", "export", "true", "false", "_",
]);

export const QUINT_BUILTIN_TYPE_NAMES: ReadonlySet<string> = new Set(["Bool", "Int", "Nat", "Set", "Map", "List", "Tup", "Rec"]);

export const QUINT_BUILTIN_OPERATOR_NAMES: ReadonlySet<string> = new Set([
  "not", "exists", "forall", "in", "union", "contains", "fold", "intersect", "exclude", "subseteq", "map", "applyTo", "filter", "powerset", "flatten",
  "allLists", "allListsUpTo", "getOnlyElement", "chooseSome", "oneOf", "isFinite", "size", "get", "put", "keys", "mapBy", "setToMap", "setOfMaps", "set",
  "setBy", "fields", "with", "tuples", "append", "concat", "head", "tail", "length", "nth", "indices", "replaceAt", "slice", "select", "foldl", "foldr",
  "to", "always", "eventually", "next", "then", "expect", "reps", "fail", "assert", "orKeep", "mustChange", "enabled", "weakFair", "strongFair", "range",
  "igt", "ilt", "igte", "ilte", "iadd", "isub", "iuminus", "imul", "idiv", "imod", "ipow", "actionAll", "actionAny", "field", "fieldNames", "item", "assign",
  "of", "eq", "neq", "ite", "cross", "difference", "matchVariant", "variant",
]);

export const isQuintValueNameTaken = (name: string): boolean =>
  QUINT_RESERVED_WORDS.has(name) || QUINT_BUILTIN_TYPE_NAMES.has(name) || QUINT_BUILTIN_OPERATOR_NAMES.has(name);

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const TYPE_NAME = /^[A-Z][A-Za-z0-9_]*$/;

export function typeNameProblem(name: string): string | null {
  if (!TYPE_NAME.test(name)) return `类型名 ${name} 不是以大写字母开头的 Quint 标识符，Quint 不接受`;
  if (QUINT_BUILTIN_TYPE_NAMES.has(name)) return `类型名 ${name} 是 Quint 的内建名，Quint 不接受`;
  return null;
}

export function fieldNameProblem(name: string): string | null {
  if (!IDENTIFIER.test(name)) return `字段名 ${name} 不是 Quint 标识符，Quint 不接受`;
  if (QUINT_RESERVED_WORDS.has(name)) return `字段名 ${name} 是 Quint 的保留字，Quint 不接受`;
  return null;
}

export function moduleNameProblem(name: string): string | null {
  if (!IDENTIFIER.test(name)) return `模块名 ${name} 不是 Quint 标识符，Quint 不接受`;
  if (QUINT_RESERVED_WORDS.has(name)) return `模块名 ${name} 是 Quint 的保留字，Quint 不接受`;
  return null;
}
