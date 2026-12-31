// Is this the name of a game? Discord says "playing" about any program (an editor too), so only names
// on its own list of games count. assets/games.bin has one number per name, sorted (made by tools/games.mjs).

// A name as a 32 bit number (FNV-1a), whatever its capitals, trademark signs and kind of apostrophe.
export function nameNumber(name) {
  let h = 0x811c9dc5;
  for (const c of new TextEncoder().encode(name.toLowerCase().replace(/[™®©]/g, '').replace(/[‘’]/g, "'").trim())) h = Math.imul(h ^ c, 0x01000193);
  return h >>> 0;
}

let list = null;                                              // only fetched once something is played
export async function isGame(name) {
  list ??= fetch(new URL('../assets/games.bin', import.meta.url)).then((r) => { if (!r.ok) throw r; return r.arrayBuffer(); }).then((b) => new Uint32Array(b));
  let numbers;
  try { numbers = await list; } catch { list = null; return false; }
  const want = nameNumber(name);
  let from = 0, to = numbers.length;
  while (from < to) { const mid = (from + to) >> 1; if (numbers[mid] < want) from = mid + 1; else to = mid; }
  return numbers[from] === want;
}
