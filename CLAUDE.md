# ForeBoard

A public app (Android, iOS, web) for invite-only golf groups to plan rounds and track scores.
The spec is in `docs/spec.md`. Read it before designing or building a feature.

## Status
No app code yet. The stack is proposed, not final: React Native with Expo, TypeScript, Supabase.
Add build, test and run commands here once they exist.

## Design rules
- Score entry must work offline and sync later.
- A player in a round may have no user account.
- Support both self-entry and a single scorekeeper.
- Build stroke play and Stableford first, then best ball in pairs. Keep scoring logic
  separate from the UI, and store raw strokes per player per hole so other formats can be derived.
- Handicaps are optional but supported. Build gross and net scoring together, and store raw
  strokes; derive net scores. See `docs/spec.md` for the formula.
