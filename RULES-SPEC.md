# Gizmos — rules spec (digital version)

Sources: CMON rulebook and List of Effects (public PDFs) for components and rules; card-by-card values cross-checked against a public hobby implementation. Not yet checked against the owner's physical cards (2nd edition). Items marked (?) need confirming.

## Components
- 112 gizmo cards: 4 starting gizmos, 36 Level 1, 36 Level 2, 36 Level 3.
- 52 energy marbles: 13 each of Heat (red), Electric (yellow), Atomic (blue), Battery (black).
- VP tokens: 14 × 1 and 6 × 5. The digital version treats tokens as unlimited (?).

## Setup
- 16 random Level 3 cards per game; the rest are out of the game.
- Display: 4 Level 1, 3 Level 2, 2 Level 3. Energy row: 6 marbles from the dispenser.
- Each player: starting gizmo (File → draw 1 random energy), storage 5, archive 1, research 3.
- Random first player; turns go in order.

## Actions (one per turn)
- **File**: take a display card into your Archive (limit = file limit). Refill the slot.
- **Pick**: take 1 marble from the row (storage limit applies). Refill the row at random from the dispenser.
- **Build**: pay a display or Archive card's cost in its colour (generic cards: any colours). Spent energy goes back to the dispenser.
- **Research**: draw N from one deck; you may File or Build one of them (normal limits/cost). The rest go to the bottom.

## Triggers and chains
- After any action (main or triggered), every gizmo in your machine whose trigger matches becomes available. You may use them in any order, or skip them.
- Each gizmo works once per turn. A gizmo built by an action can't trigger off that same build, but it can trigger off later actions in the same turn.
- Pick triggers fire on picks from the row only, not on random draws. Triggered picks count as picks.
- Build triggers: by colour (generic gizmos count as every colour), from Archive, or Level 2.
- Effects: draw random energy (stops at storage limit), pick from row, VP token(s), free File, free Research, free Level 1 build.

## Converters and discounts
- Converters: 1 X → any; up to 2 X → any; 1 X → 2 X; 1 any → any. Each converter card once per turn; they can be chained.
- Discounts (−1, min 0): building from the Archive, building straight from Research, building Level 2.

## End and scoring
- Someone builds a 4th Level 3 gizmo or a 16th gizmo (counting the starter) → finish the round so everyone has equal turns.
- Score = gizmo VP + tokens + bonus cards (1 VP per energy held; VP equal to token VP).
- Ties: most gizmos built, then most energy left, then the player latest in turn order.

## Spot-check by photo (2026-11-20)
9 display cards and the starting tableau matched the data exactly (L1 pick/draw, L1 converter, L1 build/token, L2 double converter, L2 build/pick x2, L3 build-L2/pick-2, L3 VP-per-token).

## Please check (against your cards)
- Level 3 storage upgrade: +4 storage? (?)
- Level 3 "no more File" = 7 VP, "no more Research" = 8 VP, both cost 4 (?)
- The two "1 VP per energy" and two "VP equal to tokens" cards: generic, cost 7, 0 VP. Token card confirmed by photo (2026-11-20).
- Level 3 "Level 2 builds cost 1 less": cost 5, worth 5 (?)
- Whether VP tokens can run out.
- The 2nd edition List of Effects mentions generic gizmos with effects like "perform a Pick/File/Research action" and "gain 1–2 VP". This list has those effects only as colour-triggered Build gizmos (?)

## Easy to miss (encoded)
- Draw effects stop at the storage limit; Pick is refused when full.
- "No more File/Research" upgrades also block triggered File/Research.
- Converters used earlier in the turn can't be reused for a second build that turn.
