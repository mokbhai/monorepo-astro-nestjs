FROM node:22-slim AS build

WORKDIR /repo

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

# The Corepack bundled with node:22-slim predates the pinned pnpm and can fail
# to verify its registry signature. Install the same Corepack that CI pins so
# container builds resolve the packageManager version deterministically.
RUN npm install --global corepack@0.34.7 && corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
# The local workspace packages apps/api depends on.
COPY packages packages

# apps/api's postinstall runs `prisma generate` directly against its own
# schema, so the schema must exist on disk before `pnpm install` below
# (which triggers that hook) — the rest of the source tree isn't copied
# until after the install layer, to keep dependency resolution cached
# independent of source changes.
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/prisma.config.ts

RUN pnpm install --frozen-lockfile

COPY . .

# Once the rest of the workspace (apps/web, apps/web-host, ...) lands on disk,
# pnpm's automatic pre-run dependency check (`verify-deps-before-run`, on by
# default) notices those importers now exist and silently re-installs the
# full workspace before `turbo` runs. That implicit re-install is not
# `--frozen-lockfile` on its own, so make one explicit here: it's a no-op
# when the manifests and lockfile already agree, and it fails loudly instead
# of silently re-resolving against a stale lockfile if they ever don't.
RUN pnpm install --frozen-lockfile \
 && pnpm turbo build --filter=@workspace-starter/api... \
 && pnpm deploy --legacy --filter @workspace-starter/api --prod /app

# `pnpm deploy` rebuilds /app/node_modules from the content-addressable store,
# which discards the Prisma Client generated during the build. The generator
# has no custom output, so regenerate it inside the deployed tree, against
# the app's own schema (deployed to /app since apps/api is the deploy root
# here). No DATABASE_URL is needed: `generate` never connects to a database,
# and `apps/api`'s prisma.config.ts falls back to a placeholder connection
# string on its own when the variable is unset.
RUN cd -P /app \
 && PATH="$PWD/node_modules/.bin:$PATH" prisma generate

FROM node:22-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

COPY --from=build --chown=node:node /app /app
COPY --chown=node:node --chmod=755 apps/api/docker-entrypoint.sh /usr/local/bin/api-entrypoint

USER node

EXPOSE 3001

CMD ["/usr/local/bin/api-entrypoint"]
