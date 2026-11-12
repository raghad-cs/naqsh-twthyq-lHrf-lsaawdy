# نَقش

منصة عربية RTL لحفظ الحرف السعودية وقصص أصحابها، مع توثيق كتابي وحفظ المسودات لمراجعتها لاحقًا.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string
- `pnpm --filter @workspace/naqsh run typecheck` — check the Naqsh frontend

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/naqsh/` — Arabic RTL web app
- `artifacts/api-server/src/routes/naqsh-drafts.ts` — draft API
- `lib/api-spec/openapi.yaml` — API contract source of truth
- `lib/db/src/schema/naqsh-drafts.ts` — PostgreSQL draft schema

## Architecture decisions

- Draft text and structured fields are stored separately; the participant can review and edit both before submission.
- Drafts, review status, regions, crafts, and region associations use the existing PostgreSQL database. Draft reads and mutations are restricted to the owning signed-in account.
- Catalog seed data is idempotent: it creates the initial الحرف and regions without overwriting later edits. Public stories appear only after moderator approval and publication consent.
- The three supplied craft photographs are static app assets. App Storage and participant image uploads remain disabled pending explicit approval.
- Browser audio capture and local playback are available. Server transcription and the AI helper are implemented behind disabled service flags; no audio or story text is sent to an AI provider unless the services are explicitly configured and enabled.

## Product

The app supports the Arabic RTL home page, craft search and regional map, the السدو and صناعة الخوص reference entries, authenticated draft writing and editing, separate publication and attribution choices, and a server-protected review and approval flow. New participant image uploads remain unavailable because App Storage was deferred. AI assistance and transcription remain disabled until explicitly approved.

## User preferences

- Do not enable a paid service before explaining why it is needed and its cost.
- The user deferred App Storage after reviewing usage-based rates; get approval before provisioning it.

## Gotchas

- API route paths include `/api`; draft field and original-text size limits are defined in OpenAPI.
- Draft URLs use UUIDs, but every draft API read and mutation checks the signed-in owner on the server. Admin review APIs check the application role server-side.
- The first admin role is bootstrapped only for the verified primary email configured in `NAQSH_ADMIN_EMAIL`; never add a shared password or a development-only auth bypass.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
