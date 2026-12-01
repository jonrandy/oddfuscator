// sample usage in vite.config.js

// import { defineConfig } from "vite"
// import oddfuscatorPlugin from "oddfuscator"
// import { functionGrammar, variableGrammar } from "./yourGrammar.js"

// export default defineConfig({
//   plugins: [
//     oddfuscatorPlugin({
//       grammarFor: () => ({ function: functionGrammar, variable: variableGrammar }),
//       reservedNames: ["main", "init"], // whatever your entry points are
//       random: mulberry32(seedFromSomewhereStable), // e.g. a hash of the file's own source
//     }),
//   ],
// })

// sample babel usage

// import oddfuscatorBabelPlugin from "oddfuscator/babel"
// import { functionGrammar, variableGrammar } from "./yourGrammar.js"

// export default {
//   plugins: [
//     [oddfuscatorBabelPlugin, {
//       grammarFor: () => ({ function: functionGrammar, variable: variableGrammar }),
//       reservedNames: ["main", "init"], // whatever your entry points are
//       random: mulberry32(seedFromSomewhereStable), // e.g. a hash of the file's own source
//     }],
//   ],
// }
