# Release Process

How QueueLess versions, names, tags, and ships releases.

## Semantic versioning

`MAJOR.MINOR.PATCH` — e.g. `2.0.0`

| Part  | Bump when |
|-------|-----------|
| MAJOR | Breaking changes (API contracts, data schema, auth model) |
| MINOR | New functionality, backward compatible |
| PATCH | Bug fixes only |

## Release naming

Format: **vX.Y.Z · Codename — Milestone**

- **Codenames** follow a single theme: **space** (never mix themes).
- **Milestones** are one word (exceptions: historical
  "Intelligent Collaboration" and "LAN Connectivity & UI Polish").

| Version | Codename | Milestone |
|---------|----------|-----------|
| v1.0.0  | Nova     | Sight     |
| v1.0.5  | Comet    | Alive     |
| v1.2.0  | Eclipse  | Crew      |
| v1.2.5  | Nebula   | Pulse     |
| v1.3.0  | Polaris  | Relay     |
| v1.3.5  | Zenith   | Intelligent Collaboration |
| v1.4.0  | Orion    | Beacon    |
| v1.4.5  | Pulsar   | Insight   |
| v1.5.0  | Quasar   | Forge     |
| v1.5.5  | Aurora   | Summit    |
| v1.6.0  | Cosmos   | LAN Connectivity & UI Polish |
| v1.6.5  | Sirius   | Clarity   |
| v1.7.0  | Helios   | Voice     |
| v1.8.0  | Kepler   | Orbit     |
| v1.8.5  | Lyra     | Grid      |
| v1.9.0  | Cygnus   | Tuning    |
| v1.9.5  | Vega     | Reception |
| v2.0.0  | Atlas    | Reach     |

> **Release status:** v1.0.0 Nova is designated as a pre-release.

No codename is reserved at the moment.

Display format for release titles:

```
🚀 QueueLess v2.0.0
Codename: Atlas — Reach
```

## Git tags

Signed annotated tags in the form `vX.Y.Z` only (`v2.0.0`). Never `latest`,
`release1`, `vFinal`, or build-suffixed tags.

```bash
git tag -s v2.0.0 -m "QueueLess v2.0.0 — Atlas (Reach)"
git push origin v2.0.0
```

## Branch strategy

```
feature/* ─┐
bugfix/*  ─┼─▶ release/vX.Y.Z ─▶ main ─▶ (tag vX.Y.Z)
docs/*    ─┘                      ▲
                       hotfix/* ──┘
```

- `main` is always deployable; Vercel, Render and the Firebase rules deploy from
  it. Changes reach it through a pull request.
- `release/vX.Y.Z` freezes scope — only fixes and docs land there.
- `hotfix/*` branches from `main` and merges back to it.
- `analytics`, `backend`, `database` and `frontend` follow `main`. Nothing goes
  live from them. Bring them up to date after a release.
- Finished branches are deleted after the merge.

## Release checklist

1. All CI green: backend tests, frontend build, analytics pipeline.
2. Version bumped in `frontend/package.json`, `backend/package.json`, both
   lock files and `frontend/src/config/release.js`, which feeds the footer
   and the printed report. `node scripts/check-release-consistency.mjs` checks
   them all.
3. `CHANGELOG.md` updated ([Keep a Changelog](https://keepachangelog.com)
   sections — Added / Changed / Improved / Fixed / Removed / Deprecated /
   Security / Documentation). Release notes ≠ changelog: full notes live in
   `docs/releases/vX.Y.Z.md`.
4. README release table updated; docs cross-checked.
5. Merge the pull request. If it holds several releases, choose **Create a merge
   commit**: a squash leaves one commit, and the earlier releases have none of
   their own to tag.
6. Verify production: Vercel build, Render deploy, Firebase rules current.
7. Tag the commit of each release, push the tags, and publish the GitHub Releases
   from the oldest to the newest, using the release-notes docs.
   `node scripts/check-release-consistency.mjs --tags` checks the tags.
8. Run **Actions > Publish GitHub Package** for the container image. It does not
   start by itself.

## Release cycle

Development → Alpha → Beta → RC → **Stable** → Patch → Maintenance
