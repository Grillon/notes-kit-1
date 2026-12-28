// Refait app/lib/common-words.ts, la liste des racines courantes du français.
//   node scripts/common-words.mjs fr_50k.txt
// Source : https://github.com/hermitdave/FrequencyWords (content/2018/fr/fr_50k.txt)
import { readFileSync, writeFileSync } from 'node:fs';
import { stem } from '../app/lib/stem.mjs';

const WORDS = 5000;
const words = readFileSync(process.argv[2], 'utf8')
  .split('\n')
  .slice(0, WORDS)
  .map((line) => line.split(' ')[0])
  .filter((w) => /^\p{L}{3,}$/u.test(w));
const stems = [...new Set(words.map(stem))].filter((s) => s.length > 1);
writeFileSync(
  new URL('../app/lib/common-words.ts', import.meta.url),
  `// Racines des ${WORDS} mots les plus courants du français, de la plus à la moins fréquente.
// Fichier produit par scripts/common-words.mjs. Données tirées de FrequencyWords
// (Hermit Dave, d'après OpenSubtitles 2018), licence CC BY-SA 4.0.
const words = '${stems.join(' ')}';
export default words;
`
);
console.log(`${stems.length} racines`);
