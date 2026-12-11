/**
 * Adapted from Ruixen UI WordmarkFooter, Copyright (c) 2025 Ruixen UI.
 * https://ruixen.com/r/wordmark-footer.json
 * MIT license: ./LICENSE.md. Static solid lettering replaces the animated shine.
 */
import { ArrowUpRight } from "lucide-react"

export function WordmarkFooter({
  brandName = "take.",
}: {
  brandName?: string
}) {
  return (
    <footer className="wordmark-footer">
      <div className="footer-top">
        <p>A small tool for your next big idea.</p>
        <a href="#downloader">
          Back to creating <ArrowUpRight size={15} />
        </a>
      </div>
      <div className="footer-wordmark" aria-hidden="true">
        {brandName}
      </div>
      <div className="footer-bottom">
        <span>Made for your creative flow.</span>
        <span>Instagram, YouTube & X. Video & audio.</span>
      </div>
    </footer>
  )
}
