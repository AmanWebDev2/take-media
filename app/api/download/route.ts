import { createReadStream } from "node:fs"
import { Readable } from "node:stream"
import {
  readMediaRequest,
  downloadMedia,
  errorResponse,
} from "@/lib/media-server"

export const runtime = "nodejs"
export const maxDuration = 300

export async function POST(request: Request) {
  try {
    const body = await readMediaRequest(request)
    const file = await downloadMedia(
      body?.url,
      body?.kind,
      body?.quality,
      request.signal,
      body?.audioQuality
    )
    const stream = createReadStream(file.path)
    stream.once("close", () => {
      void file.cleanup()
    })
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      headers: {
        "Content-Type": file.type,
        "Content-Length": String(file.size),
        "Content-Disposition": `attachment; filename="${file.name.replace(/["\r\n]/g, "")}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}
