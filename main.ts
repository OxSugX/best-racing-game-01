// Velocity Rush — hand-in program (Node 22, standard library only).
//
// Copies game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json with buildDossier from the vendored make.fun library.
// Deterministic: entries are walked in sorted order, every directory under
// /output is chmod 0755 the moment it is created (the grader reads folders
// while the program runs), every file is chmod 0644, and no timestamp or
// random value ever reaches /output — two runs write identical bytes.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Make a directory and set its mode at once, so it is never unreadable. */
function makeDir(path: string): void {
  mkdirSync(path, { recursive: true });
  chmodSync(path, 0o755);
}

/**
 * Copy a tree in sorted order, plain files and directories only. Symlinks
 * are refused (the gate wants plain files). Directories get 0755 the moment
 * they are created; files get 0644 once written.
 */
function copyTree(src: string, dst: string): void {
  makeDir(dst);
  const entries = readdirSync(src, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    const from = join(src, entry.name);
    const to = join(dst, entry.name);
    if (entry.isDirectory()) {
      copyTree(from, to);
    } else if (entry.isFile()) {
      writeFileSync(to, readFileSync(from));
      chmodSync(to, 0o644);
    } else {
      throw new Error(`refusing to copy ${from}: not a plain file or directory`);
    }
  }
}

/** Count files, directories and bytes under a tree (sorted walk, no symlinks). */
function treeStats(root: string): { files: number; dirs: number; bytes: number; paths: string[] } {
  let files = 0;
  let dirs = 0;
  let bytes = 0;
  const paths: string[] = [];
  const walk = (dir: string, rel: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    )) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        dirs++;
        paths.push(path);
        walk(join(dir, entry.name), path);
      } else if (entry.isFile()) {
        files++;
        bytes += statSync(join(dir, entry.name)).size;
        paths.push(path);
      } else {
        paths.push(path);
      }
    }
  };
  walk(root, '');
  return { files, dirs, bytes, paths };
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Every refusal buildDossier would make, in plain words, before it stops at the first. */
function refusalLines(): string[] {
  const lines: string[] = [];
  const gameDir = join(out, 'game');
  if (!existsSync(gameDir)) {
    lines.push('game/ is missing (it holds the playable game, index.html at its root)');
  } else {
    const stats = treeStats(gameDir);
    if (stats.files + stats.dirs > caps.game_max_files) {
      lines.push(`game/ has ${stats.files + stats.dirs} files and directories (max ${caps.game_max_files})`);
    }
    if (stats.bytes > caps.game_max_bytes) {
      lines.push(`game/ files come to ${stats.bytes} bytes (max ${caps.game_max_bytes})`);
    }
    for (const p of stats.paths) {
      if (Buffer.byteLength(p) > caps.game_path_max_bytes) {
        lines.push(`game/${p} is a path of ${Buffer.byteLength(p)} bytes (max ${caps.game_path_max_bytes})`);
      }
    }
    const index = join(gameDir, 'index.html');
    if (!existsSync(index)) lines.push('game/index.html is missing');
    else if (statSync(index).size > INDEX_HTML_MAX_BYTES) {
      lines.push(`game/index.html is ${statSync(index).size} bytes (max ${INDEX_HTML_MAX_BYTES})`);
    }
  }
  const shotsDir = join(out, 'screenshots');
  if (!existsSync(shotsDir)) {
    lines.push('screenshots/ is missing (it holds the game screenshots, first by name the cover)');
  } else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) lines.push('screenshots/ holds no image');
    if (shots.length > Math.min(caps.screenshots.max, DOSSIER_MAX_IMAGES)) {
      lines.push(`screenshots/ has ${shots.length} files (max ${caps.screenshots.max})`);
    }
    for (const name of shots) {
      const path = join(shotsDir, name);
      const size = statSync(path).size;
      if (size > Math.min(caps.screenshots.max_bytes, DOSSIER_MAX_BYTES)) {
        lines.push(`screenshots/${name} is ${size} bytes (max ${caps.screenshots.max_bytes})`);
      }
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        lines.push(`screenshots/${name}: bad name (letters, digits and . _ -, not starting with . or -)`);
      }
      const head = readFileSync(path).subarray(0, 8);
      const isPng = head.equals(PNG_MAGIC);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) lines.push(`screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }
  return lines;
}

// Never chmod /output itself: the grader owns it (EPERM as uid 65534).
mkdirSync(out, { recursive: true });
copyTree(join(here, 'game'), join(out, 'game'));
if (existsSync(join(here, 'screenshots'))) {
  copyTree(join(here, 'screenshots'), join(out, 'screenshots'));
} else {
  makeDir(join(out, 'screenshots'));
}

try {
  const dossier = buildDossier(out, caps);
  const dossierPath = join(out, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  chmodSync(dossierPath, 0o644);
  console.log(`dossier.json written (${dossier.length} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const found = refusalLines();
  console.error('main.ts: no dossier.json written: buildDossier refuses this entry:');
  for (const line of found.length > 0 ? found : [err.message]) console.error(`  ${line}`);
  console.error(`(buildDossier stopped at the first it met: ${err.message})`);
  process.exitCode = 1;
}
