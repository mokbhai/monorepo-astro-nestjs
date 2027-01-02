# TurboRepo Guide

## What TurboRepo Is Handling

TurboRepo runs tasks across the workspace, respects dependency order, and caches work when possible.

The task graph is configured in [turbo.json](../../turbo.json).

## Root Commands

```bash
pnpm dev
pnpm build
pnpm typecheck
pnpm lint
pnpm test
```

These commands map to Turbo tasks that run in the relevant apps and packages.

## Important Task Behavior

- `build` depends on upstream package builds.
- `dev` is persistent and uncached.
- `typecheck` runs across workspaces that define it.
- `test` runs after the workspace's own `build`, which runs after its upstream builds.

A `test` script must not build its own workspace. Turbo runs tests in parallel, so a rebuild can delete a `dist/` folder that another task is reading.

## Filtering

Turbo works well with PNPM filters:

```bash
pnpm --filter @workspace-starter/web build
pnpm --filter @workspace-starter/secondary-web build
pnpm --filter @workspace-starter/web-host typecheck
pnpm --filter @workspace-starter/api typecheck
```

The `db`, `i18n`, and `web-host` tests import their own `dist/`, which a PNPM filter does not build. Run the tests of one workspace through Turbo, so they never fail on a missing build or test an old one:

```bash
pnpm turbo test --filter=@workspace-starter/db
```

Use filtering when you want to focus on one workspace during development without losing the shared monorepo setup. Shared packages under `packages/` are filter targets too — see [pnpm-workspace.md](./pnpm-workspace.md).

## When To Add A Turbo Task

Add a task when multiple workspaces should share a workflow, such as:

- build
- typecheck
- lint
- test
- code generation
