/**
 * Random function name generator.
 *
 * Names take the form: verbNoun[Modifier]
 *  - verb is always forced to start lowercase
 *  - Noun is always forced to start uppercase (unless it is entirely uppercase, e.g. "URL", in which case it is left alone)
 *  - Modifier is optional, and drawn only from the pool belonging to the chosen noun. It receives the same casing treatment as a noun
 *
 * Grammar shape:
 *  {
 *    verbs: ["get", "set", ...],
 *    nouns: { noun: [modifier, ...], ... }   // modifier pool may be empty / omitted
 *  }
 */

const lowerFirst = s => s.charAt(0).toLowerCase() + s.slice(1)
const isAllUpper = s => s === s.toUpperCase() && s !== s.toLowerCase()
const upperFirst = s => (isAllUpper(s) ? s : s.charAt(0).toUpperCase() + s.slice(1))
const pick = (arr, random) => arr[Math.floor(random() * arr.length)]

const clean = list => (Array.isArray(list) ? list.map(s => String(s).trim()).filter(Boolean) : [])

function normaliseGrammar(grammar) {
  const verbs = clean(grammar?.verbs).map(lowerFirst)
  const nouns = Object.entries(grammar?.nouns ?? {})
    .map(([noun, mods]) => ({ noun: upperFirst(noun.trim()), mods: clean(mods).map(upperFirst) }))
    .filter(n => n.noun)

  if (!verbs.length) throw new Error("Grammar must contain at least one verb")
  if (!nouns.length) throw new Error("Grammar must contain at least one noun")
  return { verbs, nouns }
}

/**
 * Total number of distinct names a function grammar can produce WITHOUT a
 * numeric suffix. This is a sizing hint, not a hard limit: once this many
 * names are taken, generateFunctionName keeps working by appending numbers
 * (e.g. "getUser1", "getUser2"), it just stops producing "clean" ones. Use
 * this to decide whether a grammar is big enough that numbered names will be
 * rare, not to predict a failure.
 * @param {{verbs: string[], nouns: Record<string, string[]>}} grammar
 * @returns {number}
 */
export function functionGrammarCapacity(grammar) {
  const { verbs, nouns } = normaliseGrammar(grammar)
  const variants = nouns.reduce((sum, n) => sum + 1 + n.mods.length, 0)
  return verbs.length * variants
}

/**
 * Total number of distinct names a variable (noun-only) grammar can produce
 * without a numeric suffix. Same caveat as functionGrammarCapacity: it's a
 * sizing hint, not a hard limit.
 * @param {Record<string, string[]>} nounGrammar
 * @returns {number}
 */
export function variableGrammarCapacity(nounGrammar) {
  return Object.values(nounGrammar ?? {}).reduce((sum, mods) => sum + 1 + clean(mods).length, 0)
}

/**
 * @param {{verbs: string[], nouns: Record<string, string[]>}} grammar
 * @param {Iterable<string>} [existingNames] names to avoid (exact, case-sensitive match)
 * @param {{modifierChance?: number, random?: () => number, maxAttempts?: number}} [options]
 *   modifierChance: probability (0-1) of appending a modifier when the noun has any. Default 0.5
 *   random: custom RNG returning [0, 1), handy for seeded/testing use. Default Math.random
 *   maxAttempts: random tries before falling back to exhaustive search. Default 50
 * @returns {string}
 * @throws {Error} if the grammar is invalid, or every possible name is already taken
 */
function allFunctionNames(verbs, nouns) {
  const names = []
  for (const verb of verbs) {
    for (const { noun, mods } of nouns) {
      const base = verb + noun
      names.push(base)
      for (const mod of mods) names.push(base + mod)
    }
  }
  return names
}

export function generateFunctionName(grammar, existingNames = [], options = {}) {
  const { modifierChance = 0.5, random = Math.random, maxAttempts = 50 } = options
  const { verbs, nouns } = normaliseGrammar(grammar)
  const taken = new Set(existingNames)

  // Fast path: random picks, retrying on conflict
  for (let i = 0; i < maxAttempts; i++) {
    const { noun, mods } = pick(nouns, random)
    const modifier = mods.length && random() < modifierChance ? pick(mods, random) : ""
    const name = pick(verbs, random) + noun + modifier
    if (!taken.has(name)) return name
  }

  // Slow path: enumerate every possible name and use any one that's still free
  const all = allFunctionNames(verbs, nouns)
  const available = all.filter(name => !taken.has(name))
  if (available.length) return pick(available, random)

  // Grammar exhausted: never fail -- append the lowest free number onto a
  // random base name instead, e.g. "getUser" -> "getUser1" -> "getUser2" ...
  const base = pick(all, random)
  let suffix = 1
  while (taken.has(base + suffix)) suffix++
  return base + suffix
}

/**
 * Sibling generator for variable (non-function) names.
 * Names take the form: noun[Modifier], camelCased (e.g. "userById"), unless the
 * noun is entirely uppercase, in which case it is left alone (e.g. "URL", "ID").
 *
 * Grammar shape is the `nouns` map alone (no verbs):
 *  { noun: [modifier, ...], ... }
 *
 * @param {Record<string, string[]>} nounGrammar
 * @param {Iterable<string>} [existingNames]
 * @param {{modifierChance?: number, random?: () => number, maxAttempts?: number}} [options]
 */
export function generateVariableName(nounGrammar, existingNames = [], options = {}) {
  const { modifierChance = 0.5, random = Math.random, maxAttempts = 50 } = options
  const lowerFirstPreserveUpper = s => (isAllUpper(s) ? s : lowerFirst(s))
  const nouns = Object.entries(nounGrammar ?? {})
    .map(([noun, mods]) => ({ noun: lowerFirstPreserveUpper(noun.trim()), mods: clean(mods).map(upperFirst) }))
    .filter(n => n.noun)

  if (!nouns.length) throw new Error("Grammar must contain at least one noun")
  const taken = new Set(existingNames)

  for (let i = 0; i < maxAttempts; i++) {
    const { noun, mods } = pick(nouns, random)
    const modifier = mods.length && random() < modifierChance ? pick(mods, random) : ""
    const name = noun + modifier
    if (!taken.has(name)) return name
  }

  const all = []
  for (const { noun, mods } of nouns) {
    all.push(noun)
    for (const mod of mods) all.push(noun + mod)
  }
  const available = all.filter(name => !taken.has(name))
  if (available.length) return pick(available, random)

  // Grammar exhausted: never fail -- append the lowest free number onto a
  // random base name instead, e.g. "rainbow" -> "rainbow1" -> "rainbow2" ...
  const base = pick(all, random)
  let suffix = 1
  while (taken.has(base + suffix)) suffix++
  return base + suffix
}

/**
 * Sibling generator for class names. Same grammar shape and combinatorics as
 * generateVariableName -- a noun-only map, no verbs -- just capitalized
 * (PascalCase) instead of camelCase: noun[Modifier], e.g. "Invoice",
 * "RainbowTrail". An all-uppercase noun is left alone either way (e.g. "URL"),
 * same rule as everywhere else.
 *
 * There's no separate classGrammarCapacity export: since the grammar shape is
 * identical to a variable grammar's, variableGrammarCapacity already gives the
 * right number for a class grammar too.
 *
 * @param {Record<string, string[]>} nounGrammar
 * @param {Iterable<string>} [existingNames]
 * @param {{modifierChance?: number, random?: () => number, maxAttempts?: number}} [options]
 */
export function generateClassName(nounGrammar, existingNames = [], options = {}) {
  const { modifierChance = 0.5, random = Math.random, maxAttempts = 50 } = options
  const nouns = Object.entries(nounGrammar ?? {})
    .map(([noun, mods]) => ({ noun: upperFirst(noun.trim()), mods: clean(mods).map(upperFirst) }))
    .filter(n => n.noun)

  if (!nouns.length) throw new Error("Grammar must contain at least one noun")
  const taken = new Set(existingNames)

  for (let i = 0; i < maxAttempts; i++) {
    const { noun, mods } = pick(nouns, random)
    const modifier = mods.length && random() < modifierChance ? pick(mods, random) : ""
    const name = noun + modifier
    if (!taken.has(name)) return name
  }

  const all = []
  for (const { noun, mods } of nouns) {
    all.push(noun)
    for (const mod of mods) all.push(noun + mod)
  }
  const available = all.filter(name => !taken.has(name))
  if (available.length) return pick(available, random)

  // Grammar exhausted: never fail -- append the lowest free number onto a
  // random base name instead, e.g. "Invoice" -> "Invoice1" -> "Invoice2" ...
  const base = pick(all, random)
  let suffix = 1
  while (taken.has(base + suffix)) suffix++
  return base + suffix
}

/** Example grammar */
export const exampleGrammar = {
  verbs: ["get", "set", "fetch", "Create", "delete", "update", "validate", "parse", "render", "Load", "save", "reset"],
  nouns: {
    user: ["ById", "ByEmail", "Profile", "Permissions", "Settings"],
    Order: ["ById", "Items", "Total", "Status", "History"],
    cart: ["Items", "Total", "Count"],
    URL: ["Params", "Query", "Hash"],
    ID: [],
    session: ["Token", "Expiry", "FromCookie"],
    invoice: ["Pdf", "Lines", "Total"],
    config: [],
  },
}