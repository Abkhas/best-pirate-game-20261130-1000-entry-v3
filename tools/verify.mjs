// Local pre-submit verification for EMBERCHART. It runs the hand-in twice, rebuilds the
// dossier with the vendored library, and checks the gate's file rules, references, syntax and
// the four screenshots. Writes checks.json: 8 checks, each with a pass and a plain detail.

import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { buildDossier } from '../vendor/makefun-game.ts';

const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const out = join(root, 'out');
const gameDir = join(root, 'game');
const shotsDir = join(root, 'screenshots');
const kitVendor = resolve(root, '..', 'pirate', 'best-pirate-game-20261130-1000-kit', 'starter', 'vendor', 'makefun-game.ts');
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const checks = [];
function check(name, pass, detail) {
  checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name} — ${detail}`);
}

// 1 — the hand-in program runs twice and writes identical bytes
let runOk = true;
let runDetail = '';
let firstBytes = null;
try {
  for (let i = 0; i < 2; i++) {
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    execFileSync(process.execPath, ['main.ts'], {
      cwd: root,
      env: { ...process.env, MAKEFUN_OUTPUT_DIR: 'out' },
      stdio: 'pipe',
      timeout: 30000,
    });
    const bytes = readFileSync(join(out, 'dossier.json'));
    if (i === 0) firstBytes = bytes;
    else if (!bytes.equals(firstBytes)) {
      runOk = false;
      runDetail = 'second run wrote different dossier bytes';
    }
  }
  if (runOk) runDetail = `two runs, exit 0, dossier ${(firstBytes.length / 1024).toFixed(0)} KiB each, identical`;
} catch (error) {
  runOk = false;
  runDetail = `main.ts failed: ${error.stderr?.toString().slice(0, 300) || error.message}`;
}
check('entrypoint_deterministic', runOk, runDetail);

// 2 — the dossier is exactly what buildDossier writes from the handed-in files
let dossierMatch = false;
let dossierDetail = '';
try {
  const rebuilt = buildDossier(out, caps);
  const written = readFileSync(join(out, 'dossier.json'));
  dossierMatch = Buffer.from(rebuilt).equals(written);
  dossierDetail = dossierMatch
    ? 'byte-for-byte equal to a fresh buildDossier of out/game and out/screenshots'
    : 'rebuilt dossier differs';
} catch (error) {
  dossierDetail = error.message;
}
check('dossier_matches_library', dossierMatch, dossierDetail);

// 3 — four screenshots, valid names, sizes and whole JPEGs/PNGs
const shotNames = existsSync(shotsDir)
  ? readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort()
  : [];
const shotIssues = [];
const shotInfo = [];
for (const name of shotNames) {
  const path = join(shotsDir, name);
  const st = lstatSync(path);
  const bytes = readFileSync(path);
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!st.isFile()) shotIssues.push(`${name}: not a regular file`);
  if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) shotIssues.push(`${name}: bad name`);
  if (!isJpeg && !isPng) shotIssues.push(`${name}: not a whole JPEG/PNG`);
  if (st.size > caps.screenshots.max_bytes) shotIssues.push(`${name}: ${st.size} bytes over 256 KiB`);
  shotInfo.push({ name, bytes: st.size, format: isJpeg ? 'JPEG' : 'PNG' });
}
if (shotNames.length < 3 || shotNames.length > 4) shotIssues.push(`${shotNames.length} images (needs 3 to 4)`);
const shotPass = shotIssues.length === 0;
check(
  'screenshots_files',
  shotPass,
  shotPass
    ? `${shotNames.length} images, all JPEG under 256 KiB (${shotNames.map((n) => `${n} ${Math.round(statSync(join(shotsDir, n)).size / 1024)}k`).join(', ')})`
    : shotIssues.join('; '),
);

// 4 — screenshot dimensions
function dimensions(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i < bytes.length - 8) {
      if (bytes[i] !== 0xff) { i++; continue; }
      while (bytes[i] === 0xff) i++;
      const marker = bytes[i++];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { h: bytes.readUInt16BE(i + 3), w: bytes.readUInt16BE(i + 5) };
      }
      const len = bytes.readUInt16BE(i);
      i += len;
    }
    return null;
  }
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) };
  }
  return null;
}
const dimIssues = [];
const dims = [];
for (const { name } of shotInfo) {
  const dim = dimensions(readFileSync(join(shotsDir, name)));
  if (!dim) { dimIssues.push(`${name}: unreadable dimensions`); continue; }
  dims.push(`${name} ${dim.w}×${dim.h}`);
  const longSide = Math.max(dim.w, dim.h);
  const shortSide = Math.min(dim.w, dim.h);
  if (longSide > 1280) dimIssues.push(`${name}: long side ${longSide} > 1280`);
  if (shortSide < 480) dimIssues.push(`${name}: short side ${shortSide} < 480`);
}
check('screenshots_dimensions', dimIssues.length === 0, dimIssues.length ? dimIssues.join('; ') : dims.join('; '));

// 5 — game/ file caps, symlinks and index.html
const capIssues = [];
let fileCount = 0;
let dirCount = 0;
let totalBytes = 0;
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const rel = path.slice(gameDir.length + 1).split(sep).join('/');
    if (rel.length > caps.game_path_max_bytes) capIssues.push(`${rel}: path too long`);
    if (entry.isSymbolicLink()) capIssues.push(`${rel}: symlink`);
    else if (entry.isDirectory()) { dirCount++; walk(path); }
    else if (entry.isFile()) { fileCount++; totalBytes += statSync(path).size; }
    else capIssues.push(`${rel}: special file`);
  }
};
walk(gameDir);
if (fileCount + dirCount > caps.game_max_files) capIssues.push(`${fileCount + dirCount} entries > 993`);
if (totalBytes > caps.game_max_bytes) capIssues.push(`${totalBytes} bytes > 48 MiB`);
const index = join(gameDir, 'index.html');
if (!existsSync(index)) capIssues.push('index.html missing');
else if (statSync(index).size > 1048576) capIssues.push('index.html over 1 MiB');
check(
  'game_file_caps',
  capIssues.length === 0,
  capIssues.length ? capIssues.slice(0, 5).join('; ') : `${fileCount} files + ${dirCount} directories, ${(totalBytes / 1024).toFixed(0)} KiB, index.html ${statSync(index).size} bytes`,
);

// 6 — every reference is local; nothing loads over the network
const refIssues = [];
const html = readFileSync(index, 'utf8');
const htmlRefs = [...html.matchAll(/(?:src|href)\s*=\s*"([^"]+)"/gi)].map((m) => m[1]);
const jsFiles = readdirSync(join(gameDir, 'src')).filter((f) => f.endsWith('.js')).map((f) => `src/${f}`);
const visited = new Set();
function walkModule(rel) {
  if (visited.has(rel)) return;
  visited.add(rel);
  const file = join(gameDir, rel);
  if (!existsSync(file)) return;
  const code = readFileSync(file, 'utf8');
  for (const m of code.matchAll(/(?:import|export)\s[^'"]*from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1] || m[2];
    if (!spec || spec.startsWith('node:') || spec.startsWith('data:')) continue;
    if (/^[a-z]+:/i.test(spec) || spec.startsWith('//')) { refIssues.push(`${rel}: external import ${spec}`); continue; }
    if (!spec.startsWith('./') && !spec.startsWith('../')) { refIssues.push(`${rel}: bare import ${spec}`); continue; }
    const target = resolve(dirname(file), spec);
    if (!target.startsWith(gameDir + sep)) { refIssues.push(`${rel}: import climbs out of game/`); continue; }
    if (!existsSync(target)) { refIssues.push(`${rel}: import ${spec} does not resolve`); continue; }
    walkModule(relative(gameDir, target).split(sep).join('/'));
  }
  for (const m of code.matchAll(/https?:\/\/[^\s'"`)]+/g)) refIssues.push(`${rel}: network URL ${m[0]}`);
}
for (const ref of htmlRefs) {
  if (ref.startsWith('data:')) continue;
  if (/^[a-z]+:/i.test(ref) || ref.startsWith('//')) { refIssues.push(`index.html: external reference ${ref}`); continue; }
  const rel = ref.replace(/^\.\//, '').replace(/^\//, '');
  if (!existsSync(join(gameDir, rel))) refIssues.push(`index.html: ${ref} does not resolve`);
  else if (rel.endsWith('.js')) walkModule(rel);
}
for (const js of jsFiles) walkModule(js);
check(
  'references_local',
  refIssues.length === 0,
  refIssues.length ? refIssues.slice(0, 5).join('; ') : `${htmlRefs.length} page references + ${jsFiles.length} modules, all inside game/, no network URL`,
);

// 7 — every JavaScript file parses as an ES module
const parseIssues = [];
for (const js of jsFiles) {
  const code = readFileSync(join(gameDir, js), 'utf8');
  try {
    execFileSync(process.execPath, ['--input-type=module', '--check'], { input: code, stdio: 'pipe' });
  } catch (error) {
    parseIssues.push(`${js}: ${error.stderr?.toString().split('\n').slice(0, 2).join(' ')}`);
  }
}
for (const m of html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)) {
  try {
    execFileSync(process.execPath, ['--input-type=module', '--check'], { input: m[1], stdio: 'pipe' });
  } catch {
    parseIssues.push('inline module script does not parse');
  }
}
check('js_parses', parseIssues.length === 0, parseIssues.length ? parseIssues.join('; ') : `${jsFiles.length} modules parse as ES modules`);

// 8 — the entry's fixed pieces: license, untouched vendor library, complete file set
const essentialIssues = [];
const license = readFileSync(join(root, 'LICENSE'), 'utf8');
if (!/SPDX-License-Identifier:\s*MIT/.test(license)) essentialIssues.push('LICENSE is not MIT');
const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const vendor = join(root, 'vendor', 'makefun-game.ts');
if (!existsSync(vendor)) essentialIssues.push('vendor/makefun-game.ts missing');
else if (existsSync(kitVendor) && hash(vendor) !== hash(kitVendor)) essentialIssues.push('vendor/makefun-game.ts differs from the kit copy');
for (const required of ['main.ts', 'game/index.html', 'shots.json', 'screenshots/1-cover.jpg']) {
  if (!existsSync(join(root, required))) essentialIssues.push(`${required} missing`);
}
check(
  'entry_essentials',
  essentialIssues.length === 0,
  essentialIssues.length ? essentialIssues.join('; ') : 'MIT LICENSE, vendor library byte-identical to kit, main.ts + index.html + cover present',
);

const passed = checks.filter((c) => c.pass).length;
const report = {
  entry: 'EMBERCHART',
  generated: new Date().toISOString(),
  summary: `${passed}/${checks.length} PASS`,
  checks,
};
writeFileSync(join(root, 'checks.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`\n${passed}/${checks.length} PASS — checks.json written`);
process.exitCode = passed === checks.length ? 0 : 1;
