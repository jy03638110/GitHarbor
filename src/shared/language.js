/** File extension -> highlight.js language hint + human-friendly file type. */

const EXT_LANG = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  py: 'python', pyw: 'python', pyi: 'python',
  rs: 'rust', go: 'go', java: 'java',
  c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp', hxx: 'cpp',
  cs: 'csharp', rb: 'ruby', php: 'php', swift: 'swift', kt: 'kotlin', kts: 'kotlin',
  scala: 'scala', dart: 'dart', lua: 'lua', pl: 'perl', pm: 'perl', r: 'r',
  sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'bash', ps1: 'powershell',
  html: 'xml', htm: 'xml', xml: 'xml', svg: 'xml', xhtml: 'xml', vue: 'xml', svelte: 'xml',
  css: 'css', scss: 'scss', sass: 'scss', less: 'less',
  json: 'json', jsonc: 'json', json5: 'json', yaml: 'yaml', yml: 'yaml', toml: 'ini', ini: 'ini', cfg: 'ini', conf: 'ini', env: 'bash', properties: 'ini',
  md: 'markdown', markdown: 'markdown', mdx: 'markdown', rst: 'plaintext',
  sql: 'sql', graphql: 'graphql', gql: 'graphql', proto: 'protobuf',
  dockerfile: 'dockerfile', makefile: 'makefile', cmake: 'cmake', gradle: 'gradle',
  tex: 'latex', diff: 'diff', patch: 'diff', nginx: 'nginx', vim: 'vim', wasm: 'plaintext',
  hs: 'haskell', ex: 'elixir', exs: 'elixir', clj: 'clojure', erl: 'erlang',
  zig: 'plaintext', nim: 'plaintext', tf: 'ini', hcl: 'ini', bat: 'dos', cmd: 'dos',
};

const SPECIAL_FILES = {
  dockerfile: 'dockerfile',
  makefile: 'makefile',
  'cmakelists.txt': 'cmake',
  'cargo.toml': 'ini',
  'go.mod': 'plaintext',
  '.gitignore': 'bash',
  '.gitattributes': 'bash',
  '.editorconfig': 'ini',
  '.npmrc': 'ini',
  '.env': 'bash',
  'package.json': 'json',
};

export function languageFromPath(filePath) {
  const name = String(filePath || '').split('/').pop().toLowerCase();
  if (SPECIAL_FILES[name]) return SPECIAL_FILES[name];
  if (name.startsWith('dockerfile')) return 'dockerfile';
  if (name.startsWith('makefile')) return 'makefile';
  const idx = name.lastIndexOf('.');
  if (idx <= 0) return 'plaintext';
  const ext = name.slice(idx + 1);
  return EXT_LANG[ext] || 'plaintext';
}

const MIME_IMAGE = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  svg: 'image/svg+xml', ico: 'image/x-icon', bmp: 'image/bmp', avif: 'image/avif',
};

const MIME_AUDIO = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac' };
const MIME_VIDEO = { mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime', m4v: 'video/mp4' };

export function extOf(filePath) {
  const name = String(filePath || '').split('/').pop().toLowerCase();
  const idx = name.lastIndexOf('.');
  return idx <= 0 ? '' : name.slice(idx + 1);
}

export function previewKind(filePath) {
  const ext = extOf(filePath);
  if (MIME_IMAGE[ext]) return { type: 'image', mime: MIME_IMAGE[ext] };
  if (MIME_AUDIO[ext]) return { type: 'audio', mime: MIME_AUDIO[ext] };
  if (MIME_VIDEO[ext]) return { type: 'video', mime: MIME_VIDEO[ext] };
  if (ext === 'pdf') return { type: 'pdf', mime: 'application/pdf' };
  return { type: 'text' };
}

export function renderMime(filePath) {
  const ext = extOf(filePath);
  if (ext === 'svg') return 'image/svg+xml';
  return MIME_IMAGE[ext] || 'application/octet-stream';
}
