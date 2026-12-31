# ForeBoard

A public app (Android, iOS, web) for invite-only golf groups to plan rounds and track scores.
The spec is in `docs/spec.md`. Read it before designing or building a feature.

## Status
Expo app (SDK 58, expo-router) with screens for sign-in, groups, invites, guests, profile, courses, tees,
suggestions, rounds, score entry and round leaderboards, and an API for the core features (`docs/api.md`).
Sets have no screens yet. Unsent scores are only kept in memory (`apps/mobile/src/lib/rounds.tsx`).
Nothing has been deployed.
Scoring rules live in `packages/shared`, for the app to reuse offline.

## Deploying
A push to `main` deploys gamma, then production once approved (us-west-2). See `docs/deploy.md`.
Database changes are new numbered files in `apps/api/db/migrations`; never edit a deployed one.
The API's database role only has grants on the tables it uses, so add grants in the migration.
A migration runs after the new code is live, so code must cope with the old schema briefly.

Stack: TypeScript, Lambda + API Gateway (HTTP API), Cognito, Aurora DSQL, AWS CDK
(`apps/api/infra`). DSQL has no triggers, PL/pgSQL, extensions or custom types, and allows one DDL statement
per transaction. The schema is in `apps/api/db/migrations`.

## Layout (npm workspaces)
- `apps/mobile`: Expo app for iOS, Android and web
- `apps/api`: our own API, to run on AWS Lambda behind API Gateway
- `packages/shared`: scoring and handicap logic and shared types, used by both

## Commands
- `npm install`
- `npm run api`: the API on this computer at http://localhost:8787, with no AWS. The app uses it by
  default in development; set `EXPO_PUBLIC_API_URL` for another. Data is kept in `apps/api/.local-db`.
  Delete that folder to start over, and after editing a migration that has already run locally.
- `npm run web`, `npm run ios`, `npm run android`
- `npm test` (scoring and API tests)
- `npm run synth` (build the CloudFormation template; deploys nothing)
- `npm run typecheck` (`apps/mobile/expo-env.d.ts` is created by the first `expo start`)

Run these from the repo root.

## Sign-in
Local development uses a stand-in: any name signs in as that person (`apps/api/local/server.ts`,
`apps/mobile/src/lib/session.tsx`). It is off in release builds, which can't sign in until Cognito is
added. Never deploy `apps/api/local`.

## Design rules
- Score entry must work offline and sync later.
- A player in a round may have no user account.
- Support both self-entry and a single scorekeeper.
- Build stroke play and Stableford first, then best ball in pairs. Keep scoring logic
  separate from the UI, and store raw strokes per player per hole so other formats can be derived.
- Handicaps are optional but supported. Build gross and net scoring together, and store raw
  strokes; derive net scores. See `docs/spec.md` for the formula.
