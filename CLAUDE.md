# CLAUDE.md

Frontend of the Web Chat app (1-1 and group chat, ~100 users at launch). The backend (Spring Boot + MongoDB) lives in a separate repo; this repo is the React SPA only. The repo root is the frontend: there is no `frontend/` or `backend/` folder here.

## Commands

```bash
npm run dev        # Vite on :5173, proxies /api and /ws to localhost:8080
npm run lint       # ESLint
npm run typecheck  # tsc -b
npm run build      # tsc -b && vite build
```

There is no test runner yet. Vitest + Testing Library (and Playwright for the two-browser chat flow) are planned in `docs/plan/06-kien-truc-frontend.md`; add them in their own PR before relying on them.

Env vars (`src/vite-env.d.ts`): `VITE_API_BASE_URL` (default `/api/v1`), `VITE_WS_URL`, `VITE_USE_MOCKS=true` to run against MSW, `VITE_GOOGLE_CLIENT_ID`. Never read, write or commit `.env*` files.

## Source of truth

- `docs/plan/05-api-contract.md`: REST (`/api/v1`), error codes, STOMP contract (`/ws`, `/app/*`, `/user/queue/events`, `/user/queue/acks`). Do not invent endpoints; if the backend differs, report it.
- `docs/plan/06-kien-truc-frontend.md`: stack, folder layout, state ownership, realtime layer, HTTP layer, theming, i18n.
- `docs/plan/01..03`: business rules, user stories (IDs like M3-02), MVP scope. Should-stories and items moved after launch are out of scope.
- `docs/design/`: approved UI specs and wireframes (`*.dc.html`, `*-spec.md`).

## Stack

Vite 8, React 19, TypeScript strict, React Router v7 (SPA), shadcn/ui on Radix + Tailwind CSS v4, lucide-react, TanStack Query v5, Zustand, react-hook-form + zod, react-i18next (vi/en), MSW, Be Vietnam Pro. Planned: `@stomp/stompjs`, openapi-typescript, react-virtuoso, Motion.

## Layout and rules

```
src/app/            router, providers, main
src/components/ui/  shadcn components (generated; extend, don't fork)
src/components/common/  GlassPanel, ThemeToggle, LanguageSwitcher...
src/features/<name>/    api.ts, components/, pages/, schema.ts, index.ts (public API)
src/lib/            http.ts (token + single-flight refresh + ApiError), i18n, theme, errors
src/stores/         Zustand (session in memory only; ui, outbox, drafts later)
src/types/api.ts    hand-written from the contract until api.gen.ts is generated
src/locales/{vi,en}/*.json
src/mocks/          MSW handlers matching the contract
```

- Import a feature only through its `index.ts`; never deep-import another feature.
- Server data lives in TanStack Query; Zustand only for client state. Realtime events patch the query cache, they don't refetch.
- Every user-facing string is an i18n key in both `vi` and `en`. Errors render as `t('errors.<CODE>')`.
- Use `@/` imports, existing components and helpers before adding new ones. Liquid glass only on frames (`GlassPanel`), not on message bubbles.
- Sizes in rem, never px (Tailwind scale or `[x rem]`; 1rem = 16px). Round odd px to the nearest 0.25rem, ties down: 19px → 1.25rem, 22px → 1.25rem, 25px → 1.5rem, 68px → 4.25rem. Exceptions: 1px borders/hairlines and media queries.
- Handle loading, empty and error states. Keep accessibility (labels, focus, reduced motion).

## Git workflow

- Work on a branch (`feat/<slug>`, `fix/<slug>`, or the branch you were given) created from `master`.
- Never commit, push or merge to `master`. Open a PR for Kam to review; Kam merges.
- Small commits, conventional messages in English (`feat(auth): ...`).
- Before a PR: `npm run lint`, `npm run typecheck`, `npm run build` must pass.

## Agents (`.claude/agents/`)

`product` (requirements) → `architect` (frontend design) → `frontend` (implementation + PR) → `qa` (review the PR). Each stops and reports to the Lead; nothing is built before Kam approves.
