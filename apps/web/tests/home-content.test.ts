import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  graphEdges,
  graphNodes,
  homeBlueprint,
  homePackages,
} from '../src/content/home';
import de from '../src/locales/de/home.json';
import en from '../src/locales/en/home.json';

const repoDir = path.resolve(process.cwd(), '../..');

function isWorkspace(name: string) {
  return existsSync(path.join(repoDir, name, 'package.json'));
}

function workspacePathsIn(value: unknown) {
  return JSON.stringify(value).match(/\b(?:apps|packages)\/[\w-]+/g) ?? [];
}

describe('home page content', () => {
  it('only names workspaces that exist in the repo', () => {
    let parent = '';
    const blueprintPaths: string[] = [];
    for (const item of homeBlueprint) {
      if (item.level === 0) parent = item.label;
      else blueprintPaths.push(`${parent}${item.label}`.replace(/\/$/, ''));
    }

    const named = [
      ...blueprintPaths,
      ...workspacePathsIn([homePackages, graphNodes, en, de]),
    ];

    expect(named).toContain('packages/db');
    expect(named.filter((name) => !isWorkspace(name))).toEqual([]);
  });

  it('only draws graph edges for real dependencies', () => {
    const invented = graphEdges
      .map(([from, to]) => [graphNodes[from].label, graphNodes[to].label])
      .filter(([from, to]) => {
        if (from === 'turbo') return false;
        const readManifest = (name: string) =>
          JSON.parse(
            readFileSync(path.join(repoDir, name, 'package.json'), 'utf8'),
          );
        const manifest = readManifest(from);
        const dependencies = {
          ...manifest.dependencies,
          ...manifest.devDependencies,
        };
        return !(readManifest(to).name in dependencies);
      });

    expect(invented).toEqual([]);
  });
});
