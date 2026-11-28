// Baut public/dict/de.txt aus der deutschen Häufigkeitsliste von FrequencyWords
// (https://github.com/hermitdave/FrequencyWords, Inhalte CC BY-SA 4.0).
// Aufruf: node scripts/build-dict.mjs [anzahl=30000]
import { writeFile } from 'node:fs/promises';

const SOURCE = 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/de/de_50k.txt';
const limit = Number(process.argv[2] ?? 30000);

const res = await fetch(SOURCE);
if (!res.ok) throw new Error(`Download fehlgeschlagen: ${res.status}`);
const words = [];
const seen = new Set();
for (const line of (await res.text()).split('\n')) {
  const w = line.split(' ')[0].trim();
  if (/^[a-zäöüß]+$/.test(w) && !seen.has(w)) {
    seen.add(w);
    words.push(w);
  }
  if (words.length >= limit) break;
}
await writeFile(new URL('../public/dict/de.txt', import.meta.url), words.join('\n') + '\n');
console.log(`${words.length} Wörter geschrieben`);
