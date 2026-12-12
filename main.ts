// Emberwake Labyrinth hand-in program.
// Copies the static game and its screenshots to the output directory, then
// writes the dossier the judge reads, using the kit's own library unchanged.

import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });

// Caps mirror the bounty's gate exactly, so a local run fails wherever the
// sealed scorer would: 4 screenshots of at most 256 KiB, a 160 KiB source
// text, and game/ inside its file-count and byte budgets.
const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log(`emberwake-labyrinth: wrote game/, screenshots/ and dossier.json (${dossier.length} bytes) to ${outDir}`);
