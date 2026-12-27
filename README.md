# Bloom ☕
[![Live demo](https://img.shields.io/badge/Live%20demo-bloom.fastapicloud.dev-6F4E37?logo=fastapi&logoColor=white&style=for-the-badge)](https://bloom.fastapicloud.dev/)
[![GitHub Sponsors](https://img.shields.io/github/sponsors/jpizquierdo?label=Sponsor&logo=github&style=for-the-badge&color=EA4AAA)](https://github.com/sponsors/jpizquierdo)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-Buy%20me%20a%20coffee-FF5E5B?logo=ko-fi&logoColor=white&style=for-the-badge)](https://ko-fi.com/jpizquierdo)


Self-hosted tracking for the specialty coffee you brew — at home or behind the bar.
Bloom records the beans you buy, every brew you pull or pour, and how each one tasted,
so you can find what actually makes a good cup repeatable.

## Try it

A live demo runs at **<https://bloom.fastapicloud.dev/>** — log in with:

| User | Password |
|------|----------|
| `barista` | `baristademo` |

It is a real instance with everything enabled, so add beans, log a brew and taste it.
Two things to expect: it is a **shared log**, so whatever you add is visible to everyone
else poking around, and the demo account is a regular user — you can edit and delete your
own rows, but not other people's. **Everything is wiped and reseeded every night**, so
treat it as a playground, not as storage.

## Screenshots

Each screenshot follows your GitHub theme, light or dark, like the app itself.

The home page: totals for the shared log and your most recent brews, with your own star
rating and the control-chart verdict on each:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dark.png">
  <img alt="Bloom home page" src="docs/screenshots/dashboard.png">
</picture>

The coffee catalog, filterable by roaster, roast type and origin, and a single coffee with
its recipes, lots and brews:

<table>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/beans-dark.png">
        <img alt="Beans list" src="docs/screenshots/beans.png">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/bean-detail-dark.png">
        <img alt="Bean detail" src="docs/screenshots/bean-detail.png">
      </picture>
    </td>
  </tr>
</table>

On a phone, Bloom [installs as an app](#install-it-on-your-phone): a tab bar at the bottom, and a
button in the middle to log a brew, with a timer that keeps the screen on while it runs:

<table>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/phone-home-dark.png">
        <img alt="Home page on a phone, with the tab bar" src="docs/screenshots/phone-home.png" width="320">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/phone-timer-dark.png">
        <img alt="Logging a brew on a phone, with the timer running" src="docs/screenshots/phone-timer.png" width="320">
      </picture>
    </td>
  </tr>
</table>

A brew with its preparation details, extraction-yield diagnostics and a tasting:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/brew-detail-dark.png">
  <img alt="Brew detail" src="docs/screenshots/brew-detail.png">
</picture>

Freezing a bag in portions: each portion becomes its own lot with a code to write on the bag,
and the form shows how much stays unfrozen. Back from the freezer, typing that code in the beans
search finds the bag and unfreezes it in one click:

<table>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/freeze-portions-dark.png">
        <img alt="Freezing a bag in portions" src="docs/screenshots/freeze-portions.png">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/bag-code-lookup-dark.png">
        <img alt="Finding a frozen bag by its code" src="docs/screenshots/bag-code-lookup.png">
      </picture>
    </td>
  </tr>
</table>

## Quick start

Bloom ships as a **single container** (API + web UI) that runs alongside Postgres via Docker
Compose — the only requirement is Docker:

```bash
# 1. Configure — set BLOOM_ADMIN_EMAIL / BLOOM_ADMIN_PASSWORD and a JWT_SECRET (`openssl rand -hex 32`)
cp .env.example .env

# 2. Start Postgres + Bloom
docker compose -f docker/docker-compose.yml up -d
```

Open **http://localhost:8000** — the web UI, with the API under `/api/v1` and interactive
Swagger docs at **`/docs`**.

On startup Bloom waits for the database, applies any pending migrations, and bootstraps the
first admin — there is no separate migration step. If several processes start at once they
take turns on a database lock, so only the first one migrates.

> Compose pulls the published `jpizquierdo/bloom` image from Docker Hub; the same tags are on
> GitHub as `ghcr.io/jpizquierdo/bloom`. To build it yourself, run the app from
> source, or hack on it, see [Development](#development).

### Install it on your phone

Bloom can be installed as an app. Serve your instance over **HTTPS**: Android requires it.

- **iPhone / iPad**: open it in Safari, then *Share → Add to Home Screen*.
- **Android**: open it in Chrome, then *⋮ → Add to Home screen → Install*.

Logging a brew has a timer that keeps the screen on while it runs.

It needs a connection to your server; there is no offline mode. After updating Bloom, close the
app fully and open it again to get the new version. The installed app may ask you to sign in even
if the browser is already signed in. You sign in again every
`ACCESS_TOKEN_EXPIRE_HOURS` (12 by default). Raising it, for example to `720` (30 days), is
handier on a phone, but a stolen token then works for that long too.

## Configuration

Settings come from environment variables or a local `.env` (copy `.env.example`):

| Variable | Purpose |
|----------|---------|
| `POSTGRES_USER` / `POSTGRES_PASSWORD` | Postgres credentials (default `bloom` / `bloom`). |
| `POSTGRES_SERVER` / `POSTGRES_PORT` / `POSTGRES_DB` | Postgres host, port and database (default `localhost` / `5432` / `bloom`). |
| `JWT_SECRET` | Access-token signing key, at least 32 characters — **required**: the app refuses to start without it. Generate one with `openssl rand -hex 32`. |
| `ACCESS_TOKEN_EXPIRE_HOURS` | Access-token lifetime in hours (default 12): how often people sign in again, since there is no refresh flow. |
| `RESET_TOKEN_EXPIRE_MINUTES` | Lifetime of a password-reset link (default 30). |
| `API_KEY_PEPPER` | Secret mixed into every API-key hash, at least 32 characters (`openssl rand -hex 32`). Unset or blank disables API keys. Changing it invalidates every existing key. |
| `FASTAPI_PUBLIC_URL` | Public URL of the app, needed by [AI assistants](#ai-assistants-mcp) to connect from anywhere but `localhost`. FastAPI Cloud sets it by itself. It is read from the process environment, so from source export it instead of using `.env`. |
| `SMTP_HOST` / `SMTP_PORT` | Outgoing mail server (default port `587`). Leave the host blank to disable sending — links are written to the log instead. |
| `SMTP_USER` / `SMTP_PASSWORD` | SMTP credentials, if the server needs them. |
| `SMTP_TLS` / `SMTP_SSL` | STARTTLS (default `true`, port 587) or implicit TLS (`SMTP_SSL=true`, port 465). |
| `EMAILS_FROM_EMAIL` / `EMAILS_FROM_NAME` | Sender address and display name (default name `Bloom`). Mail is only sent once the address is set. |
| `LOG_LEVEL` | Logging level for the `bloom` logger (default `INFO`). |
| `FRONTEND_HOST` | Origin of the Vite dev server, allowed by CORS (default `http://localhost:5173`). Also the base of the links in outgoing emails, so set it to your public URL in production. |
| `BACKEND_CORS_ORIGINS` | Comma-separated list of extra browser origins allowed by CORS. |
| `BLOOM_ADMIN_EMAIL` / `BLOOM_ADMIN_PASSWORD` | First admin, bootstrapped on startup if absent. |
| `OIDC_*`, `DISABLE_LOCAL_AUTH` | Single sign-on — see [docs/SSO.md](docs/SSO.md). |

## Authentication

There is no public sign-up. The first admin is bootstrapped from the env vars above; admins
create further users (default role `user`) via `POST /users`. New users are emailed a link to
set their own password, so the admin never has to invent one — omit `password` and that link
is the only way in.

Users who forget their password recover it themselves from **Forgot password?** on the login
page (`POST /auth/recover-password` → `POST /auth/reset-password`). Reset links expire after
`RESET_TOKEN_EXPIRE_MINUTES` and work only once. Both need SMTP configured; without it the app
runs fine and logs the links instead of mailing them.

```bash
# Get a token (OAuth2 password flow; the username field takes an email or a handle)
curl -s -X POST http://localhost:8000/api/v1/auth/token \
  -d 'username=admin@example.com&password=your-password'

# Use it
curl http://localhost:8000/api/v1/auth/me -H "Authorization: Bearer <token>"
```

### API keys for integrations

For dashboards, home automation or assistants, create a personal **API key** instead of
sharing your password (`POST /api/v1/api-keys`, from a signed-in session). It works with
password login on or off, including SSO-only setups, and needs `API_KEY_PEPPER` set.

- A key acts **as you**: what it creates is yours, and it sees what you see.
- **Scopes**: `read` allows `GET` requests, `write` everything else. A key never has admin rights,
  even if you are an admin, and cannot create or revoke keys.
- Keys look like `bloom_...`. The secret is shown **once**; Bloom stores only a keyed hash and its
  first characters, so you can tell keys apart in the list.
- Optional expiry (`expires_at`, omit for none). Revoke a key with `DELETE /api/v1/api-keys/{id}`;
  it stays listed as revoked. Several keys can overlap, so you can rotate one without downtime.
- Resetting your password by email, or an admin deactivating your account, revokes all your keys.
  With SSO, removing someone at the provider does **not** stop their keys: deactivate them in Bloom.

```bash
curl http://localhost:8000/api/v1/beans?open_lot=true -H "Authorization: Bearer bloom_..."
```

### AI assistants (MCP)

Bloom serves an [MCP](https://modelcontextprotocol.io) server at `/mcp`, so an assistant can look up
your coffees and past brews, log a brew and rate it. *"I just made a V60 with the Guji, 15 g, 250 g
of water, 45 seconds of pre-infusion, 3 minutes in total. A 4."*

It uses the API keys above: a `read` key can only look things up, and `read` + `write` can also log
brews and tastings. No tool can edit or delete anything. In Claude Code, for example:

```bash
claude mcp add --transport http bloom https://bloom.example.com/mcp \
  --header "Authorization: Bearer bloom_..."
```

Unless you connect through `localhost`, set `FASTAPI_PUBLIC_URL` to the address you use, or Bloom
answers `421 Misdirected Request`. The client must be able to send an `Authorization` header; OAuth
is not supported.

### Single sign-on (OIDC)

Bloom can also log people in through an OpenID Connect provider (Keycloak, Authentik, Entra ID…),
alongside passwords or instead of them, with roles mapped from the provider's groups. Existing
accounts are linked by email on their first SSO login. See [docs/SSO.md](docs/SSO.md) for the
settings, provider notes and troubleshooting.

### Email in development

`docker/docker-compose.yml` ships [Mailpit](https://mailpit.axllent.org/): it accepts
everything on port 1025 and delivers nothing, so you can read the real rendered mail at
<http://localhost:8025>. The templates live in `bloom/templates/email/`. Mailpit and Postgres
are published on `127.0.0.1` only (the inbox contains password-reset links); to reach them from
another machine, use an SSH tunnel rather than opening the ports.

## API overview

Everything is served under `/api/v1` (`/health` stays at the root, for container healthchecks).
For the full list of endpoints and their schemas, use the **interactive Swagger docs at
[`/docs`](http://localhost:8000/docs)** — the fastest way to explore the API.

Bloom is a **shared log**: any authenticated user reads everything and can add beans, create or
use recipes for any bean, brew from any bean and taste any brew; only a row's creator (or an
admin) may edit or delete it. A **bean is the coffee**, each bag you buy is a **lot**, and an
optional **recipe** is reusable preparation intent. A brew stores its own values even when it
starts from a recipe. The web UI can also save a brew's reusable preparation values as a new,
independent recipe, and each user can star personal favorites without changing the shared recipe.
See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the data model.

## Development

Run the API and the web UI from source (Postgres still comes from Compose). Needs Python 3.12+
with [`uv`](https://docs.astral.sh/uv/) and Node (via `nvm`):

```bash
# Postgres only
docker compose -f docker/docker-compose.yml up -d db

# API — http://localhost:8000, docs at /docs
uv sync
uv run fastapi dev

# Web UI — http://localhost:5173, proxies /api to the API
cd frontend && npm install && npm run dev
```

The dev server runs on its own origin, so the API allows it through CORS via `FRONTEND_HOST`;
point the proxy at another API with `BLOOM_API_URL`. `fastapi dev` auto-reloads;
`fastapi run` is the production entrypoint. Neither needs a path — `entrypoint` in
`pyproject.toml` points them at `bloom.main:app`.

- **Tests**: `uv run pytest`. Domain unit tests run without a database; API tests build a
  disposable `bloom_test` database on the running Postgres.
- **Generated client**: the UI's API client is generated from the schema. After changing a
  route or a schema, regenerate both (CI fails on drift):

  ```bash
  uv run python scripts/dump_openapi.py            # writes openapi.json at the repo root
  cd frontend && npm run generate-client           # regenerates src/client from it
  ```

- **Build the image**: `docker build -t bloom:local .`. One image compiles the SPA in a Node
  stage and FastAPI serves it from its own origin, so the UI uses **relative** URLs and the same
  image works at `localhost`, on a LAN IP, or behind a reverse proxy — no rebuild, no CORS setup.
  Point it at any Postgres with `POSTGRES_SERVER`.

## Architecture

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the data model, the
`routes → services → repositories → db` layering rule, and the design decisions;
[`frontend/README.md`](frontend/README.md) for the web stack and how to add a page.

## Status

Backend API and data layer are implemented (users/auth, beans, lots, recipes, brews, tastings,
lookups), and the web UI covers all of them. Password reset works over email; sign-up does not
exist yet (the UI shows that screen but leaves it inert), and admins create accounts.

## License

Bloom is licensed under the **GNU Affero General Public License v3.0 or later** — see
[`LICENSE`](LICENSE). You can use, modify and self-host it freely; but if you run a modified
version as a network service, you must offer that version's source to its users.
