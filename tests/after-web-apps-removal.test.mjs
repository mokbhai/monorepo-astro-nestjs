import test from 'node:test';
import assert from 'node:assert/strict';
import { access, cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { rootDir } from './helpers/repository.mjs';

const execFileAsync = promisify(execFile);

const SKIPPED_DIRECTORIES = ['.git', '.turbo', 'dist', 'node_modules'];

// Runs the real command on a copy of this repository, then every root test the
// resulting `package.json` still lists, so a root test added later that needs a
// removed web app fails here. `pnpm template:remove-web-apps` also deletes this
// file, which is what stops the copy from running it again.
test('root tests pass in a copy of the repository after the web apps are removed', async () => {
  const sourceRoot = fileURLToPath(rootDir);
  const tempDir = await mkdtemp(path.join(tmpdir(), 'after-web-removal-'));
  const repoDir = path.join(tempDir, 'repo');

  // `node --test` marks its children with NODE_TEST_CONTEXT; a nested
  // `node --test` that inherits it skips its files and exits 0.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = (command, args) =>
    execFileAsync(command, args, {
      cwd: repoDir,
      env,
      maxBuffer: 64 * 1024 * 1024,
    }).catch((error) => {
      assert.fail(
        `${command} ${args.join(' ')} failed:\n${error.stdout}\n${error.stderr}`,
      );
    });

  try {
    await cp(sourceRoot, repoDir, {
      recursive: true,
      filter: (source) =>
        !path
          .relative(sourceRoot, source)
          .split(path.sep)
          .some((part) => SKIPPED_DIRECTORIES.includes(part)),
    });

    await run('pnpm', ['install', '--frozen-lockfile']);
    await run('pnpm', ['template:remove-web-apps', '--', '--yes']);

    for (const appName of ['web', 'secondary-web', 'web-host']) {
      await assert.rejects(access(path.join(repoDir, 'apps', appName)), {
        code: 'ENOENT',
      });
    }

    const { scripts } = JSON.parse(
      await readFile(path.join(repoDir, 'package.json'), 'utf8'),
    );
    const rootTests = scripts.test.match(/^node --test (.+) && turbo test$/);
    assert.ok(rootTests, `unexpected root test script: ${scripts.test}`);
    const testFiles = rootTests[1].split(' ');
    assert.ok(testFiles.includes('tests/repository-guardrails.test.mjs'));
    assert.ok(
      !testFiles.includes('tests/after-web-apps-removal.test.mjs'),
      'this test must not run itself in the copy',
    );

    const { stdout } = await run('node', [
      '--test',
      '--test-reporter=tap',
      ...testFiles,
    ]);
    assert.match(stdout, /^# pass [1-9]\d*$/m);
    assert.match(stdout, /^# fail 0$/m);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
