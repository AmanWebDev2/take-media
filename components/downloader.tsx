"use client"

import { useEffect, useRef, useState } from "react"
import {
  ArrowDown,
  Check,
  ChevronDown,
  CircleAlert,
  Clipboard,
  Film,
  Link2,
  Camera,
  SquarePlay,
  Music2,
  RotateCcw,
  X,
} from "lucide-react"
import { parseMediaUrl, PLATFORM_LABELS, type Platform } from "@/lib/media-url"
import type { CaptionTrack } from "@/lib/youtube-captions"
import { YouTubeScript } from "@/components/youtube-script"
import { UrlInput } from "@/components/ruixen/url-input"

type Media = {
  url: string
  platform: Platform
  title: string
  creator: string
  duration: number | null
  thumbnail: string | null
  qualities: number[]
  hasAudio: boolean
  captions?: CaptionTrack[]
}
type Kind = "video" | "audio"
type SavedFile = { href: string; name: string; kind: Kind }

function durationLabel(seconds: number) {
  return `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0")}`
}

export function Downloader() {
  const [url, setUrl] = useState("")
  const [media, setMedia] = useState<Media | null>(null)
  const [videoQuality, setVideoQuality] = useState("best")
  const [audioQuality, setAudioQuality] = useState("192")
  const [phase, setPhase] = useState<"idle" | "preview" | "script" | Kind>(
    "idle"
  )
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [savedFile, setSavedFile] = useState<SavedFile | null>(null)
  const [thumbnailFailed, setThumbnailFailed] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const blobUrl = useRef<string | null>(null)
  const busy = phase !== "idle"
  const downloading = phase === "video" || phase === "audio"

  useEffect(
    () => () => {
      controller.current?.abort()
      if (debounce.current) clearTimeout(debounce.current)
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current)
    },
    []
  )

  useEffect(() => {
    if (!media) return
    const frame = requestAnimationFrame(() => {
      resultHeading.current?.focus({ preventScroll: true })
      result.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
        block: "nearest",
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [media])

  function clearFile() {
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current)
    blobUrl.current = null
    setSavedFile(null)
  }

  function stopRequest() {
    if (debounce.current) clearTimeout(debounce.current)
    debounce.current = null
    controller.current?.abort()
    controller.current = null
  }

  async function loadMedia(value: string, showValidation = true) {
    if (debounce.current) clearTimeout(debounce.current)
    debounce.current = null
    let source
    try {
      source = parseMediaUrl(value)
    } catch (error) {
      if (showValidation)
        setError(
          error instanceof Error
            ? error.message
            : "Paste a video link to continue."
        )
      return
    }
    controller.current?.abort()
    const abort = new AbortController()
    controller.current = abort
    setPhase("preview")
    setMedia(null)
    setError("")
    setNotice("")
    clearFile()
    try {
      const response = await fetch("/api/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: source.url }),
        signal: abort.signal,
      })
      const data = await response.json()
      if (abort.signal.aborted || controller.current !== abort) return
      if (!response.ok)
        throw new Error(data.error || "We couldn’t read that link. Try again.")
      setMedia(data)
      setThumbnailFailed(false)
    } catch (error) {
      if (!abort.signal.aborted && controller.current === abort) {
        setError(
          error instanceof Error
            ? error.message
            : "Check your connection and try again."
        )
      }
    } finally {
      if (controller.current === abort) {
        setPhase("idle")
        controller.current = null
      }
    }
  }

  function changeUrl(value: string, pasted = false) {
    stopRequest()
    setUrl(value)
    setError("")
    setNotice("")
    setMedia(null)
    setPhase("idle")
    setVideoQuality("best")
    setAudioQuality("192")
    setThumbnailFailed(false)
    clearFile()
    if (value.trim()) {
      debounce.current = setTimeout(
        () => {
          void loadMedia(value, pasted)
        },
        pasted ? 100 : 650
      )
    }
  }

  async function pasteLink() {
    try {
      const value = await navigator.clipboard.readText()
      changeUrl(value.trim(), true)
      input.current?.focus()
    } catch {
      setNotice(
        "Paste your link in the field using your device’s paste command."
      )
      input.current?.focus()
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData("text")
    if (!text) return
    event.preventDefault()
    const field = event.currentTarget
    const start = field.selectionStart ?? 0
    const end = field.selectionEnd ?? field.value.length
    changeUrl(
      (field.value.slice(0, start) + text + field.value.slice(end)).trim(),
      true
    )
  }

  async function prepare(
    kind: Kind | "script",
    language?: string
  ): Promise<string | undefined> {
    if (!media || busy) return
    const abort = new AbortController()
    controller.current = abort
    setError("")
    setNotice("")
    clearFile()
    setPhase(kind)
    try {
      const isScript = kind === "script"
      const response = await fetch(
        isScript ? "/api/transcript" : "/api/download",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isScript
              ? { url: media.url, language }
              : { url: media.url, kind, quality: videoQuality, audioQuality }
          ),
          signal: abort.signal,
        }
      )
      if (!response.ok) {
        const data = await response.json()
        throw new Error(
          data.error || "We couldn’t prepare your file. Please try again."
        )
      }
      if (isScript) {
        const { text } = await response.json()
        if (abort.signal.aborted || controller.current !== abort) return
        return text
      }
      const blob = await response.blob()
      if (abort.signal.aborted || controller.current !== abort) return
      const href = URL.createObjectURL(blob)
      blobUrl.current = href
      const name =
        response.headers
          .get("content-disposition")
          ?.match(/filename="([^"]+)"/)?.[1] ||
        `take.${kind === "audio" ? "mp3" : "mp4"}`
      setSavedFile({ href, name, kind })
      const anchor = document.createElement("a")
      anchor.href = href
      anchor.download = name
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
    } catch (error) {
      if (!abort.signal.aborted && controller.current === abort) {
        setError(
          error instanceof Error
            ? error.message
            : "Check your connection and try again."
        )
      }
    } finally {
      if (controller.current === abort) {
        setPhase("idle")
        controller.current = null
      }
    }
  }

  function cancel() {
    stopRequest()
    setPhase("idle")
    setNotice("Cancelled. Your link is still here when you’re ready.")
  }

  return (
    <div id="downloader" className="download-tool" data-state={phase}>
      <div className="tool-heading">
        <span className="tool-status">
          <span className="status-dot" />
          {phase === "preview"
            ? "Reading your link"
            : phase === "script"
              ? "Extracting your script"
              : downloading
                ? "Preparing your file"
                : media
                  ? "Ready to download"
                  : "Ready when you are"}
        </span>
        <span className="tool-file-types">
          MP4 <span>/</span> MP3
          {(!media || !!media.captions?.length) && (
            <>
              <span>/</span> TXT
            </>
          )}
        </span>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy) void loadMedia(url)
        }}
        noValidate
      >
        <label className="visually-hidden" htmlFor="video-url">
          Paste link here
        </label>
        <UrlInput
          inputRef={input}
          invalid={!!error && !media}
          icon={
            media?.platform === "instagram" ? (
              <Camera size={19} />
            ) : media?.platform === "youtube" ? (
              <SquarePlay size={20} />
            ) : media?.platform === "x" ? (
              <span className="x-platform-icon" aria-hidden="true">
                𝕏
              </span>
            ) : (
              <Link2 size={20} />
            )
          }
          id="video-url"
          name="url"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Paste link here"
          value={url}
          onChange={(event) => changeUrl(event.target.value)}
          onPaste={handlePaste}
          aria-invalid={!!error && !media}
          aria-describedby={
            error && !media ? "tool-error link-help" : "link-help"
          }
          trailingAction={
            url ? (
              <button
                className="input-icon-button"
                type="button"
                aria-label="Clear link"
                onClick={() => {
                  changeUrl("")
                  input.current?.focus()
                }}
              >
                <X size={18} />
              </button>
            ) : (
              <button
                className="paste-button"
                type="button"
                onClick={pasteLink}
              >
                <Clipboard size={15} /> Paste link
              </button>
            )
          }
        />
        <p id="link-help" className="link-help">
          Paste an Instagram, YouTube, or X link. We’ll take it from here.
        </p>
      </form>

      {phase === "preview" && (
        <div className="preview-skeleton" role="status">
          <div className="skeleton-thumb" />
          <div className="skeleton-copy">
            <span />
            <span />
            <p>Finding your video and download options…</p>
          </div>
        </div>
      )}

      {media && (
        <div
          ref={result}
          className="media-result"
          aria-labelledby="result-heading"
        >
          <div className="media-preview">
            <div className="thumbnail">
              {media.thumbnail && !thumbnailFailed ? (
                // Platform thumbnails are temporary and come from an allowlisted CDN.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={media.thumbnail}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setThumbnailFailed(true)}
                />
              ) : (
                <Film size={28} strokeWidth={1.3} />
              )}
              {media.duration !== null && (
                <span className="duration">
                  {durationLabel(media.duration)}
                </span>
              )}
            </div>
            <div className="media-info">
              <span className="small-label">
                {PLATFORM_LABELS[media.platform].toUpperCase()}
              </span>
              <h2 id="result-heading" ref={resultHeading} tabIndex={-1}>
                {media.title}
              </h2>
              <p>{media.creator}</p>
            </div>
          </div>

          <div className="download-choice">
            <div className="choice-heading">
              <Film size={18} />
              <div>
                <h3>Video</h3>
                <span>MP4</span>
              </div>
            </div>
            <label className="quality-control">
              <span>Video quality</span>
              <span className="select-wrap">
                <select
                  aria-label="Video quality"
                  value={videoQuality}
                  onChange={(event) => {
                    setVideoQuality(event.target.value)
                    clearFile()
                  }}
                  disabled={busy}
                >
                  <option value="best">Best available</option>
                  {media.qualities.map((height) => (
                    <option key={height} value={height}>
                      {height}p
                      {height === 1080
                        ? " · Full HD"
                        : height === 720
                          ? " · HD"
                          : ""}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} aria-hidden="true" />
              </span>
            </label>
            <button
              className="primary-button"
              type="button"
              onClick={() => void prepare("video")}
              disabled={busy}
            >
              <ArrowDown size={16} />
              {phase === "video" ? "Preparing…" : "Download video"}
            </button>
          </div>
          <div className="download-choice">
            <div className="choice-heading">
              <Music2 size={18} />
              <div>
                <h3>Audio</h3>
                <span>MP3</span>
              </div>
            </div>
            <label className="quality-control">
              <span>Audio quality</span>
              <span className="select-wrap">
                <select
                  aria-label="Audio quality"
                  value={audioQuality}
                  onChange={(event) => {
                    setAudioQuality(event.target.value)
                    clearFile()
                  }}
                  disabled={busy || !media.hasAudio}
                  aria-describedby={
                    media.hasAudio ? "audio-quality-note" : "audio-unavailable"
                  }
                >
                  <option value="320">320 kbps</option>
                  <option value="192">192 kbps</option>
                  <option value="128">128 kbps</option>
                </select>
                <ChevronDown size={14} aria-hidden="true" />
              </span>
            </label>
            <button
              className="primary-button"
              type="button"
              onClick={() => void prepare("audio")}
              disabled={busy || !media.hasAudio}
              aria-describedby={
                !media.hasAudio ? "audio-unavailable" : undefined
              }
            >
              <ArrowDown size={16} />
              {phase === "audio" ? "Preparing…" : "Download audio"}
            </button>
          </div>
          {media.hasAudio ? (
            <p id="audio-quality-note" className="quality-note">
              Higher bitrates make larger files. Audio quality depends on the
              original.
            </p>
          ) : (
            <p id="audio-unavailable" className="quality-note">
              The platform hasn’t provided an audio track for this video.
            </p>
          )}
          {media.platform === "youtube" && (
            <YouTubeScript
              key={media.url}
              title={media.title}
              tracks={media.captions ?? []}
              busy={busy}
              extracting={phase === "script"}
              onExtract={(language) => prepare("script", language)}
              onLanguageChange={() => {
                setError("")
                setNotice("")
              }}
            />
          )}
        </div>
      )}

      <div className="feedback" aria-live="polite" aria-atomic="true">
        {error && (
          <p id="tool-error" className="error-message" role="alert">
            <CircleAlert size={17} />
            <span>{error}</span>
          </p>
        )}
        {notice && <p className="inline-note">{notice}</p>}
        {phase === "script" && (
          <p className="processing-note">Reading YouTube captions…</p>
        )}
        {downloading && (
          <p className="processing-note">
            {phase === "audio"
              ? "Extracting your audio."
              : "Preparing your video."}{" "}
            This can take a few minutes.
          </p>
        )}
        {savedFile && (
          <div className="success-message">
            <Check size={18} />
            <div>
              <strong>
                Your {savedFile.kind === "audio" ? "audio" : "video"} is ready.
              </strong>
              <span>
                Didn’t start?{" "}
                <a href={savedFile.href} download={savedFile.name}>
                  Save the file again
                </a>
                .
              </span>
            </div>
            <button
              className="input-icon-button"
              type="button"
              aria-label="Dismiss download message"
              onClick={clearFile}
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>
      {busy && (
        <button type="button" className="cancel-button" onClick={cancel}>
          Cancel{" "}
          {phase === "preview"
            ? "preview"
            : phase === "script"
              ? "extraction"
              : "download"}
        </button>
      )}
      {!busy && !media && url.trim() && (error || notice) && (
        <button
          type="button"
          className="start-again"
          onClick={() => void loadMedia(url)}
        >
          <RotateCcw size={13} /> Try again
        </button>
      )}
      <p className="permission-note">
        Only download content you own or have permission to use.
      </p>
    </div>
  )
}
