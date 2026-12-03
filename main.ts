// Fenkeep — hand-in program (Node 22, standard library only).
//
// The game is this directory's game/ folder: plain static files a desktop
// browser loads offline, no build step. This program copies game/ and
// screenshots/ into the output directory and writes dossier.json — the
// summary the judge reads — with the vendored make.fun library.
//
// Fenkeep is a colony sim about a stilt hamlet in a breathing marsh: six
// named keepers cut peat, weave thatch and smoke fish while the Wetmoon
// lifts the water one tile every six days. Peat is the only fuel and
// three buildings want it at once; the forecast strip counts down to
// each rise and names the plots it will take.
//
// Run locally:  node serve.ts        (then open http://localhost:8080)
// Hand in:      mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: dossier text 160 KiB, at most 4 screenshots of
// 256 KiB each, game/ within its file and byte budgets.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`Fenkeep dossier written: ${Buffer.byteLength(dossier)} bytes`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: buildDossier refused this entry: ${err.message}`);
  console.error('Run locally with MAKEFUN_OUTPUT_DIR=out to read the refusal before submitting.');
  process.exitCode = 1;
}
