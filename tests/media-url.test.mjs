import assert from "node:assert/strict"
import { test } from "node:test"
import { MediaError, parseMediaUrl } from "../lib/media-url.ts"

test("normalizes YouTube links and removes unrelated query parameters", () => {
  for (const link of [
    "https://youtu.be/aqz-KE-bpKQ?si=tracking",
    "https://www.youtube.com/watch?v=aqz-KE-bpKQ&list=playlist&t=20",
    "https://m.youtube.com/shorts/aqz-KE-bpKQ",
    "https://youtube.com/embed/aqz-KE-bpKQ",
    "http://music.youtube.com/watch?v=aqz-KE-bpKQ",
  ])
    assert.deepEqual(parseMediaUrl(link), {
      url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
      platform: "youtube",
    })
})

test("normalizes Instagram posts and reels", () => {
  assert.deepEqual(
    parseMediaUrl(" https://www.instagram.com/reels/ABC_123-x/?igsh=tracking "),
    {
      url: "https://www.instagram.com/reel/ABC_123-x/",
      platform: "instagram",
    }
  )
  assert.equal(
    parseMediaUrl("https://instagram.com/p/ABC_123/").platform,
    "instagram"
  )
})

test("rejects unsupported hosts, credentials, protocols and ports", () => {
  for (const link of [
    "https://youtube.com.evil.example/watch?v=aqz-KE-bpKQ",
    "https://evil.example/youtube.com/watch?v=aqz-KE-bpKQ",
    "https://youtube.com@127.0.0.1/watch?v=aqz-KE-bpKQ",
    "https://user:password@youtube.com/watch?v=aqz-KE-bpKQ",
    "https://127.0.0.1/video.mp4",
    "http://localhost/video.mp4",
    "file:///etc/passwd",
    "ftp://youtube.com/watch?v=aqz-KE-bpKQ",
    "https://youtube.com:1234/watch?v=aqz-KE-bpKQ",
  ])
    assert.throws(() => parseMediaUrl(link), MediaError, link)
})

test("rejects channels, playlists, stories, images without a media id, and option injection", () => {
  for (const link of [
    "https://youtube.com/playlist?list=abc",
    "https://youtube.com/@creator",
    "https://youtu.be/aqz-KE-bpKQ/extra",
    "https://youtube.com/watch?v=--exec",
    "https://instagram.com/creator/",
    "https://instagram.com/stories/creator/123/",
    "https://instagram.com/reel/",
    "--exec=anything",
    "",
    null,
    {},
    "a".repeat(2049),
  ])
    assert.throws(() => parseMediaUrl(link), MediaError)
})

test("normalizes X and legacy Twitter post URLs without tracking parameters", () => {
  for (const link of [
    "https://x.com/BrooklynNets/status/1349794411333394432?s=20",
    "http://twitter.com/BrooklynNets/status/1349794411333394432#video",
    "https://www.twitter.com/BrooklynNets/status/1349794411333394432/",
    "https://mobile.twitter.com/BrooklynNets/status/1349794411333394432",
    "https://m.x.com/BrooklynNets/status/1349794411333394432",
    "https://x.com/i/status/1349794411333394432",
    "https://twitter.com/i/web/status/1349794411333394432",
    "https://twitter.com/statuses/1349794411333394432",
  ])
    assert.deepEqual(parseMediaUrl(link), {
      url: "https://x.com/i/status/1349794411333394432",
      platform: "x",
    })
})

test("keeps the explicitly selected video from an X post", () => {
  assert.deepEqual(
    parseMediaUrl(
      "https://x.com/creator/status/1349794411333394432/video/2?s=46"
    ),
    {
      url: "https://x.com/i/status/1349794411333394432/video/2",
      platform: "x",
    }
  )
})

test("rejects deceptive X domains, arbitrary URLs, and non-video-post routes", () => {
  for (const link of [
    "https://x.com.evil.example/user/status/1349794411333394432",
    "https://x.com@127.0.0.1/user/status/1349794411333394432",
    "https://user:password@x.com/user/status/1349794411333394432",
    "https://twitter.com:8080/user/status/1349794411333394432",
    "https://x.com/user",
    "https://x.com/i/spaces/123",
    "https://x.com/user/status/not-a-number",
    "https://x.com/user/status/1349794411333394432/video/0",
    "https://x.com/user/status/1349794411333394432/redirect/https://localhost",
    "https://t.co/redirect",
  ])
    assert.throws(() => parseMediaUrl(link), MediaError, link)
})
