# PNPM Workspace Guide

## What PNPM Workspaces Are Doing Here

PNPM workspaces let the repository manage multiple apps and packages from one lockfile while keeping internal dependencies linked locally through `workspace:*`.

## Workspace Layout

- `apps/*` contains runnable applications (`web`, `secondary-web`, `web-host`, `api`).
- `packages/*` contains the shared libraries `@workspace-starter/db`, `@workspace-starter/i18n`, and `@workspace-starter/config-typescript`. They carry mechanism only — no database schemas, no domain types, no visual design — so an app's own data model and brand styling always live in the app.
- `@jainparichay/storage`, `@jainparichay/ai`, and `@jainparichay/ui` are not copied here. They are published from the separate [packages repo](https://github.com/JainParichay/packages).

The workspace is defined in [pnpm-workspace.yaml](../../pnpm-workspace.yaml).

## Optional Published Packages

Nothing in this repo needs a registry token. Adding one of the published `@jainparichay/*` libraries does, because GitHub Packages requires one even for public packages:

1. Add `@jainparichay:registry=https://npm.pkg.github.com` to [`.npmrc`](../../.npmrc).
2. Run `pnpm config set //npm.pkg.github.com/:_authToken <token>` with a `read:packages` token. Never put the token in the committed `.npmrc`.
3. Give CI and both Docker builds the token too.

## Useful Commands

```bash
pnpm install
pnpm --filter @workspace-starter/web dev
pnpm --filter @workspace-starter/secondary-web dev
pnpm --filter @workspace-starter/web-host start
pnpm --filter @workspace-starter/api dev
```

## Workspace Dependencies

Use `workspace:*` for internal (in-repo) packages:

```json
{
  "dependencies": {
    "@workspace-starter/api": "workspace:*",
    "@workspace-starter/i18n": "workspace:*",
    "@workspace-starter/db": "workspace:*"
  }
}
```

`workspace:*` keeps local package resolution explicit and makes refactors easier across the monorepo. `@workspace-starter/i18n` is ESM-only; `@workspace-starter/db` also ships a CommonJS `require()` entry, so `apps/api` can depend on it directly. `@workspace-starter/db` exports mechanism only (`createDatabaseClient`, `createPgAdapter`) — it ships no schema and no generated Prisma Client. A consuming app owns its own `prisma/schema.prisma` and runs `prisma generate` against it (this repo does so via `apps/api`'s `postinstall`; see `pnpm db:generate`).

## Catalogs

This starter uses PNPM catalogs in [pnpm-workspace.yaml](../../pnpm-workspace.yaml) for common dependency versions. Use `catalog:` when multiple workspaces should share the same version of a dependency.

## Adding A New Package

1. Create a new folder under `packages/`.
2. Add a `package.json` with a scoped name.
3. Add scripts for `build`, `typecheck`, or other tasks as needed.
4. Reference it from apps or other packages using `workspace:*`.

Extend `packages/config-typescript` if the package is TypeScript-based, and see [deployment.md](./deployment.md) if an Astro app depends on it at runtime.
