import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowDown, Check, ChevronDown, Copy, FileText } from "lucide-react"
import type { CaptionTrack } from "@/lib/youtube-captions"

export function YouTubeScript({
  title,
  tracks,
  busy,
  extracting,
  onExtract,
  onLanguageChange,
}: {
  title: string
  tracks: CaptionTrack[]
  busy: boolean
  extracting: boolean
  onExtract: (language: string) => Promise<string | undefined>
  onLanguageChange: () => void
}) {
  const [language, setLanguage] = useState(tracks[0]?.language ?? "")
  const [scripts, setScripts] = useState<Record<string, string>>({})
  const script = scripts[language]
  const downloadUrl = useMemo(
    () =>
      script && `data:text/plain;charset=utf-8,${encodeURIComponent(script)}`,
    [script]
  )

  async function extract() {
    const text = await onExtract(language)
    if (text) setScripts((current) => ({ ...current, [language]: text }))
  }

  return (
    <div className="script-section">
      <div className="download-choice">
        <div className="choice-heading">
          <FileText size={18} />
          <div>
            <h3>Script</h3>
            <span>TXT</span>
          </div>
        </div>
        {tracks.length ? (
          <>
            <label className="quality-control">
              <span>Caption language</span>
              <span className="select-wrap">
                <select
                  aria-label="Caption language"
                  value={language}
                  disabled={busy}
                  onChange={(event) => {
                    setLanguage(event.target.value)
                    onLanguageChange()
                  }}
                >
                  {tracks.map((track) => (
                    <option key={track.language} value={track.language}>
                      {track.name}
                      {track.automatic ? " (auto)" : ""}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} aria-hidden="true" />
              </span>
            </label>
            {script ? (
              <a
                className="primary-button"
                href={downloadUrl}
                download={`${title.replace(/[\\/:*?"<>|]/g, "-").slice(0, 80)}.${language}.txt`}
              >
                <ArrowDown size={16} /> Download script
              </a>
            ) : (
              <button
                className="primary-button"
                type="button"
                onClick={() => void extract()}
                disabled={busy}
              >
                <FileText size={16} />
                {extracting ? "Extracting…" : "Extract script"}
              </button>
            )}
          </>
        ) : (
          <p className="script-unavailable">
            YouTube hasn’t provided captions for this video, so there’s no
            script to extract.
          </p>
        )}
      </div>
      {script && (
        <ScriptResult key={language} text={script} language={language} />
      )}
    </div>
  )
}

function ScriptResult({ text, language }: { text: string; language: string }) {
  const preview = useRef<HTMLTextAreaElement>(null)
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "manual">(
    "idle"
  )

  useEffect(() => {
    preview.current?.focus({ preventScroll: true })
    preview.current?.scrollIntoView({ block: "nearest" })
  }, [])

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(text)
      setCopyStatus("copied")
    } catch {
      preview.current?.focus()
      preview.current?.select()
      setCopyStatus("manual")
    }
  }

  return (
    <div className="script-result">
      <div className="script-toolbar">
        <label htmlFor="script-text">Script preview</label>
        <button type="button" onClick={copyScript}>
          {copyStatus === "copied" ? <Check size={14} /> : <Copy size={14} />}
          <span aria-live="polite">
            {copyStatus === "copied" ? "Copied" : "Copy script"}
          </span>
        </button>
      </div>
      <textarea
        ref={preview}
        id="script-text"
        lang={language.replace(/-orig$/, "")}
        dir="auto"
        readOnly
        value={text}
      />
      {copyStatus === "manual" && (
        <p role="status" className="inline-note">
          Use your device’s copy command to copy the selected script.
        </p>
      )}
    </div>
  )
}
