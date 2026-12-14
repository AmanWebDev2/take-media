import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { captionText, captionTracks } from "../lib/youtube-captions.ts"
import {
  assertSameOrigin,
  extractTranscript,
  inspectMedia,
} from "./media-server.mjs"

const url = "https://youtube.com/shorts/aqz-KE-bpKQ?si=example"
const captions = JSON.stringify({
  events: [
    { id: 1, tStartMs: 0 },
    {
      tStartMs: 1000,
      dDurationMs: 2000,
      segs: [{ utf8: "Wel" }, { utf8: "come\n to " }],
    },
    { aAppend: 1, segs: [{ utf8: "\n" }] },
    { tStartMs: 3000, dDurationMs: 1000, segs: [{ utf8: "the show!" }] },
    { tStartMs: 7500, segs: [{ utf8: "नमस्ते" }, { utf8: " दुनिया।" }] },
  ],
})
const expected = "Welcome to the show!\n\nनमस्ते दुनिया।"

test("loopback requests require the browser origin to match the original host and port", () => {
  const request = (host, origin) =>
    new Request("http://localhost:3000/api/transcript", {
      headers: { host, origin },
    })
  for (const host of ["localhost:3000", "127.0.0.1:3000", "[::1]:3000"]) {
    assertSameOrigin(request(host, `http://${host}`))
  }
  for (const origin of [
    "http://localhost:3000",
    "http://127.0.0.1:4000",
    "https://example.com",
  ]) {
    assert.throws(() => assertSameOrigin(request("127.0.0.1:3000", origin)), {
      status: 403,
    })
  }
})

test("JSON3 produces paragraphs without timing or layout events", () => {
  assert.equal(captionText(captions), expected)
  assert.equal(captionText('{"events":[{"segs":[{"utf8":"  "}]}]}'), "")
  assert.throws(() => captionText('{"other":[]}'))
})

test("caption choices prefer original audio and creator tracks, without signed URLs or duplicate translations", () => {
  const english = {
    ext: "json3",
    name: "English",
    url: "https://example.com/?token=secret",
  }
  const hindi = { ext: "json3", name: "Hindi" }
  assert.deepEqual(
    captionTracks({
      language: "hi-IN",
      subtitles: { en: [english], live_chat: [{ ext: "json" }] },
      requested_subtitles: {
        "en-orig": { ...english, name: "English (Original)" },
        en: english,
        de: {
          ...english,
          name: "German",
          url: "https://example.com/?tlang=de",
        },
        hi: hindi,
        "hi-orig": { ...hindi, name: "Hindi (Original)" },
        live_chat: { ext: "json" },
      },
    }),
    [
      { language: "hi-orig", name: "Hindi", automatic: true },
      { language: "en", name: "English", automatic: false },
    ]
  )
  assert.deepEqual(captionTracks({ subtitles: { live_chat: [] } }), [])
})

test("only individual YouTube URLs and single language codes are accepted", async () => {
  for (const link of [
    "https://x.com/i/status/123",
    "https://instagram.com/reel/example/",
    "https://youtube.com.example/watch?v=aqz-KE-bpKQ",
    "https://youtube.com/playlist?list=123",
  ]) {
    await assert.rejects(extractTranscript(link), { status: 400 })
  }
  for (const code of [
    "all",
    "en.*",
    "en,fr",
    "--help",
    "live_chat",
    [],
    null,
    "",
  ]) {
    await assert.rejects(extractTranscript(url, code), { status: 400 })
  }
})

async function fakeDownloader(t) {
  const directory = await mkdtemp(join(tmpdir(), "take-test-captions-"))
  const original = process.env.YT_DLP_PATH
  t.after(async () => {
    if (original === undefined) delete process.env.YT_DLP_PATH
    else process.env.YT_DLP_PATH = original
    await rm(directory, { recursive: true, force: true })
  })
  const executable = join(directory, "yt-dlp")
  const log = join(directory, "args.json")
  const fixture = join(directory, "fixture.json")
  await writeFile(
    executable,
    `#!${process.execPath}
const fs = require("node:fs"), path = require("node:path")
const args = process.argv.slice(2)
fs.writeFileSync(${JSON.stringify(log)}, JSON.stringify(args))
const data = fs.readFileSync(${JSON.stringify(fixture)}, "utf8")
if (args.includes("--dump-single-json")) process.stdout.write("x".repeat(9 * 1024 * 1024))
else if (args.includes("--print")) process.stdout.write(data)
else if (data) {
  const dir = path.dirname(args[args.indexOf("--output") + 1])
  fs.writeFileSync(path.join(dir, "script.pt-BR.json3"), data)
}
`,
    { mode: 0o700 }
  )
  process.env.YT_DLP_PATH = executable
  return { fixture, log }
}

test("YouTube previews select compact metadata for videos with many dubbed tracks", async (t) => {
  const { fixture, log } = await fakeDownloader(t)
  await writeFile(
    fixture,
    JSON.stringify({
      id: "aqz-KE-bpKQ",
      language: "en-US",
      formats: [{ height: 720, vcodec: "h264", acodec: "aac" }],
      requested_subtitles: {
        "bn-orig": { ext: "json3", name: "Bangla (Original)" },
        en: {
          ext: "json3",
          name: "English",
          url: "https://example.com/?lang=uk&tlang=en",
        },
        "en-orig": { ext: "json3", name: "English (Original)" },
      },
    })
  )
  const media = await inspectMedia(url)
  assert.deepEqual(media.captions, [
    { language: "en-orig", name: "English", automatic: true },
    { language: "bn-orig", name: "Bangla", automatic: true },
  ])
  assert.deepEqual(media.qualities, [720, 480])
  assert.equal(media.hasAudio, true)
  const args = JSON.parse(await readFile(log, "utf8"))
  assert.ok(args.includes("--simulate"))
  assert.ok(args.includes("--write-auto-subs"))
  assert.ok(args.includes("--write-subs"))
  assert.ok(!args.includes("--dump-single-json"))
  const template = args[args.indexOf("--print") + 1]
  assert.match(template, /requested_subtitles/)
  assert.doesNotMatch(template, /automatic_captions/)
})

test("a downloader buffer overflow is distinguished from an inaccessible video", async (t) => {
  const { fixture } = await fakeDownloader(t)
  await writeFile(fixture, "")
  await assert.rejects(inspectMedia("https://instagram.com/reel/example/"), {
    status: 502,
    code: "DOWNLOADER_OUTPUT_TOO_LARGE",
  })
})

test("the extractor fetches only the selected caption file and always cleans up", async (t) => {
  const { fixture, log } = await fakeDownloader(t)
  await writeFile(fixture, captions)
  assert.deepEqual(await extractTranscript(url, "pt-BR"), { text: expected })
  async function checkCleanup() {
    const args = JSON.parse(await readFile(log, "utf8"))
    assert.equal(existsSync(dirname(args[args.indexOf("--output") + 1])), false)
    return args
  }
  const args = await checkCleanup()
  assert.ok(args.includes("--skip-download"))
  assert.ok(args.includes("--write-subs"))
  assert.ok(args.includes("--write-auto-subs"))
  assert.equal(args[args.indexOf("--sub-langs") + 1], "^pt-BR$")
  assert.equal(args[args.indexOf("--sub-format") + 1], "json3")
  assert.equal(
    args[args.indexOf("--match-filters") + 1],
    "!is_live & duration <=? 1800"
  )
  assert.deepEqual(args.slice(-2), [
    "--",
    "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
  ])
  for (const [data, code] of [
    ["", "CAPTIONS_UNAVAILABLE"],
    ['{"events":[]}', "CAPTIONS_UNAVAILABLE"],
    ["malformed", "INVALID_CAPTIONS"],
  ]) {
    await writeFile(fixture, data)
    await assert.rejects(extractTranscript(url), { code })
    await checkCleanup()
  }
})
