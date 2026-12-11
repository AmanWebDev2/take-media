import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { promisify } from "node:util"
import { test } from "node:test"
import ts from "typescript"

const execute = promisify(execFile)
let source = await readFile(
  new URL("../lib/media-server.ts", import.meta.url),
  "utf8"
)
for (const name of ["media-url", "downloader-error", "video-compatibility"]) {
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
const { inspectMedia, downloadMedia } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
)

test("a packaged runtime previews and prepares MP4 without system media tools on PATH", async () => {
  const directory = await mkdtemp(join(tmpdir(), "take-bundled-tools-"))
  const cwd = process.cwd()
  const variables = ["PATH", "YT_DLP_PATH", "FFMPEG_PATH", "FFPROBE_PATH"]
  const saved = Object.fromEntries(
    variables.map((name) => [name, process.env[name]])
  )
  let download
  try {
    const ffmpeg = (await execute("which", ["ffmpeg"])).stdout.trim()
    const ffprobe = (await execute("which", ["ffprobe"])).stdout.trim()
    const fixture = join(directory, "fixture.mp4")
    await execute(ffmpeg, [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=size=128x72:rate=10",
      "-t",
      "0.2",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      fixture,
    ])
    const tools = join(directory, ".tools")
    await mkdir(tools)
    await symlink(ffmpeg, join(tools, "ffmpeg"))
    await symlink(ffprobe, join(tools, "ffprobe"))
    const argumentsPath = join(directory, "arguments.json")
    await writeFile(
      join(tools, "yt-dlp"),
      `#!${process.execPath}\n` +
        `const fs=require('node:fs'),path=require('node:path'),args=process.argv.slice(2);` +
        `if(args.includes('--dump-single-json')){process.stdout.write(JSON.stringify({id:'1349794411333394432',title:'Packaged video',formats:[{height:720,vcodec:'h264',acodec:'none'}]}))}` +
        `else{fs.writeFileSync(${JSON.stringify(argumentsPath)},JSON.stringify(args));fs.copyFileSync(${JSON.stringify(fixture)},path.join(path.dirname(args[args.indexOf('--output')+1]),'video.mp4'))}\n`,
      { mode: 0o700 }
    )
    process.chdir(directory)
    for (const name of variables) delete process.env[name]
    process.env.PATH = dirname(process.execPath)
    const url = "https://x.com/creator/status/1349794411333394432"
    assert.equal((await inspectMedia(url)).title, "Packaged video")
    download = await downloadMedia(url, "video", "720")
    const args = JSON.parse(await readFile(argumentsPath, "utf8"))
    assert.equal(
      args[args.indexOf("--ffmpeg-location") + 1],
      join(process.cwd(), ".tools", "ffmpeg")
    )
    const { stdout } = await execute(ffprobe, [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_name,codec_tag_string,pix_fmt",
      "-of",
      "json",
      download.path,
    ])
    const stream = JSON.parse(stdout).streams[0]
    assert.equal(stream.codec_name, "h264")
    assert.equal(stream.codec_tag_string, "avc1")
    assert.equal(stream.pix_fmt, "yuv420p")
    assert.equal(download.type, "video/mp4")
    assert.ok(download.size > 0)
  } finally {
    process.chdir(cwd)
    for (const name of variables) {
      if (saved[name] === undefined) delete process.env[name]
      else process.env[name] = saved[name]
    }
    await download?.cleanup()
    await rm(directory, { recursive: true, force: true })
  }
})
