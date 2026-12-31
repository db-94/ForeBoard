# API

Every route except `GET /health` needs a Cognito token. `G` is `/groups/{groupId}`. Request bodies
are defined by the schemas in `apps/api/src/app.ts`. The app makes the IDs for what it creates, so
it can create offline and safely resend.

| Area | Routes |
|---|---|
| Me | `GET /me` (name and handicap, null before joining a group), `PATCH /me`, `DELETE /me` |
| Groups | `GET /groups`, `POST /groups`, `GET G`, `DELETE G/membership` (leave) |
| Invites | `POST G/invites`, `DELETE G/invites/{inviteId}`, `POST /invites/accept` |
| Guests | `POST G/guests`, `PATCH` and `DELETE G/guests/{playerId}` |
| Courses | `GET` and `POST G/courses`, `GET G/courses/{courseId}`, `POST G/courses/{courseId}/tees`, `DELETE G/courses/{courseId}/tees/{teeId}` |
| Suggestions | `GET` and `POST G/suggestions`, `DELETE G/suggestions/{suggestionId}` (whoever made it, or an admin), `PUT G/suggestions/{suggestionId}/vote` |
| Sets | `GET` and `POST G/sets`, `PUT G/sets/{setId}/vote`, `PUT G/sets/{setId}/rule`, `GET G/sets/{setId}/leaderboard` |
| Rounds | `GET` and `POST G/rounds`, `GET G/rounds/{roundId}`, `POST G/rounds/{roundId}/scores`, `GET G/rounds/{roundId}/leaderboard` |

## Rules
- Any member can add guests, courses, suggestions, sets and rounds. Only admins invite or remove guests.
- Tees are never edited. Any member can remove one: old rounds keep it, new ones can't use it.
- Scores can be entered by anyone playing in the round, whoever created it, or an admin.
- Scores go up in batches of up to 200. The latest `recordedAt` wins for each hole.
- Deleting an account: call `DELETE /me`, then delete the Cognito user from the app.
- Rounds in a set share a format and use of handicaps.
- Set scoring rules: `total_strokes` (fewest strokes, net if the set uses handicaps), `total` (score
  to par, or Stableford points), `place_points` (N ranked players: first gets N, last 1, ties split),
  `best_n`.
- Totals rank more rounds counted first. Strokes and best N count finished rounds only.
