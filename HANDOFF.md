# Handoff: publish Gizmos to GitHub and Firebase

Instructions for Claude Code on Seth's Mac (gh and firebase CLIs logged in).
The game is finished and tested (`npm test`). Do these in order:

1. **GitHub**: `gh repo create shadow-and-momo/gizmos --public --source . --push`
   (same owner and visibility as shadow-and-momo/birmingham).
2. **Firebase project** (new; don't reuse birmingham's, because both games store games in `games/{code}`):
   - `firebase projects:create <id>` (e.g. `gizmos-<something>`; ids are global).
   - `firebase apps:create web gizmos --project <id>`, then `firebase apps:sdkconfig web --project <id>`.
   - Put that config in `public/js/firebase-config.js` as `export const firebaseConfig = {...}`.
   - `cp .firebaserc.example .firebaserc` and set the project id.
3. **Console steps Seth must click** (no CLI for these): Firestore Database → Create (production mode);
   Authentication → Sign-in method → Anonymous → Enable.
4. **Deploy**: `firebase deploy` (hosting + firestore rules). Site: `https://<id>.web.app`.
5. **Deploy on merge**: `firebase init hosting:github` for shadow-and-momo/gizmos, with build
   script `npm test` and deploy on merge to `main`, like birmingham.
6. Commit the config and workflow, push, and check the live site in two browsers:
   create game → invite link → second player joins → moves sync → bot turn runs on host.

Commit messages end with:
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

## Chat (0.7.0)
Online games have a text chat stored at `games/{code}/chat`. `firebase deploy` also deploys the chat rules in `firestore.rules`. In the two-browser emulator check, send a message from each browser and confirm it appears in the other with an unread badge while the drawer is closed.
