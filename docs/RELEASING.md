# Releasing

The version lives in five places and they must agree: `pyproject.toml`, `uv.lock`, the image
tag in `docker/docker-compose.yml`, `openapi.json`, and `frontend/package.json` (with its
`package-lock.json`). Bump `pyproject.toml`, then run `uv lock` and
`uv run python scripts/dump_openapi.py` to refresh the derived ones — a stale `uv.lock` fails the
Docker build, which runs `uv sync --frozen`.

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
