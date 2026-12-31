import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const routes = require('../electron/lib/routes.cjs');

const enabledConfig = {
  routes: routes.BUILTIN_ROUTES.map((r) => ({ ...r, enabled: true })),
};

test('resolveRoutes keeps enabled built-ins and drops disabled/invalid entries', () => {
  const list = routes.resolveRoutes({
    routes: [
      ...routes.BUILTIN_ROUTES.map((r) => ({ ...r, enabled: r.id !== 'jsdelivr' })),
      { id: 'custom-1', name: '我的镜像', base: 'https://mirror.example.com/', kind: 'proxy', enabled: true, api: true },
      { id: 'custom-bad', name: 'bad', base: 'http://insecure.example.com', enabled: true },
      { id: 'custom-dup', name: 'dup', base: 'https://mirror.example.com', enabled: false },
      null,
    ],
  });
  assert.deepEqual(list.map((r) => r.id), ['direct', 'ghproxy', 'ghproxy2', 'custom-1']);
  const custom = list.find((r) => r.id === 'custom-1');
  assert.equal(custom.base, 'https://mirror.example.com');
  assert.equal(custom.custom, true);
  assert.equal(custom.api, true);
});

test('buildUpstreamUrl direct routes use official GitHub hosts', () => {
  const direct = routes.BUILTIN_ROUTES[0];
  assert.equal(routes.buildUpstreamUrl({ kind: 'api', path: '/repos/electron/electron' }, direct), 'https://api.github.com/repos/electron/electron');
  assert.equal(routes.buildUpstreamUrl({ kind: 'raw', owner: 'a', repo: 'b', ref: 'main', path: 'src/my file.js' }, direct), 'https://raw.githubusercontent.com/a/b/main/src/my%20file.js');
  assert.equal(routes.buildUpstreamUrl({ kind: 'web', owner: 'a', repo: 'b', suffix: '' }, direct), 'https://github.com/a/b');
  assert.equal(routes.buildUpstreamUrl({ kind: 'web', owner: 'a', repo: 'b', suffix: '/releases/tag/v1' }, direct), 'https://github.com/a/b/releases/tag/v1');
  assert.equal(routes.buildUpstreamUrl({ kind: 'avatar', login: 'octocat', size: 64 }, direct), 'https://avatars.githubusercontent.com/octocat?s=64');
  assert.equal(routes.buildUpstreamUrl({ kind: 'asset', owner: 'a', repo: 'b', tag: 'v1.0.0', file: 'app setup.exe' }, direct), 'https://github.com/a/b/releases/download/v1.0.0/app%20setup.exe');
});

test('buildUpstreamUrl proxy routes concatenate the prefix convention', () => {
  const proxy = routes.BUILTIN_ROUTES[1];
  assert.equal(routes.buildUpstreamUrl({ kind: 'api', path: '/repos/a/b/readme' }, proxy), 'https://gh-proxy.com/https://api.github.com/repos/a/b/readme');
  assert.equal(routes.buildUpstreamUrl({ kind: 'raw', owner: 'a', repo: 'b', ref: 'main', path: 'README.md' }, proxy), 'https://gh-proxy.com/https://raw.githubusercontent.com/a/b/main/README.md');
  assert.equal(routes.buildUpstreamUrl({ kind: 'web', owner: 'a', repo: 'b', suffix: '/issues' }, proxy), 'https://gh-proxy.com/https://github.com/a/b/issues');
  assert.equal(routes.buildUpstreamUrl({ kind: 'asset', owner: 'a', repo: 'b', tag: 'v1', file: 'x.zip' }, proxy), 'https://gh-proxy.com/https://github.com/a/b/releases/download/v1/x.zip');
  assert.equal(routes.buildUpstreamUrl({ kind: 'avatar', login: 'octocat', size: 64 }, proxy), 'https://gh-proxy.com/https://avatars.githubusercontent.com/octocat?s=64');
});

test('jsDelivr only serves public raw files, never private repos or commit SHAs', () => {
  const jsd = routes.BUILTIN_ROUTES[3];
  assert.equal(
    routes.buildUpstreamUrl({ kind: 'raw', owner: 'a', repo: 'b', ref: 'main', path: 'docs/a b.md' }, jsd),
    'https://gcore.jsdelivr.net/gh/a/b@main/docs/a%20b.md',
  );
  assert.equal(routes.buildUpstreamUrl({ kind: 'raw', owner: 'a', repo: 'b', ref: 'main', path: 'x', private: true }, jsd), null);
  assert.equal(routes.buildUpstreamUrl({ kind: 'raw', owner: 'a', repo: 'b', ref: 'abc123', path: 'x', refType: 'sha' }, jsd), null);
  assert.equal(routes.buildUpstreamUrl({ kind: 'api', path: '/x' }, jsd), null);
  assert.equal(routes.buildUpstreamUrl({ kind: 'web', owner: 'a', repo: 'b' }, jsd), null);
});

test('buildHeaders only attaches Authorization to the official direct route', () => {
  const direct = routes.BUILTIN_ROUTES[0];
  const proxy = routes.BUILTIN_ROUTES[1];
  const h1 = routes.buildHeaders('api', direct, { token: 'ghp_secret' });
  assert.equal(h1.Authorization, 'Bearer ghp_secret');
  assert.equal(h1.Accept, 'application/vnd.github+json');
  assert.equal(h1['X-GitHub-Api-Version'], '2022-11-28');

  const h2 = routes.buildHeaders('api', proxy, { token: 'ghp_secret' });
  assert.equal(h2.Authorization, undefined);
  assert.equal(h2['User-Agent'].startsWith('GitHarbor/'), true);

  const h3 = routes.buildHeaders('raw', direct, { token: 'ghp_secret' });
  assert.equal(h3.Authorization, undefined);
});

test('eligibleRoutes returns mirror candidates only for each resource kind', () => {
  const list = routes.resolveRoutes(enabledConfig);
  const apiRoutes = routes.eligibleRoutes(list, 'api', {}).map((r) => r.id);
  assert.deepEqual(apiRoutes, ['ghproxy']);

  const rawSha = routes.eligibleRoutes(list, 'raw', { owner: 'a', repo: 'b', ref: 'deadbeef', path: 'x', refType: 'sha' }).map((r) => r.id);
  assert.deepEqual(rawSha, ['ghproxy', 'ghproxy2']);

  const rawPublic = routes.eligibleRoutes(list, 'raw', { owner: 'a', repo: 'b', ref: 'main', path: 'x' }).map((r) => r.id);
  assert.deepEqual(rawPublic, ['ghproxy', 'ghproxy2', 'jsdelivr']);

  const webRoutes = routes.eligibleRoutes(list, 'web', { owner: 'a', repo: 'b', suffix: '' }).map((r) => r.id);
  assert.deepEqual(webRoutes, ['ghproxy', 'ghproxy2']);

  const assets = routes.eligibleRoutes(list, 'asset', { owner: 'a', repo: 'b', tag: 'v1', file: 'x.zip' }).map((r) => r.id);
  assert.deepEqual(assets, ['ghproxy', 'ghproxy2']);

  const avatars = routes.eligibleRoutes(list, 'avatar', { login: 'octocat' }).map((r) => r.id);
  assert.deepEqual(avatars, ['ghproxy']);
});

test('custom routes join non-API resources by default and API only when marked api-capable', () => {
  const list = routes.resolveRoutes({
    routes: [
      ...routes.BUILTIN_ROUTES.map((r) => ({ ...r, enabled: true })),
      { id: 'custom-a', name: 'A', base: 'https://a.example.com', kind: 'proxy', enabled: true, api: false },
      { id: 'custom-b', name: 'B', base: 'https://b.example.com', kind: 'proxy', enabled: true, api: true },
    ],
  });
  const api = routes.eligibleRoutes(list, 'api', {}).map((r) => r.id);
  assert.deepEqual(api, ['ghproxy', 'custom-b']);
  const raw = routes.eligibleRoutes(list, 'raw', { owner: 'o', repo: 'r', ref: 'main', path: 'x' }).map((r) => r.id);
  assert.deepEqual(raw, ['ghproxy', 'ghproxy2', 'jsdelivr', 'custom-a', 'custom-b']);
});

test('cacheKeyFor is stable and distinct per target', () => {
  assert.equal(routes.cacheKeyFor('api', { path: '/repos/a/b' }), 'api:/repos/a/b');
  assert.equal(routes.cacheKeyFor('raw', { owner: 'a', repo: 'b', ref: 'main', path: 'README.md' }), 'raw:a/b@main/README.md');
  assert.notEqual(
    routes.cacheKeyFor('raw', { owner: 'a', repo: 'b', ref: 'main', path: 'README.md' }),
    routes.cacheKeyFor('raw', { owner: 'a', repo: 'b', ref: 'dev', path: 'README.md' }),
  );
  assert.equal(routes.cacheKeyFor('avatar', { login: 'octocat', size: 64 }), 'avatar:octocat:64');
});

test('parseSmartInput recognizes GitHub URLs, shorthand and proxy-wrapped links', () => {
  assert.deepEqual(routes.parseSmartInput('https://github.com/electron/electron'), { type: 'repo', owner: 'electron', repo: 'electron', view: 'repo' });
  assert.deepEqual(routes.parseSmartInput('github.com/electron/electron/releases/tag/v37.10.3'), { type: 'repo', owner: 'electron', repo: 'electron', view: 'releases', releaseTag: 'v37.10.3' });
  assert.deepEqual(routes.parseSmartInput('electron/electron/issues/123'), { type: 'repo', owner: 'electron', repo: 'electron', view: 'issues', issueNumber: 123 });
  assert.deepEqual(routes.parseSmartInput('electron/electron/issues/new'), { type: 'repo', owner: 'electron', repo: 'electron', view: 'issues', issueAction: 'new' });
  assert.deepEqual(routes.parseSmartInput('https://github.com/electron/electron/pull/999'), { type: 'repo', owner: 'electron', repo: 'electron', view: 'issues', issuesTab: 'pulls', issueNumber: 999 });
  assert.deepEqual(routes.parseSmartInput('https://gh-proxy.com/https://github.com/electron/electron'), { type: 'repo', owner: 'electron', repo: 'electron', view: 'repo' });
  assert.deepEqual(routes.parseSmartInput('https://github.com/electron/electron/blob/main/docs/api/README.md'), {
    type: 'repo', owner: 'electron', repo: 'electron', view: 'files', ref: 'main', path: 'docs/api', openFile: 'docs/api/README.md',
  });
  assert.deepEqual(routes.parseSmartInput('https://github.com/electron/electron/tree/main/lib'), {
    type: 'repo', owner: 'electron', repo: 'electron', view: 'files', ref: 'main', path: 'lib',
  });
  // Non-GitHub URLs and plain search terms are rejected
  assert.equal(routes.parseSmartInput('https://example.com/a/b'), null);
  assert.equal(routes.parseSmartInput('react state management'), null);
  // owner/repo with extra segments resolves to the repository root (unknown subpage)
  assert.deepEqual(routes.parseSmartInput('too/many/slashes/here'), { type: 'repo', owner: 'too', repo: 'many', view: 'repo' });
  assert.equal(routes.parseSmartInput(''), null);
  assert.equal(routes.parseSmartInput('../../etc'), null);
});

test('parseSmartInput rejects invalid repo names', () => {
  assert.equal(routes.parseSmartInput('https://github.com/a'), null);
  assert.equal(routes.parseSmartInput('https://github.com/-bad/repo'), null);
  assert.equal(routes.parseSmartInput('https://github.com/a/..'), null);
});

test('parseLinkHeader and pageFromLink parse pagination', () => {
  const link = '<https://api.github.com/repositories/1/issues?state=open&per_page=15&page=2>; rel="next", <https://api.github.com/repositories/1/issues?state=open&per_page=15&page=9>; rel="last"';
  const parsed = routes.parseLinkHeader(link);
  assert.equal(parsed.next, 'https://api.github.com/repositories/1/issues?state=open&per_page=15&page=2');
  assert.equal(parsed.last, 'https://api.github.com/repositories/1/issues?state=open&per_page=15&page=9');
  assert.equal(routes.pageFromLink(parsed.next), 2);
  assert.equal(routes.pageFromLink(parsed.last), 9);
  assert.equal(routes.pageFromLink(null), null);
});
