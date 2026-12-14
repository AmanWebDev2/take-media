import {
  errorResponse,
  extractTranscript,
  readMediaRequest,
} from "@/lib/media-server"

export const runtime = "nodejs"
export const maxDuration = 65

export async function POST(request: Request) {
  try {
    const { url, language } = await readMediaRequest(request)
    return Response.json(
      await extractTranscript(url, language, request.signal),
      {
        headers: { "Cache-Control": "no-store" },
      }
    )
  } catch (error) {
    return errorResponse(error)
  }
}
