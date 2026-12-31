// Reads the kills on my StatTrak skins from Steam, for the counters in Loadout: assets/skins/stattrak.json.
//
//   node tools/stattrak.mjs
//
// It asks for my public inventory, once: Steam soon refuses an address that asks more often (429). GitHub runs it
// from another computer each time (.github/workflows/stattrak.yml), so there it is a first question every time.
// Steam's official API doesn't give CS2 inventories to a key (tried: "access denied").
// Only the kills of the skins in js/me.js are kept. Whatever goes wrong, the file stays as it was, and the next run
// tries again. "node tools/stattrak.mjs --test" checks the reading.
import { readFile, writeFile } from 'node:fs/promises';
import { ME } from '../js/me.js';

const STEAM_ID = '76561198299107814';   // steamcommunity.com/id/veebee1x
const FILE = new URL('../assets/skins/stattrak.json', import.meta.url);
const stop = (why) => { console.error(why); process.exit(1); };

// The kills in one page of Steam's answer, by the skin's short name. Twice the same skin: the highest.
function read(page, skins, to = {}) {
  for (const item of page.descriptions ?? []) {
    const skin = skins.find((s) => s.counter && s.steam === item.market_hash_name);
    if (!skin) continue;
    for (const line of item.descriptions ?? []) {
      const kills = /StatTrak™ Confirmed Kills: ([\d.,\s]+)/.exec(String(line.value).replace(/<[^>]*>/g, ''))?.[1].replace(/\D/g, '');
      if (kills) to[skin.file] = Math.max(to[skin.file] ?? 0, Math.min(+kills, 999999));
    }
  }
  return to;
}

if (process.argv.includes('--test')) {
  const skins = [{ file: 'a', steam: 'A', counter: [] }, { file: 'b', steam: 'B' }], line = (n) => [{ value: ' ' }, { value: `<b>StatTrak™ Confirmed Kills: ${n}</b>` }];
  const got = read({ descriptions: [{ market_hash_name: 'A', descriptions: line('1,675') }, { market_hash_name: 'A', descriptions: line('12') }, { market_hash_name: 'B', descriptions: line('5') }, { market_hash_name: 'C' }] }, skins);
  if (JSON.stringify(got) !== '{"a":1675}') stop(`Wrong: ${JSON.stringify(got)}`);
  console.log('Reads it right.');
  process.exit();
}

const kills = {};
try {
  for (let from = ''; from !== null;) {
    const answer = await fetch(`https://steamcommunity.com/inventory/${STEAM_ID}/730/2?l=english&count=1000${from && `&start_assetid=${from}`}`, { signal: AbortSignal.timeout(30000) });
    if (!answer.ok) stop(`Steam answered ${answer.status}.`);
    const page = await answer.json();
    if (!page?.descriptions) stop('Steam sent no items.');
    read(page, ME.skins, kills);
    from = page.more_items && page.last_assetid && page.last_assetid !== from ? page.last_assetid : null;
  }
} catch (e) { stop(`Steam didn't answer (${e.name}).`); }
const before = await readFile(FILE, 'utf8').then(JSON.parse, () => ({}));
const after = Object.fromEntries(ME.skins.filter((s) => s.counter).map((s) => [s.file, kills[s.file] ?? before[s.file]]).filter(([, n]) => n !== undefined));
if (!Object.keys(kills).length) stop('None of the skins in js/me.js has a counter in this inventory.');
if (JSON.stringify(after) === JSON.stringify(before)) console.log('The same as before.');
else { await writeFile(FILE, `${JSON.stringify(after)}\n`); console.log(after); }
