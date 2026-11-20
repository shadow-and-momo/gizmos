# Gizmos (digital, private)

A private web version of Gizmos (CMON) to play with friends online or alone against bots. Original art; the real game is used only for names, numbers and rules.

- `npm test`: rules tests
- `npm run serve`: play locally
- `npm run emulators`: test online play locally (Firebase emulators)
- `node scripts/bench.mjs`: bot benchmark

Rules spec and open questions: RULES-SPEC.md. Changes: CHANGELOG.md.

Online play uses Firebase (anonymous sign-in + Firestore). Hidden information is trust-based: fine for friends, not for strangers.
