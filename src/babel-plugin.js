/**
 * Babel plugin for Oddfuscator
 *
 * USAGE:
 *
 *   import oddfuscatorBabelPlugin from "oddfuscator/babel"
 *   import { functionGrammar, variableGrammar, classGrammar } from "./yourGrammar.js"
 *
 *   export default {
 *     plugins: [
 *       [oddfuscatorBabelPlugin, {
 *         grammarFor: () => ({ function: functionGrammar, variable: variableGrammar, class: classGrammar }),
 *         reservedNames: ["main", "init"], // whatever your entry points are
 *         random: mulberry32(seedFromSomewhereStable), // e.g. a hash of the file's own source
 *       }],
 *     ],
 *   }
 *
 * OPTIONS (read from the plugin's own config object, i.e. `state.opts`):
 *   grammarFor (required)  same selector as the standalone module: called once
 *                          per scope with {path, depth, isProgram, kind},
 *                          returns {function, variable, class} (any may be
 *                          null/omitted, independently, to leave that kind
 *                          untouched in that scope) or null/undefined to skip
 *                          the scope entirely. `class` takes a noun-only
 *                          grammar -- the same shape as `variable` -- and
 *                          produces PascalCase names (e.g. "Invoice") instead
 *                          of camelCase.
 *   reservedNames          original names that must never be renamed.
 *   random                 RNG to use. Default Math.random -- pass a seeded
 *                          one for reproducible build output (see the note in
 *                          README about why this matters for a pipeline).
 */

import {
  generateFunctionName,
  generateVariableName,
  generateClassName,
  functionGrammarCapacity,
  variableGrammarCapacity, // also sizes class grammars -- same noun-only shape
} from "./generateNames.js"

const RESERVED_WORDS = new Set([
  "break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do",
  "else", "export", "extends", "finally", "for", "function", "if", "import", "in", "instanceof",
  "new", "return", "super", "switch", "this", "throw", "try", "typeof", "var", "void", "while",
  "with", "yield", "let", "static", "enum", "await", "implements", "package", "protected",
  "interface", "private", "public", "null", "true", "false", "undefined", "arguments", "eval",
])

function isFunctionBinding(binding) {
  const { path, constant } = binding
  if (path.isFunction()) return true
  return constant && path.isVariableDeclarator() && path.get("init").isFunction()
}

function isClassBinding(binding) {
  const { path, constant } = binding
  if (path.isClassDeclaration() || path.isClassExpression()) return true
  return constant && path.isVariableDeclarator() && path.get("init").isClassExpression()
}

// function / class / variable, in that priority order -- a class binding is
// never also considered a function binding, since isFunctionBinding() only
// matches actual function nodes or a const/let initialised to one.
function classify(binding) {
  if (isFunctionBinding(binding)) return "function"
  if (isClassBinding(binding)) return "class"
  return "variable"
}

function isRenamable(name, binding, reservedNames) {
  if (binding.kind === "module") return false
  if (reservedNames.has(name)) return false
  return true
}

const generatorsByKind = {
  function: generateFunctionName,
  class: generateClassName,
  variable: generateVariableName,
}

const capacityByKind = {
  function: functionGrammarCapacity,
  class: variableGrammarCapacity, // class grammars are noun-only, same shape as variable grammars
  variable: variableGrammarCapacity,
}

export default function oddfuscatePlugin() {
  return {
    name: "oddfuscator",
    visitor: {
      Program: {
        enter(programPath, state) {
          const options = state.opts || {}
          const grammarFor = options.grammarFor
          if (typeof grammarFor !== "function") {
            throw new Error('oddfuscator: a "grammarFor" option (function) is required')
          }
          const reservedNames = new Set(options.reservedNames ?? [])
          const random = options.random ?? Math.random

          // Every identifier already in this file -- generated names must never collide with these.
          const taken = new Set(RESERVED_WORDS)
          programPath.traverse({
            Identifier(path) {
              taken.add(path.node.name)
            },
          })

          // path.traverse() only visits DESCENDANTS of programPath, never
          // programPath itself -- so Program's own top-level bindings
          // (hoisted functions, top-level var/let/const) need handling
          // separately, alongside the nested walk below.
          //
          // forEachRenamableBinding is called twice (once for the preflight
          // count, once for the actual rename), and each call must get its
          // own fresh `processedScopes` -- sharing one across both calls would
          // make the second call see every scope as "already handled" and do
          // nothing at all.
          function forEachRenamableBinding(callback) {
            const processedScopes = new WeakSet()

            function processScope(path, depth) {
              const scope = path.scope
              if (processedScopes.has(scope)) return
              processedScopes.add(scope)

              // A class's own scope exists only so code INSIDE the class body
              // (e.g. a static method) can refer to the class by name -- it
              // reports its own Binding for the class's name, with its own
              // referencePaths, entirely separate from the Binding the
              // ENCLOSING scope holds (which is what every reference OUTSIDE
              // the class actually resolves through, e.g. `new Counter()`).
              // Renaming both independently produces two different names for
              // what must be one identifier, so the class's own scope is never
              // a place to rename FROM -- only the enclosing scope's binding is.
              if (path.isClassDeclaration() || path.isClassExpression()) return

              const grammars = grammarFor({ path, depth, isProgram: path.isProgram(), kind: path.node.type })
              if (!grammars) return

              for (const name of Object.keys(scope.bindings)) {
                const binding = scope.bindings[name]
                if (!isRenamable(name, binding, reservedNames)) continue
                const kind = classify(binding)
                const grammar = grammars[kind]
                if (!grammar) continue
                callback({ scope, name, kind, grammar })
              }
            }

            processScope(programPath, 0)

            let depth = 0
            programPath.traverse({
              Scopable: {
                enter(path) {
                  depth++
                  processScope(path, depth)
                },
                exit() {
                  depth--
                },
              },
            })
          }

          const demand = new Map()
          forEachRenamableBinding(({ kind, grammar }) => {
            const entry = demand.get(grammar) ?? { kind, count: 0 }
            entry.count++
            demand.set(grammar, entry)
          })
          const shortfalls = []
          for (const [grammar, { kind, count }] of demand) {
            const capacity = capacityByKind[kind](grammar)
            if (count > capacity) {
              shortfalls.push(`  - a ${kind} grammar can cleanly produce ${capacity} name(s) but ${count} binding(s) need one`)
            }
          }
          if (shortfalls.length) {
            console.warn(
              `oddfuscator (${state.filename ?? "unknown file"}): some names will get a numeric suffix:\n${shortfalls.join("\n")}`,
            )
          }

          // --- Actual rename ---
          forEachRenamableBinding(({ scope, name, kind, grammar }) => {
            const newName = generatorsByKind[kind](grammar, taken, { random })
            taken.add(newName)
            scope.rename(name, newName)
          })
        },
      },
    },
  }
}
