import assert from "node:assert/strict"
import { test } from "node:test"
import { classifyDownloaderError } from "../lib/downloader-error.ts"

test("Instagram's ambiguous error is not misreported as a definite private video or rate limit", () => {
  const result = classifyDownloaderError(
    "ERROR: [Instagram] Requested content is not available, rate-limit reached or login required. Use --cookies for authentication",
    "instagram"
  )
  assert.equal(result.code, "PLATFORM_ACCESS_BLOCKED")
  assert.equal(result.status, 422)
})

test("explicit rate limiting and verification produce different recovery messages", () => {
  const limited = classifyDownloaderError(
    "ERROR: HTTP Error 429: Too Many Requests",
    "youtube"
  )
  const verification = classifyDownloaderError(
    "ERROR: Sign in to confirm you’re not a bot. Use --cookies",
    "youtube"
  )
  assert.equal(limited.code, "PLATFORM_RATE_LIMITED")
  assert.equal(limited.status, 429)
  assert.equal(verification.code, "PLATFORM_VERIFICATION_REQUIRED")
  assert.match(verification.message, /public videos/)
})

test("unavailable public videos are distinguished from login requirements", () => {
  assert.equal(
    classifyDownloaderError("ERROR: Video unavailable", "youtube").code,
    "MEDIA_UNAVAILABLE"
  )
  assert.equal(
    classifyDownloaderError("ERROR: Login required", "instagram").code,
    "PLATFORM_LOGIN_REQUIRED"
  )
  assert.equal(
    classifyDownloaderError("ERROR: This video is private", "youtube").code,
    "PRIVATE_MEDIA"
  )
})

test("processing failures are not mistaken for a missing FFmpeg installation", () => {
  assert.equal(
    classifyDownloaderError("ERROR: ffmpeg not found", "youtube").code,
    "FFMPEG_MISSING"
  )
  assert.equal(
    classifyDownloaderError("ERROR: ffmpeg exited with code 1", "youtube").code,
    "DOWNLOAD_FAILED"
  )
})

test("size filters are not mistaken for account restrictions", () => {
  assert.equal(
    classifyDownloaderError(
      "ERROR: Video does not pass filter: restricted duration",
      "youtube"
    ).code,
    "MEDIA_LIMIT_EXCEEDED"
  )
})

test("upstream error contents are not exposed in the public error message", () => {
  const result = classifyDownloaderError(
    "ERROR: failed https://cdn.example/secret?token=private-token",
    "instagram"
  )
  assert(!result.message.includes("private-token"))
  assert(!result.message.includes("cdn.example"))
})

test("X-specific restrictions and missing videos receive accurate platform messages", () => {
  const blocked = classifyDownloaderError(
    "ERROR: HTTP Error 403: Forbidden",
    "x"
  )
  assert.equal(blocked.code, "PLATFORM_ACCESS_BLOCKED")
  assert.match(blocked.message, /^X refused/)
  assert.equal(
    classifyDownloaderError("ERROR: No video could be found in this tweet", "x")
      .code,
    "NO_VIDEO"
  )
  assert.equal(
    classifyDownloaderError("ERROR: Media #2 is not a video", "x").code,
    "NO_VIDEO"
  )
  assert.equal(
    classifyDownloaderError("ERROR: This is a protected tweet", "x").code,
    "PRIVATE_MEDIA"
  )
  assert.match(
    classifyDownloaderError("ERROR: Login required", "x").message,
    /^X requires/
  )
})
