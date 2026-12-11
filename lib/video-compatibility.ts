import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { link, rm, stat } from "node:fs/promises"
import { dirname, join } from "node:path"
import { randomUUID } from "node:crypto"

const execute = promisify(execFile)

type Stream = {
  codec_type?: string
  codec_name?: string
  codec_tag_string?: string
  pix_fmt?: string
  profile?: string
}
type Options = {
  signal?: AbortSignal
  timeoutMs?: number
  ffmpegLocation?: string
  ffprobePath?: string
}

export class VideoCompatibilityError extends Error {
  code: string
  constructor(message: string, code: string) {
    super(message)
    this.code = code
  }
}

/** Produce an MP4 with H.264 video and optional AAC-LC audio, preserving the input. */
export async function prepareCompatibleMp4(
  input: string,
  output: string,
  options: Options = {}
) {
  const deadline = Date.now() + (options.timeoutMs ?? 240_000)
  const executable = (name: string) =>
    process.platform === "win32" ? `${name}.exe` : name
  let ffmpeg = executable("ffmpeg")
  let ffprobe = options.ffprobePath || executable("ffprobe")
  if (options.ffmpegLocation) {
    const location = options.ffmpegLocation
    try {
      const isDirectory = (
        await stat(/* turbopackIgnore: true */ location)
      ).isDirectory()
      ffmpeg = isDirectory ? join(location, executable("ffmpeg")) : location
      if (!options.ffprobePath)
        ffprobe = join(
          isDirectory ? location : dirname(location),
          executable("ffprobe")
        )
    } catch {
      throw new VideoCompatibilityError(
        "FFmpeg or FFprobe could not be found.",
        "TOOLS_MISSING"
      )
    }
  }

  async function run(tool: string, args: string[]) {
    try {
      const result = await execute(tool, args, {
        signal: options.signal,
        timeout: Math.max(1, deadline - Date.now()),
        maxBuffer: 1024 * 1024,
        encoding: "utf8",
      })
      return result.stdout
    } catch (error) {
      const failure = error as Error & { code?: string; killed?: boolean }
      if (failure.name === "AbortError")
        throw new VideoCompatibilityError(
          "Video preparation cancelled.",
          "CANCELLED"
        )
      if (failure.code === "ENOENT")
        throw new VideoCompatibilityError(
          "FFmpeg or FFprobe could not be found.",
          "TOOLS_MISSING"
        )
      if (failure.killed)
        throw new VideoCompatibilityError(
          "Video preparation took too long.",
          "TIMEOUT"
        )
      throw new VideoCompatibilityError(
        "The video could not be converted to a compatible MP4.",
        "ENCODING_FAILED"
      )
    }
  }

  async function probe(path: string): Promise<Stream[]> {
    const text = await run(ffprobe, [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,codec_name,codec_tag_string,pix_fmt,profile",
      "-of",
      "json",
      path,
    ])
    try {
      return JSON.parse(text).streams ?? []
    } catch {
      throw new VideoCompatibilityError(
        "Could not read the video’s encoding.",
        "ENCODING_FAILED"
      )
    }
  }

  const streams = await probe(input)
  const video = streams.find((stream) => stream.codec_type === "video")
  const audio = streams.find((stream) => stream.codec_type === "audio")
  if (!video)
    throw new VideoCompatibilityError(
      "The file has no video track.",
      "ENCODING_FAILED"
    )
  const copyVideo = video.codec_name === "h264" && video.pix_fmt === "yuv420p"
  const copyAudio = audio?.codec_name === "aac" && audio.profile === "LC"
  const temporary = join(
    dirname(output),
    `.take-compatible-${randomUUID()}.mp4`
  )
  try {
    const args = [
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-n",
      "-i",
      input,
      "-map",
      "0:v:0",
      "-map",
      "0:a:0?",
      "-sn",
      "-dn",
    ]
    if (copyVideo) args.push("-c:v", "copy")
    else
      args.push(
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-profile:v",
        "high",
        "-pix_fmt",
        "yuv420p",
        "-vf",
        "pad=ceil(iw/2)*2:ceil(ih/2)*2"
      )
    args.push("-tag:v", "avc1")
    if (audio) {
      if (copyAudio) args.push("-c:a", "copy")
      else
        args.push(
          "-c:a",
          "aac",
          "-profile:a",
          "aac_low",
          "-b:a",
          "192k",
          "-ac",
          "2",
          "-ar",
          "48000"
        )
    }
    args.push("-movflags", "+faststart", "-f", "mp4", temporary)
    await run(ffmpeg, args)
    const prepared = await probe(temporary)
    const v = prepared.find((stream) => stream.codec_type === "video")
    const a = prepared.find((stream) => stream.codec_type === "audio")
    if (
      v?.codec_name !== "h264" ||
      v.pix_fmt !== "yuv420p" ||
      v.codec_tag_string !== "avc1" ||
      (audio && (!a || a.codec_name !== "aac" || a.profile !== "LC"))
    ) {
      throw new VideoCompatibilityError(
        "The prepared file failed its compatibility check.",
        "ENCODING_FAILED"
      )
    }
    // Atomic, exclusive publication: an existing output is never replaced.
    await link(temporary, output)
    return {
      transcodedVideo: !copyVideo,
      transcodedAudio: !!audio && !copyAudio,
    }
  } finally {
    await rm(temporary, { force: true })
  }
}
