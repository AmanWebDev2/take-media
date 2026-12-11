export class MediaError extends Error {
  status: number
  code: string

  constructor(message: string, status = 400, code = "MEDIA_ERROR") {
    super(message)
    this.status = status
    this.code = code
  }
}

export type Platform = "youtube" | "instagram" | "x"

export const PLATFORM_LABELS: Record<Platform, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  x: "X",
}

export function parseMediaUrl(input: unknown): {
  url: string
  platform: Platform
} {
  if (typeof input !== "string" || input.length > 2048) {
    throw new MediaError(
      "Paste a YouTube, Instagram, or X video link to get started."
    )
  }
  let parsed: URL
  try {
    parsed = new URL(input.trim())
  } catch {
    throw new MediaError(
      "That link doesn’t look right. Include https:// and try again."
    )
  }
  if (
    !["https:", "http:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.port
  ) {
    throw new MediaError("Use a public YouTube, Instagram, or X video link.")
  }
  const host = parsed.hostname.toLowerCase()
  if (
    [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
      "youtu.be",
      "www.youtu.be",
    ].includes(host)
  ) {
    const id = host.endsWith("youtu.be")
      ? parsed.pathname.slice(1)
      : parsed.pathname === "/watch"
        ? parsed.searchParams.get("v")
        : parsed.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)\/?$/)?.[1]
    if (!id || !/^[\w-]{11}$/.test(id)) {
      throw new MediaError(
        "Copy a link to a single YouTube video or Short, rather than a channel or playlist."
      )
    }
    return { url: `https://www.youtube.com/watch?v=${id}`, platform: "youtube" }
  }
  if (
    ["instagram.com", "www.instagram.com", "m.instagram.com"].includes(host)
  ) {
    const match = parsed.pathname.match(/^\/(p|reel|reels|tv)\/([\w-]+)\/?$/)
    if (!match)
      throw new MediaError(
        "Use an Instagram post or Reel link. Profile and Story links aren’t supported."
      )
    return {
      url: `https://www.instagram.com/${match[1] === "reels" ? "reel" : match[1]}/${match[2]}/`,
      platform: "instagram",
    }
  }
  if (
    [
      "x.com",
      "www.x.com",
      "m.x.com",
      "mobile.x.com",
      "twitter.com",
      "www.twitter.com",
      "m.twitter.com",
      "mobile.twitter.com",
    ].includes(host)
  ) {
    const match = parsed.pathname.match(
      /^\/(?:[a-zA-Z0-9_]{1,15}\/status|i\/web\/status|statuses)\/([1-9]\d{0,19})(?:\/video\/([1-9]\d{0,2}))?\/?$/
    )
    if (!match) {
      throw new MediaError(
        "Use a link to an X post containing a video. Profiles, Spaces, and shortened links aren’t supported."
      )
    }
    return {
      url: `https://x.com/i/status/${match[1]}${match[2] ? `/video/${match[2]}` : ""}`,
      platform: "x",
    }
  }
  throw new MediaError(
    "This tool supports YouTube, Instagram, and X. Try a video link from one of these platforms."
  )
}
