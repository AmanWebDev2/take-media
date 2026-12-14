export type YouTubeCaptions = {
  language?: string
  subtitles?: Record<string, unknown>
  requested_subtitles?: Record<
    string,
    { ext: string; url?: string; name?: string }
  >
}

export type CaptionTrack = {
  language: string
  name: string
  automatic: boolean
}

export function isCaptionLanguage(value: unknown): value is string {
  // yt-dlp treats arbitrary language arguments as regexes or special selectors.
  return (
    typeof value === "string" &&
    value !== "all" &&
    /^[a-z]{2,3}(-[a-z0-9]{1,12}){0,4}$/i.test(value)
  )
}

export function captionTracks(media: YouTubeCaptions) {
  const tracks = new Map<string, CaptionTrack>()
  let original = media.language
  for (const [language, format] of Object.entries(
    media.requested_subtitles ?? {}
  )) {
    if (
      !isCaptionLanguage(language) ||
      format.ext !== "json3" ||
      /[?&]tlang=/.test(format.url ?? "")
    )
      continue
    const automatic = !Object.hasOwn(media.subtitles ?? {}, language)
    // On dubbed videos the plain language code can point to a translation
    // from another dub. Keep the exact -orig selector unless a creator track exists.
    const key = language.replace(/-orig$/, "")
    const previous = tracks.get(key)
    if (automatic && key !== language) original ??= key
    if (previous && automatic && (!previous.automatic || key === language))
      continue
    tracks.set(key, {
      language,
      name: format.name?.replace(/ \(Original\)$/, "") || key,
      automatic,
    })
  }
  // Audio can be tagged en-US while the matching caption track is en-orig.
  const preferred =
    original && (tracks.has(original) ? original : original.split("-")[0])
  const selected = preferred && tracks.get(preferred)
  if (preferred && selected) tracks.delete(preferred)
  return selected ? [selected, ...tracks.values()] : [...tracks.values()]
}

type CaptionEvent = {
  tStartMs?: number
  dDurationMs?: number
  segs?: { utf8?: string }[]
}

export function captionText(json: string) {
  const { events }: { events: CaptionEvent[] } = JSON.parse(json)
  if (!Array.isArray(events)) throw new Error("Invalid caption data")
  const paragraphs: string[] = []
  let paragraph = ""
  let end = 0
  for (const event of events) {
    // JSON3 splits some words across segments and has separate layout events.
    const line = event.segs
      ?.map((segment) => segment.utf8)
      .join("")
      .replace(/\s+/g, " ")
      .trim()
    if (!line) continue
    const start = event.tStartMs ?? 0
    if (
      paragraph &&
      (start - end >= 2000 ||
        line.startsWith(">>") ||
        (paragraph.length >= 300 && /[.!?。！？।]$/.test(paragraph)) ||
        paragraph.length >= 600)
    ) {
      paragraphs.push(paragraph)
      paragraph = ""
    }
    paragraph += paragraph ? " " + line : line
    end = start + (event.dDurationMs ?? 0)
  }
  if (paragraph) paragraphs.push(paragraph)
  return paragraphs.join("\n\n")
}
