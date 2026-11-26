# English Learning API

Base URL: `/api` (except `/health`).

## Conventions

- Protected endpoints require `Authorization: Bearer <accessToken>`.
- Required permissions are shown in the **Permission** column.
- JSON request bodies use `Content-Type: application/json`.
- Successful responses are JSON. Validation and application errors use the project's standard `{ message, ... }` format.
- Refresh tokens are normally stored in HTTP-only cookies. Refresh and logout requests using cookies also require the CSRF header used by the backend.

## Health

| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/health` | Public | `{ "status": "ok" }` |

## Authentication

| Method | Path | Auth | Body / query | Response |
|---|---|---|---|---|
| POST | `/api/auth/register` | Public | `{ email, password, username, firstName?, lastName? }` | `201 { message, user }` |
| POST | `/api/auth/login` | Public | `{ email, password }` | `{ accessToken, user }`; sets refresh cookies |
| GET | `/api/auth/me` | Bearer | — | Current user context |
| POST | `/api/auth/refresh` | HttpOnly cookie | Cookie + `X-CSRF-Token` header | `{ accessToken }`; rotates refresh cookie |
| POST | `/api/auth/logout` | HttpOnly cookie | Cookie + `X-CSRF-Token` header when signed in | `{ message }` |
| POST | `/api/auth/change-password` | Bearer | `{ oldPassword, newPassword }` | `{ message }` |

### Browser session notes

- Keep the access token in the frontend's in-memory auth state; the API does not return it in a cookie.
- The refresh token is held in an HTTP-only cookie. Cookie-based refresh and logout also require the CSRF cookie value in `X-CSRF-Token`.
- Coordinate refresh requests with the browser lock when available and synchronize the resulting in-memory access token across same-origin tabs. A replayed rotated token is still treated as reuse and revokes its replacement chain.

## Roles and user administration

| Method | Path | Permission | Body / query |
|---|---|---|---|
| GET | `/api/roles` | `roles.view` | — |
| GET | `/api/users/:userId/roles` | `roles.view` | — |
| POST | `/api/users/:userId/roles` | `roles.assign` | `{ roleId }` |
| DELETE | `/api/users/:userId/roles/:roleId` | `roles.assign` | — |
| GET | `/api/users` | `users.view` | `search?`, `limit?` (1–100), `offset?` |
| PATCH | `/api/users/:userId/status` | `users.suspend` | `{ status: "ACTIVE" | "SUSPENDED" }` |
| GET | `/api/users/me/courses` | `course.view` | — |
| GET | `/api/users/me/lesson-progress` | `lesson.view` | — |

## Personal word data

All routes require `vocabulary.view` and derive the user from the access token.

| Method | Path | Body / query |
|---|---|---|
| GET | `/api/users/me/words/:wordId/preferences` | — |
| PUT | `/api/users/me/words/:wordId/preferences` | `{ importance?, usefulness?, wantsToLearn? }`; choosing `true` marks the word for learning |
| PUT | `/api/users/me/words/:wordId/familiarity` | `{ known: boolean }`; `true` marks the word as already known, `false` marks it for learning |
| DELETE | `/api/users/me/words/:wordId/familiarity` | — |
| PUT | `/api/users/me/words/:wordId/learning-status` | `{ status: "NOT_REVIEWED" | "ALREADY_KNOW" | "LEARNING" }` |
| GET | `/api/users/me/words/:wordId/notes` | — |
| PUT | `/api/users/me/words/:wordId/notes` | `{ notes?, mnemonic? }` |

Learning status has three choices: not reviewed, already known, or learning. Marking a word known clears its learning flag; marking it for learning clears its known flag. Clearing familiarity resets both fields. The preferences endpoint remains for importance and usefulness ratings and older clients.

## Vocabulary

| Method | Path | Permission | Body / query |
|---|---|---|---|
| GET | `/api/vocabulary/words` | `vocabulary.view` | `search?`, `languageId?`, `categoryId?`, `limit?`, `offset?`; each result includes its assigned `{ id, name }` categories |
| GET | `/api/vocabulary/words/:id` | `vocabulary.view` | — |
| GET | `/api/vocabulary/languages` | `vocabulary.view` | — |
| GET | `/api/vocabulary/categories` | `vocabulary.view` | Lists word categories alphabetically with optional descriptions |
| POST | `/api/vocabulary/categories` | `vocabulary.edit` | `{ name, description? }`; creates a category |
| PATCH | `/api/vocabulary/categories/:id` | `vocabulary.edit` | `{ name, description? }`; updates category details |
| DELETE | `/api/vocabulary/categories/:id` | `vocabulary.edit` | Deletes the category and removes its assignments from cards |
| POST | `/api/vocabulary/words` | `vocabulary.create` | Word payload: `text`, `languageId`, `level?`, `definitions[]`, `translations?`, `examples?` |
| PATCH | `/api/vocabulary/words/:id` | `vocabulary.edit` | Any subset of word fields |
| PATCH | `/api/vocabulary/words/:id/publish` | `vocabulary.publish` | — |
| DELETE | `/api/vocabulary/words/:id` | `vocabulary.delete` | Archives the word |
| GET | `/api/vocabulary/admin/words` | `vocabulary.view` | `search?`, `status?`, `includeArchived?` (`true`/`false`, default `false`), `limit?`, `offset?`; an explicit `status` takes precedence |
| DELETE | `/api/vocabulary/admin/words` | `vocabulary.delete_all` + active `SUPER_ADMIN` | `{ "confirm": "DELETE_ALL_WORDS" }`; archives the entire catalog and returns `{ success: true, archivedCount }` |
| POST | `/api/vocabulary/inventory` | `vocabulary.view` | `{ wordId }` |
| GET | `/api/vocabulary/inventory` | `vocabulary.view` | `search?`, `limit?`, `offset?` |
| GET | `/api/vocabulary/inventory/:wordId` | `vocabulary.view` | — |
| DELETE | `/api/vocabulary/inventory/:wordId` | `vocabulary.view` | — |
| GET | `/api/vocabulary/knowledge-map` | `vocabulary.view` | `limit?`, `offset?` |
| GET | `/api/vocabulary/knowledge-map/groups/:group` | `vocabulary.view` | — |

The archive-all endpoint preserves definitions, inventory links, lesson links,
and practice history. Already archived words are untouched; a repeated request
returns `archivedCount: 0` if no new active words exist. The standard seed adds
`vocabulary.delete_all` to `SUPER_ADMIN` only. Existing installations must rerun
the seed (`node --env-file=.env --import tsx src/prisma/run-seed.ts`) before using
this endpoint. The service also requires an active `SUPER_ADMIN` role, even if
another role has been granted the permission.

## Practice events

Requires `vocabulary.view`.

| Method | Path | Body / query |
|---|---|---|
| POST | `/api/practice-events` | `{ wordId, activityType, result, idempotencyKey, payloadVersion? }` |
| GET | `/api/practice-events` | `wordId?`, `limit?` (1–100), `cursor?` |

Supported activity types are `RECOGNITION`, `RECALL`, `TRANSLATION`, `LISTENING`, and `PRONUNCIATION`.

## Review scheduler

All routes require `vocabulary.view`.

| Method | Path | Body / query |
|---|---|---|
| GET | `/api/review-scheduler/daily-selection` | — |
| POST | `/api/review-scheduler/daily-selection` | `{ limit? }` (1–25) |
| GET | `/api/review-scheduler/queue` | `limit?`, `newOffset?`, `scheduledOffset?`, `recoveryOffset?` |
| GET | `/api/review-scheduler/schedule` | `limit?`, `offset?` |
| PATCH | `/api/review-scheduler/time-zone` | `{ timeZone }` |
| GET | `/api/review-scheduler/paused` | `limit?`, `offset?` |
| PATCH | `/api/review-scheduler/words/:wordId/pause` | `{ paused: boolean }` |
| PATCH | `/api/review-scheduler/words/:wordId/reschedule` | `{ date: "YYYY-MM-DD" }` |

## Courses

| Method | Path | Permission | Body / query |
|---|---|---|---|
| GET | `/api/courses` | `course.view` | — |
| GET | `/api/courses/:id` | `course.view` | — |
| POST | `/api/courses` | `course.create` | `{ title, description?, level? }` |
| PATCH | `/api/courses/:id` | `course.edit` | `{ title?, description?, level? }` |
| POST | `/api/courses/:id/publish` | `course.view` | — |
| POST | `/api/courses/:id/enroll` | `course.view` | — |
| GET | `/api/courses/:id/access` | `course.view` | — |
| PATCH | `/api/courses/:id/access` | `course.edit` | `{ visibility, type, planId? }` |

### Course members and requests

| Method | Path | Permission | Body |
|---|---|---|---|
| GET | `/api/courses/:courseId/members` | `course.view` | — |
| POST | `/api/courses/:courseId/members` | `course.edit` | `{ userId, role: "EDITOR" | "REVIEWER" }` |
| DELETE | `/api/courses/:courseId/members/:userId` | `course.edit` | — |
| PATCH | `/api/courses/:courseId/owner` | `course.edit` | `{ userId }` |
| POST | `/api/courses/:courseId/requests` | `course.view` | `{ requestedRole: "EDITOR" | "REVIEWER" }` |
| GET | `/api/courses/:courseId/requests` | `course.view` | — |
| PATCH | `/api/course-requests/:id` | `course.edit` | `{ status: "APPROVED" | "REJECTED" }` |

## Course modules

| Method | Path | Permission | Body |
|---|---|---|---|
| POST | `/api/courses/:courseId/modules` | `course.module.create` | `{ title, description?, order }` |
| GET | `/api/courses/:courseId/modules` | `course.module.view` | — |
| GET | `/api/course-modules/:id` | `course.module.view` | — |
| PATCH | `/api/course-modules/:id` | `course.module.edit` | `{ title?, description?, order? }` |
| POST | `/api/course-modules/:id/publish` | `course.module.edit` | — |
| DELETE | `/api/course-modules/:id` | `course.module.delete` | — |

## Lessons

| Method | Path | Permission | Body |
|---|---|---|---|
| POST | `/api/course-modules/:moduleId/lessons` | `lesson.create` | `{ title, description?, order }` |
| GET | `/api/course-modules/:moduleId/lessons` | `lesson.view` | — |
| GET | `/api/lessons/:id` | `lesson.view` | — |
| PATCH | `/api/lessons/:id` | `lesson.edit` | `{ title?, description?, order? }` |
| POST | `/api/lessons/:id/publish` | `lesson.edit` | — |
| DELETE | `/api/lessons/:id` | `lesson.delete` | — |
| GET | `/api/lessons/:lessonId/progress` | `lesson.view` | — |
| PUT | `/api/lessons/:lessonId/progress` | `lesson.view` | `{ progress: 0..100 }` |

### Lesson assets

| Method | Path | Permission | Body |
|---|---|---|---|
| POST | `/api/lessons/:lessonId/blocks` | `lesson.edit` | Lesson block payload |
| GET | `/api/lessons/:lessonId/blocks` | `lesson.view` | — |
| POST | `/api/lessons/:lessonId/exercises` | `exercise.create` | Exercise payload |
| GET | `/api/lessons/:lessonId/exercises` | `exercise.view` | — |
| POST | `/api/lessons/:lessonId/vocabulary` | `lesson.edit` | Lesson-word payload |
| GET | `/api/lessons/:lessonId/vocabulary` | `lesson.view` | — |

## Exercises and attempts

| Method | Path | Permission | Body / query |
|---|---|---|---|
| GET | `/api/exercise-types` | `exercise.view` | — |
| PATCH | `/api/exercises/:exerciseId` | `exercise.edit` | Exercise fields |
| POST | `/api/exercises/:exerciseId/publish` | `exercise.publish` | — |
| DELETE | `/api/exercises/:exerciseId` | `exercise.delete` | — |
| POST | `/api/exercises/:exerciseId/questions` | `exercise.edit` | `{ question, questionType, answerConfig, correctAnswer, order }` |
| GET | `/api/exercises/:exerciseId/questions` | `exercise.edit` | — |
| GET | `/api/lessons/:lessonId/exercises/:exerciseId/questions` | `exercise.view` | — |
| POST | `/api/lessons/:lessonId/exercises/:exerciseId/attach` | `exercise.edit` | `{ order? }` |
| POST | `/api/lessons/:lessonId/exercises/:exerciseId/attempts` | `exercise.view` | — |
| POST | `/api/exercise-attempts/:attemptId/submit` | `exercise.view` | `{ answers: [{ questionId, answer }] }` |
| GET | `/api/exercise-attempts/me` | `exercise.view` | — |
| GET | `/api/lessons/:lessonId/recommended-exercise-type` | `exercise.view` | — |

Question answer visibility is role-sensitive: course owners, editors, and platform admins may inspect answer keys. Reviewers can inspect draft lesson content but receive questions without `correctAnswer` and with answer-like fields removed from `answerConfig` and exercise data. Enrolled learners can access only published course content and receive the same redacted question shape.

Attempt submission is a one-time transition from `IN_PROGRESS` to `COMPLETED`. Concurrent submissions of the same attempt are expected to produce one successful response and one `409` conflict. An attempt is scoped to its authenticated user. `GET /api/exercise-attempts/me` currently returns the user's full attempt list without pagination; use only while this history remains small.

## Feature checks

These require authentication and an active subscription/feature entitlement.

| Method | Path | Feature |
|---|---|---|
| GET | `/api/features/basic-progress/check` | `basic_progress` |
| GET | `/api/features/mentor-chat/check` | `mentor_chat` |

## Advanced vocabulary authoring

The dedicated vocabulary editor, revision workflow, three authored question types and grading endpoints are documented in [VOCABULARY_AUTHORING.md](VOCABULARY_AUTHORING.md).

### Archive visibility

Archived words are excluded from catalogs, saved lists, knowledge-map counts, daily selections, review queues and schedules for every learner, including publisher accounts. They remain visible in the explicit admin Archived filter. Inventory/review/history records are retained. Saving or recording new practice against an archived word returns 404. Open learner screens revalidate on focus and every 30 seconds; selected cards that become unavailable are dismissed. No destructive removal of saved records is performed.


## Simple lesson editor

Course studio now opens a dedicated lesson editor: plain lesson text, optional rules, and up to ten optional four-choice questions. Course structure, media, legacy exercises, and collaboration remain available in the collapsed advanced section. The learner reader displays text, rules, optional questions, and a manual completion action; quiz scores do not gate completion. Completion uses the existing per-user progress endpoint and the next-lesson action stays within the selected module.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/lessons/:lessonId/content` | `lesson.edit` + course edit access | Editor document, revision, and quiz answer keys; never used by learner views |
| PUT | `/api/lessons/:lessonId/content` | `lesson.edit` + course edit access | Atomically save `{ baseRevision, text, rules, questions, publish? }` |

Each question is `{ prompt, options: [a, b, c, d], correctIndex }` with four nonempty, distinct options and a correct index from 0 to 3. Text is limited to 20,000 characters; up to twelve rules of 1,500 characters each. Publishing requires nonempty text. Drafts may omit text, rules, or questions; questions that are present must be complete. This endpoint has a scoped 512 KiB JSON limit.

Saves serialize on the course mutation lock and return 409 if `baseRevision` no longer matches. Publishing, including saving changes to an already published lesson, also requires the existing lesson publishing authority. Question changes require exercise editing authority, additions require exercise creation authority, and publishing questions requires exercise publishing authority. Owners and platform admins retain the existing course service authority. Published edits are immediately live; the editor states this beside Save changes. Draft saves do not publish the parent module or course.

Text and RULE blocks are rebuilt together; existing media blocks are preserved after them. Older plain text blocks are combined when first opened in the simple editor. Existing independent exercises are preserved. Changed simple-editor questions create a new immutable exercise snapshot. Superseded snapshots disappear from lesson exercise lists and reject new attempts, while attempts already started against a published snapshot can still submit against its original question IDs and answer keys. Superseded exercises and attempt history are retained. Generic exercise mutation/attach routes reject managed quizzes; edit them through the lesson content editor. The normal lesson publish endpoint also publishes its current managed quiz in the same transaction.

Learners continue using the existing blocks, exercises, attempts, and progress endpoints. Answer keys stay out of learner question responses and grading runs on the server. No schema migration is required.

### Manual checks for the lesson flow

1. Create/select a lesson in Course studio. Save text and rules without questions, reload, and confirm they remain.
2. Add a question with four unique choices, select the answer, save a draft, preview, then publish. Ensure its course and module are published too.
3. As an enrolled learner, read the lesson, start questions, submit all answers, and check that the stored result matches. Complete the lesson and revisit to confirm saved completion.
4. Start a published quiz, edit its questions in the studio, then submit the earlier attempt. It should grade the original questions. A fresh lesson load should offer only the new quiz.
5. Open two editor tabs, save one, then save the stale other tab. Expect 409, with the unsaved text retained until Reload saved is chosen.
6. Inspect the editor and reader at phone and desktop widths. Verify choice columns stack on phones and long text wraps within the page.

No automated tests were run as part of this change.

## Course outline ordering

The frontend presents course modules as **chapters**. Course studio exposes chapter/lesson creation, metadata editing, neighboring moves, empty-chapter deletion, and a publishing checklist. See [LESSONS.md](LESSONS.md) for the complete workflow and sample lesson seed.

| Method | Path | Permission | Body |
|---|---|---|---|
| POST | `/api/course-modules/:id/move` | `course.module.edit` + course owner/editor | `{ direction: "up" \| "down", expectedNeighborId }` |
| POST | `/api/lessons/:id/move` | `lesson.edit` + course owner/editor | `{ direction: "up" \| "down", expectedNeighborId }` |

Moves verify the expected adjacent item under the existing course mutation lock and commit the position swap atomically. A stale neighbor or invalid boundary move returns 409. Occupied chapter/lesson positions on create/update also return 409. Deleting a nonempty chapter returns 409 with instructions to handle its lessons first; no implicit content deletion occurs.
