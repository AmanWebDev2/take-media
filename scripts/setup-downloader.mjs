import { createHash, randomUUID } from "node:crypto"
import { execFile } from "node:child_process"
import { chmod, mkdir, rename, rm, symlink, writeFile } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

const execute = promisify(execFile)
const root = fileURLToPath(new URL("../", import.meta.url))
const requested = process.argv[2] || "latest"
const binaries = {
  "darwin-arm64": "yt-dlp_macos.zip",
  "darwin-x64": "yt-dlp_macos.zip",
  "linux-x64": "yt-dlp_linux",
  "linux-arm64": "yt-dlp_linux_aarch64",
  "win32-x64": "yt-dlp.exe",
  "win32-arm64": "yt-dlp_arm64.exe",
}
const asset = binaries[`${process.platform}-${process.arch}`]
if (!asset)
  throw new Error(
    "Unsupported platform. Install yt-dlp and set YT_DLP_PATH to its executable."
  )
if (requested !== "latest" && !/^\d{4}\.\d{2}\.\d{2}$/.test(requested)) {
  throw new Error("Use latest or a stable release version, such as 2026.10.26.")
}

async function get(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "allinone-downloader-setup" },
    signal: AbortSignal.timeout(120_000),
  })
  if (!response.ok)
    throw new Error(`Downloader setup failed: HTTP ${response.status}`)
  return response
}

const release =
  requested === "latest"
    ? await (
        await get("https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest")
      ).json()
    : { tag_name: requested }
const version = release.tag_name
if (!/^\d{4}\.\d{2}\.\d{2}$/.test(version))
  throw new Error("Invalid release version returned by GitHub.")
const base = `https://github.com/yt-dlp/yt-dlp/releases/download/${version}`
const responses = await Promise.allSettled([
  get(`${base}/${asset}`),
  get(`${base}/SHA2-256SUMS`),
])
for (const result of responses)
  if (result.status === "rejected") throw result.reason
const [binaryResponse, checksumsResponse] = responses.map(
  (result) => result.value
)
const data = Buffer.from(await binaryResponse.arrayBuffer())
const checksums = await checksumsResponse.text()
const expected = checksums
  .split("\n")
  .map((line) => line.trim().split(/\s+/))
  .find((parts) => parts[1]?.replace(/^\*/, "") === asset)?.[0]
if (!expected || createHash("sha256").update(data).digest("hex") !== expected) {
  throw new Error(
    "Downloader checksum verification failed. The installed executable was not changed."
  )
}
const destination = join(
  root,
  ".tools",
  process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp"
)
const temporary = `${destination}.${randomUUID()}.tmp`
const installation = join(
  root,
  ".tools",
  `yt-dlp-macos-${version}-${randomUUID()}`
)
let installed = false
await mkdir(dirname(destination), { recursive: true })
try {
  await writeFile(temporary, data, { mode: 0o700 })
  if (process.platform === "darwin") {
    // The one-file macOS executable unpacks its runtime on every request.
    // Keep the official onedir build extracted and atomically switch its link.
    await execute("/usr/bin/ditto", ["-x", "-k", temporary, installation])
    const executable = join(installation, "yt-dlp_macos")
    await chmod(executable, 0o700)
    const { stdout } = await execute(executable, ["--version"], {
      timeout: 60_000,
    })
    if (stdout.trim() !== version)
      throw new Error("The unpacked downloader failed its version check.")
    await rm(temporary)
    await symlink(join(basename(installation), "yt-dlp_macos"), temporary)
    await rename(temporary, destination)
  } else {
    await chmod(temporary, 0o700)
    await rename(temporary, destination)
  }
  installed = true
} finally {
  await rm(temporary, { force: true })
  if (!installed) await rm(installation, { recursive: true, force: true })
}
console.log(`Installed yt-dlp ${version} in .tools (SHA-256 verified).`)
