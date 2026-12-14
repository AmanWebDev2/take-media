# Allinone creator tools

Paste a public Instagram post/Reel, YouTube video/Short, or X (Twitter) video-post URL into the single link field. The app automatically loads a preview, reveals both video and audio quality options, and scrolls them into view. Links typed manually are checked after a short pause; Enter retries immediately. Audio extraction includes speech and background sound; it does not isolate music or vocals.

For a YouTube video or Short, choose a caption language and click **Extract script**. Read the transcript, copy it, or download a UTF-8 `.txt` file without timestamps. The tool uses creator captions or YouTube’s auto-generated captions and prefers creator captions in the same language. It needs an accessible caption track and does not transcribe audio. The 30-minute video limit also applies to scripts.

The server reuses up to 32 recent YouTube previews per Node process for two minutes. When a preview is available, the server can fetch the selected caption track directly from YouTube. The signed link stays on the server. If it expires or the request reaches a different process, yt-dlp handles extraction. Switching back to a language you already extracted reuses the text in the current browser view.

## Development

Requires Node.js 22.18+ and pnpm, plus FFmpeg on the server’s PATH. Install the current project-local downloader with the setup command. On macOS:

```sh
brew install ffmpeg
pnpm install
pnpm setup:downloader
pnpm dev
```

Open http://localhost:3000. For production, run `pnpm build` then `pnpm start` on a Node host with FFmpeg, yt-dlp, writable temporary storage, and a request timeout of at least five minutes. This backend executes native tools and does not run on a static host or Cloudflare Workers. Optional server environment variables: `YT_DLP_PATH` and `FFMPEG_PATH` (the FFmpeg executable or its containing directory).

## Vercel deployment

Import the GitHub repository as a Next.js project. The committed `vercel.json` selects `pnpm vercel-build`, which installs a checksum-verified Linux yt-dlp executable and copies FFmpeg and FFprobe into `.tools/` on Vercel's build server. It runs each tool to verify the installation before building Next.js. `next.config.ts` explicitly includes those binaries in the media API functions, even though `.tools/` is not committed to Git. No executable paths need to be configured in Vercel.

Vercel builds pin yt-dlp to `2026.12.06`; set the build environment variable `YT_DLP_VERSION` to another stable release or `latest` to update it. FFmpeg and FFprobe build dependencies are pinned in the lockfile. Binaries are installed during the build, never during a user's request. On other Node hosts, environment overrides retain precedence; otherwise local `.tools/` binaries are used before system tools.

Use Vercel's Node.js runtime with Fluid compute. The download route allows up to 300 seconds and streams the prepared file. Conversion is still subject to function memory, temporary storage, and execution limits. Platforms can separately block requests from hosting-provider IP addresses; bundling the tools fixes missing executables but does not bypass platform access restrictions.

## Updating the downloader

Run `pnpm setup:downloader` when platform extraction stops working. This installs the latest official stable yt-dlp release in the ignored `.tools/` directory, verifies its published SHA-256 checksum, and leaves system installations unchanged. Restart the app after updating. To install a specific release, use `pnpm setup:downloader 2026.10.26`.

On macOS, setup extracts the official `yt-dlp_macos.zip` build once and atomically points `.tools/yt-dlp` at its executable. This avoids unpacking the standalone runtime for every preview and download. Keep the linked installation directory alongside the executable. Segmented HLS/DASH downloads fetch up to four fragments concurrently; direct-file downloads retain their normal behavior. MP4 compatibility processing and MP3 conversion still finish before the browser receives the file.

Runtime executable precedence is `YT_DLP_PATH`, then the project-local `.tools/yt-dlp` (or `yt-dlp.exe`), then `yt-dlp` on PATH. For production, install the downloader on the runtime host as part of deployment; the executable is not committed to source control.

The API distinguishes platform rate limits, login requirements, verification requests, unavailable videos, and extractor failures using an additional `code` field. Public visibility does not guarantee that a platform permits anonymous server downloads. No browser sessions or cookies are read automatically.

## API

- `POST /api/media` with JSON `{ "url": "https://..." }` validates the URL and returns the title, creator, thumbnail, duration, audio availability, and quality choices. For YouTube it also returns `captions`, a list of tracks with `language`, `name`, and `automatic` fields.
- `POST /api/transcript` with JSON `{ "url": "https://youtu.be/...", "language": "en" }` returns `{ "text": "..." }` from YouTube captions. Use a language code from the preview or omit it for yt-dlp’s default selection. The server downloads only the caption track, limits it to 4 MiB, and removes the temporary file after processing. Missing or empty captions return HTTP 422 with code `CAPTIONS_UNAVAILABLE`.
- `POST /api/download` with JSON `{ "url": "https://...", "kind": "video", "quality": "720" }` returns an MP4 attachment. Use `"kind": "audio"` and `"audioQuality": "128"`, `"192"`, or `"320"` for an MP3 at that output bitrate (default: 192 kbps). Quality accepts `"best"`, `"1080"`, `"720"`, or `"480"` and is a maximum resolution, subject to source availability.
- Failures return JSON `{ "error": "Human-readable message" }` with an appropriate HTTP status.

Only individual public video URLs are accepted. X links accept x.com and twitter.com, including mobile hosts and /i/status/ or /i/web/status/ URLs. A multi-video X post uses the first video by default; links ending in /video/N retain that selection. X Spaces, profiles, and t.co shorteners are not supported. Account login, private posts, Stories, playlists, live streams, and multi-item posts are not supported. Video downloads are inspected with FFprobe and prepared as H.264 (8-bit 4:2:0) with AAC-LC audio when present, in a fast-start MP4. Compatible streams are copied; incompatible streams are transcoded before the attachment is returned. This prevents VP9/AV1 inside an MP4 container from triggering QuickTime compatibility warnings. `FFPROBE_PATH` optionally overrides the FFprobe executable; otherwise it is resolved beside a configured `FFMPEG_PATH` or from PATH. Videos are limited to 30 minutes and 250 MiB. Two media processes may run at once per Node process. Native downloads are written to unique temporary directories and removed after transfer, cancellation, or processing failure. Requests to platforms may still be blocked by platform restrictions. Keep yt-dlp current when extractors change.

Download content you own or have permission to use. Deploy behind authentication and shared rate limiting before exposing a high-traffic public download service; the current concurrency limit is local to each server process.

## Checks

```sh
node --test tests/*.test.mjs
pnpm typecheck
pnpm lint
pnpm build
```

## UI source

The interface adapts free [Ruixen UI](https://ruixen.com/) components. Source references and the preserved MIT license are in [components/ruixen](components/ruixen/README.md). The existing paste detection, downloads, and MP4 compatibility processing are retained.
