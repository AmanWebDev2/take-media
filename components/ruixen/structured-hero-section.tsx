/**
 * Adapted from Ruixen UI StructuredHeroSection, Copyright (c) 2025 Ruixen UI.
 * https://ruixen.com/r/structured-hero-section.json
 * MIT license: ./LICENSE.md. The working downloader replaces decorative showcase cards.
 */
import type { ReactNode } from "react"

export function StructuredHeroSection({
  announcement,
  title,
  description,
  children,
}: {
  announcement: ReactNode
  title: ReactNode
  description: ReactNode
  children: ReactNode
}) {
  return (
    <section className="ruixen-hero" aria-labelledby="page-title">
      <div className="hero">
        <div className="hero-announcement">{announcement}</div>
        <h1 id="page-title">{title}</h1>
        <p className="hero-description">{description}</p>
      </div>
      <div className="ruixen-workspace">{children}</div>
    </section>
  )
}
