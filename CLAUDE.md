# CLAUDE.md

Guidance for AI assistants working in this repository.

## Commit conventions

- Use **Conventional Commit** messages (`feat:`, `fix:`, `chore:`, `docs:`, `test:`…).
- Keep commits small and reviewable — one concern each.
- Write everything in **English**.
- **Do NOT add any Claude/AI attribution to commits.** Specifically:
  - No `Claude-Session:` trailer or any Claude Code session URL.
  - No `Co-Authored-By: Claude` or similar co-authorship / "in collaboration with
    Claude" lines.
  - Commits should read as authored solely by the repository owner.
- **Run the linters before every commit / PR — without being asked.** CI runs
  `uv run ruff format --check .` and `uv run ruff check .` and fails on any drift, so before
  committing (and before opening a PR) run `uv run ruff format . && uv run ruff check .` and
  fix what they report. For frontend changes also run the JS checks (`npm run lint`,
  `npm test`, `npm run build`) as noted under *Web UI*.

## Code style

- **Keep comments minimal.** Comment only what the code cannot say itself — the *why*
  behind a non-obvious choice, not the *what*. Do not restate what the line plainly does.
- No header/banner comments describing a file's purpose (a module docstring is enough),
  and no step-numbering narration (`# 1)`, `# 2)`). Match the surrounding file's density.
- **Tests are an exception**: verbose, explanatory comments (expected values, intent of
  each case) are welcome there. This rule targets production code.
- **Public API docs are an exception**: every FastAPI route handler should have a concise
  docstring — FastAPI surfaces it as the endpoint's description in the OpenAPI/Swagger docs.
  Keep it short: what it does plus the access rule (shared / owner / admin). Likewise use
  `Field(description=...)` / `summary=` where it improves the generated docs. Do **not**
  strip these to be terse.

## Secrets

- **NEVER read the `.env` file, under any circumstances.** Do not open it, `cat` it,
  grep it, or print its contents — it holds real production secrets. Use `.env.example`
  when you need to know which variables exist.
- Never write secret values into the repository, commits, logs, or chat output.

## Project conventions

- All code, comments, and identifiers in **English**.
- Respect the layering rule: `routes → services → repositories → db`, with `domain/`
  as pure functions. `domain/` never imports ORM/FastAPI/session; routes contain no
  SQL; repositories are the only DB-access layer.
- Typed SQLAlchemy 2.x (`Mapped[...]`), Pydantic v2, FastAPI dependency injection.
- Every API route is served under `/api/v1` (`settings.API_V1_STR`). **`/health` stays at
  the root** — container healthchecks probe it.
- **Services stay framework-agnostic**: they raise domain errors from `bloom/services/errors.py`
  (`NotFoundError`→404, `ForbiddenError`→403, `ConflictError`→409, `UnprocessableError`→422),
  mapped to HTTP in `bloom/main.py`. Don't raise `HTTPException` from a service for these.
- **A schema change needs an Alembic migration** (`alembic/versions/`), and validate it up **and**
  down. The test DB is built from the ORM models (`create_all`), so a missing migration won't fail
  tests — but it breaks a real deploy, which runs `alembic upgrade head` on startup.
- See `docs/ARCHITECTURE.md` for the architecture, data model, and design decisions
  (source of truth). `README.md` covers how to run and use the project.
- **Keep `docs/ARCHITECTURE.md` in sync with the code — without being asked.** Whenever a change
  touches something it documents — the data model (a new table, column, or constraint), the
  layering rule, an ownership/access rule, an `ON DELETE` policy, or anything that contradicts an
  existing numbered decision — update the relevant section (or add a new numbered decision) as part
  of the same change. Pure UI or behaviour tweaks that don't alter a documented decision need no
  update.

## Web UI (`frontend/`)

React + TypeScript SPA: Vite, Tailwind v4, shadcn/ui, TanStack Router + Query,
react-hook-form + zod. See `frontend/README.md` for the stack and how to add a page.

- **`frontend/src/client/` is generated — never edit it by hand.** It is committed, so it
  looks editable, but any change is lost on the next run. After touching a route or a schema:
  `uv run python scripts/dump_openapi.py && (cd frontend && npm run generate-client)`.
- **Ownership**: rows are readable by everyone, editable only by their creator or an admin.
  Drive the UI from `canEdit(row, user)` (`src/lib/auth.ts`) — never re-derive the rule.
- **PATCH never sends `null`**: the API rejects an explicit `null` for fields backed by NOT
  NULL columns (`bloom/schemas/common.py:reject_null`). Build payloads with `stripEmpty()`
  (`src/lib/format.ts`), which omits empty keys.
- Numeric columns arrive as **strings** (`"18.50"`) — format via `src/lib/format.ts`.
- **Wide tables become cards on phones**: give `DataTable` a `mobileCard` renderer instead of
  letting a table scroll sideways (see `routes/_app/api-keys.tsx`, decision 17). A card's grid
  needs `grid-cols-1` and a truncated flex child needs `min-w-0`, or long text pushes it off-screen.
- **Long free text in a table cell goes in `Wrap`** (`components/data/wrap.tsx`): cells are
  `nowrap`, so an unwrapped name, email or URL widens the table and hides the actions column.
- The UI is **served by the API from `bloom/static`**, built into the same image; there is no
  separate frontend container. It therefore calls the API with **relative** URLs — do not
  reintroduce an absolute base URL, or the image stops working behind a reverse proxy.
- Checks: `npm run lint`, `npm test`, `npm run build` (all run in CI, and the build gates the release
  image). Node comes from `nvm`.
- **E2E (`frontend/e2e/`, CI job `e2e`)**: a small Playwright suite for what would make the app
  unusable — every page renders on desktop and phone, the bean → lot → brew → rating flow,
  ownership, login. Run it when a change could break those (see *E2E tests* in
  `frontend/README.md`), and update its selectors when you rename what they target. Don't grow it
  into per-form coverage: rules go in the unit tests.
- **Check every UI change in a browser — without being asked.** Drive it with Playwright in
  Chromium at a desktop size (e.g. 1280×900) **and** with a phone profile
  (`devices['iPhone 14']`); look at the screenshots and fail on console errors. Measure layout
  (bounding boxes) rather than eyeballing it. Chromium only approximates Safari: say so when
  reporting.
- **Running the app for those checks without touching `.env`.** Settings read `.env` from the
  working directory, so start the API from a temporary directory with explicit variables
  (`POSTGRES_*`, `JWT_SECRET`, `BLOOM_ADMIN_EMAIL` / `BLOOM_ADMIN_PASSWORD`) and symlinks to
  `alembic.ini` and `alembic/` (the app migrates on startup and finds them in the working
  directory): `uv run --project <repo> fastapi run <repo>/bloom/main.py`. Point it at a
  throwaway database in the compose `db` (`CREATE DATABASE …`), seed it through the API, run
  `npm run dev` (Vite proxies `/api` to port 8000), and drop the database afterwards. Never run
  `scripts/reset_demo.py` against a database you want to keep: it truncates every table.

## Releasing

The version lives in five places and they must agree: `pyproject.toml`, `uv.lock`, the image
tag in `docker/docker-compose.yml`, `openapi.json`, and `frontend/package.json`. Bump
`pyproject.toml`, then run `uv lock` and `uv run python scripts/dump_openapi.py` to refresh
the derived ones — a stale `uv.lock` fails the Docker build, which runs `uv sync --frozen`.

CI regenerates `openapi.json` and the frontend client and fails if either drifts — this also
catches a half-done version bump, since `openapi.json` embeds the version.

**Release notes use one format for release candidates and final releases**, so a tester reads
the same notes an upgrader will. A candidate only adds the first line and, from `rc2` on, a
*Since the previous candidate* section; the rest is the full list since the last final release.

```markdown
Release candidate for **X.Y.Z** — the image is published only as `X.Y.Z-rcN`;
`latest` and `X.Y` are not moved.                          ← candidates only

## Since rcN-1                                              ← rc2 and later only
## ⚠️ Before you upgrade   (backup, migrations, behaviour changes, new settings)
## Features
## Fixes
## Internal                (version bump, docs, CI)
```

Each item names its PR (`(#123)`). Build the list from every PR merged since the last final
release, not from memory, and skip empty sections. Mark candidates as **pre-release**: the
image workflow then publishes only the exact tag.
