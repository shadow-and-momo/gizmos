# Changelog

Newest first. Each pull request adds its changes under **Unreleased**.

## Unreleased

### Added
### Changed
### Fixed

## 0.1.0 — 2026-11-19

### Added
- Full Gizmos rules: File, Pick, Build, Research; chain reactions; converters (chainable); upgrades and discounts; end after a 4th Level 3 or 16th gizmo with equal turns; tie-breaks.
- All 112 cards as data (to be spot-checked against the 2nd edition; see RULES-SPEC.md).
- Phone-first board: tap a gizmo for a sheet with its effect and your options, tap an energy to pick, tap a deck to research.
- Bots: Normal (one-move greedy) and Devious (plays each candidate move out to the end of the game many times and picks the one with its best average final score; runs in a background worker).
- Energy names include their colour, e.g. "Heat (red)".
