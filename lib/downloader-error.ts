import type { Platform } from "./media-url"

export function classifyDownloaderError(detail: string, platform: Platform) {
  const name = { instagram: "Instagram", youtube: "YouTube", x: "X" }[platform]
  if (
    platform === "x" &&
    /no video (?:could be found|found)|media #\d+ is not a video/i.test(detail)
  ) {
    return {
      code: "NO_VIDEO",
      status: 422,
      message:
        "This X post doesn’t contain a downloadable video. Try a link directly to a video post.",
    }
  }
  if (
    /ffmpeg.*(?:not found|not installed)|ffprobe.*(?:not found|not installed)/i.test(
      detail
    )
  ) {
    return {
      code: "FFMPEG_MISSING",
      status: 503,
      message: "The download service needs FFmpeg installed on its server.",
    }
  }
  if (/larger than|max.filesize|does not pass filter/i.test(detail)) {
    return {
      code: "MEDIA_LIMIT_EXCEEDED",
      status: 422,
      message: "Choose a video under 30 minutes and 250 MB.",
    }
  }
  // Instagram uses one ambiguous upstream error for three different conditions.
  // It is not evidence that a public video is private or that retrying will work.
  if (
    /content is not available, rate-limit reached or login required/i.test(
      detail
    )
  ) {
    return {
      code: "PLATFORM_ACCESS_BLOCKED",
      status: 422,
      message: `${name} couldn’t provide this video to the download server. It may require a signed-in session, be unavailable, or be temporarily rate-limited.`,
    }
  }
  if (
    /HTTP (?:Error )?429|too many requests|rate.limit (?:exceeded|reached)/i.test(
      detail
    )
  ) {
    return {
      code: "PLATFORM_RATE_LIMITED",
      status: 429,
      message: `${name} is temporarily limiting requests from this server. Please wait a few minutes before trying again.`,
    }
  }
  if (/confirm you.?re not a bot|captcha|bot verification/i.test(detail)) {
    return {
      code: "PLATFORM_VERIFICATION_REQUIRED",
      status: 422,
      message: `${name} is asking this download server to verify a signed-in session. This can happen with public videos too; changing the link may not help.`,
    }
  }
  if (
    /private video|video is private|private account|account is private|protected (?:account|tweet|post)|members.only|subscriber.only/i.test(
      detail
    )
  ) {
    return {
      code: "PRIVATE_MEDIA",
      status: 422,
      message:
        "This video is private or limited to members. This tool supports public videos that don’t require account access.",
    }
  }
  if (/login required|log in|sign in|cookies|login/i.test(detail)) {
    return {
      code: "PLATFORM_LOGIN_REQUIRED",
      status: 422,
      message: `${name} requires a signed-in session for this request. This server downloads without an account, so it can’t access that video.`,
    }
  }
  if (
    /video unavailable|removed|deleted|not available|unavailable|HTTP (?:Error )?404/i.test(
      detail
    )
  ) {
    return {
      code: "MEDIA_UNAVAILABLE",
      status: 404,
      message:
        "This video is unavailable or has been removed. Check that the original link still opens.",
    }
  }
  if (/HTTP (?:Error )?403|forbidden|access denied/i.test(detail)) {
    return {
      code: "PLATFORM_ACCESS_BLOCKED",
      status: 422,
      message: `${name} refused this server’s request. A public link can still be blocked by the platform.`,
    }
  }
  if (/unable to extract|unsupported url|no video formats/i.test(detail)) {
    return {
      code: "EXTRACTOR_FAILED",
      status: 502,
      message:
        "The downloader couldn’t read this video’s format. The server’s downloader may need an update.",
    }
  }
  return {
    code: "DOWNLOAD_FAILED",
    status: 422,
    message:
      "We couldn’t read this video. Check that the link opens publicly and try again.",
  }
}
