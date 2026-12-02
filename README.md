# oddfuscator

Rename your JS function and variable identifiers according to a grammar you supply — e.g. turn `calculateTotal`/`subtotal` into `shareGrumpyCloud`/`tummySymbol`, while the code keeps working exactly as before.

Available as a Babel plugin (`oddfuscator/babel`) you can drop into any Babel-based pipeline, and a Vite plugin (`oddfuscator`) that wraps it for use in a Vite project — including Vue SFCs.

## Installation

```
npm install --save-dev oddfuscator @babel/core
```

`@babel/core` is a peer dependency — both entry points need it, since the Vite plugin runs Babel under the hood. If you're using the Vite integration, you'll also need Vite itself (5, 6, or 7) already in your project.

## How renaming works

A name is only ever touched if it's a **function** or a **variable** binding that Babel can see:

- **Function**: function declarations, function expressions (named or not), arrow functions, and `const`/`let` bindings whose initialiser is a function (e.g. `const handler = () => {}`) — but only if the binding is never reassigned.
- **Variable**: everything else — `var`/`let`/`const`, function parameters, catch-clause parameters, and so on.
- **Class**: `class Foo {}`, `class Foo extends Bar {}`, and a `const`/`let` bound to a class expression (e.g. `const Foo = class {}`) — again, only if never reassigned.
- **Left alone, always**: imports, and anything you list in `reservedNames` (e.g. an entry point called by name from outside the file).

Each scope (a function, a block, the whole file) can be given its own grammar via a `grammarFor` selector you supply, so different parts of a file — or different files entirely — can draw from different word pools if you want that.

Every grammar is finite, but renaming never fails because of it: once a grammar's "clean" combinations are used up, a number gets appended to a random base name instead (`getUser` → `getUser1` → `getUser2` …). If this is happening a lot, you'll see a one-line `console.warn` telling you roughly how much over capacity a grammar is for a given file — it's advisory only and never blocks anything.

Renaming is scoped **per file** — each module gets transformed independently, with its own set of names-already-in-use seeded from whatever identifiers already exist in that file. There's no cross-file bookkeeping, so the same generated name can legitimately show up in two different files; that's expected and harmless, since they're different modules.

## Grammar format

A **function grammar** has a `verbs` list and a `nouns` map, where each noun maps to a (possibly empty) list of modifiers it can combine with:

```js
const functionGrammar = {
  verbs: ["share", "spread", "beam", "sparkle", "unleash", "cast"],
  nouns: {
    rainbow: ["Trail", "Bridge", "Arc"],
    cloud: ["Puff", "Castle"],
    wish: ["Star", "Bear"],
  },
}
```

Names take the shape `verbNoun[Modifier]` — e.g. `shareRainbow`, `beamCloudPuff`. A modifier is only ever drawn from the pool that belongs to the noun it's attached to.

A **variable grammar** is just the `nouns` map on its own (no verbs), producing `noun[Modifier]` names — e.g. `rainbow`, `cloudPuff`.

A **class grammar** uses the exact same shape as a variable grammar — just the `nouns` map, no verbs — but produces PascalCase names instead: `Rainbow`, `CloudPuff`. There's nothing stopping you from passing the *same* grammar object for both `variable` and `class` if you don't want a separate vocabulary for class names.

Casing rules apply automatically either way: a function name's verb always starts lowercase, a noun always starts uppercase — **unless the noun (or modifier) you wrote is entirely uppercase**, in which case it's left exactly as-is (so `URL` stays `URL`, never `uRL`). Variable names follow the same rule but lowercase the first letter of the noun too, again except when it's all-uppercase.

### A full example grammar

```js
// grammars/careBears.js
export const functionGrammar = {
  verbs: ["share", "spread", "beam", "sparkle", "unleash", "summon", "cast", "radiate", "cheer", "comfort", "glow", "hug"],
  nouns: {
    careBearStare: ["Beam", "Power", "Blast"],
    rainbow: ["Trail", "Bridge", "Arc"],
    cloud: ["Puff", "Castle"],
    heart: ["Glow", "Symbol"],
    friendship: ["Bond", "Power"],
    tenderheart: ["Hug", "Gaze"],
    funshine: ["Smile", "Beam"],
    grumpy: ["Cloud", "Frown"],
    cheer: ["Rainbow", "Sparkle"],
    wish: ["Star", "Bear"],
  },
}

export const variableGrammar = {
  rainbow: ["Glow", "Trail"],
  cloud: ["Fluff", "Puff"],
  heart: ["Beat", "Glow"],
  stareBeam: [],
  careBearCousin: [],
  tummySymbol: [],
}

// Same shape as variableGrammar -- a class grammar is just nouns, no verbs --
// reused here rather than inventing a separate pool, but there's no
// requirement to share one: give classes their own vocabulary if you want.
export const classGrammar = variableGrammar
```

## Using the Babel plugin directly

```js
// babel.config.js
import oddfuscate from "oddfuscator/babel"
import { functionGrammar, variableGrammar, classGrammar } from "./grammars/careBears.js"

export default {
  plugins: [
    [oddfuscate, {
      grammarFor: () => ({ function: functionGrammar, variable: variableGrammar, class: classGrammar }),
      reservedNames: ["main", "init"],
    }],
  ],
}
```

Options:

| Option          | Required | Description |
|-----------------|----------|-------------|
| `grammarFor`    | yes      | Called once per scope with `{ path, depth, isProgram, kind }`. Return `{ function: grammar, variable: nounGrammar, class: nounGrammar }` to rename any combination of the three kinds in that scope — omit/null a field to leave that kind alone there — or return `null`/`undefined` to skip the scope entirely. |
| `reservedNames` | no       | An array of original names that must never be renamed anywhere in the file — e.g. an entry point invoked by name from outside it. |
| `random`        | no       | RNG to use for picking names. Defaults to `Math.random`. See [Reproducible output](#reproducible-output) below before relying on this for determinism. |

## Using the Vite plugin

```js
// vite.config.js
import { defineConfig } from "vite"
import vue from "@vitejs/plugin-vue"
import oddfuscator from "oddfuscator"
import { functionGrammar, variableGrammar, classGrammar } from "./grammars/careBears.js"

export default defineConfig({
  plugins: [
    vue(),
    oddfuscator({
      grammarFor: () => ({ function: functionGrammar, variable: variableGrammar, class: classGrammar }),
      reservedNames: ["createApp", "mount", "App"],
    }),
  ],
})
```

This accepts everything the Babel plugin does (`grammarFor`, `reservedNames`, `random`), plus:

| Option      | Default                   | Description |
|-------------|----------------------------|-------------|
| `include`   | `/\.(vue\|[jt]sx?)$/`       | Which module ids get transformed. |
| `exclude`   | `/node_modules/`           | Which module ids are skipped even if `include` matches. |
| `enforce`   | `"post"`                   | See below — don't change this unless you know why. |
| `parserOpts`| `{ plugins: ["jsx", "typescript"] }` | Passed to Babel's parser. Merge in extra syntax plugins if you need them; this default covers plain JS/TS/JSX/TSX. |

**Why `enforce: "post"` matters for Vue:** `@vitejs/plugin-vue` compiles a `.vue` file's `<script setup>` and `<template>` into one piece of plain JS — the template becomes a render function made of ordinary calls that reference the script's top-level bindings by identifier. Running *after* that compilation means we're just renaming ordinary JS bindings, and Babel's scope analysis naturally updates every reference — including the ones inside the compiled render function — because by that point it's all one scope graph. Running before it would mean trying to parse raw `<template>`/`<script setup>` tags as JavaScript, which fails outright. If you're not using Vue at all, this default is still safe; it just means the plugin runs after whatever other transform (TypeScript stripping, JSX compilation) Vite applies first.

### Exported component/entry names

If something outside your bundle calls a function by name — an exported SFC, a Vue plugin's `install`, a library entry point — put that name in `reservedNames`, the same way as the Babel plugin.

## Reproducible output

By default, every renamed binding is picked using `Math.random()`, so re-running a build can produce different (though always valid) names each time.

If you want the *same* build to produce the *same* names every time — e.g. for stable diffs, caching, or just sane debugging — pass your own seeded RNG via `random`:

```js
oddfuscator({
  grammarFor: () => ({ function: functionGrammar, variable: variableGrammar, class: classGrammar }),
  random: mulberry32(42), // any seeded PRNG returning a number in [0, 1)
})
```

One thing worth knowing: the `random` function you pass is the *same instance* used across every file transformed in that build — it isn't automatically re-seeded per file. In practice this still gives you reproducible output across repeated builds of an unchanged project (the same config, applied to the same files, advances the same RNG the same way). If you need a specific file's names to stay identical even as unrelated files are added or removed elsewhere in the project, you'd want per-file seeding (e.g. derived from a hash of each file's path) — that's not built in today, and would mean a small change to the plugin itself rather than something the current options surface gives you directly.

## Persisting renamed identifiers through a production Vite build

Running `vite build` with default settings will still show the plugin working correctly — but if you then go looking for your renamed identifiers in `dist/`, you won't find them. That's not a bug in the renamer: Vite's default minifier (esbuild) runs *after* every plugin's `transform` step and remaps every identifier to short, single-letter names of its own, overwriting whatever this plugin produced.

To keep your identifiers readable in the shipped build, switch Vite's minifier to terser and turn off just its renaming pass:

```js
// vite.config.js
export default defineConfig({
  plugins: [
    vue(),
    oddfuscator({ /* ...your options */ }),
  ],
  build: {
    minify: "terser",
    terserOptions: {
      mangle: false, // keep renamed identifiers; whitespace/dead-code stripping still happens
    },
  },
})
```

You'll need terser installed, since Vite no longer bundles it by default:

```
npm install -D terser
```

Why this combination specifically:

- **`minify: false` is too blunt.** It disables *everything* — whitespace stripping, dead-code elimination, the works — not just identifier renaming. You'd give up real size savings for no reason.
- **esbuild (Vite's default minifier) doesn't expose a "don't rename identifiers" option** through Vite's config surface, so switching to `"terser"` is the actual mechanism that unlocks this, not an arbitrary choice.
- **`terserOptions.mangle: false` disables only terser's renaming pass.** Everything else terser normally does — whitespace removal, dead-code elimination, constant folding — still runs, so you still get a meaningfully smaller bundle than an unminified one.

Two things worth knowing:

- **Dev mode is unaffected either way.** `vite`/`vite dev` never runs the production minifier at all, so renamed identifiers are always visible there regardless of this setting.
- **Terser is slower than esbuild**, since esbuild's whole selling point is speed. Not something you'll notice on a small project, but worth knowing if this ever needs to run on something much larger.

## License

MIT
