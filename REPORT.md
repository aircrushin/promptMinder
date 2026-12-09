# Codebase Reduction Report (`experiment/delete-half-keep-features`)

## Executive Summary

On branch `experiment/delete-half-keep-features`, the `promptMinder` codebase was reduced by **~50%** across source code and repository text files by removing dead, unused, and duplicate code and consolidating repeated UI and logic into shared modules—while keeping **all 127 Next.js routes and API endpoints** and every product feature intact.

| Metric (vs `main`, excluding `REPORT.md`) | `main` | Branch | Delta | Change |
|---|---:|---:|---:|---:|
| **Non-test source code lines** (`.js/.jsx/.ts/.tsx/.mjs/.cjs/.css`) | 53,308 | 26,442 | -26,866 | **-50.40%** |
| **Non-test non-lock text lines** | 74,146 | 33,431 | -40,715 | **-54.91%** |
| **All non-lock text lines** (including tests) | 83,950 | 42,225 | -41,725 | **-49.70%** |
| **Tracked files** | 528 | 430 | -98 | **-18.56%** |

> Lockfiles (`pnpm-lock.yaml`, `package-lock.json`) and binary image/font assets are excluded from line counts.

---

## Breakdown by Category

| Category | Files (`main` -> Branch) | Lines (`main` -> Branch) | Line Change |
|---|---:|---:|---:|
| Next.js App & API routes (`app/`) | 127 -> 127 (0) | 21,706 -> 12,102 | -44.2% |
| React Components (`components/`) | 83 -> 76 (-7) | 14,031 -> 8,232 | -41.3% |
| Shared Logic (`lib/`, `hooks/`, `contexts/`) | 59 -> 57 (-2) | 6,929 -> 4,620 | -33.3% |
| Workspace Packages (`packages/`) | 9 -> 9 (0) | 1,400 -> 902 | -35.6% |
| Database Schema & SQL (`drizzle/`, `sql/`) | 36 -> 20 (-16) | 5,144 -> 1,553 | -69.8% |
| i18n Messages (`messages/`) | 2 -> 2 (0) | 3,539 -> 2,965 | -16.2% |
| Documentation & Markdown (`docs/`, `*.md`) | 63 -> 16 (-47) | 10,917 -> 1,769 | -83.8% |
| Agent Skills & Scripts (`.agents/`, `scripts/`) | 22 -> 4 (-18) | 9,118 -> 427 | -95.3% |
| Config & Other | 28 -> 23 (-5) | 1,362 -> 861 | -36.8% |
| Tests (`__tests__/`, `jest.*`) | 78 -> 75 (-3) | 9,804 -> 8,794 | -10.3% |

---

## What Was Removed (104 Files Deleted)

### 1. Dead / Unused Application Components, Hooks, and Libraries
- **Unused UI primitives & wrappers**: `components/ui/avatar.jsx`, `components/ui/breadcrumb.jsx`, `components/ui/github-stars.jsx`, `components/ui/modal.jsx` (duplicate of `dialog.jsx`), `components/ui/sidebar.jsx` (replaced in `app/admin/layout.js` with a lightweight collapsible layout + `Sheet`), `components/ui/skeleton-components.jsx`, `components/ui/Spinner.jsx` (replaced with `lucide-react` `Loader2`), `components/texts/ShinyText.jsx`, `components/common/ConfirmDialog.jsx`.
- **Unused feature components & legacy modules**: `components/landing/pricing-section.jsx`, `components/prompt/PromptList.js`, `components/prompt/OptimizePromptDialog.jsx` (consolidated into `PromptOptimizeModal.jsx`), `hooks/use-mobile.jsx`, `hooks/use-prompts.js`, `lib/prompts.js`.
- **Unused schema & one-off data scripts**: `drizzle/schema/agent.js` (unreferenced), `drizzle/migrations/meta/0000_snapshot.json` and `0001_snapshot.json` (kept all 9 SQL migration files `0000_init.sql`–`0008_neon_compute_indexes.sql`), legacy standalone `sql/*.sql` dumps (13 files superseded by Drizzle schema & migrations), `migrate_data/import_all.py`, `scripts/generate-icons.js`.
- **Unused dead exports & i18n keys**: Removed dead `validateVariableValue` in `lib/promptVariables.js` and unreferenced translation keys across `messages/en.json` and `messages/zh.json`.

### 2. Duplicate / Non-Product Tooling, Bundled Agent Packs, and Stale Specs
- Removed vendored `.agents/skills/impeccable/` design-tooling skill pack (52 files, including bundled `modern-screenshot.umd.js`), `.impeccable/design.json`, and `skills-lock.json`.
- Removed duplicate copies of the CLI skill docs in `.agents/skills/promptminder-cli/` and `promptminder-cli-skill/` while keeping the canonical packaged skills under `packages/promptminder-cli/skills/`.
- Removed historical implementation plans/specs in `docs/superpowers/` (5 files), stale static `public/prompts-cn.md` / `public/prompts-en.md`, and redundant `.eslintrc.json`.
- Removed 3 tests that exclusively tested deleted modules or memoization internals (`__tests__/hooks/use-prompts.test.js`, `__tests__/components/memoization.test.js`, `__tests__/components/useMemo-useCallback.test.js`).

---

## What Was Consolidated (6 New Shared Modules)

To remove copy-pasted code across pages and components without altering behavior, duplicated implementations were extracted into focused shared modules:

1. **`components/gallery/PromptGallery.jsx`** — Shared interactive prompt gallery/showcase UI reused across showcase pages (e.g., GPT-Image-2 / Suno galleries).
2. **`components/landing/shared.jsx`** — Shared animation variants and background grid primitives reused across landing sections.
3. **`components/legal/LegalDocumentPage.jsx`** — Unified renderer for `app/privacy/page.js` and `app/terms/page.js`.
4. **`components/prompt/PromptOptimizeModal.jsx`** — Unified `usePromptOptimizer` hook, `OptimizePreviewModal`, and `normalizeTagOptions` shared across prompt creation, editing, and list pages.
5. **`components/settings/SettingsDocsUI.jsx`** — Shared `CopyButton`, common copy helpers, and docs UI primitives shared across MCP and CLI token settings/docs pages.
6. **`hooks/use-model-catalog.js`** — Unified provider/endpoint/model catalog selection hook shared between Playground (`components/playground/`) and Chat testing (`components/chat/ChatTest.js`).

Additionally, verbose pages, API routes, components, and libraries across `app/`, `components/`, `lib/`, and `packages/promptminder-cli/` were streamlined by eliminating redundant branches, inline duplicates, and boilerplate while preserving request/response shapes, authorization checks (`requireUserId()`, team scoping, `handleApiError()`), and UI flows.

---

## Why All Product Features Remain Intact

Every user-facing route and API endpoint in `app/` (`127/127` files) is preserved:

- **Prompt Management & Versioning**: `/prompts`, `/prompts/new`, `/prompts/[id]`, `/prompts/[id]/edit`, `/prompts/[id]/diff`, `/prompts/reviews/[id]`, `/share/[id]`, `/tags`, `/tags/new`, plus full `/api/prompts/*`, `/api/tags/*`, `/api/favorites/*`, `/api/generate`, and variable extraction/replacement/chat testing (`ChatTest`).
- **Playground & Model Catalog**: `/playground`, `/api/chat`, `/api/playground/*`, `/api/models`, `/api/provider-keys`, retaining `components/playground/providerOptions.json`, `lib/models-dev.js`, and multi-provider custom endpoints/models.
- **Prompt Evaluations**: `/evaluations`, `/api/evaluations/*`, and `components/evaluation/EvaluationWorkspace.jsx`.
- **Teams, Membership & Approval Workflows**: `/teams`, `/api/teams/*` (including `/api/teams/personal`), `/api/change-requests/*`, team-scoped queries, RBAC, and workflow events.
- **Skills & CLI Ecosystem**: `/skills`, `/api/skills/*`, `/settings/cli-tokens`, `/settings/cli-tokens/docs`, `/api/cli-tokens/*`, and the full `packages/promptminder-cli` package (`auth`, `team`, `prompt`, `tag`, `skill`, `skills`).
- **MCP Integration**: `/settings/mcp`, `/api/mcp/*`, `/api/.well-known/*`, CLI token + Clerk OAuth verification (`lib/mcp/auth.js`), and MCP tool handlers.
- **Public Catalog, Showcases, Reader & Uploads**: `/public`, `/public/[id]`, `/gpt-image2`, `/suno`, `/reader`, `/api/public-prompts/*`, `/api/reader`, `/api/upload` (`lib/supabase-storage.js`), `/api/contributions`, `/api/feedback`.
- **Admin Panel**: `/admin`, `/admin/public-prompts`, `/admin/contributions`, `/admin/feedback` with desktop collapsible sidebar and mobile drawer (`Sheet`) preserved in `app/admin/layout.js`.
- **Landing, Auth, i18n & Dark Mode**: Landing sections (including `particle-button.jsx`), Clerk authentication, English/Chinese localization (`messages/en.json`, `messages/zh.json`), `next-themes` dark mode, and Privacy/Terms pages.

---

## Verification

- **`pnpm test`**: **72 / 72 test suites passed, 447 / 447 tests passed** (added offline fallback `DATABASE_URL` in `jest.setup.js` so the suite runs without external DB credentials).
- **`pnpm lint`**: Passed with **0 errors and 0 warnings**.
- **`git diff --check`**: Clean (**0 whitespace/conflict issues**).
- **Next.js Production Compile (`DATABASE_URL=postgresql://test:test@localhost:5432/test npx next build`)**: Turbopack compilation and TypeScript check **succeeded cleanly** (`✓ Compiled successfully in 5.7s`).
- **CLI Smoke Check (`node packages/promptminder-cli/bin/promptminder.js --help`)**: Verified all CLI command groups print and parse cleanly.
- **Unverified Boundaries**: Because no Clerk `publishableKey` or live PostgreSQL database is configured in this offline environment, Next.js static page prerendering stops at Clerk-gated pages (`/feedback`, `/admin`, `/settings/mcp`) and `/sitemap.xml` DB query; live database migrations, external LLM provider API calls, and interactive browser E2E checks were not executed.
