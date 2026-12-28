# Bloom — Architecture & Design

The design record for Bloom's backend: the data model, the layering rule, and the
rationale behind each decision. This is the "why" document — for how to **run** the
project, see [`README.md`](../README.md).

> Where docs and code disagree, the code and its Alembic migrations win; this file is
> kept in sync with them.

---

## Tech stack

| Layer       | Choice                                    |
|-------------|-------------------------------------------|
| Language    | **Python only** (no Go — decision closed) |
| API         | FastAPI                                   |
| ORM         | SQLAlchemy 2.x (typed, `Mapped[...]`), **sync** |
| Migrations  | Alembic                                   |
| Validation  | Pydantic v2                               |
| Database    | PostgreSQL 16 (`psycopg` 3)               |
| Auth        | JWT (OAuth2 password flow), **argon2id**; optional OIDC SSO (Authlib) |
| Packaging   | `uv` + `pyproject.toml`                   |
| Local dev   | Docker Compose                            |

> **On Go:** an earlier goal was to learn Go by re-implementing this API. That is no
> longer planned — Bloom is Python-only. The domain logic is still kept as framework-free
> pure functions, now purely for testability and clean separation, not portability.

---

## Project structure

Modelled on [Mealie](https://github.com/mealie-recipes/mealie): a single backend package
named after the project, a reserved `frontend/`, tests outside the package, and Alembic
for migrations.

```
bloom/
├── bloom/                     # backend package (the core)
│   ├── main.py                # FastAPI app factory, lifespan (admin bootstrap), /health
│   ├── core/                  # cross-cutting concerns
│   │   ├── config.py          # settings (pydantic-settings, reads env/.env)
│   │   ├── security.py        # argon2 password hashing, JWT create/verify
│   │   ├── email.py           # SMTP delivery + Jinja rendering
│   │   └── dependencies.py    # FastAPI deps: get_db, get_current_user, require_admin
│   ├── templates/email/       # Jinja templates for the transactional emails
│   ├── db/
│   │   ├── base.py            # SQLAlchemy DeclarativeBase
│   │   ├── session.py         # engine + session factory
│   │   └── models/            # ORM models (one concern per file)
│   │       ├── user.py  bean.py  bean_lot.py  recipe.py  recipe_favorite.py  brew.py  brew_method.py  grinder.py  tasting.py
│   ├── schemas/               # Pydantic v2 DTOs (request/response)
│   │   ├── user.py  bean.py  recipe.py  brew.py  tasting.py  lookups.py
│   ├── domain/                # PURE functions — no ORM, no FastAPI imports
│   │   ├── calculations.py    # brew ratio, extraction yield, diagnostics
│   │   └── constants.py       # brew categories + control-chart target ranges
│   ├── repositories/          # DB access layer (queries live here, not in routes)
│   │   ├── users.py  beans.py  recipes.py  brews.py  tastings.py  lookups.py
│   ├── services/              # business logic orchestrating repos + domain
│   │   ├── auth_service.py    users_service.py  bean_service.py
│   │   ├── email_service.py   # composes the emails; delivery lives in core/email.py
│   │   ├── recipe_service.py  brew_service.py  tasting_service.py  lookups_service.py
│   │   ├── access.py          # ownership helper (owns_or_admin)
│   │   └── errors.py          # NotFound/Forbidden/Conflict/Unprocessable/BadRequest (framework-agnostic)
│   ├── mcp/                   # MCP server: curated tools for AI assistants, a peer of routes/
│   └── routes/                # FastAPI routers (thin — validate, delegate, return)
│       ├── auth.py  users.py  beans.py  recipes.py  brews.py
│       ├── tastings.py  brew_methods.py  grinders.py
├── frontend/                  # React SPA; its API client is generated from openapi.json
├── scripts/                   # dump_openapi.py (schema for the frontend's codegen)
├── alembic/                   # migration environment (env.py, versions/)
├── tests/                     # pytest, outside the package
│   ├── conftest.py
│   ├── domain/                # fast unit tests for the pure functions
│   └── api/                   # endpoint tests against a disposable test DB
├── docker/docker-compose.yml
├── docs/ARCHITECTURE.md       # this file
└── README.md
```

### Layering rule

Requests flow **routes → services → repositories → database**, with **domain** called by
services for any calculation. Dependencies only ever point downward:

- **routes** are thin: parse input, call a service, shape the response. No SQL here. The **MCP
  tools** (`bloom/mcp/`, decision 30) sit at the same level and follow the same rule.
- **services** hold business logic and orchestrate repositories + domain functions.
- **repositories** are the only place that talks to the database.
- **domain** is pure and imports nothing from the layers above — it never sees a session,
  a request, or an ORM object. This is what keeps `extraction_yield` unit-testable in
  isolation.

---

## Users and roles

Bloom is multi-user with two roles:

| Role       | Capabilities                                                                 |
|------------|------------------------------------------------------------------------------|
| **admin**  | Everything a standard user can do, plus manage users (create, promote/demote, deactivate) and manage shared lookup data (`brew_method`, `grinder`). May edit/delete anyone's data. |
| **user**   | Add beans, create/use/favorite recipes for any bean, brew from any bean, and taste any brew — all shared and readable by everyone. May edit/delete only their own beans, recipes, brews and tastings. Read shared lookup data. |

Design points:

- The role is a column on `user` (`role TEXT CHECK (role IN ('admin','user'))`), not a
  separate permissions table — two roles don't justify RBAC machinery yet.
- **On startup** (FastAPI lifespan, see `bloom/db/init_db.py`) the app waits for the DB,
  applies pending migrations (`alembic upgrade head`, guarded by a `db_is_at_head` check so
  restarts are cheap), and bootstraps the admin. Migrating and bootstrapping run under a
  Postgres **advisory lock**, so several workers or replicas starting at once take turns
  instead of racing — no separate migration Job needed.
- The **first admin is bootstrapped from env vars** (`BLOOM_ADMIN_EMAIL` /
  `BLOOM_ADMIN_PASSWORD`), created only if it does not exist. There is **no public sign-up**:
  admins create further accounts, which default to `user`.
- Each account has a unique **`username`** handle (unique on `lower(username)`) alongside its
  email, which is unique on `lower(email)` too: `Bob@x.com` and `bob@x.com` are one account, and
  login and password recovery match regardless of case. The login form's single field accepts
  **either** an email or a handle. Handles are set by an admin, or derived from the IdP's
  `preferred_username` / email when SSO creates the account (decision 25). Beans, recipes, brews and tastings embed their creator as a nested
  `{ id, username }` object (`owner`/`author`) so the UI can name who added, pulled or scored
  a cup without reading the admin-only user list.
- **Everything is a shared log** (household/café model, 11). Any authenticated user can
  read all beans, recipes, brews and tastings, and can add beans, create or use a recipe for
  any bean, brew from any bean, and taste any brew. Each row records who created it —
  `bean.user_id` (owner), `recipe.user_id` (creator), `brew.user_id` (author), and
  `tasting.user_id` (taster) — and **only that creator (or an admin) may edit or delete it**
  (a non-creator write returns `403`). Because tastings carry their taster, several people
  can each score the same brew (realizing 6).
- **Users are soft-deleted** via an `is_active` flag — never hard-deleted — so history is
  always preserved.
- Auth is JWT via the OAuth2 password flow (access token only). Passwords are hashed with
  **argon2id**, never stored in plain text. Users recover a forgotten password by email
  (decision 21); admins can create an account without choosing a password at all. Login and
  recovery are rate-limited (decision 24). Optionally, people sign in through an OIDC provider
  instead, with roles mapped from its groups (decision 25).
- The app refuses to start unless `JWT_SECRET` is at least 32 characters: the token signing key
  has no usable default, so a forgotten setting cannot leave an instance with a publicly known key.
- Integrations use personal, scoped **API keys** that act as their owner, never as admin
  (decision 27).

---

## Data model

Eleven tables. `brew` is the central, highest-volume entity.

```
Entities:
    roaster 1 ──< bean 1 ──< bean_lot             (1:N — one bag bought each)
                     ├─────< recipe >── 1 brew_method
                     │          └────── 1 grinder    (nullable)
                     └─────< brew >──── 1 brew_method
                                ├────── 1 grinder    (nullable)
                                ├────── 1 bean_lot  (lot brewed, nullable)
                                ├────── 1 recipe    (provenance, nullable)
                                └─────< tasting    (1:N)

Ownership (who created each row):
    user 1 ──< bean       (owner)
    user 1 ──< bean_lot   (buyer)
    user 1 ──< recipe     (creator)
    user 1 ──< brew       (author)
    user 1 ──< tasting    (taster)

Personal state:
    user 1 ──< recipe_favorite >── 1 recipe
    user 1 ──< api_key
```

Every user-created row carries who created it: `bean.user_id` (owner), `bean_lot.user_id`
(buyer), `recipe.user_id` (creator), `brew.user_id` (author), and `tasting.user_id` (taster).
These are often different people — one member buys a bag, another writes the recipe or brews
from it, and several may score that brew.

| Table         | Purpose                                                             |
|---------------|---------------------------------------------------------------------|
| `user`        | Accounts with a role (`admin` / `user`) and a unique `username` handle. Owns beans, authors brews, makes tastings. |
| `bean`        | A coffee (farm/lot from a roaster): its stable identity, including the roaster's SCA score and the bag's EAN barcode (8–14 digits), both optional. Shared; `user_id` is the owner (see 1). |
| `bean_lot`    | One physical bag bought of a bean: roast/purchase date, weight, price, `is_finished`; optional best-before and bag-opened dates, and freezing data (freeze/unfreeze dates: an unfreeze date needs a freeze date and cannot precede it; storage container; notes). A lot can be frozen in portions, each one a new lot with a bag code (see 26). An unfinished lot with a freeze date and no unfreeze date is *frozen*: `GET /beans?open_lot=true` (also used to suggest beans when logging a brew) leaves it out, and `?frozen_lot=true` keeps it. Both filters look at everyone's lots, since the shelf and the freezer are shared (households, #99, would scope them). Shared; `user_id` is the buyer. |
| `roaster`     | Who roasted the bean. User-creatable, unique on `lower(name)` (see 13). |
| `brew_method` | Lookup: V60, Espresso, AeroPress… with a category (espresso, pourover, immersion, moka). Archivable with `is_active` (see 28). |
| `grinder`     | Grinders that brews and recipes reference (see 5). Archivable with `is_active` (see 28). |
| `recipe`      | Optional reusable preparation parameters for one bean. Shared; `user_id` is the creator. |
| `recipe_favorite` | Per-user bookmark of a shared recipe; composite key `(user_id, recipe_id)`. |
| `api_key`     | A user's named, scoped API key for integrations: an HMAC of the secret (unique), its first characters in clear, `scopes` (`read`/`write`), optional expiry, last use and revocation time (see 27). |
| `brew`        | A single extraction: the objective parameters, including an optional bloom/pre-infusion time that cannot exceed the total brew time (also on `recipe`, and copied from it). Central entity; `user_id` is the author, `lot_id` the optional lot brewed, and `recipe_id` optional provenance. |
| `tasting`     | A subjective evaluation of a brew (1:N — one per user, several per brew across different users); `user_id` is the taster. |

The live schema is owned by **Alembic migrations** (`alembic/versions/`); the ORM models in
`bloom/db/models/` are the source of truth for each table's shape. To eyeball the current
schema as plain SQL, dump it straight from the database — always accurate, never drifts:

```bash
docker exec bloom-db pg_dump -U bloom -d bloom --schema-only
```

---

## Design decisions

Each decision was made explicitly.

### 1 — `bean` is the coffee concept; `bean_lot` is the physical purchase
A `bean` is a coffee (a farm/lot from a roaster) — its stable identity: name, roaster,
origin, variety, process, roast level, roast type (filter/espresso/omni), single-origin vs
blend, altitude, tasting notes, an optional website, and an overall `rating` (1–5 stars, null =
unrated) of the coffee itself, independent of any brew's tasting. Each physical bag bought is a
**`bean_lot`**, carrying the per-purchase data (roast date, purchase date, weight, price,
`is_finished`). One coffee bought several times has several lots, so brews stay aggregated
under a single `bean` instead of scattering across a new row per bag.

Originally a `bean` row *was* one bag (the fields now on `bean_lot` lived on `bean`). It split
once buying the same coffee repeatedly started forcing duplicate beans. **Brews still reference
the `bean`** (`brew.bean_id`, required); they may additionally name the specific `brew.lot_id`
(optional) they came from — the only behaviour tied to a lot is the finished-bag warning, which
now fires when a brew names a finished lot. A lot is a shared, creator-owned row like a bean:
anyone reads it, only its buyer (or an admin) edits it.

Two rows for one coffee defeat this aggregation just as one row per bag did, so a repeated
name under the same roaster is flagged on write and can be folded back with a merge — see
decision 22.

### 2 — Derived vs. measured fields: a hybrid rule
- **`ratio` is computed in the domain layer, never stored.**
- **`tds_percent` and `extraction_yield_percent` are stored** — real refractometer
  measurements, not derivations. When only TDS is measured, EY is computed once at write
  time and stored, so analytics read a single column.

Rule: **per-row math → domain layer; aggregates over many rows → SQL.**

### 3 — `brew_method` as a lookup table, not an enum
New methods without a migration.

### 4 — `process` as `TEXT` + `CHECK`, not a native enum
Specialty processes evolve constantly; `TEXT` + `CHECK` gives integrity with a one-line
change to extend, avoiding the rigidity of Postgres enums.

### 5 — Only grinders are modelled as gear
The grinder is the only piece of gear a brew or recipe references (`grinder_id`), because
`grind_setting` only means something on a given grinder. A machine or kettle changed nothing the
app computes and repeated what the brew method already says, so it is named there instead (an
"Espresso — Lelit Bianca" method). This replaced an `equipment` table with a `type`
discriminator: the migration deleted the non-grinder rows (they can't be restored on downgrade)
and renamed the table in place, so ids and the `ON DELETE SET NULL` foreign keys carried over.

### 6 — `tasting` is 1:N with `brew`, one per user
The same extraction can be scored by more than one person, so keeping tasting separate keeps
objective parameters clean from subjective scores. Each tasting records its taster
(`tasting.user_id`), so several users can score the same brew (see 11). A **unique constraint
on `(brew_id, user_id)`** caps it at one tasting per user per brew: a brew is a single
extraction, so a user evaluates it once and **edits** that tasting to refine it — a second
`POST /brews/{id}/tastings` returns `409` rather than stacking a duplicate. Different users
still each get their own tasting. A tasting has **no timestamp of its own**: it happens at the
brew's moment, so `brew.brewed_at` is the only date (the downgrade of the migration that dropped
`tasting.tasted_at` backfills it from there).

### 7 — `grind_setting` as `TEXT`, not numeric
Every grinder has its own scale; a number would lose meaning across grinders.

### 8 — Tasting scores as `SMALLINT` 1–5 with `CHECK`
A 1–5 "stars" scale (null = unrated) matching how the UI presents them — enough
resolution, no false precision, valid data guaranteed at the DB level. The bean's own
`rating` (`SMALLINT`, nullable) uses the same 1–5 stars scale with null = unrated, so a
bean can be logged now and rated later.

### 9 — `descriptors` as `TEXT[]`
Flavor notes are a list. A controlled vocabulary (SCA flavor wheel join table) is a
possible future upgrade.

### 10 — Full entity set from day one
`user`, `bean`, `brew`, `tasting`, `brew_method`, `equipment` all present from the start
(`bean_lot` and `recipe` came later as their separate concepts became useful; `equipment` was
later narrowed to `grinder`, see 5).

### 11 — Shared log, creator-owned rows (household / café model)
The instance is a single shared log — a household, or a café bar with several baristas.
Every authenticated user can **read** all beans, recipes, brews and tastings; can **add** beans,
create/use recipes for any bean, brew from any bean, and taste any brew; and may **edit/delete
only what they created** (a non-creator write returns `403`). Each row records its creator:
`bean.user_id` (owner), `bean_lot.user_id` (buyer), `recipe.user_id` (creator), `brew.user_id`
(author), `tasting.user_id` (taster). Merging one bean into another is a write to both, so it
needs edit rights on both (decision 22).

This evolved in two steps:
- Originally `user_id` lived only on `bean` and a brew's owner was derived through it — which
  made "my partner brews from my bag" impossible to attribute. So beans became shared and
  `brew` gained its own author (`brew.user_id`).
- Then, so that several baristas can each score the same pour, brews were opened for reading
  by anyone and `tasting` gained its own `user_id` (the taster), realizing 6.

Alternative considered: a full `household`/`team` grouping entity to isolate one group from
another — deferred as overkill for a small, trusted, self-hosted instance; it is the natural
next step if per-group isolation is ever needed.

### 12 — Brewing from a finished lot is allowed (soft warning)
`bean_lot.is_finished` marks a used-up bag, but it is treated as **informational, not a hard
constraint**. A brew that names a finished lot is permitted — you often finish a bag and only
then log a brew you pulled earlier (retroactive logging) — and the brew service emits a
`WARNING` (`Brew N created on a finished lot`) rather than rejecting the request. A hard
block (409) was rejected as too rigid for a personal/café tracking app.

### 13 — `roaster` as its own table, created on demand (not free text, not admin-curated)
`bean.roaster` was free text; it is now `bean.roaster_id` → `roaster`.

Free text made every typo a new roaster ("Nomad" / "Nomad Coffee" / "nomad coffee"), which
silently splits any per-roaster grouping, and it offers nowhere to hang the roaster's own
metadata (country, city, website). But curating the table like `brew_method` / `grinder`
(admin-only writes) was rejected too: those are **small closed sets** — the ~10 brewing
methods, the grinders physically in the house — whereas roasters are an **open set that grows with
every bag bought**. Admin-gating them would block a user from logging a bean until an admin
pre-registered the roaster.

So: **any user creates a roaster, implicitly.** `POST /beans` still takes `roaster` as a
*name*; the service resolves it with a get-or-create, matching case-insensitively against a
unique index on `lower(name)` (with whitespace trimmed and collapsed by
`domain/naming.normalize_name`). The first spelling seen becomes canonical. Beans read the
roaster back as a nested object.

**Case folding happens in the database, never in Python.** The index is `lower(name)` under
Postgres' collation, and `str.lower()` does not always agree with it (Turkish `İ`); folding
one side in Python would let a lookup miss a row the index still rejects as a duplicate.

**Every write that can collide with the unique index is savepoint-guarded** (`add_if_absent`,
`add_if_free`, `try_update`, `try_delete` in the repository, for roasters, users and tastings alike): losing a race against a concurrent insert or
rename is a `409`, never an `IntegrityError` escaping as a `500`. The same applies to the FK:
`bean.roaster_id` is `RESTRICT` and `Roaster.beans` is `passive_deletes`, so the database — not
a check-then-delete in the service, which can go stale — is what refuses to strand a bean.

What the table buys, beyond identity:
- **Rename once, every bean follows** (`PATCH /roasters/{id}`, admin) — impossible with free text.
- **Merge duplicates** (`POST /roasters/{id}/merge`, admin): the source's beans are reassigned
  to the target and the source is deleted. The duplicate is often the one somebody filled in
  properly, so the target **adopts the source's metadata for any field it left empty** (its own
  values always win). This is the escape hatch for variants that slipped in before someone
  noticed, and the reason `DELETE` of an in-use roaster is a `409` rather than a cascade —
  beans are never silently detached from their roaster.
- **Somewhere to put roaster metadata** (country, city, website, notes).

**Abandoned roasters are reaped.** Fixing a typo with `PATCH /beans/{id}` would otherwise leave
the misspelled roaster in the picker forever — the very mess the table exists to prevent. When a
bean moves away and its old roaster has no beans left **and no metadata**, it is deleted: it held
nothing anyone entered. A roaster with metadata is always kept, beans or not — someone typed
those details on purpose.

### 14 — `/api/v1` prefix, and the frontend generates its client from the schema

Every router is mounted under `API_V1_STR` (`/api/v1`) so the API can evolve without breaking
an installed UI. **`/health` deliberately stays at the root**: container healthchecks probe it,
and a liveness check is not part of the versioned contract.

The web UI's API client is *derived* from the backend, never hand-written, so a route or schema
change surfaces as a TypeScript error rather than a runtime 404. Two things make that work:

- **Operation ids are `<tag>-<handler>`** (`generate_unique_id_function`), which is what gives
  the generated client readable names (`beansCreateBean`, not `create_bean_beans_post`).
- **`scripts/dump_openapi.py`** writes `openapi.json` without needing a database, so codegen
  runs offline and in CI.

### 15 — One image serves the UI and the API (like Mealie)

The Docker build compiles the SPA in a Node stage and copies `dist/` into `bloom/static`, which
`app.frontend()` serves (FastAPI ≥ 0.139) with an `index.html` fallback so client-side routes
survive a refresh. API routes, `/docs` and `/health` are matched first; missing assets and
non-GET requests still return a real 404.

The alternative — a second nginx image — was rejected because **Vite inlines the API URL at
build time**: a published frontend image would only work for whoever's API happened to sit at
the baked-in URL. Serving both from one origin means the UI calls the API with **relative**
paths, so a single image works at `localhost`, on a LAN IP, or behind a reverse proxy with no
rebuild and no configuration. It also makes CORS unnecessary in production.

CORS therefore exists only for development, where Vite runs the UI on its own origin (`:5173`)
and proxies `/api` to the backend: `FRONTEND_HOST` (plus any `BACKEND_CORS_ORIGINS`) lists the
origins allowed through the middleware. In a source checkout `bloom/static` does not exist and
the app simply serves no UI.

HTML pages are sent with `Cache-Control: no-cache`, so a browser asks for the current
`index.html` every time it loads the page; the assets it names are hashed.

### 16 — shadcn/ui: components are vendored, not a dependency

`frontend/src/components/ui/` holds the actual source of every primitive, copied in rather than
imported from a package. Restyling a button is editing a file in this repo, not fighting a
library's theme API — which is the whole point for a project meant to be easy to pick up later.
The cost is that upstream fixes do not arrive by `npm update`; that trade is deliberate.

The reference (`fastapi/full-stack-fastapi-template`) uses Chakra; its architecture was kept
(Vite, TanStack Router + Query, generated client, route guards) and only the component layer
swapped.

### 17 — One CRUD kit, so a resource is one file

`DataTable`, `ResourceDialog`, `DeleteAlert` and `RowActions` (`src/components/data/`) are
shared, and a page supplies only three things: column definitions, a zod form schema, and the
generated query/mutation hooks. `routes/_app/roasters/index.tsx` is the smallest complete example.

On phones (below the 768 px `useIsMobile` breakpoint) a wide table means sideways scrolling, so
`DataTable` takes an optional `mobileCard` renderer: each row becomes a card, while search,
sorting and the row count stay shared with the table. Every `DataTable` passes one; desktop
keeps the sortable table.

Below the same breakpoint a **tab bar** (`components/layout/tab-bar.tsx`) replaces the sidebar
button: Home, Beans, Brews, a middle button that logs a brew from any page, and *More*, which
opens the sidebar with everything else. A new page goes in the sidebar only; the bar is full.

On desktop, table cells don't wrap, so a long name, email or URL widens the table and pushes its
last columns (often the actions) out of view. Free text in a cell goes in `Wrap`
(`components/data/wrap.tsx`): it wraps anywhere, so a word without spaces breaks too, with a
192 px minimum so a narrow window can't squeeze the column to a few letters per line. Measure
before using it on a column whose values are short: the minimum then widens the table instead
(the brew method and grinder names and notes take 128 px; a roaster's city and a grinder's
brand only break at spaces).

Resources that benefit from a drill-down add a `$id.tsx` detail route beside `index.tsx`
(`roasters/`, `beans/`, `brews/`), each mirroring the next — a roaster lists its beans, a bean
lists its brews, a brew lists its tastings. Long pick-lists (beans) use the searchable
`Combobox` (`components/data/combobox.tsx`) rather than a plain `Select`; both the filters and
the row navigation are client-side, consistent with 20.

Recipes stay nested on the bean detail page rather than adding another top-level route: the bean
is required context, and the useful action is to brew from one. The recipe dialog, the brew dialog
and the new-brew page share the fields in `components/brews/preparation-fields.tsx`, so their
common parameters do not drift apart.

**Logging a brew is a page, not a dialog**: `/brews/new`, optionally with `?bean=`, `?recipe=` or
`?from=` (brew again). It is the longest form and the one used on a phone, where it takes the whole
screen and the system's *back* closes it, asking first if something was typed. The same page serves
desktop, because a phone held sideways gets the desktop layout and must not lose the form. It copies
its source once, when it opens, so a background refetch never touches what was typed. Editing a brew
stays in a dialog.

Its timer (`components/brews/brew-timer.tsx`) only fills in the brew time and bloom fields. A
bloom copied from a recipe or an earlier brew is a target: if it was not marked, stopping clears it,
so a timed brew never mixes measured and planned numbers. It counts
from the clock time it started at, not from ticks, so locking the phone does not skew it, and holds a
screen wake lock while it runs. Browsers allow that lock only over HTTPS; without it the timer still
works and the screen may turn off. A running timer is lost if the system closes the app.

Two API rules are centralised rather than re-derived per page, because getting either wrong is
silent:

- **Ownership** — `canEdit(row, user)` (`src/lib/auth.ts`) mirrors `services/access.py`. The UI
  hides what it must, and the API enforces it regardless.
- **PATCH clears nullable fields with `null`, omits the rest** — `patchBody()`
  (`src/lib/format.ts`) sends an explicit `null` for a cleared *nullable* field (so it is
  actually blanked) and omits everything else, so it never nulls a NOT NULL-backed field —
  which `reject_null` turns into a 422 (`brewed_at` is guarded this way too, as
  it is NOT NULL with a server default). Create still uses `stripEmpty()` (omit empties,
  let defaults apply). Each dialog declares its `CLEARABLE` set = nullable columns not in
  `reject_null`.

### 18 — Bearer token in `localStorage`, no refresh flow

The API issues a single JWT access token (lifetime `ACCESS_TOKEN_EXPIRE_HOURS`, defaulting to
**12h**, so a leaked token is useful for at most half a day — raise or lower it via env) and
has no refresh endpoint, so the UI stores the token in `localStorage`, attaches it on every
request, and on a `401` clears it and returns to `/login`. An expired session means logging in
again.

A **password change invalidates every outstanding access token**: `get_current_user` refuses a
token whose issue time predates `user.password_changed_at`, via the same millisecond `iat_ms`
comparison used for reset links (decision 21). So changing a password logs out all active
sessions on their next request.

`localStorage` is readable by any script on the origin, so this leans on the app shipping no
third-party JavaScript (the CSP-free, self-hosted, single-origin setup makes that tractable).
A refresh flow is **deliberately deferred** — overkill for the current self-hosted threat model.
If the threat model ever widens, the fix is a refresh flow with an httpOnly cookie — a backend
change, not a UI one.

### 19 — Mutations invalidate everything

Deletes cascade server-side (a bean takes its brews and its tastings with it) and rows
cross-reference each other, so a blanket `invalidateQueries()` after any write is both the
simplest and the most correct refresh. It stays affordable with pagination (20): a paged list
refetches only the pages already loaded, and the lists that are fetched whole are the small ones.

### 20 — The logs are paged on the server; the catalog is fetched whole

Two kinds of list grow at different rates:

- **Logs grow with every cup**: `GET /brews` and `GET /tastings` return one page,
  `{ items, total }`, most recent first (`brewed_at DESC, id DESC` for brews, so equal timestamps
  never swap places between pages). `limit` (1–200, default 50) and `offset` select the page. The
  brew list's filters are server-side too (`mine`, `bean_id`, `roaster_id`, `method_id`,
  `untasted` for the caller, and `q`, a case-insensitive search over bean, roaster, method and
  author names), and `total` counts every match, not just the page. The UI pages with
  "Load more" (`useInfiniteQuery`) rather than numbered pages: it reads like the card grid it is.
- **The catalog grows slowly** (beans, roasters, methods, grinders, users): it is returned
  whole and sorted or filtered in the browser. These lists feed dropdowns and name the rows of the
  logs, and they stay small next to the logs.

So the logs never have to be joined client-side against each other, each brew carries the
caller's own tasting (`my_tasting`) and each tasting a summary of its brew (`brew`: id, bean,
method, date). Measured before this change, on the whole-table design: `GET /brews` took about
140 ms and 0.9 MiB with 2 000 brews and 0.8 s and 4.5 MiB with 10 000; a page now costs the same
whatever the log's size.

### 21 — Password resets are stateless tokens, not a table

A reset link carries a JWT rather than a row in a `password_reset_token` table: the signing key
already exists, and a self-hosted instance gains little from being able to list or revoke
pending resets. Two properties that a token table would have given for free have to be bought
back explicitly:

- **A reset token is not an access token.** Every JWT carries a `type` claim (`access` /
  `reset`) and `decode_token` demands the expected one, so a link mailed to an inbox cannot be
  turned around and used as a bearer credential — and a stolen access token cannot change a
  password. Without the claim the two are interchangeable, since both are just a signed `sub`.
- **A reset token is single-use.** `user.password_changed_at` is stamped on every password
  change, and a token whose issue time predates it is refused. Spending a link therefore
  invalidates it, and it also invalidates every older link for that user.

The issue time is compared at **millisecond** precision via a private `iat_ms` claim, because
the standard `iat` is whole seconds — too coarse here. An invite mints its token in the same
request that creates the row, so a second-granularity comparison sees the token as older than
the account's `password_changed_at` and refuses it on first use. Both timestamps come from the
app clock (the column's Python-side default, not the DB `now()`) so they are comparable.

Mail is sent from a FastAPI `BackgroundTask`, keeping the SMTP round-trip off the request path;
the route does that wiring so `email_service` stays framework-agnostic. Delivery uses stdlib
`smtplib` — the app is sync throughout, and a mail library would have added an async stack for
two templates. With no SMTP host configured, links are logged instead of sent, so the app boots
and the tests run with no mail config at all.

`POST /auth/recover-password` always answers `202` with the same body, whether or not the
address is registered, so it cannot be used to enumerate accounts. It is also rate-limited per
address and per client, so it cannot be used to flood an inbox (decision 24).

### 22 — Duplicate beans are flagged, not forbidden

Logging the same coffee twice used to be silent: both `POST /beans` returned `201`, and the
only defence was the user remembering to check the list first. Splitting one coffee's history
across two rows is exactly what decision 1 exists to prevent, so a bean whose **name already
exists under the same roaster** (case-folded and whitespace-normalised, like a roaster name)
is now a `409` naming the existing bean.

**It is a warning, not a constraint.** There is deliberately no unique index on
`(roaster_id, lower(name))`:

- Instances already hold duplicates, and adding the index would mean a migration that deletes
  or renames real rows.
- A roaster can genuinely re-release a coffee under the same name, and the pair is a heuristic
  for identity, not the identity itself.

So both `POST /beans` and `PATCH /beans/{id}` (a rename, or a move to another roaster, can
collide just as a creation can) take `?allow_duplicate=true` to insist. The UI warns inline
while the name is being typed and asks for confirmation on submit, which is where the reported
problem is actually solved — the `409` is the backstop for every other client. Because there is
no index to race against, the check is a plain `SELECT`; a concurrent duplicate loses nothing
but the warning.

**Merge is the cleanup path** (`POST /beans/{id}/merge`), for the duplicates that got through
before anyone noticed: the source's brews, lots and recipes are reassigned to the target, the target
adopts the source's values for every descriptive field it left empty (`NULL`, or `unknown` for
`roast_type` and `blend`; a decaffeinated source makes the target decaffeinated), and the source is deleted. Tastings need no handling — they hang off
their brew. If the source's roaster is left with no beans and no metadata, it is reaped like
after a typo fix (decision 13).

Unlike roaster merge, which is admin-only because a roaster is global, **bean merge is allowed
to whoever may edit both beans** (owner or admin, decision 11): duplicates are usually one
person's own, and needing an admin to fix them would leave them unfixed. It does move other
users' brews onto the target — which is the point, since the two rows are the same coffee.

### 23 — A recipe is optional intent; a brew is an independent result

A `recipe` is a named, reusable set of preparation parameters for one bean: method, grinder,
dose, target yield/water, grind, temperature and target time. It is **optional** — adding the
table does not create recipes for existing beans, and a brew still works without one. Recipes
are shared like the rest of the log: anyone may create, read or use one, while only its creator
or an admin may edit/delete it.

Recipes currently inherit the same parent lifecycle as brews and lots. A bean owner cannot
directly edit or delete another user's recipe, but deleting that bean cascades every dependent
row regardless of author, and merging two editable beans moves every dependent row to the
target. This is the existing shared-entity lifecycle model, not a recipe-specific ownership
exception. A future, cross-entity lifecycle change may replace destructive user deletion with
archiving and reserve merges containing foreign-authored children for admins; that policy is
deliberately outside the recipe feature.

Brewing from a recipe copies those preparation parameters into a new `brew` once. Callers may
override the copy while logging what actually happened. `brew.recipe_id` is nullable provenance,
not live inheritance: later recipe edits never alter the brew, and deleting the recipe sets the
reference to NULL while keeping all copied measurements. Recipe notes describe future intent;
brew notes describe one extraction, so notes never copy in either direction. Extraction-only
values (`lot_id`, `brewed_at`, TDS, diagnostics and tastings) do not belong to a recipe.

There is deliberately no default recipe. That avoids inventing state during migration and lets
each bean have zero, one or many explicitly chosen recipes. Names are required for people but
not unique; the row id remains the unambiguous identity. The bean detail UI suggests
`<bean>: recipe #N`, keeps the name editable, and offers every authenticated user the shared
“Brew” action while reserving edit/delete controls for the creator or an admin.
The brew list and detail views also offer “Save as recipe”: this creates a new recipe pre-filled
with reusable preparation parameters only. It does not copy brew notes or extraction-only data,
change the source brew, or assign recipe provenance retroactively.

Favorites are personal bookmarks, not recipe state and not defaults. Any authenticated user
may favorite any shared recipe, multiple recipes may be favorited, and another user's marker is
never exposed. `PUT /recipes/{id}/favorite` and `DELETE /recipes/{id}/favorite` are idempotent
subresource operations. The bean detail UI marks favorites with a filled star and sorts them
first for that user; favoriting never auto-selects a recipe or changes brewing behavior.

### 24 — Login and recovery are throttled in memory

`POST /auth/token` and `POST /auth/recover-password` are public, so they are rate-limited
(`bloom/core/rate_limit.py`, a sliding window of 15 minutes) and answer `429` with `Retry-After`.
Only **failed** logins count: five per account+client, twenty per client, and a success clears the
account's counter. Every recovery request counts, known address or not, at three per address and
ten per client, so the `429` reveals nothing about which accounts exist. Login also verifies
against a dummy hash when the account is unknown, so response time does not either.

State lives in process memory, so it assumes a single process. It resets on restart and would
multiply with worker count; scaling out needs a shared store (startup migrations, by contrast,
are already safe with several processes). Behind a reverse proxy the client is the proxy's address unless uvicorn trusts its
`X-Forwarded-For`, which would pool every user into one bucket.

### 25 — OIDC single sign-on mints the same bearer token

SSO is optional, enabled by the `OIDC_*` settings (configuration guide: `docs/SSO.md`). The SPA
navigates to `GET /auth/oidc/login`; Authlib runs the Authorization Code flow with PKCE and
nonce, and checks the ID token against the provider's JWKS. State, nonce and verifier ride in a
short-lived signed cookie (`SessionMiddleware`, added only when SSO is on); it is the only cookie,
and API auth stays a bearer header (18).

The callback mints the **same access token** as the password flow and redirects to
`/login#token=…`. A fragment, not a query string, because it never reaches the server or proxy
logs; the SPA stores it and clears the URL. Failures land on `/login?error=…` instead, which also
stops the forced-SSO login page from bouncing straight back to the provider.

Accounts are matched by the new nullable, unique `user.oidc_subject` (the `sub` claim), then by
email for accounts not linked yet — so existing users keep their history. Email linking needs
`email_verified=true` unless `OIDC_REQUIRE_EMAIL_VERIFIED=false`: otherwise anyone who can set an
arbitrary email at the provider could take over an account. An account already linked to another
`sub` is refused, as is an inactive one (SSO never reactivates). Unknown identities get an
account when `OIDC_AUTO_CREATE_USERS` is on (random password, no invite email), under the same
email rule: an unverified address could otherwise be claimed first, locking its real owner out.

Roles: with `OIDC_ADMIN_GROUPS` set, the provider is authoritative and the role is synced at
each login (an admin's edit is overwritten next time); without it the stored role is kept.
`OIDC_ALLOWED_GROUPS` gates who gets in, admins exempt. The first SSO user is **not** made admin:
`BLOOM_ADMIN_EMAIL` already bootstraps one, and it links by email. Changes apply at the next
login, since tokens are stateless.

`DISABLE_LOCAL_AUTH` turns `POST /auth/token`, `/auth/recover-password` and
`/auth/reset-password` into `403` and skips the invite email. The app refuses to start with it
on but SSO off, or with SSO half-configured. `GET /auth/config` tells the UI which methods exist.

### 26 — Freezing a bag in portions splits the lot

People freeze a bag in several small portions and take them out one at a time, so each portion
needs its own freeze/unfreeze dates. Since a lot already *is* a bag (decision 1), **each portion
becomes its own lot** (`POST /lots/{id}/freeze`), copying the bag's roast/purchase dates.

- **The original keeps the rest**: its weight drops by what was frozen, and it stays open. If
  everything is frozen, the original becomes the first portion instead of an empty lot. Either
  way its brews keep pointing at it.
- **Price follows weight**: each portion's share is rounded down to the cent, and the remainder
  stays with the lot that keeps the rest (`domain/freezing.py`), so the total never changes.
- **Codes and groups**: every lot with a freeze date gets a short `frozen_id` to write on the
  bag, unique across lots; it is set by the service, never by the client, and dropped if the
  freeze date is cleared. The bag and its portions share a `frozen_group_id`.
  Typing a code in the beans search looks the bag up (`GET /lots?frozen_id=`, case-insensitive)
  and offers to unfreeze it, since that is what you do with a bag just taken out of the freezer.
- **No partial unfreeze**: a portion is unfrozen whole by setting its unfreeze date. Portions are
  already small, so splitting them again was not worth another flow.

### 27 — Integrations use personal API keys, hashed with a pepper

Integrations (Home Assistant, assistants) need credentials that survive `DISABLE_LOCAL_AUTH`
and can be rotated without touching the owner's password or browser session (#92). A key
**acts as an existing user**, so `brew.user_id`, favorites and lots stay theirs; separate
machine accounts would change what those mean.

- **The key only narrows**: the user decides identity and ownership, the key's scopes decide
  which operations it may run. `read` allows `GET`/`HEAD`/`OPTIONS`, `write` every other method,
  checked in `get_current_user`. A key **never carries admin rights**: `user.is_admin` is false
  for a request made with one (a per-request flag, `via_api_key`, never stored), so
  `owns_or_admin` and `require_admin` treat an admin's key as a standard user. Writes are
  therefore owner-only. An explicit admin scope could be added later without changing old keys.
- **Keys cannot manage keys**: `/api-keys` takes a session token only (`SessionUser`), so a
  leaked key cannot mint more or widen itself. With SSO this means managing keys from the UI.
- **Format**: `bloom_` + 256 random bits (`secrets.token_urlsafe(32)`). The marker routes the
  bearer to the key check instead of JWT decoding, and lets secret scanners spot a leaked key.
  `prefix` stores `bloom_` plus six characters in clear, to recognise a key in the list.
- **Hashing**: `HMAC-SHA256(API_KEY_PEPPER, key)`, not argon2. argon2 is slow on purpose to
  protect guessable passwords; a 256-bit random key cannot be brute-forced, and a slow hash would
  cost every request. A deterministic hash is also looked up in one indexed query
  (`token_hash UNIQUE`). The pepper lives only in the environment, so a database dump alone
  cannot verify keys. Unset or blank, API keys are disabled; **changing it invalidates every key**.
- **Lifecycle**: optional `expires_at` (NULL never expires), `revoked_at` instead of deleting
  (the row stays as a record), and `last_used_at`, written once the key and its scope are accepted
  (a later admin or key-management refusal still counts, as a sign of probing) and at most once a
  minute, so reads do not each become a write. Several keys can be live at once, so
  rotation has no gap. `user` → `api_key` is `ON DELETE CASCADE`.
- **A compromise ends the keys too**: resetting a password by email and deactivating a user
  revoke all of that user's keys, so a key planted with a stolen session does not outlive the
  clean-up, and reactivating the account does not revive them. The emailed reset is the only way
  to change a password, so a password change ends both sessions (18) and keys. Keys do not go
  through the OIDC provider (25): removing someone there leaves their keys working, so offboarding
  means deactivating the account in Bloom.

### Users & auth
- **Two roles only** (`admin` / `user`) as a column on `user`; no RBAC tables yet.
- **First admin via env vars on startup**; further accounts are admin-created and default
  to `user` (no public registration), and are invited by email.
- **JWT / OAuth2 password flow**, access token only; passwords hashed with argon2id.
- **Password reset by emailed link**, stateless and single-use (decision 21).
- **Optional OIDC SSO** linked by `sub` then verified email, group-mapped roles, and a switch
  to disable passwords altogether (decision 25).
- **Shared read across the instance**; **each row edited/deleted only by its creator** (or an
  admin), tracked by `bean.user_id` / `bean_lot.user_id` / `recipe.user_id` / `brew.user_id` /
  `tasting.user_id`.
- **Soft-delete** of users (`is_active`) instead of hard deletion.
- **Personal API keys** for integrations: scoped `read`/`write`, never admin, HMAC-hashed with a
  pepper (decision 27).

### Cross-cutting choices
- **`TIMESTAMPTZ` everywhere**, never naive `TIMESTAMP`.
- **`NUMERIC` for all weights and measures**, never floating point (the domain layer uses
  `Decimal` end to end for the same reason).
- **`ON DELETE` policies**:
  - `bean` → `brew` → `tasting`, `bean` → `bean_lot`, and `bean` → `recipe`: **CASCADE**. Note:
    because beans are shared, deleting a bean removes *every* user's brews, lots and recipes on
    it (only the bean owner or an admin can trigger this). Likewise, merging two beans moves all
    of their children regardless of child author. This inherited lifecycle is applied uniformly;
    it is not an alternate authorization path on an individual child row.
  - `user` / `recipe` → `recipe_favorite`: **CASCADE** (bookmarks have no independent history).
  - `user` → `api_key`: **CASCADE** (a key is meaningless without its owner).
  - `brew.method_id` and `recipe.method_id`: **RESTRICT** (a method in use cannot be deleted).
  - `bean.roaster_id`: **RESTRICT** (a roaster with beans is merged away, never deleted — see 13).
  - `brew.grinder_id`, `recipe.grinder_id`, `brew.lot_id`, and `brew.recipe_id`: **SET NULL**
    (deleting a referenced row preserves the independent brew/recipe data).
  - `user` → `bean` (owner), `user` → `bean_lot` (buyer), `user` → `recipe` (creator),
    `user` → `brew` (author), `user` → `tasting` (taster): all
    **RESTRICT**, paired with **soft-delete** of users (an `is_active` flag). Accounts are
    never hard-deleted, so history is never silently destroyed.

All constraints and delete policies were executed against PostgreSQL 16 during design and
behave as documented.

---

## Domain logic

Pure functions, framework-free, in `bloom/domain/`. Inputs and outputs are `Decimal`
(ints accepted); floats are intentionally unsupported to avoid silent precision loss.

### Brew ratio (computed, not stored)
```
brew_ratio(dose, yield, water, category):
    reference = yield if category == 'espresso' else (water or yield)
    return reference / dose        # None if dose <= 0 or reference missing
```

### Extraction yield %
```
extraction_yield = (tds_percent * yield_grams) / dose_grams
```
`yield_grams` is beverage mass in the cup. Stored at write time when only TDS was measured.

### Extraction diagnostics
Classify a brew against the brewing control chart. The strength (TDS %) band depends on the
category — immersion brews stronger than a pour-over, a moka pot stronger still, and
espresso most of all — while the extraction-yield band is shared. Each axis is reported as `below` /
`within` / `above` (or `None` when the measurement is missing). The defaults live in
`domain/constants.py`:
```
STRENGTH_RANGE_POUROVER  = (1.15, 1.50)   # TDS %, pour-over (V60, Chemex)
STRENGTH_RANGE_IMMERSION = (1.40, 1.70)   # TDS %, immersion (French press / AeroPress)
STRENGTH_RANGE_MOKA      = (3.0, 6.0)     # TDS %, moka pot (a starting point; tune it)
STRENGTH_RANGE_ESPRESSO  = (8.0, 12.0)    # TDS %, espresso
EY_RANGE                 = (18.0, 22.0)   # extraction yield %, all categories
```
Each bound is overridable from the environment (`STRENGTH_RANGE_POUROVER_LOW/HIGH`,
`STRENGTH_RANGE_IMMERSION_LOW/HIGH`, `STRENGTH_RANGE_MOKA_LOW/HIGH`, `STRENGTH_RANGE_ESPRESSO_LOW/HIGH`,
`EY_RANGE_LOW/HIGH`).
`domain/` stays pure: the settings are read in the service layer, which passes a
`ControlChartRanges` into `classify_extraction` — the domain functions default to the
constants above.

### 28 — Brew methods and grinders are archived, not deleted

A grinder you sold or a method you stopped using still names your old brews. Deleting it
either fails (a method in use is `RESTRICT`) or blanks those brews (a grinder is `SET NULL`).
Instead, `brew_method` and `grinder` have `is_active` (default true), and an admin archives or
unarchives a row through the existing `PATCH`.

- **Archived rows stay listed**: `GET /brew-methods` and `GET /grinders` return every row with
  its `is_active`, because the brew log and the detail pages look names up from these lists. The
  UI hides archived rows on the catalog pages behind a *Show archived* switch and tags them
  *Archived*.
- **They can't be picked for anything new**: creating a brew or recipe (including a brew from a
  recipe) with an archived method or grinder is a `422`. Updating a brew or recipe may **keep**
  one, since the edit form resends its current values, but switching to an archived one is a
  `422`. The pickers offer only active rows, plus the record's own archived value when editing.
- Deleting is still possible, with the same rules as before.

### 29 — Installable on phones, but online only

A manifest and icons (`frontend/public/`) let a phone install the UI as an app that opens full
screen. There is **no service worker**: installing does not need one, and it would add a cache to
invalidate on every release. Writing offline would also need a queue, sync and conflict rules,
which a log used at home does not justify.

The manifest also adds a *Log brew* shortcut to the app icon; Android shows it, iOS ignores it.

An installed app stays open for days and iOS gives it no reload button, so:

- queries refetch when the app comes back to the foreground or online, except under an open
  dialog, where a changed row would reset the form being filled in (`/brews/new` is a page, but it
  copies its source once, so a refetch cannot touch it);
- a route chunk that a new release removed makes TanStack Router reload the page by itself, but on
  Safari only once per session, so a page that fails to load offers a *Reload* button;
- a new release arrives when the page next loads, not when iOS resumes a suspended app.

The page draws under the notch and the home indicator (`viewport-fit=cover`), so anything fixed
to a screen edge must add the matching `env(safe-area-inset-*)`.

### 30 — AI assistants use a curated MCP server, not the REST API

`/mcp` serves an MCP server (FastAPI's `app.mcp()`, FastMCP underneath) so an assistant can answer
"what do I have open and how did I brew it last time?" or log a brew from a sentence. The tools are
written by hand, one per task, instead of generated from the OpenAPI schema: dozens of CRUD
operations would fill the model's context and offer it actions nobody wants to delegate.

| Tool | Scope | Purpose |
|------|-------|---------|
| `find_coffees` | `read` | Search by coffee or roaster name; open or frozen ones |
| `get_coffee` | `read` | One coffee with its lots and recipes |
| `list_brews` | `read` | Brews with ratio, extraction, diagnostics and your tasting |
| `get_brewing_options` | `read` | Active methods and grinders, with their ids |
| `log_brew` | `write` | Log a brew, from scratch or from a recipe |
| `rate_brew` | `write` | Add your tasting of a brew |
| `save_recipe` | `write` | Save a recipe, by copying a brew or from scratch |
| `add_coffee` | `write` | Add a coffee and your bag of it |
| `add_lot` | `write` | Add a new bag of a coffee that is already there |

- **No tool deletes, merges, edits or administers anything**, so a misunderstanding can at worst add
  a row its owner can delete.
- **Authentication is the API keys of decision 27**, checked by `ApiKeyVerifier`: FastAPI
  dependencies do not apply to MCP tools. A key only sees the tools its scopes allow. Session
  tokens are refused. There is no OAuth, so clients that cannot send a header cannot connect.
- **Same layer as the routes**: tools call services, so ownership and validation are not repeated.
  Service errors become `ToolError`s, because FastMCP hides the text of any other exception and the
  assistant needs it to correct itself.
- **Tools ask to be loaded upfront** (`anthropic/alwaysLoad`): Claude Code otherwise gives the model
  only their names, and a small model called them blind, missing the filters. Nine tools are few enough.
- **`log_brew` picks the user's open bag** when no lot is given, with the same rule as the web form.
  The server does it, because an assistant that is not asked about the bag leaves it out.
- **A coffee read from a photo is shown to the user before it is saved**, and holds only what is legible on
  the bag. The server cannot tell a photo from typed text, so this lives in the server's instructions.
  `add_coffee` never offers `allow_duplicate` (decision 22): a coffee that exists gets a new lot instead.
- **Freezing is not offered**: splitting a bag into portions stays in the web UI.
- **`list_brews` returns only the caller's brews by default**, unlike the REST log, because
  "my last brews" is the usual question; `everyone` widens it.
- FastMCP rejects hosts it does not know (`421`), so a public instance sets `FASTAPI_PUBLIC_URL`.
