import test from 'node:test';
import assert from 'node:assert/strict';
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const KNOWN_START_SCRIPT =
  'pnpm build && node scripts/build-frontends.mjs && pnpm --filter @workspace-starter/web-host start';

const WEB_ONLY_FILES = [
  'scripts/build-frontends.mjs',
  'tests/after-web-apps-removal.test.mjs',
  'tests/build-frontends.test.mjs',
  'tests/root-start-scripts.test.mjs',
  'tests/web-apps-guardrails.test.mjs',
];

const execFileAsync = promisify(execFile);

async function loadWebAppRemovalHelpers() {
  const moduleUrl = pathToFileURL(
    path.join(process.cwd(), 'scripts/template/remove-web-apps.mjs'),
  );
  return import(moduleUrl.href);
}

async function writeJson(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

async function createFixture() {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'starter-web-removal-'));

  await writeJson(path.join(tempDir, 'package.json'), {
    name: 'my-project',
    private: true,
    scripts: {
      dev: 'turbo dev',
      start: KNOWN_START_SCRIPT,
      'build:frontends': 'node scripts/build-frontends.mjs',
      'deploy:run': 'node scripts/deploy/run.mjs',
      test: 'node --test tests/root-start-scripts.test.mjs tests/setup-starter.test.mjs tests/remove-template-web-apps.test.mjs tests/repository-guardrails.test.mjs tests/web-apps-guardrails.test.mjs tests/build-frontends.test.mjs tests/after-web-apps-removal.test.mjs && turbo test',
      'template:remove-web-apps': 'node scripts/template/remove-web-apps.mjs',
    },
  });

  await mkdir(path.join(tempDir, 'tests'), { recursive: true });
  await mkdir(path.join(tempDir, 'scripts'), { recursive: true });
  for (const relativePath of WEB_ONLY_FILES) {
    await writeFile(path.join(tempDir, relativePath), 'export {};\n');
  }

  for (const appName of ['api', 'web', 'secondary-web', 'web-host']) {
    await mkdir(path.join(tempDir, 'apps', appName), { recursive: true });
    await writeJson(path.join(tempDir, 'apps', appName, 'package.json'), {
      name: `@workspace-starter/${appName}`,
    });
  }

  // Not copied from the repository: this suite also runs after the web apps are
  // removed, when the repository's own Compose file is already API-only.
  // `web-apps-guardrails.test.mjs` checks that the real file still matches.
  const { KNOWN_DOCKER_COMPOSE } = await loadWebAppRemovalHelpers();
  await writeFile(
    path.join(tempDir, 'docker-compose.yml'),
    KNOWN_DOCKER_COMPOSE,
  );

  return tempDir;
}

test('removeTemplateWebApps removes bundled web apps and rewrites root scripts', async () => {
  const tempDir = await createFixture();

  try {
    const { removeTemplateWebApps } = await loadWebAppRemovalHelpers();

    const stockDockerCompose = await readFile(
      path.join(tempDir, 'docker-compose.yml'),
      'utf8',
    );
    const webHostStart = stockDockerCompose.indexOf('  web-host:\n');
    const volumesBoundary = stockDockerCompose.indexOf(
      '\nvolumes:\n',
      webHostStart,
    );
    assert.notEqual(webHostStart, -1);
    assert.notEqual(volumesBoundary, -1);

    const result = await removeTemplateWebApps({ repoDir: tempDir });

    assert.deepEqual(result.removedDirectories, [
      'apps/web',
      'apps/secondary-web',
      'apps/web-host',
    ]);
    await access(path.join(tempDir, 'apps', 'api', 'package.json'));
    await assert.rejects(access(path.join(tempDir, 'apps', 'web')));
    await assert.rejects(access(path.join(tempDir, 'apps', 'secondary-web')));
    await assert.rejects(access(path.join(tempDir, 'apps', 'web-host')));

    const rootPackage = JSON.parse(
      await readFile(path.join(tempDir, 'package.json'), 'utf8'),
    );
    assert.equal(
      rootPackage.scripts.start,
      'pnpm build && pnpm --filter @workspace-starter/api start',
    );
    assert.equal(rootPackage.scripts['build:frontends'], undefined);
    assert.equal(
      rootPackage.scripts['deploy:run'],
      'node scripts/deploy/run.mjs',
    );
    assert.equal(rootPackage.scripts.dev, 'turbo dev');
    assert.equal(
      rootPackage.scripts['template:remove-web-apps'],
      'node scripts/template/remove-web-apps.mjs',
    );

    for (const relativePath of WEB_ONLY_FILES) {
      await assert.rejects(access(path.join(tempDir, relativePath)));
      assert.ok(
        !rootPackage.scripts.test.includes(relativePath),
        `test script should not run ${relativePath}`,
      );
    }
    assert.match(rootPackage.scripts.test, /tests\/setup-starter\.test\.mjs/);
    assert.match(
      rootPackage.scripts.test,
      /tests\/remove-template-web-apps\.test\.mjs/,
    );
    assert.match(
      rootPackage.scripts.test,
      /tests\/repository-guardrails\.test\.mjs/,
    );
    assert.match(rootPackage.scripts.test, /turbo test/);

    assert.equal(
      await readFile(path.join(tempDir, 'docker-compose.yml'), 'utf8'),
      `${stockDockerCompose.slice(0, webHostStart)}  api:\n    build:\n      context: .\n      dockerfile: apps/api/Dockerfile\n    environment:\n      NODE_ENV: production\n      PORT: 3001\n      CORS_ORIGIN: \${CORS_ORIGIN:-http://localhost:4321,http://127.0.0.1:4321}\n      DATABASE_URL: postgresql://postgres:postgres@postgres:5432/template_jp?schema=public\n    ports:\n      - '\${API_PORT:-3001}:3001'\n    depends_on:\n      postgres:\n        condition: service_healthy\n${stockDockerCompose.slice(volumesBoundary)}`,
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('removeTemplateWebApps dry run leaves files unchanged', async () => {
  const tempDir = await createFixture();

  try {
    const { removeTemplateWebApps } = await loadWebAppRemovalHelpers();

    const result = await removeTemplateWebApps({
      repoDir: tempDir,
      dryRun: true,
    });

    assert.equal(result.dryRun, true);
    assert.deepEqual(result.removedDirectories, [
      'apps/web',
      'apps/secondary-web',
      'apps/web-host',
    ]);
    await access(path.join(tempDir, 'apps', 'web', 'package.json'));

    const rootPackage = JSON.parse(
      await readFile(path.join(tempDir, 'package.json'), 'utf8'),
    );
    assert.match(rootPackage.scripts.start, /@workspace-starter\/web-host/);
    assert.equal(
      rootPackage.scripts['build:frontends'],
      'node scripts/build-frontends.mjs',
    );
    assert.match(
      rootPackage.scripts.test,
      /tests\/root-start-scripts\.test\.mjs/,
    );
    for (const relativePath of WEB_ONLY_FILES) {
      await access(path.join(tempDir, relativePath));
    }
    assert.match(
      await readFile(path.join(tempDir, 'docker-compose.yml'), 'utf8'),
      /apps\/web-host\/Dockerfile/,
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('removeTemplateWebApps refuses custom root scripts that reference removed web apps', async () => {
  const tempDir = await createFixture();

  try {
    const rootPackagePath = path.join(tempDir, 'package.json');
    const rootPackage = JSON.parse(await readFile(rootPackagePath, 'utf8'));
    rootPackage.scripts.start =
      'pnpm build && pnpm --filter @workspace-starter/web start';
    await writeJson(rootPackagePath, rootPackage);

    const { removeTemplateWebApps } = await loadWebAppRemovalHelpers();

    await assert.rejects(
      () => removeTemplateWebApps({ repoDir: tempDir }),
      /Refusing to remove web apps/,
    );
    await access(path.join(tempDir, 'apps', 'web', 'package.json'));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('removeTemplateWebApps refuses custom Docker compose files that reference removed web apps', async () => {
  const tempDir = await createFixture();

  try {
    const composePath = path.join(tempDir, 'docker-compose.yml');
    const stockCompose = await readFile(composePath, 'utf8');
    await writeFile(
      composePath,
      `${stockCompose}\nx-custom-web-host-ref: apps/web-host/Dockerfile\n`,
    );

    const { removeTemplateWebApps } = await loadWebAppRemovalHelpers();
    const packagePath = path.join(tempDir, 'package.json');
    const packageBefore = await readFile(packagePath, 'utf8');
    const composeBefore = await readFile(composePath, 'utf8');

    await assert.rejects(
      () => removeTemplateWebApps({ repoDir: tempDir }),
      /Refusing to remove web apps/,
    );
    assert.equal(await readFile(packagePath, 'utf8'), packageBefore);
    assert.equal(await readFile(composePath, 'utf8'), composeBefore);
    await access(path.join(tempDir, 'apps', 'web', 'package.json'));
    await access(path.join(tempDir, 'apps', 'web-host', 'package.json'));
    for (const relativePath of WEB_ONLY_FILES) {
      await access(path.join(tempDir, relativePath));
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('remove-web-apps CLI accepts the `--` separator that pnpm forwards', async () => {
  const tempDir = await createFixture();

  try {
    await execFileAsync('node', [
      'scripts/template/remove-web-apps.mjs',
      '--',
      '--yes',
      '--repo-dir',
      tempDir,
    ]);
    await assert.rejects(access(path.join(tempDir, 'apps', 'web-host')));
    await access(path.join(tempDir, 'apps', 'api', 'package.json'));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
