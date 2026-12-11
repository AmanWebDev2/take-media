import assert from "node:assert/strict"
import { before, after, test } from "node:test"
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import ts from "typescript"

// Exercise the real process/metadata boundary with deterministic extractor output.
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
const { inspectMedia } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
)
const oldDownloader = process.env.YT_DLP_PATH
const oldFixture = process.env.TAKE_X_PREVIEW_FIXTURE
let directory
let fixturePath

const video = {
  id: "1349794411333394432",
  title: "A public X video",
  uploader: "A creator",
  duration: 12,
  thumbnail: "https://pbs.twimg.com/ext_tw_video_thumb/example.jpg?name=large",
  formats: [
    { height: 720, width: 1280, ext: "mp4", vcodec: "h264", acodec: "aac" },
  ],
}

before(async () => {
  directory = await mkdtemp(join(tmpdir(), "take-x-preview-"))
  fixturePath = join(directory, "media.json")
  const executable = join(directory, "extractor")
  await writeFile(
    executable,
    '#!/usr/bin/env node\nconst fs=require("node:fs");const a=process.argv.slice(2);if(!a[a.indexOf("--use-extractors")+1].split(",").includes("twitter")){process.stderr.write("Twitter extractor is disabled");process.exit(1)};process.stdout.write(fs.readFileSync(process.env.TAKE_X_PREVIEW_FIXTURE,"utf8"));\n',
    { mode: 0o700 }
  )
  process.env.YT_DLP_PATH = executable
  process.env.TAKE_X_PREVIEW_FIXTURE = fixturePath
})
after(async () => {
  if (oldDownloader === undefined) delete process.env.YT_DLP_PATH
  else process.env.YT_DLP_PATH = oldDownloader
  if (oldFixture === undefined) delete process.env.TAKE_X_PREVIEW_FIXTURE
  else process.env.TAKE_X_PREVIEW_FIXTURE = oldFixture
  await rm(directory, { recursive: true, force: true })
})

async function preview(
  info,
  url = "https://x.com/creator/status/1349794411333394432"
) {
  await writeFile(fixturePath, JSON.stringify(info))
  return inspectMedia(url)
}

test("X preview includes source identity, available quality, audio, and a trusted thumbnail", async () => {
  const result = await preview(video)
  assert.equal(result.platform, "x")
  assert.equal(result.url, "https://x.com/i/status/1349794411333394432")
  assert.equal(result.creator, "A creator")
  assert.deepEqual(result.qualities, [720, 480])
  assert.equal(result.hasAudio, true)
  assert.equal(result.thumbnail, video.thumbnail)
})

test("a selected entry from a multi-video X post is the previewed video", async () => {
  const result = await preview({
    _type: "playlist",
    id: "post",
    title: "Post title",
    entries: [{ ...video, title: "First video" }],
  })
  assert.equal(result.title, "First video")
  assert.equal(result.duration, 12)
  assert.equal(result.platform, "x")
})

test("an explicit X video selection stays in the source URL", async () => {
  const result = await preview(
    { ...video, title: "Second video" },
    "https://twitter.com/creator/status/1349794411333394432/video/2?s=20"
  )
  assert.equal(result.url, "https://x.com/i/status/1349794411333394432/video/2")
  assert.equal(result.title, "Second video")
})

test("X support does not relax the existing Instagram multi-item restriction", async () => {
  await assert.rejects(
    preview(
      { _type: "playlist", id: "post", entries: [video] },
      "https://instagram.com/p/example/"
    ),
    /multiple items/
  )
})

test("posts without video and untrusted thumbnails are not presented as supported video previews", async () => {
  await assert.rejects(
    preview({ ...video, formats: [] }),
    /doesn’t contain a downloadable video/
  )
  const result = await preview({
    ...video,
    thumbnail: "https://pbs.twimg.com.evil.example/preview.jpg",
  })
  assert.equal(result.thumbnail, null)
})
