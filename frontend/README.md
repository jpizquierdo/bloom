# Bloom — web UI

A React SPA for the Bloom API. The API client is **generated from the backend's OpenAPI
schema**, so the two never drift: change a route or a schema, regenerate, and TypeScript
tells you what broke.

## Stack

| | |
|---|---|
| Build | Vite + React 19 + TypeScript |
| Styling | Tailwind v4 + [shadcn/ui](https://ui.shadcn.com) (components are vendored in `src/components/ui` — edit them freely) |
| Routing | TanStack Router (file-based, type-safe) |
| Server state | TanStack Query |
| API client | `@hey-api/openapi-ts` → `src/client` (generated, do not edit) |
| Forms | react-hook-form + zod |

## Run it

```bash
npm install
npm run dev     # http://localhost:5173, proxying /api to http://localhost:8000
npm test        # unit tests (node --test, Node 24 runs the TypeScript directly)
npm run e2e     # browser tests; see E2E tests below
```

The API must be running, and must allow this origin — that is what `FRONTEND_HOST` does in the
backend's `.env`. Point the proxy at an API on another port with `BLOOM_API_URL=… npm run dev`.

Log in with the bootstrapped admin (`BLOOM_ADMIN_EMAIL` / `BLOOM_ADMIN_PASSWORD`); there is no
public sign-up.

## E2E tests

`e2e/` holds a few Playwright checks that CI runs in Chromium on every PR (the `e2e` job), at
1280×900 and with an iPhone 14 profile:

- **pages**: every page renders with no console errors and no sideways overflow, and phones get
  cards instead of tables;
- **brew flow**: a regular user adds a bean, a lot and a brew, then rates it; on a phone, the
  tab bar logs a brew and reaches the other pages; the timer fills in the times;
- **permissions**: nobody is offered Edit on someone else's rows, except an admin;
- **refetch**: coming back to the app refreshes the page, but never a form being filled in;
- **auth**: the login form, and an expired session returning to `/login` without an error toast.

They run against the API serving the built UI, as in the Docker image. Locally, with the API on
port 8000 started with `BLOOM_ADMIN_EMAIL` / `BLOOM_ADMIN_PASSWORD` (and `API_KEY_PEPPER`, or the
API-keys page is only a notice) on a throwaway database:

```bash
npx playwright install chromium   # once
npm run build && rm -rf ../bloom/static && cp -r dist ../bloom/static
npm run e2e                       # BLOOM_E2E_URL=… for another address
```

`e2e/global-setup.ts` logs in once per account and seeds through the API; logins are rate
limited (5 per account and 20 per client every 15 minutes), so restart the API if many local
runs trip it. Keep this suite to what would make the app unusable if it broke: form rules
belong in the unit tests (`src/**/*.test.ts`), and new UI is still checked by hand.

## How it ships

There is **no separate frontend image**. `docker build` at the repo root compiles this app in a
Node stage and copies `dist/` into the Python image, where FastAPI serves it from the API's own
origin. That is why the client's base URL is empty (`src/lib/api-config.ts`) and every request
goes to a relative `/api/v1/…`: one image works at any hostname, behind any reverse proxy, with
no rebuild. Set `VITE_API_URL` only if you want a build that targets an API somewhere else.

## Regenerate the API client

After any change to the backend's routes or schemas:

```bash
cd .. && uv run python scripts/dump_openapi.py   # refresh openapi.json
cd frontend && npm run generate-client           # rewrite src/client
npm run typecheck
```

## Layout

```
src/
  client/         generated API client + TanStack Query hooks (never hand-edited)
  components/
    ui/           shadcn primitives — yours to modify
    data/         DataTable, ResourceDialog, DeleteAlert, RowActions, Combobox… the CRUD kit
    layout/       sidebar, phone tab bar, user menu, theme toggle
    beans/        bean, lot and recipe dialogs
    brews/        shared brew and preparation fields, brew + tasting dialogs, diagnostics
  lib/            api client config, auth, formatting, domain constants
  routes/         file-based routes; everything under `_app` requires a login
```

## Adding a resource

The CRUD pieces are shared, so a new resource is one file in `src/routes/_app/`. Copy
`roasters/index.tsx` — the smallest complete example — and supply three things: the column
definitions, a zod form schema, and the generated query/mutation hooks. `DataTable`,
`ResourceDialog` and `DeleteAlert` handle the rest.

For a **detail page**, add a `$id.tsx` route beside `index.tsx` and make the list rows
navigate to it (`onRowClick`); `roasters/$roasterId.tsx`, `beans/$beanId.tsx` and
`brews/$brewId.tsx` are the examples. For a **long pick-list** (e.g. beans), use the
searchable `Combobox` (`components/data/combobox.tsx`) instead of a plain `Select`.
The brew list and detail page can create an independent recipe from reusable brew parameters;
both flows reuse `components/beans/recipe-dialog.tsx` rather than duplicating form behavior.
Recipe stars are personal to the current user; starred recipes sort first on the bean detail
page but are not treated as defaults.

Two API rules every page must respect:

- **Ownership.** Anyone reads everything; only the row's creator (or an admin) may edit or
  delete it. Use `canEdit(row, user)` from `lib/auth.ts` to drive `RowActions`.
- **Clearing a field on PATCH.** Build the body with `patchBody(values, CLEARABLE)` from
  `lib/format.ts`: a cleared nullable field is sent as `null`, so it is really emptied, and any
  other empty field is omitted, because the API rejects `null` for NOT NULL columns. Creates use
  `stripEmpty()`, which omits every empty field.

## Not implemented yet

`/signup` renders the full form, but the submit button is disabled: the API has no sign-up
endpoint. When it lands, swap the disabled button for the generated mutation.
