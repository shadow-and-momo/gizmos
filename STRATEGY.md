# Gizmos strategy notes (folded into the bots and coach)

Sources: Board Game Arena tips page (en.doc.boardgamearena.com/Tips_gizmos), BGA forum thread
"Everyone plays for building building cards, should balance?" (forum.boardgamearena.com/viewtopic.php?p=172363),
CardsRealm "Gizmos Review" strategy tips.

| Advice | Where it went | Tested result (fast player, head to head) |
|---|---|---|
| Build-triggered effects first, then pick-triggered, file-triggered last | Rollout player: trigBuild 1.3 / trigPick 1 / trigFile 0.6 | 55% vs 50% fair |
| Same-colour synergy (Build red → pick with red builds) | Rollout player: syn 0.8 per matching build trigger | 54% |
| Pace: building moves you toward the 16-gizmo end | Tried as a flat bonus per build | 30%: rejected (built junk) |
| Combined + self-play refinement (discounts 3.19, buildMin 2.32) | PW in bot.js | 64% (2p) / 48% (3p, fair 33%) vs v0.5 |
| Upgrades early (2+), L1 converters early, build over file, 16th gizmo pace, research L3 when behind late | Coach tips | n/a |

Full bots (shortened thinking times): new Devious beat v0.5 Devious 8/12 (42.4 vs 39.0 VP);
Brutal (3x time, 14 candidates) beat new Devious 7/10 (42.6 vs 36.9).
