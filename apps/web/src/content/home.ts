export const homeBlueprint = [
  { label: 'apps/', level: 0, color: 'teal', dir: true },
  { label: 'web/', level: 1, color: 'teal' },
  { label: 'api/', level: 1, color: 'coral' },
  { label: 'packages/', level: 0, color: 'indigo', dir: true },
  { label: 'db/', level: 1, color: 'indigo' },
  { label: 'i18n/', level: 1, color: 'amber' },
  { label: 'config-typescript/', level: 1, color: 'ghost' },
  { label: 'turbo.json', level: 0, color: 'ghost' },
  { label: 'pnpm-workspace.yaml', level: 0, color: 'ghost' },
  { label: 'package.json', level: 0, color: 'ghost' },
] as const;

export const pipelineStages = [
  { id: 'install', icon: '⎔', command: 'pnpm install' },
  { id: 'lint', icon: '◇', command: 'pnpm lint' },
  { id: 'build', icon: '⬡', command: 'pnpm build' },
  { id: 'check', icon: '△', command: 'pnpm typecheck' },
  { id: 'run', icon: '→', command: 'pnpm dev' },
] as const;

export const featureItems = [
  'workspaceProtocols',
  'sharedI18nPackage',
  'typedApiSample',
  'parallelExecution',
  'reusableConfig',
  'starterReadyStructure',
] as const;

export const quickstartItems = [
  { id: 'cloneRepo', command: 'git clone <repo> && pnpm i' },
  { id: 'startDeveloping', command: 'pnpm dev' },
  { id: 'verifyGraph', command: 'pnpm build && pnpm typecheck' },
] as const;

export const homePackages = [
  {
    id: 'web',
    title: 'apps/web',
    tone: 'teal',
  },
  {
    id: 'api',
    title: 'apps/api',
    tone: 'coral',
  },
  {
    id: 'db',
    title: 'packages/db',
    tone: 'indigo',
  },
  {
    id: 'i18n',
    title: 'packages/i18n',
    tone: 'amber',
  },
] as const;

export const graphNodes = [
  { label: 'apps/web', color: '#2a7c6f', r: 30 },
  { label: 'apps/api', color: '#d4654a', r: 26 },
  { label: 'packages/db', color: '#5b6abf', r: 28 },
  { label: 'packages/i18n', color: '#c4922a', r: 24 },
  { label: 'packages/config-typescript', color: '#b0aaa2', r: 18 },
  { label: 'turbo', color: '#3d3a36', r: 22 },
] as const;

// Pairs of `graphNodes` indexes. Between two workspaces, the first one lists
// the second in its package.json. Turbo runs the tasks of the apps and packages.
export const graphEdges = [
  [0, 1],
  [0, 3],
  [0, 4],
  [1, 2],
  [1, 4],
  [2, 4],
  [3, 4],
  [5, 0],
  [5, 1],
  [5, 2],
  [5, 3],
] as const;
