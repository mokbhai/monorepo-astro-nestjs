import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { removeTemplateWebApps } from '../scripts/template/remove-web-apps.mjs';
import {
  PRIVATE_REGISTRY_CREDENTIALS,
  listPackageJsonFiles,
  readJson,
  readText,
  rootDir,
} from './helpers/repository.mjs';

// Guardrails for the bundled web apps. `pnpm template:remove-web-apps` deletes
// this file together with those apps, so these tests read them unconditionally:
// while this file exists, a missing web app is a failure, never a skip. Checks
// that should outlive the web apps belong in `repository-guardrails.test.mjs`.

test('web-host uses the selected primary frontend at build time and runtime', async () => {
  const dockerfile = await readText('apps/web-host/Dockerfile');

  assert.match(dockerfile, /ARG PRIMARY_FRONTEND=web/);
  assert.match(dockerfile, /ENV PRIMARY_FRONTEND=\$\{PRIMARY_FRONTEND\}/);
  assert.doesNotMatch(dockerfile, /ENV PRIMARY_FRONTEND=web/);
});

test('frontends deploy through the web-host image, not their own', async () => {
  // Images are built for every apps/<name>/Dockerfile. Frontends are
  // aggregated behind web-host, so they ship no individual Dockerfile.
  assert.equal(
    await stat(new URL('apps/web/Dockerfile', rootDir))
      .then(() => true)
      .catch(() => false),
    false,
    'apps/web should not have its own Dockerfile (it is bundled by web-host)',
  );
  await stat(new URL('apps/web-host/Dockerfile', rootDir));
});

test('combined web-host image deploys API, frontend, and migration runtime dependencies', async () => {
  const [dockerfile, entrypoint, manifest] = await Promise.all([
    readText('apps/web-host/Dockerfile'),
    readText('apps/web-host/docker-entrypoint.sh'),
    readJson('apps/web-host/package.json'),
  ]);

  assert.equal(manifest.dependencies['@workspace-starter/api'], 'workspace:*');
  assert.equal(manifest.dependencies['@workspace-starter/web'], 'workspace:*');
  assert.match(
    dockerfile,
    /pnpm deploy --legacy --filter @workspace-starter\/web-host --prod --ignore-scripts \/app/,
  );
  assert.match(dockerfile, /COPY --from=build --chown=node:node \/app \/app/);
  assert.match(dockerfile, /CMD \["\/usr\/local\/bin\/web-host-entrypoint"\]/);
  const migrateIndex = entrypoint.indexOf('prisma migrate deploy');
  const hostIndex = entrypoint.indexOf('exec node /app/dist/server.js');
  assert.notEqual(migrateIndex, -1);
  assert.notEqual(hostIndex, -1);
  assert.ok(migrateIndex < hostIndex);
  // web-host re-links its @workspace-starter/api workspace dependency as a
  // plain dependency of the deploy root, so the api's own schema (and its
  // node_modules/.bin) land under node_modules/@workspace-starter/api
  // rather than at the deploy root itself.
  assert.match(entrypoint, /node_modules\/@workspace-starter\/api/);
  // `pnpm deploy` discards the Prisma Client generated during the build (it
  // re-links node_modules from the store), so the image must regenerate it
  // against the deployed tree — commit 81417a8's second defect was exactly
  // this step silently missing.
  assert.match(dockerfile, /prisma generate/);
});

test('web-host image build needs no private registry credentials', async () => {
  assert.doesNotMatch(
    await readText('apps/web-host/Dockerfile'),
    PRIVATE_REGISTRY_CREDENTIALS,
  );
});

async function isAstroApp(appName) {
  // Detect Astro apps structurally (presence of an astro config file) rather
  // than by name, so this keeps working if apps are added, renamed, or
  // removed. Match the filename pattern instead of enumerating extensions so
  // less common ones (`.mts`, `.cts`) are covered too.
  const appDirEntries = await readdir(new URL(`apps/${appName}/`, rootDir), {
    withFileTypes: true,
  }).catch(() => []);

  return appDirEntries.some(
    (entry) => entry.isFile() && /^astro\.config\./.test(entry.name),
  );
}

// `apps/web-host` serves other apps' built output out of its own deployed
// `node_modules`. Astro's SSR build externalizes the local `packages/*`
// libraries and `react`/`react-dom` rather than bundling them, and the built
// `dist/server` is copied under web-host's directory tree (see
// `scripts/build-frontends.mjs`), so Node resolves those bare imports from
// web-host's top-level `node_modules`. They must therefore be declared there.
//
// The embedded `@workspace-starter/api` is different: it is a real pnpm
// dependency and resolves its own dependencies (`@workspace-starter/db`
// included) from its own linkage, so mirroring those is not required.
//
// This mirror has silently drifted before, with `pnpm build`, `typecheck`,
// `test`, and CI all green, and only failed at container runtime.
test('web-host mirrors the local package, react, and react-dom dependencies that Astro SSR output externalizes from its deploy root', async () => {
  const appNames = (
    await readdir(new URL('apps/', rootDir), { withFileTypes: true })
  )
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((appName) => appName !== 'web-host');

  const sharedPackageNames = new Set(
    await Promise.all(
      (await listPackageJsonFiles('packages')).map(
        async (file) => (await readJson(file)).name,
      ),
    ),
  );
  const webHostManifest = await readJson('apps/web-host/package.json');
  const webHostDependencies = webHostManifest.dependencies ?? {};

  for (const appName of appNames) {
    if (!(await isAstroApp(appName))) {
      continue;
    }

    const manifest = await readJson(`apps/${appName}/package.json`);
    const dependencies = manifest.dependencies ?? {};

    for (const [dependencyName, version] of Object.entries(dependencies)) {
      const isResolvedFromWebHostDeployRoot =
        sharedPackageNames.has(dependencyName) ||
        dependencyName === 'react' ||
        dependencyName === 'react-dom';

      if (!isResolvedFromWebHostDeployRoot) {
        continue;
      }

      assert.equal(
        webHostDependencies[dependencyName],
        version,
        `apps/web-host must declare ${dependencyName}@${version} in dependencies ` +
          `(apps/${appName}'s Astro SSR output resolves it from web-host's own node_modules at runtime)`,
      );
    }
  }
});

test('remove-web-apps dry run matches the real repository without mutating it', async () => {
  const webOnlyFiles = [
    'scripts/build-frontends.mjs',
    'tests/after-web-apps-removal.test.mjs',
    'tests/build-frontends.test.mjs',
    'tests/root-start-scripts.test.mjs',
    'tests/web-apps-guardrails.test.mjs',
  ];
  const trackedFiles = ['package.json', 'docker-compose.yml', ...webOnlyFiles];
  const before = await Promise.all(trackedFiles.map(readText));

  const result = await removeTemplateWebApps({
    repoDir: fileURLToPath(rootDir),
    dryRun: true,
  });

  assert.equal(result.dryRun, true);
  assert.deepEqual(result.removedDirectories, [
    'apps/web',
    'apps/secondary-web',
    'apps/web-host',
  ]);
  // `replace` is only planned when the Compose file equals the stock one the
  // script knows, so this also catches drift between the two.
  assert.deepEqual(
    result.fileChanges.toSorted((a, b) =>
      a.relativePath.localeCompare(b.relativePath),
    ),
    [
      { relativePath: 'docker-compose.yml', action: 'replace' },
      ...webOnlyFiles.map((relativePath) => ({
        relativePath,
        action: 'delete',
      })),
    ],
  );
  assert.deepEqual(await Promise.all(trackedFiles.map(readText)), before);
  for (const relativePath of result.removedDirectories) {
    await stat(new URL(relativePath, rootDir));
  }
});
