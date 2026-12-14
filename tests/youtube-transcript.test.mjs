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
else if (args.includes("--print")) {
  const {formats, ...video} = JSON.parse(data)
  const quick = args.includes("--ignore-no-formats-error")
  process.stdout.write(JSON.stringify({video, formats: quick && video.needsPlayer ? [] : formats}))
}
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
  assert.match(template, /formats\.:\.\{height,width,ext,vcodec,acodec\}/)
  assert.ok(args.some((arg) => arg.includes("player_skip=js")))
})

test("the full preview still runs if YouTube needs the player to list formats", async (t) => {
  const { fixture, log } = await fakeDownloader(t)
  await writeFile(
    fixture,
    JSON.stringify({
      id: "test0000001",
      needsPlayer: true,
      formats: [{ height: 1080, vcodec: "h264" }],
    })
  )
  const media = await inspectMedia("https://youtu.be/test0000001")
  assert.deepEqual(media.qualities, [1080, 720, 480])
  assert.doesNotMatch(await readFile(log, "utf8"), /player_skip=js/)
})

async function previewWithCaption(t, id, endpoint) {
  const { fixture, log } = await fakeDownloader(t)
  const link = `https://youtu.be/${id}`
  const signed =
    endpoint ??
    `https://www.youtube.com/api/timedtext?v=${id}&fmt=json3&sig=secret`
  await writeFile(
    fixture,
    JSON.stringify({
      id,
      formats: [{ height: 720, vcodec: "h264" }],
      requested_subtitles: {
        en: { name: "English", ext: "json3", url: signed },
      },
    })
  )
  const media = await inspectMedia(link)
  assert.ok(!JSON.stringify(media).includes("secret"))
  await writeFile(fixture, captions)
  return { link, media, signed, log }
}

test("a recent preview reuses the caption endpoint across equivalent links without another extractor run", async (t) => {
  const { link, media, signed, log } = await previewWithCaption(
    t,
    "test0000002"
  )
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(captions)
  )
  assert.deepEqual(await inspectMedia(media.url), media)
  assert.deepEqual(await extractTranscript(link, "en"), { text: expected })
  assert.equal(mock.mock.callCount(), 1)
  const [url, options] = mock.mock.calls[0].arguments
  assert.equal(url, signed)
  assert.equal(options.redirect, "error")
  assert.equal(options.cache, "no-store")
  assert.match(await readFile(log, "utf8"), /--simulate/)
})

test("expired caption endpoints fall back once and are discarded", async (t) => {
  const { link } = await previewWithCaption(t, "test0000003")
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 403 })
  )
  assert.deepEqual(await extractTranscript(link, "en"), { text: expected })
  assert.deepEqual(await extractTranscript(link, "en"), { text: expected })
  assert.equal(mock.mock.callCount(), 1)
})

for (const [id, endpoint] of [
  [
    "test0000004",
    "https://www.youtube.com.example/api/timedtext?v=test0000004",
  ],
  ["test0000005", "https://www.youtube.com/api/timedtext?v=othervideo1"],
]) {
  test(`reject direct caption requests to ${endpoint}`, async (t) => {
    const mock = t.mock.method(
      globalThis,
      "fetch",
      async () => new Response("")
    )
    const { link } = await previewWithCaption(t, id, endpoint)
    assert.deepEqual(await extractTranscript(link, "en"), { text: expected })
    assert.equal(mock.mock.callCount(), 0)
  })
}

test("a preview older than two minutes cannot supply a signed caption link", async (t) => {
  const { link } = await previewWithCaption(t, "test0000007")
  const later = Date.now() + 121_000
  t.mock.method(Date, "now", () => later)
  const mock = t.mock.method(globalThis, "fetch", async () => new Response(""))
  assert.deepEqual(await extractTranscript(link, "en"), { text: expected })
  assert.equal(mock.mock.callCount(), 0)
})

test("YouTube rate limits do not trigger another request", async (t) => {
  const { link, log } = await previewWithCaption(t, "test0000008")
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 429 })
  )
  await assert.rejects(extractTranscript(link, "en"), {
    status: 429,
    code: "PLATFORM_RATE_LIMITED",
  })
  assert.match(await readFile(log, "utf8"), /--simulate/)
})

test("oversized and cancelled caption responses do not retry with the downloader", async (t) => {
  const { link, log } = await previewWithCaption(t, "test0000006")
  t.mock.method(globalThis, "fetch", async (_, options) => {
    options.signal.throwIfAborted()
    return new Response(new Uint8Array(4 * 1024 * 1024 + 1))
  })
  await assert.rejects(extractTranscript(link, "en"), { status: 413 })
  await assert.rejects(extractTranscript(link, "en", AbortSignal.abort()), {
    status: 499,
  })
  assert.match(await readFile(log, "utf8"), /--simulate/)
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
