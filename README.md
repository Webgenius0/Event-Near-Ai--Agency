# EverNear web — Agency Dashboard (`development/frontend/`)

Next.js 15 app (App Router, TypeScript strict, Tailwind 3) with route groups `(auth)` and `(agency)`. Phase 1 runs entirely on the MSW mock layer; there is no backend. The **Super Admin Dashboard is a separate app and deployment**: [`development/admin-frontend/`](../admin-frontend/README.md) (ADR-015, supersedes ADR-005).

```bash
npm ci
cp .env.example .env.local      # NEXT_PUBLIC_DATA_SOURCE=mock (default)
npm run dev                     # http://localhost:3000 → /login
npm run type-check && npm run lint && npm test
npm run gen:api                 # regenerate src/types/openapi.generated.ts from ../contracts/openapi.yaml
npm run test:e2e                # Playwright smoke (starts `next dev` on :3100; first time: npx playwright install chromium)
```

Password reset demo: after "Send reset link" the demo build shows **Open the demo reset link** (token `demo-reset-token`, mock only).

Demo logins (password `EverNear-demo-2026`): `olivia.hartman@hudsoncare.example` (Hudson, 1,225 bookings), `kenneth.yip@lotusbridge.example` (简中 UI), `denise.carter@harlemhearth.example` (empty agency). (`avery.collins@evernear.example` is the Super Admin API account in the mocks; signing in here shows G-05 — use the Super Admin app.) See docs/domain-lexicon.md §6.

## Layout
| Path | What |
|---|---|
| `src/middleware.ts` | Role guard: no session → `/login?next=`; wrong role → `/access-restricted` (G-05). Reads only the non-secret `en_role` hint; the API still answers 403. |
| `src/lib/api/client.ts` | The only HTTP client (`{data, meta}` envelope, `ApiError` with contract `ErrorCode`, 401 → wipe + login, `Idempotency-Key`). |
| `src/lib/api/session.ts` | Login / 2-step / logout. Web code never reads a token (cookie session). Logout clears the query cache, session store and role hint. |
| `src/lib/api/repositories/*`, `hooks.ts`, `query-keys.ts` | Repositories → TanStack Query hooks. Query keys start with `userId` + `agencyId`. |
| `src/mocks/` | MSW: `engine.ts` (contract-driven role gate from `types/operations.generated.ts`, latency 300–1500 ms, error rate, Idempotency replay), `handlers/*` (ISO-A isolation → 404), `allowed-actions.ts`, `db.ts` (fixtures, time shift). UI code never imports a mock (ESLint rule). |
| `src/components/ui/*` | Primitives (Button, Input/Select, Field, Card, Skeleton, StatusChip, EmptyState/ErrorState, Dialog, DemoBadge, IsolationNotice) — EverNear tokens only. |
| `src/components/data-table/*` | The one DataTable: server pagination, filters, ET date range, sort, CSV export, loading / empty / no-match / error. |
| `src/i18n/{en,zh-Hans}.json` | next-intl messages (no locale in the URL; language from the user profile). `en-XA` pseudo-locale in non-production (`NEXT_LOCALE=en-XA` cookie). |
| `src/config/{env,features,routes}.ts` | `NEXT_PUBLIC_*` env, feature flags (`/app-config` + client flags), route map. |
| `src/features/agency/*` | TASK-017: overview + Stripe banner (G-06/G-07), companions, invitations, profile, documents review, availability, history (G-08–G-20), families (G-21–G-26). Hooks in `features/agency/hooks.ts`. |
| `src/mocks/handlers/{agency,admin}.ts` | ISO-A agency surface (other agencies → 404, cross-agency time only `unavailable`); the `/admin/*` API surface stays mocked for the contract and isolation tests (no admin UI in this app). |
| `e2e/`, `playwright.config.ts` | Playwright: a11y, chaos, agency flows. |

Adding a mocked endpoint: `handle('<operationId>', resolver)` in `src/mocks/handlers/` — path, method and roles come from `openapi.yaml`; apply the operation's `x-isolation` rule in the resolver. Unhandled operations still get the role gate and return "not available yet".
