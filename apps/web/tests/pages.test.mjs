import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { build } from 'astro';
import { JSDOM } from 'jsdom';

// The app's normal build renders pages on request, so build static ones here, in
// a separate directory. This goes through the real routing, which sets the locale.
const appDir = fileURLToPath(new URL('..', import.meta.url));
const pages = [
  { route: '/', file: 'index.html', locale: 'en' },
  { route: '/de/', file: 'de/index.html', locale: 'de' },
];
let outDir;

before(async () => {
  process.env.ASTRO_DEPLOY_TARGET = 'static';
  // Inside the app, so the build can resolve the app's dependencies.
  outDir = await mkdtemp(path.join(appDir, 'node_modules', '.pages-test-'));
  await build({ root: appDir, outDir, logLevel: 'error' });
});

after(async () => {
  if (outDir) await rm(outDir, { recursive: true, force: true });
});

for (const { route, file, locale } of pages) {
  test(`${route} is a complete HTML document`, async () => {
    const html = await readFile(path.join(outDir, file), 'utf8');
    const { document } = new JSDOM(html).window;
    const messages = JSON.parse(
      await readFile(
        path.join(appDir, 'src', 'locales', locale, 'home.json'),
        'utf8',
      ),
    );

    assert.match(html, /^\s*<!doctype html>/i);
    assert.equal(document.documentElement.lang, locale);

    // Browsers only look for the charset in the first 1024 bytes.
    const start = Buffer.from(html).subarray(0, 1024).toString();
    assert.match(start, /<meta charset="utf-8"/i);
    assert.match(
      document.querySelector('head > meta[name="viewport"]')?.content ?? '',
      /width=device-width/,
    );

    assert.equal(document.title, messages.meta.title);
    assert.equal(
      document.querySelector('head > meta[name="description"]')?.content,
      messages.meta.description,
    );
  });
}
