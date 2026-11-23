// 
// Sample Vite usage
//
// import { defineConfig } from "vite"
// import oddfuscatorPlugin from "oddfuscator"
// import { functionGrammar, variableGrammar } from "./yourGrammar.js"
//
// export default defineConfig({
//   plugins: [
//     oddfuscatorPlugin({
//       grammarFor: () => ({ function: functionGrammar, variable: variableGrammar }),
//       reservedNames: ["main", "init"], // whatever your entry points are
//       random: mulberry32(seedFromSomewhereStable), // e.g. a hash of the file's own source
//     }),
//   ],
// })
//


import { transformAsync } from "@babel/core"
import oddfuscatePlugin from "./babel-plugin.js"

const DEFAULT_INCLUDE = /\.[jt]sx?$/
const DEFAULT_EXCLUDE = /node_modules/

export default function oddfuscatorPlugin(options = {}) {
  const { include = DEFAULT_INCLUDE, exclude = DEFAULT_EXCLUDE, enforce = "pre", parserOpts, ...pluginOptions } = options

  return {
    name: "oddfuscate",
    enforce,

    async transform(code, id) {
      // Strip Vite query params (e.g. ?import, ?url) before matching extensions
      const cleanId = id.split("?")[0]

      if (!include.test(cleanId) || exclude.test(cleanId)) {
        return null
      }

      const result = await transformAsync(code, {
        filename: cleanId,
        ast: false,
        sourceMaps: true,
        configFile: false, // avoid picking up unrelated repo babel configs unless desired
        babelrc: false,
        parserOpts: {
          plugins: ["jsx", "typescript"],
          ...parserOpts,
        },
        plugins: [[oddfuscatePlugin, pluginOptions]],
      })

      if (!result || !result.code) {
        return null
      }

      return {
        code: result.code,
        map: result.map,
      }
    },
  }
}
