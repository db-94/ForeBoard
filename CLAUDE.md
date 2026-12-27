# ForeBoard

A public app (Android, iOS, web) for invite-only golf groups to plan rounds and track scores.
The spec is in `docs/spec.md`. Read it before designing or building a feature.

## Status
Expo starter app (SDK 58, expo-router) and an API with groups and invites
(`apps/api/src`). The app has no ForeBoard screens yet. Nothing has been deployed.
There are no database migrations: `scripts/db-setup.ts` sets up an empty database once.
The API's database role only has grants on the tables it uses, so add grants with new features.

Stack: TypeScript, Lambda + API Gateway (HTTP API), Cognito, Aurora DSQL, AWS CDK
(`apps/api/infra`). DSQL has no triggers, PL/pgSQL, extensions or custom types, and allows one DDL statement
per transaction. The draft schema is `apps/api/db/schema.sql`.

## Layout (npm workspaces)
- `apps/mobile`: Expo app for iOS, Android and web
- `apps/api`: our own API, to run on AWS Lambda behind API Gateway
- `packages/shared`: scoring and handicap logic and shared types, used by both

## Commands
- `npm install`
- `npm run web`, `npm run ios`, `npm run android`
- `npm test` (API tests)
- `npm run synth` (build the CloudFormation template; deploys nothing)
- `npm run typecheck` (`apps/mobile/expo-env.d.ts` is created by the first `expo start`)

Run these from the repo root.

## Design rules
- Score entry must work offline and sync later.
- A player in a round may have no user account.
- Support both self-entry and a single scorekeeper.
- Build stroke play and Stableford first, then best ball in pairs. Keep scoring logic
  separate from the UI, and store raw strokes per player per hole so other formats can be derived.
- Handicaps are optional but supported. Build gross and net scoring together, and store raw
  strokes; derive net scores. See `docs/spec.md` for the formula.
