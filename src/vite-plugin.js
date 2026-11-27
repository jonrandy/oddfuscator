import { transformAsync } from "@babel/core"
import oddfuscatePlugin from "./babel-plugin.js"

const DEFAULT_INCLUDE = /\.(vue|[jt]sx?)$/
const DEFAULT_EXCLUDE = /node_modules/

export default function oddfuscatorPlugin(options = {}) {
  // enforce: "post" matters for .vue -- @vitejs/plugin-vue must compile the SFC
  // (template + script setup) into one plain JS module BEFORE we see it. Run
  // "pre" and we'd be handed raw <template>/<script setup> tags, which aren't
  // parseable JS at all. For plain .js/.ts files this ordering rarely matters,
  // so "post" is a safe default either way.
  const { include = DEFAULT_INCLUDE, exclude = DEFAULT_EXCLUDE, enforce = "post", parserOpts, ...pluginOptions } = options

  return {
    name: "oddfuscate",
    enforce,

    async transform(code, id) {
      const cleanId = id.split("?")[0]

      if (!include.test(cleanId) || exclude.test(cleanId)) {
        return null
      }

      const result = await transformAsync(code, {
        filename: cleanId,
        ast: false,
        sourceMaps: true,
        configFile: false,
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

      return { code: result.code, map: result.map }
    },
  }
}
