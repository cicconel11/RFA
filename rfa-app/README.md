# Refund Finder Accelerator (MVP)

Next.js 14 App Router + TypeScript app that turns a supported class action into targeted leads. The backend uses Supabase (Postgres + pgvector) for storage/RAG, Apollo for org/people search, and OpenAI for persona generation plus lead justifications.

## Setup

1) Install dependencies
```bash
npm install
```

2) Environment variables (`.env.local`)
```
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
APOLLO_API_KEY=
```

3) Database
- Apply the schema and seeds: `supabase/migrations/0001_init.sql`
- Seeded cases: Visa/Mastercard interchange, Google Play Store antitrust, Bank overdraft fees.
- Optional: backfill embeddings for `class_action_docs.embedding` using `text-embedding-3-small` so pgvector search returns ranked chunks. The API falls back to chunk order if embeddings are null.
- Persona caching: `supabase/migrations/0002_class_action_personas.sql` stores one persona per class action and avoids repeated OpenAI calls.

## Run locally
```bash
npm run dev
```
Open `http://localhost:3000` and submit one of the supported case names.

Backfill embeddings:
```bash
npm run backfill:embeddings
```

Export leads to CSV:
```bash
# From the browser: use the Export CSV button after generating leads
# Or via API:
curl -L "http://localhost:3000/api/leads/export?classActionId=<UUID>" -o leads.csv
```

## API flow
- **POST** `/api/leads/generate` with `{ "caseName": "<name>" }`
- Resolves the class action from Supabase, runs RAG on stored doc chunks, prompts OpenAI for a summary + persona JSON (cached), maps persona → Apollo filters, queries Apollo org + people endpoints, generates a 2–3 sentence justification per contact, writes leads to Supabase, and returns the lead list plus persona metadata for the UI.
- **GET** `/api/leads/export?classActionId=<uuid>` returns a CSV of leads for that class action.

## Notes
- Supabase client uses the service role key (server only) for inserts.
- Apollo and OpenAI calls require valid API keys and network access when running the route handler.
- UI is a single page (`src/app/page.tsx`) that shows supported cases, a form, loading/error states, and a lead table.
