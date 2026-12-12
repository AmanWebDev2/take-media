import { execFile } from "node:child_process"
import { chmod, copyFile, mkdir, stat } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

const execute = promisify(execFile)
const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL("../", import.meta.url))
const directory = join(root, ".tools")

if (process.platform !== "linux" || process.arch !== "x64") {
  throw new Error(
    "Run vercel-build on Vercel’s Linux x64 builder. Use pnpm build for local builds."
  )
}

await mkdir(join(directory, "licenses"), { recursive: true })
// Explicitly run the installer too, so this works when package-manager install
// scripts are disabled. It reuses the binary when it is already installed.
await execute(process.execPath, [require.resolve("ffmpeg-static/install.js")], {
  timeout: 180_000,
})
const ffmpeg = require("ffmpeg-static")
const ffprobe = require("@ffprobe-installer/ffprobe").path

for (const [name, source] of [
  ["ffmpeg", ffmpeg],
  ["ffprobe", ffprobe],
]) {
  const destination = join(directory, name)
  await copyFile(source, destination)
  await chmod(destination, 0o755)
  await execute(destination, ["-version"], { timeout: 30_000 })
}

await copyFile(
  `${ffmpeg}.LICENSE`,
  join(directory, "licenses", "ffmpeg.LICENSE")
)
await copyFile(
  join(dirname(ffprobe), "package.json"),
  join(directory, "licenses", "ffprobe-package.json")
)
await copyFile(
  join(dirname(ffprobe), "README.md"),
  join(directory, "licenses", "ffprobe-README.md")
)

const { stdout } = await execute(
  process.execPath,
  [
    join(root, "scripts/setup-downloader.mjs"),
    process.env.YT_DLP_VERSION || "2026.12.06",
  ],
  { timeout: 180_000 }
)
process.stdout.write(stdout)
await execute(join(directory, "yt-dlp"), ["--version"], { timeout: 30_000 })

const sizes = await Promise.all(
  ["yt-dlp", "ffmpeg", "ffprobe"].map(
    async (name) => (await stat(join(directory, name))).size
  )
)
const total = sizes.reduce((sum, size) => sum + size, 0)
if (total > 220 * 1024 * 1024) {
  throw new Error("Media tools exceed the deployment size budget.")
}
console.log(
  `Verified Vercel media tools (${(total / 1024 / 1024).toFixed(1)} MiB).`
)
