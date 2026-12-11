import assert from "node:assert/strict"
import { before, after, test } from "node:test"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { prepareCompatibleMp4 } from "../lib/video-compatibility.ts"

const execute = promisify(execFile)
let directory

async function fixture(name, videoCodec, audioCodec, extra = []) {
  const path = join(directory, name)
  const args = [
    "-v",
    "error",
    "-nostdin",
    "-f",
    "lavfi",
    "-i",
    "testsrc=size=128x72:rate=10",
  ]
  if (audioCodec)
    args.push("-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000")
  args.push("-t", "0.6", "-c:v", videoCodec)
  if (videoCodec === "libx264") args.push("-pix_fmt", "yuv420p")
  if (audioCodec) args.push("-c:a", audioCodec)
  args.push(...extra, path)
  await execute("ffmpeg", args)
  return path
}
async function streams(path) {
  const { stdout } = await execute("ffprobe", [
    "-v",
    "error",
    "-show_streams",
    "-of",
    "json",
    path,
  ])
  return JSON.parse(stdout).streams
}
async function videoHash(path) {
  const { stdout } = await execute("ffmpeg", [
    "-v",
    "error",
    "-i",
    path,
    "-map",
    "0:v:0",
    "-c",
    "copy",
    "-f",
    "hash",
    "-hash",
    "sha256",
    "-",
  ])
  return stdout.trim()
}

before(async () => {
  directory = await mkdtemp(join(tmpdir(), "take-compat-test-"))
})
after(async () => {
  await rm(directory, { recursive: true, force: true })
})

test("an MP4 containing VP9 and Opus is converted to H.264 and AAC-LC", async () => {
  const input = await fixture("vp9-opus.mp4", "libvpx-vp9", "libopus")
  const output = join(directory, "converted.mp4")
  assert.equal((await streams(input))[0].codec_name, "vp9")
  const result = await prepareCompatibleMp4(input, output)
  const actual = await streams(output)
  const video = actual.find((stream) => stream.codec_type === "video")
  const audio = actual.find((stream) => stream.codec_type === "audio")
  assert.equal(video.codec_name, "h264")
  assert.equal(video.codec_tag_string, "avc1")
  assert.equal(video.pix_fmt, "yuv420p")
  assert.equal(audio.codec_name, "aac")
  assert.equal(audio.profile, "LC")
  assert.deepEqual(result, { transcodedVideo: true, transcodedAudio: true })
  const bytes = await readFile(output)
  assert(
    bytes.indexOf(Buffer.from("moov")) < bytes.indexOf(Buffer.from("mdat")),
    "MP4 index should precede media for fast start"
  )
  await execute("ffmpeg", [
    "-v",
    "error",
    "-xerror",
    "-i",
    output,
    "-f",
    "null",
    "-",
  ])
})

test("already compatible streams retain their encoded video without another lossy encode", async () => {
  const input = await fixture("h264-aac.mp4", "libx264", "aac")
  const output = join(directory, "copied.mp4")
  assert.deepEqual(await prepareCompatibleMp4(input, output), {
    transcodedVideo: false,
    transcodedAudio: false,
  })
  assert.equal(await videoHash(output), await videoHash(input))
})

test("silent videos remain valid without an invented audio track", async () => {
  const input = await fixture("silent.mp4", "libvpx-vp9", null)
  const output = join(directory, "silent-compatible.mp4")
  await prepareCompatibleMp4(input, output)
  const actual = await streams(output)
  assert.equal(
    actual.find((stream) => stream.codec_type === "video").codec_name,
    "h264"
  )
  assert.equal(
    actual.some((stream) => stream.codec_type === "audio"),
    false
  )
})

test("an existing output file is preserved and intermediate files are removed", async () => {
  const output = join(directory, "existing.mp4")
  await writeFile(output, "keep this file")
  await assert.rejects(
    prepareCompatibleMp4(join(directory, "h264-aac.mp4"), output),
    { code: "EEXIST" }
  )
  assert.equal(await readFile(output, "utf8"), "keep this file")
  assert.equal(
    (await readdir(directory)).some((name) =>
      name.startsWith(".take-compatible-")
    ),
    false
  )
})

test("cancellation does not produce a downloadable partial file", async () => {
  const abort = new AbortController()
  abort.abort()
  const output = join(directory, "cancelled.mp4")
  await assert.rejects(
    prepareCompatibleMp4(join(directory, "h264-aac.mp4"), output, {
      signal: abort.signal,
    }),
    { code: "CANCELLED" }
  )
  assert.equal((await readdir(directory)).includes("cancelled.mp4"), false)
})

test("a missing FFprobe is reported as a server dependency issue", async () => {
  await assert.rejects(
    prepareCompatibleMp4(
      join(directory, "h264-aac.mp4"),
      join(directory, "missing-tool.mp4"),
      { ffprobePath: join(directory, "no-ffprobe") }
    ),
    { code: "TOOLS_MISSING" }
  )
})
