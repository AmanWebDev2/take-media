# Ruixen UI adaptations

These components adapt the free, MIT-licensed Ruixen UI source for take’s downloader. Copyright (c) 2025 Ruixen UI. The original license is preserved in [LICENSE.md](./LICENSE.md).

- NavbarFloating: https://ruixen.com/r/navbar-floating.json
- StructuredHeroSection: https://ruixen.com/r/structured-hero-section.json
- UrlInput: https://ruixen.com/r/url-input.json
- WordmarkFooter: https://ruixen.com/r/wordmark-footer.json

The app keeps its existing download logic. The hero hosts the real downloader instead of demonstration cards. The URL field is controlled, preserves native paste and accessibility, and shows local platform icons rather than requesting remote favicons. Static solid footer lettering and CSS state transitions avoid extra animation dependencies and honor reduced-motion preferences. Navigation uses real section anchors and an accessible name.
