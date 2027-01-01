FROM node:22-slim AS build

WORKDIR /repo

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

# The Corepack bundled with node:22-slim predates the pinned pnpm and can fail
# to verify its registry signature. Install the same Corepack that CI pins so
# container builds resolve the packageManager version deterministically.
RUN npm install --global corepack@0.34.7 && corepack enable

# Resolve dependencies from the lockfile alone so this layer is cached
# independent of source changes and needs no per-app COPY lines. Adding a
# frontend or backend requires no edit to this Dockerfile.
COPY pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm fetch

COPY . .
RUN pnpm install --frozen-lockfile --offline

ARG PUBLIC_API_URL=
ARG PRIMARY_FRONTEND=web
ENV PUBLIC_API_URL=${PUBLIC_API_URL}
ENV PRIMARY_FRONTEND=${PRIMARY_FRONTEND}

# Build the host server, then build and stage every Astro frontend under
# apps/* into apps/web-host/sites (discovered automatically).
RUN pnpm turbo build --filter=@workspace-starter/web-host...
RUN node scripts/build-frontends.mjs

# `pnpm deploy` re-links @workspace-starter/api (a `workspace:*` dependency
# of web-host — see #20, the combined Astro/NestJS host) as a plain
# dependency of the deployed target rather than a workspace project, which
# subjects its `postinstall` to pnpm's build-script approval gate and fails
# with ERR_PNPM_IGNORED_BUILDS since it isn't in pnpm-workspace.yaml's
# `allowBuilds`. That postinstall only runs `prisma generate`, which the
# next RUN redoes anyway (`pnpm deploy` discards it regardless), so
# `--ignore-scripts` is safe here.
RUN pnpm deploy --legacy --filter @workspace-starter/web-host --prod --ignore-scripts /app

# `pnpm deploy` rebuilds /app/node_modules from the content-addressable store,
# which discards the Prisma Client generated during the build. The generator
# has no custom output, so regenerate it inside the deployed tree, against
# the api's own schema (deployed under node_modules/@workspace-starter/api,
# since web-host re-links its workspace dependency there rather than at the
# deploy root — see #20). No DATABASE_URL is needed: `generate` never
# connects to a database, and `apps/api`'s prisma.config.ts falls back to a
# placeholder connection string on its own when the variable is unset.
RUN cd -P /app/node_modules/@workspace-starter/api \
 && PATH="$PWD/node_modules/.bin:$PATH" prisma generate

FROM node:22-slim AS runtime

WORKDIR /app

ARG PRIMARY_FRONTEND=web
ENV HOST=0.0.0.0
ENV NODE_ENV=production
ENV PORT=4321
ENV PRIMARY_FRONTEND=${PRIMARY_FRONTEND}

COPY --from=build --chown=node:node /app /app
COPY --from=build --chown=node:node /repo/apps/web-host/sites /app/sites
COPY --chown=node:node --chmod=755 apps/web-host/docker-entrypoint.sh /usr/local/bin/web-host-entrypoint

USER node

EXPOSE 4321

CMD ["/usr/local/bin/web-host-entrypoint"]
