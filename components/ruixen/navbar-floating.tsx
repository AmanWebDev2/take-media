/**
 * Adapted from Ruixen UI NavbarFloating, Copyright (c) 2025 Ruixen UI.
 * https://ruixen.com/r/navbar-floating.json
 * MIT license: ./LICENSE.md. App-specific actions replace the default auth buttons.
 */
import type { ReactNode } from "react"
import Link from "next/link"

export function NavbarFloating({
  logo,
  links,
  actions,
}: {
  logo: ReactNode
  links: { label: string; href: string; active?: boolean }[]
  actions: ReactNode
}) {
  return (
    <div className="ruixen-nav-wrap">
      <header className="ruixen-navbar">
        <Link href="/" className="wordmark" aria-label="take home">
          {logo}
        </Link>
        <nav aria-label="Main navigation">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className={link.active ? "active" : undefined}
              aria-current={link.active ? "page" : undefined}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="ruixen-nav-actions">{actions}</div>
      </header>
    </div>
  )
}
