# Advanced vocabulary authoring

## Editor

Open **Admin → Vocabulary cards → New card** or **Edit**. Catalog → Create card opens the same dedicated editor.

- Create: `/app/vocabulary/new`
- Edit/resume a draft: `/app/vocabulary/:wordId/edit`
- Create a personal card: `/app/vocabulary/personal/new`
- Bulk import personal cards: `/app/vocabulary/personal/import`
- Manage shared word categories and their optional descriptions: `/app/vocabulary/categories` (requires `vocabulary.edit`)
- Five sections: Word, Meanings, Examples, Questions, Preview.
- The desktop layout pairs the form with a learner preview. Small screens use a Preview section.
- A word has a language, optional level, multiple meanings with parts of speech, translations and example sentences with optional translations.
- Cards can have up to 20 categories. Editors create, rename and delete the shared category list; deleting a category also removes its card assignments. The editor selects categories by ID. Bulk imports match existing category names case-insensitively and skip rows with unknown names.
- Bulk import accepts JSON and Anki-style TSV/CSV text exports, in batches of up to 100 cards. JSON can carry multiple meanings, examples, translations, IPA, levels, visibility, HTTPS image URLs with alt text, and multiple practice questions. Choice questions need four distinct options and a correct answer. Categories in JSON use a `categories` array; TSV/CSV uses a `categories` column with names separated by `;` or `|` and accepts `imageUrl` and `imageAlt` columns.
- Learners can create public-submission or private cards. Public cards publish immediately for users with `vocabulary.publish`; otherwise they enter review. Bulk import defaults to public and allows a per-card visibility override.
- Question types: recall, choose the meaning (four options), and choose the word from a definition (four options).
- Each question targets a meaning and supports a custom prompt, hint, explanation, enabled state and position. Drag to reorder on desktop, or use the up/down buttons on any device.
- Exactly four nonblank distinct options and one correct option are required for enabled choice questions. Distinctness ignores Unicode compatibility differences, case and repeated whitespace.
- Preview answers stay in the browser and do not create practice events.
- Save the first draft manually. Existing drafts autosave after two seconds without changes. Save draft also saves immediately. Failed autosaves pause until a successful manual save; there is no automatic retry of a failed write.
- While an autosave is in flight, typing is preserved and queued as a subsequent dirty revision. Manual save/publication disables form editing until the request completes.
- Tab closing/reloading and editor links warn about unsaved edits. The editor Back action also asks before leaving. Native browser Back is not intercepted; save before using it.
- Conflicting writes return 409; the editor offers an explicit reload that discards unsaved edits after confirmation. No last-writer-wins overwrite.
- Publishing uses a checklist and performs the same validation on the server. Saving a published word creates a draft revision; live content is unchanged until publication.

## API

All endpoints require authentication and vocabulary.view except creation (vocabulary.create). Authoring also requires vocabulary.edit, or vocabulary.create for the creator's own DRAFT. Publication requires vocabulary.publish. Existing roles/permissions are reused; no seed changes are necessary.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/vocabulary/authoring` | Create a word and its first revision |
| GET | `/api/vocabulary/categories` | List shared categories (`vocabulary.view`) |
| POST | `/api/vocabulary/categories` | Create a shared category (`vocabulary.edit`) |
| PATCH | `/api/vocabulary/categories/:id` | Rename a shared category (`vocabulary.edit`) |
| DELETE | `/api/vocabulary/categories/:id` | Delete a category and its word assignments (`vocabulary.edit`) |
| GET | `/api/vocabulary/words/:id/authoring` | Read the latest revision, including answer keys, for an authorized author |
| PUT | `/api/vocabulary/words/:id/authoring` | Save a new revision |
| POST | `/api/vocabulary/words/:id/authoring/publish` | Publish a specific latest revision |
| GET | `/api/vocabulary/words/:id/practice-questions` | Enabled published questions without answer keys or explanations |
| POST | `/api/vocabulary/words/:id/practice-questions/check` | Check an answer against its published revision and reveal feedback |

Save bodies: `{ baseRevisionId: UUID | null, content }`. New words require a null base. Subsequent saves must reference the current latest revision. Publication body: `{ revisionId }`.

Check bodies: `{ revisionId, questionId, optionId?, selfAssessment?, idempotencyKey? }`. A recall check reveals the targeted meaning without recording an event. For choice questions, supplying an idempotency key records a server-graded RECOGNITION event through the existing practice event service. Retries must use the same key, question, revision and selected option. Saved event metadata records those identifiers. The public practice-event schema cannot accept this server-generated metadata.

Authored questions are used by the existing practice screens. A round selects an enabled question matching the selected mode; quiz options are shuffled on the server. Words without a matching authored question retain the existing recall/automatic-quiz behavior. A network failure fetching authored questions is shown as a failure rather than silently substituting another question set.

## Storage and compatibility

No schema migration or generated Prisma artifact changes are needed. The existing `Exercise` JSON field holds vocabulary-specific immutable documents:

- `type = VOCABULARY_AUTHORING`
- `title = vocabulary:<wordId>`
- `order = monotonically increasing revision number`
- `data = { version: 1, wordId, authorId, content }`
- no lesson ID or lesson assignment

Word row updates acquire a PostgreSQL row lock before allocating a revision/checking its base or publishing. Publishing materializes the selected revision into the existing Word/Definition/Translation/ExampleSentence tables atomically. Definition IDs are preserved across revisions; new definitions cannot take an ID owned by another word. Superseded published revisions remain available for grading questions that were already shown.

Lesson exercise APIs reject vocabulary documents, including attachment to a lesson. Learner endpoints never return draft content or keys before answering. Authoring and grading responses use Cache-Control: no-store.

The legacy word PATCH remains usable for words without authored revisions. Once a word has an authored revision, PATCH returns 409 and directs callers to the advanced editor, preventing unsynchronized changes. The existing Publish button publishes the latest authored revision when present. Archived words cannot be edited, published or practiced through the new endpoints.

Authoring JSON requests allow up to 2 MiB; other endpoints retain their previous limit. Content caps are 30 meanings, 50 translations, 50 examples and 50 questions.

Vocabulary revisions currently use the existing `Exercise` JSON field. Ownership and revision links are checked by the service; they do not have dedicated foreign keys. A separate revision table and history/rollback tools may be needed if revision volume grows.

Card images are HTTPS references; the app checks the URL and requires alt text but does not upload or store image files. Question builders support recall and two four-option choice types. IPA is saved with the card and played with the configured pronunciation engine, with a plain-text fallback.

