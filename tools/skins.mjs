// Lists my CS2 weapons, knives and gloves, to choose from for Loadout. Only names: no prices, floats or trade links.
//
//   node tools/skins.mjs
//
// Steam limits how often it answers, so its answer is kept in .steam-inventory.json (not in git) and used from
// then on. Delete that file to ask again.
import { readFile, writeFile } from 'node:fs/promises';

const STEAM_ID = '76561198299107814';   // steamcommunity.com/id/veebee1x
const URL_ = `https://steamcommunity.com/inventory/${STEAM_ID}/730/2?l=english&count=75`;
const SAVED = new URL('../.steam-inventory.json', import.meta.url);
const KINDS = /^(CSGO_Type_(Pistol|SMG|Rifle|SniperRifle|Shotgun|Machinegun|Knife)|Type_Hands)$/;

async function ask() {
  const pages = [];
  for (let from = ''; ;) {
    const answer = await fetch(URL_ + from, { signal: AbortSignal.timeout(30000) });
    if (answer.status === 429) throw new Error('Steam says: too many requests.');
    if (answer.status === 403) throw new Error('Steam says: this inventory is not public.');
    if (!answer.ok) throw new Error(`Steam answered ${answer.status}.`);
    const page = await answer.json();
    if (!page?.descriptions) throw new Error('Steam sent no items.');
    pages.push(page);
    if (!page.more_items) return pages;
    from = `&start_assetid=${page.last_assetid}`;
    await new Promise((r) => setTimeout(r, 4000));            // Steam blocks whoever asks quickly
  }
}

const found = new Map();                                      // name -> kind; the same skin twice is one line
try {
  let pages = await readFile(SAVED, 'utf8').then(JSON.parse, () => null);
  if (!pages) await writeFile(SAVED, JSON.stringify(pages = await ask()));
  for (const page of pages) {
    for (const item of page.descriptions) {
      const kind = item.tags.find((t) => t.category === 'Type');
      if (KINDS.test(kind?.internal_name)) found.set(item.market_name, kind.localized_tag_name);
    }
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
[...found].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]))
  .forEach(([name, kind], i) => console.log(`${String(i + 1).padStart(3)}  ${kind.padEnd(14)}${name}`));
if (!found.size) console.log('No weapons, knives or gloves found.');
