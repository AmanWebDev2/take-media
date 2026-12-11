# take design system

## Reference and scene

The user selected [Ruixen UI](https://ruixen.com/) as the premium visual reference. A creator in a bright workspace needs a readable paste field with options revealed below. Use Ruixen’s neutral surfaces, floating navigation, compact controls, and decisive typography. Keep the download workflow central.

## Source components

`components/ruixen/` contains adaptations of Ruixen’s free NavbarFloating, StructuredHeroSection, UrlInput, and WordmarkFooter. Their MIT license and source URLs are preserved in that directory. These are task-specific adaptations: the hero contains the real downloader, the input remains controlled, and the footer uses solid static lettering.

## Color

All colors use OKLCH in `app/globals.css`.

- Page: `oklch(0.986 0.003 255)`.
- Surface: `oklch(0.998 0.002 255)`.
- Ink: `oklch(0.235 0.012 265)`.
- Secondary text: `oklch(0.51 0.015 265)`.
- Metadata: `oklch(0.55 0.013 265)`.
- Borders: `oklch(0.89 0.007 255)`.
- Accent: `oklch(0.54 0.20 263)`, reserved for focus, links, and processing status.
- Separate semantic success and error tints.

## Typography and layout

Geist remains self-hosted through Next.js. Desktop hero: 68px with medium weight; a solid dark rounded highlight emphasizes the second line. Mobile hero: 45px. Section headings: 34px. The link field stays 16px, including on phones.

A 1120px page shell contains a 940px floating navigation bar and a 768px download workspace. A fine grid-style frame with corner marks defines one workspace surface. Inputs have 12px radii, action buttons and selects 9px. Controls use fine borders and small inset highlights instead of decorative blur. The footer closes the page with a large solid wordmark on a dark surface.

## Interaction and access

Keep one field labeled “Paste link here.” Pasting loads the media automatically. Video and audio quality controls appear together below and scroll into view. Use native labels, buttons and selects, visible focus, readable errors, and a skeleton while loading. Preserve cancellation and stale-response guards. No new remote favicon requests, sound effects, artificial progress, or animation dependencies. State transitions use 180–200ms easing, with reduced-motion support.
