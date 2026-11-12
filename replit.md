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

- Draft text and structured fields are stored separately so the original story remains editable and unchanged unless the writer edits it.
- Drafts use the existing PostgreSQL database; no draft-list endpoint is exposed.
- The initial السدو and صناعة الخوص catalog is bundled in one source module; there is no craft catalog table in PostgreSQL. Keep its card and detail content in sync through that shared source.
- The three supplied craft photographs are static app assets. App Storage and participant image uploads remain disabled.
- Speech recognition and AI are intentionally not enabled yet.

## Product

The app supports browsing the السدو and صناعة الخوص entries with their supplied descriptions, references, and photographs, plus writing, editing, and resuming a server-saved draft. Audio, AI, moderation, approval, publishing, and the regional map are not implemented yet.

## User preferences

- Do not enable a paid service before explaining why it is needed and its cost.
- The user deferred App Storage after reviewing usage-based rates; get approval before provisioning it.

## Gotchas

- API route paths include `/api`; draft field and original-text size limits are defined in OpenAPI.
- Draft URLs use UUIDs as access keys. Anyone who obtains a draft URL can retrieve that draft; do not describe drafts as private or authenticated.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
