# Changelog

Newest first. Each pull request adds its changes under **Unreleased**.

## Unreleased

### Added
### Changed
### Fixed

## 0.8.0 — 2026-12-09

### Added
- Game review: after a game, "Review my game" replays it and scores every one of your main moves against the best alternatives (each checked by playing the rest of the game out many times). Shows an accuracy score (1–99), counts of best, good, missed-chance and big-miss turns, your three key turns, and every turn with the best move and how many points it was worth.
- Replay: tap any turn to see the board as it was, with your move or the best move glowing on the board; step with Prev and Next.
- "Review last game" in My stats, so a finished game can be reviewed after a reload.
- Games now record their move history (starting position plus every action), which rebuilds any earlier position exactly.



### Added
- Text chat for online games: a chat button with an unread count opens a drawer with messages, one-tap quick reactions (Nice combo!, Ouch, Your turn!, One sec, GG) and a text box. Works in the lobby and during play; messages show the sender's name in their colour and stay with the game code.
- Firestore rules for chat: you can only post as yourself, up to 300 characters, and messages can't be edited or deleted.

### Changed
- The chat button hides while a dialog is open and the page leaves room so it never covers the last button.



### Added
- Brutal bots: same look-ahead as Devious but ~3x the thinking time (about 4 s per move) and more candidate moves. Brutal beat the new Devious 7 of 10 test games.
- Coach tips from published strategy guides (build-triggered engines first, colour synergy, early upgrades and Level 1 converters, build over file, the 16-gizmo race, Level 3 finishers when behind).

### Changed
- Devious plans with strategy-guide priorities: build-triggered effects over pick- and file-triggered ones, and same-colour synergy; re-tuned by self-play. New Devious beat the previous one 8 of 12. See STRATEGY.md.
- Bot strength choices come from the game (`def.botLevels`), in setup and the online lobby.

## 0.5.0 — 2026-12-01

### Added
- My stats: every finished game (solo vs bots, or your seat online) is recorded on this device. Games, wins, win rate, average, best, win streak; results by opponent type and player count; last 10 games with place and margin; personal-best stars. Open it from the sidebar or the final standings, which also show your record.

### Changed
- Research can't be undone: once you research (as your action or from a chain), the cards you saw can't be taken back, and neither can anything earlier that turn. Shell hook: `def.blocksUndo(action)`.

## 0.4.0 — 2026-11-29

### Added
- "Done, next player" button: after your move passes the turn in a game with other people, you can end the 10-second undo window early. Pass-and-play's handoff screen offers "Skip the undo wait".

### Changed
- Stronger Devious bot. The fast player it imagines the rest of the game with was re-tuned by self-play (scripts/tune-policy.mjs): it now values converters and storage less, files less, and weighs points more as the game ends. The tuned player beat the old one 83% of games (2p) and 67% (3p). With it, the new Devious beat the old Devious 6 of 7 games, averaging 41 VP to 32 (best 59).

## 0.3.3 — 2026-11-29

### Fixed
- Devious bots could freeze ("stuck"): the payment search from 0.3.2 grew exponentially with the number of converters, and the bot's look-ahead games reach positions with many. The search now ignores converter order, stops once the cost is covered, only recolours into colours that can still matter, and caches results (9 converters: ~0.4 s → ~60 ms per move list). Look-ahead games also stop at the bot's time limit, so a decision can't overrun it.

### Added
- Games on this device save after every move; after a reload the setup screen offers "Resume your game". (Online games already persist.)

## 0.3.2 — 2026-11-25

### Fixed
- Converter bug: energy turned into "any colour" was treated as a wildcard that every later converter could read as its own colour, so 1 red could wrongly pay 4 blue. Now "any colour" becomes one chosen colour, and later converters only apply to that colour. Added a regression test for the reported case.

## 0.3.1 — 2026-11-24

### Fixed
- The energy tube now meets the dispenser globe's own tube exactly (pinned to the globe art's tube rows) instead of sitting lower; the globe's backdrop fades into the board on its top and left edges.

## 0.3.0 — 2026-11-24

### Changed
- Redesign with the supplied artwork pack (public/img/art): board, panel, parchment and metal textures; brass panel frames; logo; inventor portraits on player plates; energy marble art for every energy shown (row, costs, inventories, legend); dispenser globe feeding a live energy tube; card backs on the decks; level plates, VP medallions and type icons on cards; decorative machine illustrations on wider cards; workstation and machine headers; divider and corner ornaments; button art with live labels.
- Layout: ~260px sidebar, flexible board, ~190px controls; controls move under the board from 900 to 1099px; phone layout unchanged in order.
- Removed the placeholder SVG icons and illustrations.

### Notes
- Artwork prep (scripts/prep-art.py): crops, masks and retouching only — removed the sample labels baked into the button art, erased the painted marbles from the dispenser track (live marbles sit on top), trimmed captions from the logo and dispenser, keyed the dark backdrop out of gears, corner and type icons, cut level plates and a blank VP medallion from the card templates.

## 0.2.1 — 2026-11-24

### Changed
- Merged the payment picker published from another session (choose which energy to spend, with "best fit" suggestions) into the redesign, and styled it for the lab theme.

## 0.2.0 — 2026-11-24

### Changed
- Visual redesign, "inventor's lab": blueprint workbench board with brass trim, ivory parchment gizmo cards with energy-coloured tops, glossy energy marbles, a glass dispenser globe and brass energy tube, brass level plates, machine workstations per category (Upgrades, Converters, File, Pick, Build), parchment player panels, gunmetal-and-brass controls, parchment dialogs and tap sheet.
- New original SVG assets in public/img: UI icon sprite and placeholder machine illustrations per gizmo type (shown on wide cards).
- Owned gizmos use a compact one-row card; empty workstations collapse on phones.

### Added
- Keyboard: tappable cards and decks are focusable; Enter/Space acts like a tap.
- Dispenser tooltip with per-colour counts; dispenser globe shows a proportional sample of what's left.

## 0.1.0 — 2026-11-19

### Added
- Full Gizmos rules: File, Pick, Build, Research; chain reactions; converters (chainable); upgrades and discounts; end after a 4th Level 3 or 16th gizmo with equal turns; tie-breaks.
- All 112 cards as data (to be spot-checked against the 2nd edition; see RULES-SPEC.md).
- Phone-first board: tap a gizmo for a sheet with its effect and your options, tap an energy to pick, tap a deck to research.
- Bots: Normal (one-move greedy) and Devious (plays each candidate move out to the end of the game many times and picks the one with its best average final score; runs in a background worker).
- Energy names include their colour, e.g. "Heat (red)".
