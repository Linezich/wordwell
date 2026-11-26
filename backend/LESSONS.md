# Courses, chapters, and lessons

The frontend calls a **module** a **chapter**. It is the same record (`CourseModule`) in the backend; no migration or duplicate model is involved.

- **Course:** the complete learning path, such as Everyday English: foundations.
- **Chapter / module:** related lessons grouped by topic, such as Daily routines.
- **Lesson:** reading text, rules, and optional questions, such as Ask with do and does.

## Manage content in the frontend

1. Open **Course studio** from the app navigation.
2. Select a course, or choose **New course**. New courses are created as drafts with free access by default.
3. Choose **Add chapter**, enter its title and description, and save. The new chapter is selected automatically.
4. Choose **Add lesson**. The new lesson is selected and its content editor opens below the outline.
5. Write the lesson text, optionally add rules and four-choice questions, then **Save draft** or **Save & publish**.
6. Use **Edit course**, **Edit chapter**, or **Edit lesson details** to rename items and change descriptions. There is no need to know an ID or manually assign a position.
7. Use the **up/down arrows** beside chapters or lessons to swap neighboring items. Moves happen atomically and preserve IDs and learner progress. A stale neighbor returns 409 rather than moving an unexpected item.
8. Read **What learners can see**. The course, chapter, and lesson must all be published. Use **Publish course** and **Publish chapter** there; publish lesson content from its editor.
9. Course access rules and collaborators are in **Media, advanced exercises & course access**. The owner manages access/membership. Owners and platform admins publish/delete chapters; editors can edit/reorder chapters and write lessons when their permissions allow it.

Only empty chapters can be deleted. Delete individual lessons deliberately first. Lessons with learner exercise attempts cannot be deleted; deleting a lesson without attempts also removes its other attached content and saved reading progress. The frontend confirmation states the attempt restriction.

Learners open **Lessons**, choose the course, enroll if needed, select a chapter, and open a lesson. Questions are optional and scored on the server. The completion button saves reading progress. Continue chapter opens the first incomplete lesson in that chapter; the reader's Next lesson stays within that chapter.

## Add a ready-to-use sample course

From `backend/`, with the normal development database configured in `.env` and an existing editor/admin account:

```bash
SEED_SAMPLE_LESSONS=yes \
SEED_LESSON_OWNER_EMAIL=you@example.com \
npm run seed:lessons
```

Use the email of an existing editor or admin account. The script creates no account, changes no password or role, and refuses test mode. It uses `DATABASE_URL` from `.env`. Run `node --env-file=.env --import tsx src/prisma/run-seed.ts` first if the standard roles and plans have not been seeded.

The sample is a published public/free A1 course, **Everyday English: foundations**, containing:

| Chapter | Lessons |
|---|---|
| Meeting people | Say hello and introduce yourself; I am, you are, she is |
| Everyday things | A book, an apple; This, that, these, those |
| Daily routines | Talk about your routine; Ask with do and does |

All six lessons have original reading text and rules. The first is reading-only; the remaining five have two four-choice questions each, for **10 questions** total. The configured owner can manage it immediately; other learners enroll through Lessons. No learner enrollment, progress, or attempts are prefilled.

Creation is transactional. Its stable seed identity is scoped to the owner. Rerunning for the same owner skips the existing course entirely, preserving edits and reordering. Rerunning for another owner intentionally creates that owner's separate sample course. Do not delete/recreate data to refresh the seed.

## Backend routes added for ordering

- `POST /api/course-modules/:id/move` — `course.module.edit` + course owner/editor access.
- `POST /api/lessons/:id/move` — `lesson.edit` + course owner/editor access.

Body: `{ "direction": "up" | "down", "expectedNeighborId": "adjacent-item-uuid" }`.

The server checks that the requested neighbor is still adjacent, then swaps their positions in a transaction. Existing items keep their IDs and learner progress.
