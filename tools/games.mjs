// Makes assets/games.bin: the names of all games Discord knows, as numbers (js/games.js).
// Run it again now and then, for new games:  node tools/games.mjs
import { writeFileSync } from 'node:fs';
import { nameNumber } from '../js/games.js';

const answer = await fetch('https://discord.com/api/v10/applications/detectable');
if (!answer.ok) throw new Error(`Discord said ${answer.status}`);
const names = (await answer.json()).flatMap((g) => [g.name, ...(g.aliases ?? [])]);
const numbers = Uint32Array.from(new Set(names.map(nameNumber))).sort();
if (numbers.length < 10000) throw new Error(`Only ${numbers.length} names: that can't be right`);
writeFileSync(new URL('../assets/games.bin', import.meta.url), numbers);
console.log(numbers.length, 'names');
