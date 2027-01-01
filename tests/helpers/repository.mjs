import { readdir, readFile } from 'node:fs/promises';

export const rootDir = new URL('../../', import.meta.url);

export const PRIVATE_REGISTRY_CREDENTIALS =
  /npm\.pkg\.github\.com|NODE_AUTH_TOKEN|node_auth_token|_authToken/;

export async function readText(relativePath) {
  return readFile(new URL(relativePath, rootDir), 'utf8');
}

export async function readJson(relativePath) {
  return JSON.parse(await readText(relativePath));
}

export async function listPackageJsonFiles(directory) {
  let entries;
  try {
    entries = await readdir(new URL(`${directory}/`, rootDir), {
      withFileTypes: true,
    });
  } catch (error) {
    // `template-workspace-changes` allows removing workspaces, so only a
    // genuinely missing directory is skipped, not any other failure.
    if (error?.code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${directory}/${entry.name}/package.json`);
}
