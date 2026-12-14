import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { promisify } from "node:util"
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, extname, join } from "node:path"
import { MediaError, parseMediaUrl, type Platform } from "@/lib/media-url"
import { classifyDownloaderError } from "@/lib/downloader-error"
import {
  captionText,
  captionTracks,
  isCaptionLanguage,
  type YouTubeCaptions,
} from "@/lib/youtube-captions"
import {
  prepareCompatibleMp4,
  VideoCompatibilityError,
} from "@/lib/video-compatibility"

const execute = promisify(execFile)
const MAX_BYTES = 250 * 1024 * 1024
const MAX_SECONDS = 30 * 60
const MAX_CAPTION_BYTES = 4 * 1024 * 1024
const PREVIEW_TTL_MS = 120_000
const MAX_PREVIEWS = 32
const videoFilter = `!is_live & duration <=? ${MAX_SECONDS}`
const globalState = globalThis as typeof globalThis & {
  mediaActive?: number
  youtubePreviews?: Map<string, CachedPreview>
}

const baseArgs = [
  "--ignore-config",
  "--no-playlist",
  "--playlist-items",
  "1",
  "--no-warnings",
  "--no-progress",
  "--socket-timeout",
  "20",
  "--retries",
  "1",
  "--extractor-retries",
  "1",
  "--no-remote-components",
  "--js-runtimes",
  `node:${process.execPath}`,
  "--use-extractors",
  "youtube,instagram,twitter",
  "--no-cookies-from-browser",
]

const captionArgs = [
  "--write-subs",
  "--write-auto-subs",
  "--sub-format",
  "json3",
]
const captionExtractor = "youtube:skip=translated_subs"

// A full YouTube dump repeats signed URLs for every combination of source
// language, translation and format. Simulate selection of just one JSON3
// format per language, without fetching captions until the user asks.
const youtubePreviewArgs = [
  "--simulate",
  ...captionArgs,
  "--sub-langs",
  "all,-live_chat",
  "--output-na-placeholder",
  "null",
  "--print",
  '{"video":%(.{id,title,uploader,channel,duration,thumbnail,is_live,_type,language,subtitles,requested_subtitles})j,"formats":%(formats.:.{height,width,ext,vcodec,acodec})j}',
]

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin")
  if (!origin) return
  const target = new URL(request.url)
  // Next normalizes loopback IPs to localhost. Restore the browser's exact
  // hostname only when the Host header also matches the request port.
  if (target.hostname === "localhost") {
    const host = request.headers.get("host")
    for (const ip of ["127.0.0.1", "[::1]"]) {
      if (host === target.host.replace("localhost", ip)) {
        target.hostname = ip
        break
      }
    }
  }
  if (origin !== target.origin) {
    throw new MediaError("Please download from this site’s own page.", 403)
  }
}

async function readLimitedText(
  body: ReadableStream<Uint8Array>,
  limit: number,
  message: string
) {
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > limit) {
        await reader.cancel()
        throw new MediaError(message, 413)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks, length).toString("utf8")
}

export async function readMediaRequest(
  request: Request
): Promise<Record<string, unknown>> {
  assertSameOrigin(request)
  if (!request.headers.get("content-type")?.includes("application/json")) {
    throw new MediaError("Send a video link as JSON.", 415)
  }
  if (!request.body) throw new MediaError("Paste a video link to continue.")
  const json = await readLimitedText(
    request.body,
    4096,
    "That link is too long."
  )
  let body: unknown
  try {
    body = JSON.parse(json)
  } catch {
    throw new MediaError("Send a valid video link.")
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new MediaError("Send a valid video link.")
  }
  return body as Record<string, unknown>
}

function localTool(name: string) {
  const local = join(
    process.cwd(),
    ".tools",
    process.platform === "win32" ? `${name}.exe` : name
  )
  return existsSync(local) ? local : undefined
}

function downloaderPath() {
  return process.env.YT_DLP_PATH || localTool("yt-dlp") || "yt-dlp"
}

async function withMediaSlot<T>(task: () => Promise<T>) {
  if ((globalState.mediaActive ?? 0) >= 2) {
    throw new MediaError(
      "Two links are already being processed. Please try again in a moment.",
      429
    )
  }
  globalState.mediaActive = (globalState.mediaActive ?? 0) + 1
  try {
    return await task()
  } finally {
    globalState.mediaActive--
  }
}

async function run(
  args: string[],
  platform: Platform,
  signal?: AbortSignal,
  timeout = 60_000
) {
  try {
    const result = await withMediaSlot(() =>
      execute(downloaderPath(), [...baseArgs, ...args], {
        timeout,
        maxBuffer: 8 * 1024 * 1024,
        signal,
        encoding: "utf8",
      })
    )
    return result.stdout
  } catch (error) {
    const failure = error as Error & {
      code?: string
      stderr?: string
      killed?: boolean
    }
    if (failure instanceof MediaError) throw failure
    if (failure.code === "ENOENT")
      throw new MediaError(
        "The download service needs yt-dlp installed on its server.",
        503
      )
    if (failure.name === "AbortError")
      throw new MediaError("Request cancelled.", 499)
    if (failure.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
      throw new MediaError(
        "The downloader returned more data than the server can process for this video.",
        502,
        "DOWNLOADER_OUTPUT_TOO_LARGE"
      )
    if (failure.killed)
      throw new MediaError(
        "This video took too long to process. Try a shorter video.",
        504
      )
    const reason = classifyDownloaderError(failure.stderr || "", platform)
    // Keep session data, URLs, and raw upstream responses out of logs and clients.
    console.warn("[media] Downloader request failed", {
      platform,
      code: reason.code,
    })
    throw new MediaError(reason.message, reason.status, reason.code)
  }
}

type RawMedia = YouTubeCaptions & {
  id?: string
  title?: string
  uploader?: string
  channel?: string
  duration?: number
  thumbnail?: string
  is_live?: boolean
  _type?: string
  entries?: RawMedia[]
  formats?: {
    height?: number
    width?: number
    ext?: string
    vcodec?: string
    acodec?: string
  }[]
}

type Source = ReturnType<typeof parseMediaUrl>
export type MediaPreview = ReturnType<typeof buildPreview>
type CachedPreview = {
  expires: number
  preview: MediaPreview
  captions: Map<string, string>
}

// The two Next routes can share a Node process. Only keep the small, validated
// preview and its private caption endpoints. Never send signed URLs to clients.
const previews: Map<string, CachedPreview> = (globalState.youtubePreviews ??=
  new Map())

function cachedPreview(url: string) {
  const entry = previews.get(url)
  if (entry && entry.expires > Date.now()) return entry
  previews.delete(url)
}

async function readMetadata(
  source: Source,
  signal: AbortSignal | undefined,
  deadline: number,
  quick = false
): Promise<RawMedia> {
  const youtube = source.platform === "youtube"
  const previewArgs = youtube
    ? [
        ...youtubePreviewArgs,
        "--extractor-args",
        quick ? `${captionExtractor};player_skip=js` : captionExtractor,
        ...(quick ? ["--ignore-no-formats-error"] : []),
      ]
    : ["--dump-single-json"]
  const output = await run(
    [...previewArgs, "--skip-download", "--", source.url],
    source.platform,
    signal,
    Math.max(1, deadline - Date.now())
  )
  try {
    const result = JSON.parse(output)
    return youtube ? { ...result.video, formats: result.formats } : result
  } catch {
    throw new MediaError(
      "The platform returned an incomplete preview. Please try again.",
      502
    )
  }
}

function hasVideo(media: RawMedia) {
  return media.formats?.some(
    (f) =>
      f.vcodec !== "none" &&
      (f.vcodec ||
        f.height ||
        f.width ||
        ["mp4", "webm", "mov"].includes(f.ext ?? ""))
  )
}

export async function inspectMedia(input: unknown, signal?: AbortSignal) {
  const source = parseMediaUrl(input)
  const cached = cachedPreview(source.url)
  if (cached) return cached.preview
  // Preview only needs quality metadata. Resolve playback URLs if the lighter
  // YouTube lookup cannot find a video stream. Downloads always resolve them.
  const deadline = Date.now() + 60_000
  const youtube = source.platform === "youtube"
  let media = await readMetadata(source, signal, deadline, youtube)
  if (
    youtube &&
    !hasVideo(media) &&
    !media.is_live &&
    media.id &&
    (media.duration ?? 0) <= MAX_SECONDS
  ) {
    media = await readMetadata(source, signal, deadline)
  }
  const preview = buildPreview(source, media)
  if (preview.captions) {
    const captions = new Map<string, string>()
    const videoId = new URL(source.url).searchParams.get("v")
    for (const { language } of preview.captions) {
      const url = media.requested_subtitles?.[language]?.url
      if (
        url?.startsWith("https://www.youtube.com/api/timedtext?") &&
        new URL(url).searchParams.get("v") === videoId
      ) {
        captions.set(language, url)
      }
    }
    if (previews.size >= MAX_PREVIEWS)
      previews.delete(previews.keys().next().value!)
    previews.set(source.url, {
      preview,
      captions,
      expires: Date.now() + PREVIEW_TTL_MS,
    })
  }
  return preview
}

function buildPreview(source: Source, media: RawMedia) {
  // Twitter returns a playlist envelope for multi-video posts even with
  // --no-playlist. --playlist-items 1 selects the same first video for preview
  // and download; explicit /video/N links already return a single item.
  if (
    source.platform === "x" &&
    media._type === "playlist" &&
    media.entries?.length === 1 &&
    media.entries[0]
  ) {
    media = media.entries[0]
  }
  if (media.is_live || (media.duration ?? 0) > MAX_SECONDS) {
    throw new MediaError(
      "Choose a finished video under 30 minutes. Live streams aren’t supported yet.",
      422
    )
  }
  if (media._type === "playlist" || !media.id)
    throw new MediaError(
      "This post has multiple items. Please use a link to a single video.",
      422
    )
  if (!hasVideo(media))
    throw new MediaError("This post doesn’t contain a downloadable video.", 422)
  const formats = media.formats ?? []
  const maxHeight = formats.reduce(
    (max, f) => (f.vcodec === "none" ? max : Math.max(max, f.height ?? 0)),
    0
  )
  const thumbnail =
    media.thumbnail &&
    /^https:\/\/(?:(?:[\w-]+\.)*(?:ytimg\.com|cdninstagram\.com|fbcdn\.net)|pbs\.twimg\.com)\//.test(
      media.thumbnail
    )
      ? media.thumbnail
      : null
  return {
    ...source,
    title: (media.title || "Untitled video").slice(0, 300),
    creator: (media.uploader || media.channel || "Creator").slice(0, 150),
    duration: media.duration ?? null,
    thumbnail,
    qualities: [1080, 720, 480].filter((height) => height <= maxHeight),
    hasAudio: formats.some((f) => f.acodec !== "none"),
    captions: source.platform === "youtube" ? captionTracks(media) : undefined,
  }
}

async function fetchCaptions(url: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(4000)
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    if (response.status === 429) {
      const reason = classifyDownloaderError("HTTP 429", "youtube")
      throw new MediaError(reason.message, reason.status, reason.code)
    }
    return
  }
  const json = await readLimitedText(
    response.body,
    MAX_CAPTION_BYTES,
    "These captions are too large to process."
  )
  return captionText(json)
}

export async function extractTranscript(
  input: unknown,
  language?: unknown,
  signal?: AbortSignal
) {
  const source = parseMediaUrl(input)
  if (source.platform !== "youtube") {
    throw new MediaError("Script extraction requires a YouTube video or Short.")
  }
  if (language !== undefined && !isCaptionLanguage(language)) {
    throw new MediaError("Choose a valid caption language.")
  }
  const deadline = Date.now() + 60_000
  const preview = cachedPreview(source.url)
  const endpoint = language && preview?.captions.get(language)
  if (preview && endpoint) {
    try {
      const text = await withMediaSlot(() => fetchCaptions(endpoint, signal))
      if (text) return { text }
    } catch (error) {
      if (signal?.aborted) throw new MediaError("Request cancelled.", 499)
      if (error instanceof MediaError) throw error
    }
    // Signed URLs can expire early. Refresh through yt-dlp on a miss or failure.
    preview.captions.delete(language)
  }
  const directory = await mkdtemp(join(tmpdir(), "take-captions-"))
  try {
    await run(
      [
        "--skip-download",
        "--match-filters",
        videoFilter,
        ...captionArgs,
        "--extractor-args",
        captionExtractor,
        ...(language ? ["--sub-langs", `^${language}$`] : []),
        "--max-filesize",
        String(MAX_CAPTION_BYTES),
        "--output",
        join(directory, "script.%(ext)s"),
        "--",
        source.url,
      ],
      source.platform,
      signal,
      Math.max(1, deadline - Date.now())
    )
    const file = (await readdir(directory)).find((name) =>
      name.endsWith(".json3")
    )
    if (!file) {
      throw new MediaError(
        "YouTube didn’t provide captions for this selection. Try another language or video.",
        422,
        "CAPTIONS_UNAVAILABLE"
      )
    }
    const path = join(directory, file)
    if ((await stat(path)).size > MAX_CAPTION_BYTES) {
      throw new MediaError("These captions are too large to process.", 413)
    }
    const json = await readFile(path, "utf8")
    let text: string
    try {
      text = captionText(json)
    } catch {
      throw new MediaError(
        "We couldn’t read the captions from YouTube. Please try again.",
        502,
        "INVALID_CAPTIONS"
      )
    }
    if (!text) {
      throw new MediaError(
        "These captions contain no text. Try another language or video.",
        422,
        "CAPTIONS_UNAVAILABLE"
      )
    }
    return { text }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

export async function downloadMedia(
  input: unknown,
  kind: unknown,
  quality: unknown,
  signal?: AbortSignal,
  audioQuality: unknown = "192"
) {
  const source = parseMediaUrl(input)
  if (kind !== "video" && kind !== "audio")
    throw new MediaError("Choose video or audio.")
  if (!["best", "1080", "720", "480"].includes(String(quality)))
    throw new MediaError("Choose an available video quality.")
  if (
    kind === "audio" &&
    !["128", "192", "320"].includes(String(audioQuality))
  ) {
    throw new MediaError("Choose an audio bitrate of 128, 192, or 320 kbps.")
  }
  const deadline = Date.now() + 270_000
  const ffmpegLocation = process.env.FFMPEG_PATH || localTool("ffmpeg")
  const ffprobePath =
    process.env.FFPROBE_PATH ||
    (process.env.FFMPEG_PATH ? undefined : localTool("ffprobe"))
  const directory = await mkdtemp(join(tmpdir(), "take-media-"))
  try {
    const args = [
      "--concurrent-fragments",
      "4",
      "--max-filesize",
      String(MAX_BYTES),
      "--match-filters",
      videoFilter,
      "--output",
      join(directory, "%(title).100B.%(ext)s"),
      "--restrict-filenames",
      "--no-write-thumbnail",
      "--no-write-info-json",
      "--no-write-subs",
    ]
    if (ffmpegLocation) args.push("--ffmpeg-location", ffmpegLocation)
    if (kind === "audio") {
      args.push(
        "--format",
        "bestaudio/best",
        "--extract-audio",
        "--audio-format",
        "mp3",
        "--audio-quality",
        `${audioQuality}K`
      )
    } else {
      const limit = quality === "best" ? "" : `[height<=${quality}]`
      args.push(
        "--format",
        `bv*${limit}[ext=mp4]+ba[ext=m4a]/b${limit}[ext=mp4]/bv*${limit}+ba/b${limit}`,
        "--format-sort",
        "res,vcodec:h264,acodec:aac",
        "--merge-output-format",
        "mkv"
      )
    }
    await run([...args, "--", source.url], source.platform, signal, 180_000)
    const files = (await readdir(directory)).filter((name) =>
      kind === "audio"
        ? name.endsWith(".mp3")
        : /\.(mp4|mkv|webm|mov|m4v)$/i.test(name)
    )
    if (files.length !== 1)
      throw new MediaError(
        "The video couldn’t be prepared. It may exceed the 30 minute or 250 MB limit.",
        422
      )
    let path = join(directory, files[0])
    let info = await stat(path)
    if (info.size > MAX_BYTES)
      throw new MediaError(
        "This file exceeds the 250 MB download limit. Try a lower quality.",
        422
      )
    let name = files[0]
    if (kind === "video") {
      const prepared = join(directory, "compatible.mp4")
      // A title can itself be “compatible”; always choose a distinct output path.
      const output =
        prepared === path ? join(directory, "prepared.mp4") : prepared
      try {
        await withMediaSlot(() =>
          prepareCompatibleMp4(path, output, {
            signal,
            timeoutMs: Math.max(1, deadline - Date.now()),
            ffmpegLocation,
            ffprobePath,
          })
        )
      } catch (error) {
        if (error instanceof VideoCompatibilityError) {
          if (error.code === "TOOLS_MISSING")
            throw new MediaError(
              "Video downloads need FFmpeg and FFprobe installed on the server.",
              503,
              "FFMPEG_MISSING"
            )
          if (error.code === "CANCELLED")
            throw new MediaError("Request cancelled.", 499)
          if (error.code === "TIMEOUT")
            throw new MediaError(
              "Preparing this video took too long. Try a lower video quality.",
              504,
              "VIDEO_PREPARATION_TIMEOUT"
            )
          throw new MediaError(
            "We couldn’t prepare a compatible MP4. Try a lower video quality.",
            422,
            "VIDEO_PREPARATION_FAILED"
          )
        }
        throw error
      }
      path = output
      name = `${basename(files[0], extname(files[0]))}.mp4`
      info = await stat(path)
    }
    if (!info.size || info.size > MAX_BYTES)
      throw new MediaError(
        "This file exceeds the 250 MB download limit. Try a lower quality.",
        422
      )
    return {
      path,
      name,
      size: info.size,
      type: kind === "audio" ? "audio/mpeg" : "video/mp4",
      cleanup: () => rm(directory, { recursive: true, force: true }),
    }
  } catch (error) {
    await rm(directory, { recursive: true, force: true })
    throw error
  }
}

export function errorResponse(error: unknown) {
  const known = error instanceof MediaError
  return Response.json(
    {
      error: known ? error.message : "Something went wrong. Please try again.",
      code: known ? error.code : "INTERNAL_ERROR",
    },
    {
      status: known ? error.status : 500,
      headers: {
        "Cache-Control": "no-store",
        ...(known && error.status === 429 ? { "Retry-After": "60" } : {}),
      },
    }
  )
}
