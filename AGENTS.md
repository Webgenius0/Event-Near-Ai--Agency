# Frontend Agent Rules (Friday & Jarvis)

> Owned by `friday` (implementation) and `jarvis` (design standards). Read `README.md` here for the layout.

## 0. Live environment (read first — 2026-12-09)

- **All testing happens on live; nothing is tested locally.** Live site: https://evernear-agency.vercel.app (Vercel project `evernear-agency`, deploy with `vercel --prod`).
- Vercel Production env vars are required, otherwise the build silently falls back to mock data: `NEXT_PUBLIC_DATA_SOURCE=api`, `NEXT_PUBLIC_API_BASE_URL=/api/v1`, `API_PROXY_TARGET=<live backend URL>`, `NEXT_PUBLIC_APP_ENV=production`.
- Live backend, database state, deploy steps and owner decisions: **[Backend docs/DATABASE.md](https://github.com/Webgenius0/Ever-Near-Ai-Backend/blob/main/docs/DATABASE.md)** (also `planning/database.md` in the monorepo).
- Never commit `.env*` files or credentials.


## 1. Stack & Architecture
- Next.js 15 App Router, TypeScript strict, Tailwind 3 themed only from `src/theme/tokens.generated.ts` (no default palette).
- Server state: TanStack Query via `src/lib/api/hooks.ts` + repositories. Client state: Zustand (`src/stores/session.store.ts`, `ui.store.ts`) for session/UI only. **No Redux.**
- HTTP: only `src/lib/api/client.ts`. Session: only `src/lib/api/session.ts` — web code never reads a token.
- Forms: React Hook Form + Zod; 422 `errors` go to the fields.
- Types: `src/types/openapi.generated.ts` (`npm run gen:api`), enums from `api.generated.ts`. Never retype contract shapes or enum values.
- Mocks: MSW in `src/mocks/`. UI/state code never imports a mock (enforced by ESLint).

## 2. Mandates
- No dead buttons: hide unbuilt features (flags, `allowed_actions`); nav lists only built screens.
- 6 UI states on every screen/table; lists use `DataTable`.
- All copy from `src/i18n/{en,zh-Hans}.json` (keys identical — tested). Times in ET (`lib/format.ts`), money from cents.
- Agency screens show the isolation notice (shell does it).

## 3. Verification
`npm run type-check && npm run lint && npm test` (also run by `bash scripts/verify-task.sh`).
