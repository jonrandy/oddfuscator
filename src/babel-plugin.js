/**
 * Babel plugin version of renameWithGrammars.js.
 *
 * Unlike the standalone module, this doesn't parse or print anything itself --
 * Babel's own pipeline does that -- so it has no dependency on @babel/parser
 * or @babel/generator, only on your generateFunctionName.js. Drop it into any
 * tool that already runs Babel (babel-loader, @rollup/plugin-babel, the babel
 * CLI, babel-jest, etc.) and it runs as one more plugin in that pass.
 *
 * USAGE (babel.config.js, a real JS module, so options can be real functions):
 *
 *   import oddfuscatorBabelPlugin from "oddfuscator/babel"
 *   import { functionGrammar, variableGrammar } from "./yourGrammar.js"
 *
 *   export default {
 *     plugins: [
 *       [oddfuscatorBabelPlugin, {
 *         grammarFor: () => ({ function: functionGrammar, variable: variableGrammar }),
 *         reservedNames: ["main", "init"], // whatever your entry points are
 *         random: mulberry32(seedFromSomewhereStable), // e.g. a hash of the file's own source
 *       }],
 *     ],
 *   }
 *
 * OPTIONS (read from the plugin's own config object, i.e. `state.opts`):
 *   grammarFor (required)  same selector as the standalone module: called once
 *                          per scope with {path, depth, isProgram, kind},
 *                          returns {function, variable} (either may be
 *                          null/omitted) or null/undefined to skip the scope.
 *   reservedNames           original names that must never be renamed.
 *   random                  RNG to use. Default Math.random -- pass a seeded
 *                          one for reproducible build output (see the note in
 *                          renameWithGrammars.js about why this matters for a
 *                          pipeline).
 */

import {
  generateFunctionName,
  generateVariableName,
  functionGrammarCapacity,
  variableGrammarCapacity,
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

function isRenamable(name, binding, reservedNames) {
  if (binding.kind === "module") return false
  if (binding.path.isClassDeclaration() || binding.path.isClassExpression()) return false
  if (reservedNames.has(name)) return false
  return true
}

export default function oddfuscatePlugin() {
  return {
    name: "rename-with-grammars",
    visitor: {
      Program: {
        enter(programPath, state) {
          const options = state.opts || {}
          const grammarFor = options.grammarFor
          if (typeof grammarFor !== "function") {
            throw new Error('rename-with-grammars: a "grammarFor" option (function) is required')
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

              const grammars = grammarFor({ path, depth, isProgram: path.isProgram(), kind: path.node.type })
              if (!grammars) return

              for (const name of Object.keys(scope.bindings)) {
                const binding = scope.bindings[name]
                if (!isRenamable(name, binding, reservedNames)) continue
                const isFn = isFunctionBinding(binding)
                const grammar = isFn ? grammars.function : grammars.variable
                if (!grammar) continue
                callback({ scope, name, isFn, grammar })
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

          // --- Preflight: advisory only, never blocks the build (see EXHAUSTION
          // note in renameWithGrammars.js -- generation always succeeds, falling
          // back to numbered names once a grammar's clean combinations run out) ---
          const demand = new Map()
          forEachRenamableBinding(({ isFn, grammar }) => {
            const entry = demand.get(grammar) ?? { kind: isFn ? "function" : "variable", count: 0 }
            entry.count++
            demand.set(grammar, entry)
          })
          const shortfalls = []
          for (const [grammar, { kind, count }] of demand) {
            const capacity = kind === "function" ? functionGrammarCapacity(grammar) : variableGrammarCapacity(grammar)
            if (count > capacity) {
              shortfalls.push(`  - a ${kind} grammar can cleanly produce ${capacity} name(s) but ${count} binding(s) need one`)
            }
          }
          if (shortfalls.length) {
            console.warn(
              `rename-with-grammars (${state.filename ?? "unknown file"}): some names will get a numeric suffix:\n${shortfalls.join("\n")}`,
            )
          }

          // --- Actual rename ---
          forEachRenamableBinding(({ scope, name, isFn, grammar }) => {
            const newName = isFn
              ? generateFunctionName(grammar, taken, { random })
              : generateVariableName(grammar, taken, { random })
            taken.add(newName)
            scope.rename(name, newName)
          })
        },
      },
    },
  }
}
