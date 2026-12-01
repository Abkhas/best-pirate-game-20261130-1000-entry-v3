// EMBERCHART's hand-in program (Node 22, standard library only).
//
// The game is game/: plain static files, no build step, no network. This program copies game/
// and screenshots/ beside itself into the output directory and writes dossier.json with the
// kit's vendored makefun-game.ts, so the judge reads the same bytes the gate rebuilds.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The grader sets MAKEFUN_OUTPUT_DIR to /output and requires both runs to write the same bytes.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps, mirrored from the kit: the text cap shapes the dossier; the others
// refuse an entry the gate would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  const shots = existsSync(join(out, 'screenshots'))
    ? 'screenshots copied'
    : 'no screenshots found';
  console.log(`EMBERCHART handed in: game/ and ${shots}; dossier.json written to ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('main.ts: no dossier.json written:');
  console.error(`  ${err.message}`);
  console.error('  Run the game entrypoint with MAKEFUN_OUTPUT_DIR=out and fix the file named above.');
  process.exitCode = 1;
}
