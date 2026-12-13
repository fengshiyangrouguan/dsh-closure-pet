import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'agy-closure-pet';
const TARGET = join(homedir(), '.gemini', 'config', 'plugins', NAME);
const DATA = join(homedir(), '.gemini', 'config', NAME);
const action = (process.argv[2] || 'install').toLowerCase();

if (action === 'uninstall') {
  if (existsSync(TARGET)) {
    if (lstatSync(TARGET).isSymbolicLink()) throw new Error('Refusing to remove symlink: ' + TARGET);
    rmSync(TARGET, { recursive: true, force: true });
    console.log('Removed ' + TARGET);
  }
  if (process.argv.includes('--purge-data') && existsSync(DATA)) rmSync(DATA, { recursive: true, force: true });
  process.exit(0);
}
if (action !== 'install') { console.error('Usage: install.mjs [install|uninstall] [--purge-data]'); process.exit(1); }
if (!existsSync(join(ROOT, 'client', 'client.js'))) throw new Error('Run `npm run build:client` first.');

mkdirSync(TARGET, { recursive: true });
for (const rel of ['plugin.json', 'package.json', 'LICENSE', 'NOTICE.md', 'README.md', 'assets', 'client', 'sidecars']) {
  const src = join(ROOT, rel);
  if (existsSync(src)) cpSync(src, join(TARGET, rel), { recursive: true, force: true });
}
// package.json in target: strip devDependencies so nothing needs installing
const pj = join(TARGET, 'package.json');
const pkg = JSON.parse(readFileSync(pj, 'utf8'));
delete pkg.devDependencies; delete pkg.scripts;
writeFileSync(pj, JSON.stringify(pkg, null, 2) + '\n');

const mf = join(TARGET, 'sidecars', 'closure_pet', 'sidecar.json');
if (process.platform === 'win32' && process.execPath.toLowerCase().endsWith('node.exe')) {
  const m = JSON.parse(readFileSync(mf, 'utf8'));
  m.command = process.execPath;
  writeFileSync(mf, JSON.stringify(m, null, 2) + '\n');
}
console.log('Installed ' + NAME + ' -> ' + TARGET);
