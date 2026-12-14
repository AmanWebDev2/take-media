import { readFile } from "node:fs/promises"
import ts from "typescript"

// Exercise the real process/metadata boundary with deterministic extractor output.
let source = await readFile(
  new URL("../lib/media-server.ts", import.meta.url),
  "utf8"
)
for (const name of [
  "media-url",
  "downloader-error",
  "video-compatibility",
  "youtube-captions",
]) {
  source = source.replace(
    JSON.stringify(`@/lib/${name}`),
    JSON.stringify(new URL(`../lib/${name}.ts`, import.meta.url).href)
  )
}
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText
export const {
  assertSameOrigin,
  inspectMedia,
  extractTranscript,
  downloadMedia,
} = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
)
