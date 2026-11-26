# Frontend guide

This guide is a map for making changes without needing to understand the whole app at once. Start with the screen or feature you want to change, then follow its data flow.

## The app in one picture

```text
Next.js route
  → Providers (theme, React Query, authentication)
  → VocabularyApp (session and auth redirects)
  → WorkspaceScreen (current section and shared learning state)
  → feature component
  → feature API wrapper
  → shared HTTP client
  → backend API
```

The frontend is built with Next.js App Router, React, TypeScript, TanStack React Query, and Tailwind CSS. The backend remains the source of truth for permissions and data.

## Where things live

| Path | What it does |
|---|---|
| `src/app/` | Next.js routes and the root layout |
| `src/app/providers.tsx` | Wraps the app with theme, query, and auth providers |
| `src/screens/workspace-screen.tsx` | Main signed-in workspace; controls the selected section and shared word/practice state |
| `src/features/<feature>/` | Feature code: API calls, hooks, components, and types |
| `src/shared/api/http.ts` | Shared request handling, auth headers/session refresh, and API errors |
| `src/shared/query/query-provider.tsx` | Creates the React Query client and its defaults |
| `src/shared/ui/` | Reusable interface pieces such as dialogs and buttons |
| `src/features/navigation/sections.ts` | Defines workspace sections and whether the current user can see them |
| `src/app/globals.css` | Global styles and older custom CSS; new feature styling should generally use Tailwind classes |

### Current route behavior

The app currently uses a central workspace screen. `/app/today` renders `VocabularyApp`, which then renders `WorkspaceScreen`. Sections such as Today, Words, Schedule, Lessons, and Admin are selected inside that workspace; they are not all separate Next.js routes yet. Login and registration also use `VocabularyApp` with a different initial mode. Keep this structure in mind when adding a section: you may need to connect it to the workspace navigation and section switch.

## Where to start for common changes

| Change | Start here |
|---|---|
| Change the landing page | `src/app/page.tsx` and its landing feature components |
| Change login/session behavior | `src/features/auth/` and `src/shared/api/http.ts` |
| Change the signed-in shell or section switching | `src/screens/workspace-screen.tsx` and `src/features/navigation/sections.ts` |
| Change saved words, search, or paging | `src/features/inventory/` |
| Change recall submission or practice history | `src/features/practice/` |
| Change schedule and due-word views | `src/features/review-scheduler/` |
| Change lessons browsing | `src/features/lessons/` |
| Change admin tools | `src/features/administration/` |
| Change shared dialogs or controls | `src/shared/ui/` |

Search for the visible text or API function name if you are unsure where a control is rendered.

## Three kinds of state

Keep state in the layer that owns it:

1. **Temporary interface state** belongs in a component with `useState`: whether a dialog is open, the current text in an input, or which tab is selected.
2. **Server data** belongs in TanStack React Query: saved words, lessons, schedules, and practice history. Queries load/cache data; mutations save changes and then update or invalidate related query keys.
3. **Shared session/workspace state** belongs in the auth provider or workspace layer: current user/session, selected learning section, selected word, and the active practice flow when multiple components need it.

Avoid copying server data into local state unless the user is editing a temporary draft. Two competing copies of the same data are a common source of stale UI.

## How a feature talks to the backend

Feature API files call the shared `apiRequest` helper. That helper handles the common HTTP/session behavior, so feature code should not build its own token headers or fetch logic.

The usual pattern is:

```text
feature component
  → feature hook (query/mutation and UI-facing state)
  → feature api.ts (typed endpoint call)
  → apiRequest in src/shared/api/http.ts
```

For example, inventory code is split across:

- `src/features/inventory/api.ts` — list, save, and remove endpoint calls plus query keys.
- `src/features/inventory/hooks/use-inventory.ts` — loading, saving/removing, pagination/search state, and cache updates.
- `src/features/inventory/components/` — the visible inventory and word cards.

When changing an endpoint, keep the request and response types next to the feature API call. Check the backend API contract first; do not guess field names or response shapes.

## A practical recipe for adding or changing a feature

1. **Find the existing feature.** Look in `src/features/<name>/` and search for its query key or API function before creating new files.
2. **Confirm the backend contract.** Identify the method, path, input, response, and permission behavior.
3. **Add or update the API wrapper.** Keep it small and typed; use `apiRequest`.
4. **Put server-state behavior in a hook.** Use React Query query/mutation hooks. Invalidate or update the relevant cache after a successful change.
5. **Build the UI from feature components.** Components should display loading, empty, error, and success states, not just the happy path.
6. **Connect it to the workspace if it is a new section.** Add the section to `src/features/navigation/sections.ts`, then connect its selection and rendering in `src/screens/workspace-screen.tsx`. Check permission-based visibility there too.
7. **Style the new UI with Tailwind.** Prefer readable utility classes and existing shared UI. `globals.css` still contains older styling, so the app is not fully converted; avoid adding a new large block of one-off global CSS for a feature.
8. **Validate the change.** Use the scripts in `package.json` (for example `npm run lint` and `npm test`) and run `npx tsc --noEmit` for TypeScript checking when appropriate.

### Example: add a new workspace section

Suppose you are adding a “Grammar” section:

1. Create `src/features/grammar/` for its API, hook, types, and components.
2. Add its navigation metadata in `src/features/navigation/sections.ts`.
3. Add the corresponding section selection/rendering in `src/screens/workspace-screen.tsx`.
4. If the API is restricted, use frontend permissions to hide or disable the section for the right users, but keep the backend permission middleware as the actual security check.
5. Add loading, empty, and error states so the section remains understandable when the API has no data or is unavailable.

## Important security and behavior notes

- Frontend permission checks only control what the interface offers. They do **not** secure an endpoint. The backend must authorize every protected request.
- Use the shared HTTP client for authenticated requests. Do not store access tokens in a new feature’s component state or browser storage.
- Components using browser-only APIs must be client components. Keep server rendering and client-only behavior intentional to avoid hydration mismatches.
- Use stable React Query keys. If a mutation changes data shown by another feature, invalidate that feature’s query too.
- Keep navigation state, selected-word state, and practice submission flow consistent with the workspace. A refresh resets component-only state unless it is represented in the URL or persisted intentionally.

## Styling notes

Tailwind CSS is available and imported by `src/app/globals.css`. Use `className` utilities for new layout, spacing, responsive behavior, and interactive states. Existing screens still contain legacy custom CSS, so a page may use both approaches. When editing an existing component, follow the nearby pattern and avoid broad unrelated restyling.

For responsive layouts, start with the narrow layout and add breakpoint utilities such as `sm:`, `md:`, and `lg:`. Keep long content shrinkable (`min-w-0`, `break-words`, or appropriate overflow handling) so it does not force the whole page wider than the screen.

## Run the frontend locally

From the frontend folder:

```bash
npm install
npm run dev
```

Open the local address printed by Next.js. The backend must also be running and the frontend’s API configuration must point to it. Do not paste database URLs, passwords, or secret values into this guide or source files.

Useful checks, depending on what changed:

```bash
npm run lint
npx tsc --noEmit
npm test
```

Use focused checks while iterating, then run the broader checks before considering a larger feature complete.
