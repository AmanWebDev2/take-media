import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/media": ["./.tools/yt-dlp", "./.tools/licenses/**/*"],
    "/api/transcript": ["./.tools/yt-dlp", "./.tools/licenses/**/*"],
    "/api/download": [
      "./.tools/yt-dlp",
      "./.tools/ffmpeg",
      "./.tools/ffprobe",
      "./.tools/licenses/**/*",
    ],
  },
}

export default nextConfig
