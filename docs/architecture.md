# Flash — Architecture Decisions

## ADR-001: Vanilla HTML/CSS/JS, no framework, no bundler

**Decision:** Plain HTML, CSS, and JS. No React, Vue, Svelte, or build tooling.

**Reasoning:** The MVP is a small, single-screen app with no complex state management. A framework adds dependency surface area and build complexity without buying anything at this scale.

**Revisit when:** the app grows to multiple routes, shared state becomes hard to manage, or a backend integration makes a framework's ecosystem valuable.

---

## ADR-002: Hand-rolled CSS, no utility framework

**Decision:** One `style.css` file, written by hand.

**Reasoning:** Visual design is a first-class concern (Anki's poor UX is the reason this app exists). Hand-rolled CSS gives full control with zero build step. Tailwind via CDN would add a network dependency and restrict design flexibility.

**Revisit when:** the stylesheet grows unwieldy or a design system is needed across multiple surfaces.

---

## ADR-003: Google Sheets as data source via `gviz/tq`

**Decision:** Fetch data from public Google Sheets using the unauthenticated `gviz/tq` endpoint.

**Reasoning:** No API key, no backend, no OAuth flow. The sheet owner controls the data and can update decks without touching the app. One Sheets file, one tab per deck.

**Expected URL shape:**
```
https://docs.google.com/spreadsheets/d/{ID}/gviz/tq?tqx=out:json&sheet={tabName}
```

**Revisit when:** Google deprecates the endpoint, or decks need to be private (requires OAuth).

---

## ADR-004: Monorepo

**Decision:** Frontend and future backend live in one repository.

**Reasoning:** Features that span frontend and backend (e.g. spaced repetition) can be delivered in a single PR. Separate repos add coordination overhead with no benefit for a small project.

**Structure:**
```
flash/
  frontend/    ← current MVP
  backend/     ← placeholder, not yet implemented
  docs/
```

---

## ADR-005: GitHub Pages + GitHub Actions for hosting and CI/CD

**Decision:** Static frontend hosted on GitHub Pages, deployed via GitHub Actions from the `frontend/` folder on push to `main`.

**Reasoning:** Zero infrastructure to manage, free for public repos, deploy in ~30 seconds. Fits a no-build-step static site perfectly.

**Superseded by:** ADR-009 — migrating to Vercel for per-branch preview deployments and better Supabase integration ahead of the backend build.

---

## ADR-006: Backend — Supabase

**Decision:** Supabase for database, auth, and API when the backend is built.

**Reasoning:**
- Postgres handles spaced repetition queries (e.g. cards due before date X) trivially, without the composite index workarounds Firestore requires
- Auth is significantly better DX than Cognito, which has been painful in other contexts
- Auto-generated REST API means no API Gateway / Lambda layer needed for standard CRUD
- CLI-based migration workflow keeps schema changes in git
- Local Docker stack (`supabase start`) provides a proper dev environment without a second cloud project, working around the free tier's 2-project limit
- Flat monthly cost ($25/month Pro if needed) scales comfortably to hundreds of users without surprise bills; free tier is viable while the course is actively running
- Media (images, audio) will be hosted on S3 + CloudFront and referenced by URL, keeping Supabase storage usage minimal

**Data model:** `collections → decks → cards`, with a separate `reviews` table for per-user spaced repetition state (interval, ease factor, due date).

**Access model (MVP):** Content is shared — `collections`, `decks`, and `cards` are public read, no auth required. Auth exists solely to scope `reviews` rows to the user who created them. RLS policy: anyone can read content tables; users can only read and write their own rows in `reviews`.

**Upgrade path:** Migrating to per-teacher owned decks (Option B) requires adding an `owner_id` column to `decks` and an `enrollments` join table. See [feature-per-teacher-decks.md](feature-per-teacher-decks.md).

**Ruled out:**
- AWS (Lambda + API Gateway + DynamoDB + Cognito) — familiar but Cognito DX is a known pain point; no meaningful cost advantage at this scale
- Firebase — Firestore query limitations for date-range queries; no SQL experience gained
- Long-running servers (Heroku, Render, Fly.io) — unnecessary for this workload

**Triggers for revisiting:** Supabase pricing changes materially, or the project scales beyond what the Pro tier handles comfortably.

---

## ADR-007: Routing — native History API

**Decision:** Use the browser's native History API for client-side routing when shareable URLs are introduced (planned alongside the backend/auth migration).

**Reasoning:** The app has ~4 routes. The History API handles this in ~30 lines with no dependency. Libraries like Navigo are cleaner for larger route sets but would be premature here.

**Planned URL shape:**
```
/                  → deck picker
/deck/[id]         → deck picker, pre-selected collection or deck
/study/[id]        → jump straight to the ready screen
```

This builds on the existing `?sheet=SHEET_ID` query param (added in MVP) which already handles pre-loading a sheet — the same idea, just extended to cleaner path-based URLs.

**Ruled out:**
- Navigo and similar micro-routers — unnecessary dependency for this route count
- React Router / Vue Router — come with their framework

**Revisit when:** the number of routes or param complexity grows to the point where manual matching becomes unwieldy.

---

## ADR-009: Hosting — Vercel

**Decision:** Migrate frontend hosting from GitHub Pages to Vercel.

**Reasoning:**
- Per-branch preview deployments out of the box — every PR gets a unique URL with no extra config, which is the primary motivation
- Better DX than GitHub Pages (instant deploys, deployment status on PRs, rollbacks)
- First-class Supabase integration: env vars per deployment environment (production / preview), and optional Supabase database branching pairs naturally with Vercel preview branches
- No lock-in — the app is static, migrating away is a `git push`

**Ruled out:**
- AWS Amplify — familiar from other projects but pulls toward the AWS ecosystem, which we want to avoid
- Netlify — equally capable; Vercel chosen for slightly more polished DX and wider adoption for this type of project
- Cloudflare Pages — best CDN performance and most generous free tier, but less refined UI/DX; worth revisiting if bandwidth becomes a cost concern

**Revisit when:** Vercel changes its free tier in a meaningful way, or the backend workload makes a different deployment model (e.g. containers) more natural.

---

## ADR-008: No tests for MVP

**Decision:** No test suite in the MVP.

**Reasoning:** The app is small, visual, and has no backend logic to unit test. The cost of setting up a test framework outweighs the benefit at this stage.

**Revisit when:** the app is stable enough that regressions become a real concern. Playwright E2E is the preferred path — no bundler required, tests the real browser experience.

---

## ADR-010: Frontend module structure — Ember-shaped vanilla modules

**Decision:** Split the single `app.js` into native ES modules (`<script type="module">`, still no bundler) organised by responsibility, using Ember's vocabulary deliberately. Stay vanilla (ADR-001 holds); this is a structure decision, not a framework decision.

**Reasoning:**
- `app.js` keeps all state in one global `state` object that any function can mutate, so it is unclear who owns what. That gets worse with the backend, auth and routing (ADR-006, ADR-007).
- Learning goal: the browser fundamentals (DOM, events, fetch, History API, lifecycle) are what a framework hides. Building the router, store and components by hand teaches them.
- Review goal: choosing where each responsibility lives in Flash is the same judgement needed to review Ember code at work ("should this file have been touched?"). Using Ember's names makes the concepts carry over.

**Structure:**
```
frontend/
  index.html            ← <script type="module" src="app.js">
  app.js                ← boot only: register routes, start router
  router.js             ← navigate(name, params); owns showScreen()
  routes/               ← one per screen: model(params) → setup(model) → teardown()
    sheet.js            ← URL input screen
    decks.js            ← deck picker + group filter
    ready.js            ← size slider, shuffle/reverse toggles
    study.js            ← card loop, keyboard shortcuts
    summary.js
  components/
    flashcard.js        ← flip animation, front/back/notes, hint text
    deck-button.js
  services/
    library.js          ← the loaded sheet: decks, cards, cardsForDeck(id), last URL
  models/
    session.js          ← pure logic: create, answer, isComplete, repeat. No DOM.
  data/
    gviz.js             ← fetch + parseGviz + normalizeTable (Google's wire format)
    sheets.js           ← fetchIndex/fetchCards → plain deck/card objects
  lib/
    analytics.js        ← track()
    shuffle.js
```

| Flash | Ember |
|---|---|
| `routes/*.js` | route + controller + template (the template stays in `index.html` for now) |
| `components/` | components |
| `services/library.js` | service / Ember Data store |
| `models/session.js` | model logic |
| `data/` | adapter + serializer |

**State ownership:** every field of today's `state` object gets one owner.

| Today's `state` field | New owner | Ember equivalent |
|---|---|---|
| `sheetId`, `loadedDecks`, `allCards` | `services/library` (lives across all screens) | service / store |
| `currentDeckTitle`, `currentDeckDesc`, `fullDeck` | removed: `ready` receives `{ deckId }` and looks the deck up in `model()` | route `model(params)` |
| `selectedSize`, `shuffled`, `reversed` | `routes/ready`, module-level so they persist between sessions | controller / query params |
| `deck`, `index`, `known` | a `session` object created by `routes/study` | model instance |
| `flipped`, `hasFlipped` | `components/flashcard` | component `@tracked` state |

Navigating by id (`navigate('ready', { deckId })`) means ADR-007's path-based URLs (`/deck/:id`) can replace screen names later without changing any route file.

**Dependency rules:**
```
routes ──► components, services, models, lib
services ──► data, lib
models ──► (nothing: pure functions)
data ──► (nothing but fetch)
```
- Only `routes/` and `components/` touch the DOM.
- Routes never import other routes; they call `router.navigate()`.
- Listeners that belong to one screen (e.g. study keyboard shortcuts) are added in `setup` and removed in `teardown`, not registered globally.

An import that points the wrong way is a review comment.

**Migration order** (the app works after every step; the refactor changes no behaviour):
1. Switch to `type="module"`; move the pure pieces into `lib/` and `data/`.
2. Extract `services/library.js`.
3. Extract `models/session.js`. It's pure, so it's the natural first unit test (see ADR-008).
4. Add `router.js`; move the screens into `routes/` one at a time.
5. Extract `components/flashcard.js`.

**Change recipes** (which files should move together; a PR that doesn't match its recipe deserves a closer look):

| Change | Files |
|---|---|
| New card field (e.g. `audio`) | `data/sheets.js`, `components/flashcard.js`, `index.html` |
| New screen | `routes/x.js`, its registration in `app.js`, its markup in `index.html` |
| Swap Google Sheets for Supabase | `data/` and `services/library.js` only; no route changes |

**Known issues to fix separately (separate commits, not part of the refactor):**
- PostHog only starts when `location.hostname === "thijsjung.github.io"` (`index.html`), so analytics will stop after the Vercel move (ADR-009).
- `repeatSession` duplicates `startSession` and has drifted from it: its `session_started` event leaves out `reversed`. `models/session.js` removes the duplication.
- Deck titles and group names from the sheet go through `innerHTML`. Harmless while the sheet owner is trusted; an XSS hole once teachers own decks (see [feature-per-teacher-decks.md](feature-per-teacher-decks.md)).

**Ruled out:**
- Adopting a framework now: it would hide the browser fundamentals this step is meant to teach. If Flash outgrows vanilla, prefer Ember, because the learning goal is reading Ember code.
- Introducing a bundler: native ES modules are enough at this size and keep ADR-001's no-build-step property.

**Revisit when:** keeping the DOM in sync with state by hand becomes the main source of bugs or effort. That is the point to reconsider ADR-001.

---

## ADR-011: Spaced repetition — Leitner boxes in localStorage

**Decision:** Schedule reviews with five Leitner boxes (1, 3, 7, 14 and 30 days) and keep the progress in the browser's `localStorage`. No backend yet; ADR-006 still holds for when there is one.

**Reasoning:**
- Leitner works with the two existing buttons. SM-2 needs three or four ratings to be useful.
- `localStorage` was already in use for the sheet URL, and one small entry per card stays far below its size limit. IndexedDB would add an async API for no benefit.

**Rules:**

| Answer | Card is new | Card is due | Card is not due yet |
|---|---|---|---|
| Know it | box 2 | up one box, max 5 | unchanged |
| Still learning | box 1 | box 1 | box 1 |

- Due dates are whole local days, not timestamps.
- A session takes due cards first, then new cards, then cards that are not due yet.
- Both study directions share one entry per card.
- The deck picker offers all due cards from the visible decks as one temporary deck. It leaves out new cards, which would swamp the reviews.

**Structure:** `models/schedule.js` holds the rules (pure), `services/progress.js` is the only file that reads or writes stored progress. `app.js` connects them. These are the first modules in the ADR-010 structure; the migration of the existing code is still to do.

**Accepted limits:**
- Cards have no ID, so a card is identified by its deck and front text. Editing the front resets that card, and duplicate fronts within a deck share progress.
- Progress lives in one browser. Clearing site data removes it, and Safari may do so after 7 days of browser use without a visit to Flash (apps added to the home screen are exempt).
- Progress is tied to the domain, so the Vercel move (ADR-009) loses it unless export/import exists first.

**Ruled out:**
- SM-2: its ease factor needs finer ratings than two buttons give. ADR-006's `interval` and `ease_factor` columns should be reconsidered if Leitner stays.
- An ID column in the sheet: safer against edits, but every card would need a unique ID maintained by hand.

**Revisit when:** the Vercel move is planned, or someone wants to study on a second device.
