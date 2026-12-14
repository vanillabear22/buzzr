// Собирает dist/sea/buzzr.exe (Node SEA) из dist/client (после `vite build`) и бандлов сервера.
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import process from 'node:process';
import { Resvg } from '@resvg/resvg-js';
import { build } from 'esbuild';
import { inject } from 'postject';
import * as ResEdit from 'resedit';

const out = resolve('dist/sea');
const clientDir = resolve('dist/client');
const exe = join(out, process.platform === 'win32' ? 'buzzr.exe' : 'buzzr');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const bundle = (entry, file) =>
  build({
    entryPoints: [entry],
    outfile: join(out, file),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node24',
    // необязательные нативные ускорители ws: без них ws работает
    external: ['bufferutil', 'utf-8-validate'],
    // import.meta.url нужен только вне SEA (см. PackService.startWorker)
    logOverride: { 'empty-import-meta': 'silent' },
  });
await bundle('src/server/main.ts', 'server.cjs');
await bundle('src/server/services/siq-worker.ts', 'siq-worker.cjs');

const assets = { 'siq-worker.cjs': join(out, 'siq-worker.cjs') };
for (const entry of readdirSync(clientDir, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = join(entry.parentPath, entry.name);
  assets[`client/${relative(clientDir, file).replaceAll('\\', '/')}`] = file;
}

const config = join(out, 'sea-config.json');
const blob = join(out, 'sea-prep.blob');
writeFileSync(config, JSON.stringify({ main: join(out, 'server.cjs'), output: blob, disableExperimentalSEAWarning: true, assets }, null, 2));
execFileSync(process.execPath, ['--experimental-sea-config', config], { stdio: 'inherit' });

copyFileSync(process.execPath, exe);
await inject(exe, 'NODE_SEA_BLOB', readFileSync(blob), {
  sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
  ...(process.platform === 'darwin' ? { machoSegmentName: 'NODE_SEA' } : {}),
});

if (process.platform === 'win32') {
  // иконка из public/icon.svg — единственного источника иконки; после postject, чтобы LIEF не разбирал вывод resedit
  const svg = readFileSync('public/icon.svg');
  const icons = [16, 24, 32, 48, 64, 256].map((size) =>
    ResEdit.Data.RawIconItem.from(new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng(), size, size, 32),
  );
  const pe = ResEdit.NtExecutable.from(readFileSync(exe), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(pe);
  const [group] = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, icons);
  res.outputResource(pe);
  const bytes = Buffer.from(pe.generate());

  // подсистема PE: CONSOLE (3) → WINDOWS_GUI (2), чтобы exe не открывал консоль; поле Subsystem — смещение 68 от начала optional header
  const subsystem = bytes.readUInt32LE(0x3c) + 24 + 68;
  if (bytes.readUInt16LE(subsystem) !== 3) throw new Error('unexpected PE subsystem in node.exe');
  bytes.writeUInt16LE(2, subsystem);
  writeFileSync(exe, bytes);
}
