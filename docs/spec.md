# ForeBoard spec (draft)

A public app for golf groups to plan rounds and track scores.

## Platforms
Android, iOS and web.

## Core flow
1. Create a group and invite members. Groups are invite only.
2. Suggest courses and dates; members vote.
3. Play the round and enter scores hole by hole.
4. Roll rounds up into a set with a leaderboard and history.

## Scoring
- First: stroke play and Stableford.
- Next: best ball in pairs. Everyone plays each hole; the team takes the better of the two scores.
- Later: other formats (match play, skins, scramble and others).
- Handicaps: supported but optional for each player and set (see below).
- Players don't need an account to be scored.
- Entry: each player enters their own, or one scorekeeper enters for the group.
- How a set is won: a scoring rule (cumulative strokes, cumulative score, points by place in each round, or
  best N rounds), picked by the set
  creator or by group vote.

## Handicaps
- Ships with stroke play and Stableford, so both work gross or net.
- A player (with or without an account) can have a handicap index, typed in by hand.
- Course handicap = index x (slope / 113) + (course rating - par), rounded. This is the World Handicap System formula for 18 holes.
- Strokes are given hole by hole using each hole's stroke index.
- Keep the handicap used with each round, so later changes don't alter old results.

## Courses
Course and date selection: suggestions and voting. Course details come from a data provider or are entered by users: par and stroke index per hole, plus course rating and slope per tee for net scoring.

Scorecards should show yardage. Candidate data source: GolfCourseAPI, with manual entry as a
fallback.

## Leaving
When someone leaves, rounds they played alone are erased. Scores from shared rounds stay under a
random name. (Account deletion does this in every group.)

## Offline
Scores can be entered without signal and sync later, for a round that was opened on that device while it
had signal. Starting a round needs signal. Unsent scores survive closing the app and signing out, and are
sent the next time the same person has the app open with signal.

## Live leaderboard
- iOS: Live Activity.
- Android: ongoing notification / live update.
- Web: in-page leaderboard.

## Later, not core
- Watch app for quick score input.
- Calculating a player's handicap index from their score history.

## Tech
- React Native with Expo, TypeScript.
- Our own API on AWS Lambda behind API Gateway (decided).
- One repo: apps/mobile, apps/api, packages/shared.
- API in TypeScript, sign-in with Amazon Cognito, deployed with AWS CDK (decided).
- Stages gamma and production, us-west-2 at launch. A push to main deploys (docs/deploy.md).
- Database: Aurora DSQL (decided, chosen for low cost). No triggers, PL/pgSQL or extensions.
- Local on-device storage with a sync queue for offline entry.
- Live Activity: expo-widgets (needs a development build, not Expo Go).
- Watch app: native code (SwiftUI for Apple Watch, Kotlin for Wear OS).

## Open questions
- If two people edit the same score, which wins?
- Sign-in methods?
- How does the live leaderboard get updates and push to Live Activities?
- Best ball: stroke, Stableford or both?
