// The section "Now": what I'm doing in one big sentence, and the rest small below it. Where it comes from:
//   Lanyard (WebSocket)   what Discord shows: programs, games, Spotify   github.com/Phineas/lanyard
//   Open-Meteo            the weather
//   a copy of GitHub's calendar, or else the last good one: assets/github.json
// Everything that comes in is only ever used as plain text. What is missing is left out.
// Loaded by main.js once the page is visible. Works without graphics.
import { ME } from './me.js';
import { isGame } from './games.js';

const ZONE = 'Europe/Stockholm', PLACE = 'Sweden';
const WEATHER = 'https://api.open-meteo.com/v1/forecast?latitude=57.71&longitude=11.97&current=weather_code';   // Gothenburg
const GITHUB = 'https://github-contributions-api.jogruber.de/v4/VeeBee1x?y=last';
const LANYARD = 'wss://api.lanyard.rest/socket';
const MINUTE = 60000;
const FADE = 300;                         // ms text takes to go, and to come (css)
const NARROW = matchMedia('(max-aspect-ratio: 9/10)');   // a phone: three big lines instead of two (css)
const ASLEEP = [1, 9];                    // hours: offline from the first to the second is "probably asleep"
const KEEP = { presence: MINUTE, weather: 90 * MINUTE };   // how long the last answer counts when no new one comes

const on = { status: true, apps: true, games: true, music: true, weather: true, tiles: true, ...ME.now };
const { doing } = ME;
const section = document.getElementById('now'), sentence = section.querySelector('.sentence'), rest = section.querySelector('.rest');
// What Discord says: undefined = not heard yet, null = not known, so not mentioned.
let presence = ME.discordId && (on.status || on.apps || on.games || on.music) ? undefined : null, weather = null;

// ---- text ------------------------------------------------------------------
// A name from outside: a string or nothing, on one line.
const clean = (text) => (typeof text === 'string' ? text.slice(0, 300).replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim() : '');

// A song's name without "(feat. ...)" and without what only tells which version it is: every word has to be about that.
// So "- Slowed + Reverb" and "[Remastered 2011]" go, "- Only U Remix" stays.
const VERSION = /^(?=.*\b(slowed|reverb|sped|remaster(ed)?|live|version|edit|mix|acoustic|instrumental|mono|stereo)\b)((slowed|reverb|sped|up|down|super|ultra|remaster(ed)?|live|version|edit|mix|acoustic|instrumental|mono|stereo|radio|album|single|original|extended|deluxe|explicit|clean|digital|and|\d{4})\b|[\s+&,/.])+$/i;
const LIVE_AT = /^live (at|from|in|on) /i, FEATURING = /^(feat|ft|featuring)\b/i;
const isVersion = (part) => VERSION.test(part) || LIVE_AT.test(part);
export function songName(text) {
  const whole = clean(text);
  let name = whole.replace(/\s*[([]([^()[\]]*)[)\]]/g, (all, inside) => (isVersion(inside.trim()) || FEATURING.test(inside.trim()) ? '' : all)).trim();
  for (let m; (m = /^(.+) [-–—] (.+?)$/.exec(name)) && isVersion(m[2].trim());) name = m[1].trim();
  return name || whole;
}

// As many whole words as fit in this many pixels, in the font of that element.
const pen = document.createElement('canvas').getContext('2d');
function fit(text, el, room) {
  const { fontWeight, fontSize, fontFamily, letterSpacing } = getComputedStyle(el);
  pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
  pen.letterSpacing = letterSpacing === 'normal' ? '0px' : letterSpacing;
  const wide = (t) => pen.measureText(t).width > room;
  if (!wide(text)) return text;
  const tidy = (t) => t.replace(/[\s,;:.&+([–—-]+$/u, '') + '…', words = text.split(' ');
  while (words.length > 1 && wide(tidy(words.join(' ')))) words.pop();
  const letters = [...words.join(' ')];                       // one endless word can only be cut inside
  while (letters.length > 1 && wide(tidy(letters.join('')))) letters.pop();
  return tidy(letters.join(''));
}

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// Both texts as pieces: { text, kind, href, title }. kind: a class, 'live' is bright, 'song' has the line under it.
function pieces() {
  const big = [], small = [], time = clock.format(Date.now()), hour = parseInt(time, 10), song = songNow();
  const say = (words, name, more) => {                        // "playing {name}": the name bright; without a name all of it
    const [before, after] = words.split('{name}');
    big.push({ text: 'VeeBee is ' });
    if (after === undefined) { big.push({ text: words, kind: 'live', ...more }); return; }
    if (before) big.push({ text: before.replace(/ (?=\S+ $)/, '\u00a0') });
    big.push({ text: name, kind: 'live', ...more });
    if (after) big.push({ text: after });
  };
  // Two lines (a phone three) in any case: a name gets the width of one line, or what surely fits in two.
  const width = sentence.clientWidth, room = NARROW.matches ? width * 1.4 : width;
  let musicBig = false;
  if (presence) {
    const { live, game, app, other, offline } = presence;
    if (offline) { if (on.status) say(hour >= ASLEEP[0] && hour < ASLEEP[1] ? doing.asleep : doing.offline); }
    else if (live) say(doing.live, '', { href: ME.links.twitch });
    else if (game) say(doing.game, fit(game, sentence, room));
    else if (app) say(app);
    else if (other) say(doing.other, fit(other, sentence, room));
    else if (song) { musicBig = true; say(doing.music, fit(song.name, sentence, room), { ...song.link, kind: 'live song' }); }
    else if (on.status) say(doing.nothing);
  }
  const project = presence?.project, narrow = Math.min(rest.clientWidth, 24 * parseFloat(getComputedStyle(rest).fontSize));
  if (project) small.push({ text: `Working on ${project}. ` });
  if (song) {
    const artist = fit(song.artist, rest, narrow * 0.7);
    if (!musicBig) small.push({ text: 'Listening to ' }, { text: fit(song.name, rest, narrow), ...song.link, kind: 'song' });
    const by = artist && `${musicBig ? 'By' : ' by'} ${artist}`, end = by || !musicBig;
    if (end) small.push({ text: by + (by.endsWith('…') ? ' ' : '. ') });
  }
  const where = `${time}${weather ? ` and ${weather}` : ''} in ${PLACE}`;
  // Nothing known about me: then this is the big sentence.
  if (!big.length && presence !== undefined) big.push({ text: 'It’s ' }, { text: time, kind: 'live' }, { text: where.slice(time.length) });
  else small.push({ text: `${where}.` });
  return [big, small];
}
function songNow() {
  const s = presence?.spotify, name = s && songName(s.song);
  if (!name) return null;
  const href = /^\w{8,40}$/.test(s.track_id) ? `https://open.spotify.com/track/${s.track_id}` : undefined;
  return { name, artist: clean(String(s.artist ?? '').split(';')[0]), link: { href, title: clean(s.song) } };
}

// ---- the texts on the page ----------------------------------------------------
// From the first piece that differs everything fades out, is replaced, and fades in: so nothing visible ever moves.
function writer(el) {
  let built = [], wanted = [], timer = 0;
  const same = (a, b) => a?.text === b?.text && a?.kind === b?.kind && a?.href === b?.href;
  const start = () => { let i = 0; while (i < built.length && i < wanted.length && same(built[i], wanted[i])) i++; return i; };
  function build() {
    timer = 0;
    const from = start(), fresh = [];
    while (el.children.length > from) el.lastChild.remove();
    for (const { text, kind, href, title } of wanted.slice(from)) {
      const piece = document.createElement(href ? 'a' : 'span');
      piece.textContent = text;
      piece.className = `${kind ?? ''} gone`;
      if (href) { piece.href = href; piece.target = '_blank'; piece.rel = 'noopener'; }
      if (title) piece.title = title;
      el.append(piece); fresh.push(piece);
    }
    built = wanted;
    progress();
    el.offsetWidth;                                           // so that they fade in
    for (const piece of el.children) piece.classList.remove('gone');
  }
  return (list) => {
    wanted = list;
    const from = start();
    if (from === built.length && from === wanted.length && !timer) return;
    [...el.children].forEach((piece, i) => piece.classList.toggle('gone', i >= from));
    if (from === built.length) { clearTimeout(timer); build(); } else timer ||= setTimeout(build, FADE);
  };
}
const writeBig = writer(sentence), writeSmall = writer(rest);
let minute = '';
function write() {
  minute = clock.format(Date.now());
  const [big, small] = pieces();
  writeBig(big); writeSmall(small);
}
// The line under the song: how far it has played.
function progress() {
  const el = section.querySelector('.song'), { start, end } = presence?.spotify?.timestamps ?? {};
  if (!el) return;
  const part = end > start ? Math.min(Math.max((Date.now() - start) / (end - start), 0), 1) : 0;
  el.style.setProperty('--played', `${(part * 100).toFixed(2)}%`);
}

// ---- Discord, through Lanyard ------------------------------------------------
let socket = null, beat = 0, again = 0, tries = 0, lost = 0;
function connect() {
  clearTimeout(again); again = 0;
  const mine = socket = new WebSocket(LANYARD);
  mine.onmessage = ({ data }) => {
    if (mine !== socket) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (m?.op === 1) {                                        // hello: say who it is about, and keep saying we're here
      mine.send(JSON.stringify({ op: 2, d: { subscribe_to_id: ME.discordId } }));
      clearInterval(beat);
      beat = setInterval(() => { if (mine.readyState === 1) mine.send('{"op":3}'); }, Math.max(+m.d?.heartbeat_interval || 30000, 5000));
    } else if (m?.op === 0) { tries = 0; receive(m.d); }
  };
  mine.onclose = () => {
    if (mine !== socket) return;
    socket = null; clearInterval(beat);
    clearTimeout(lost);
    if (presence === undefined) receive(null);
    else lost = setTimeout(() => { if (!socket || socket.readyState !== 1) receive(null); }, KEEP.presence);
    // Calmly: 2, 4, 8 ... 60 seconds, never everyone at the same moment.
    again = setTimeout(connect, Math.min(2000 * 2 ** tries++, MINUTE) * (0.75 + 0.5 * Math.random()));
  };
}
async function receive(d) {
  clearTimeout(lost);
  const turn = ++news, next = await understand(d).catch(() => null);
  if (turn !== news) return;                                  // something newer came in meanwhile
  presence = next;
  onPlaying?.(next?.names ?? []);
  light();
  write();
}
let news = 0, onPlaying = null;                               // the second: for Loadout
// Only what may be shown is taken out of it. Custom status and other kinds of activity are ignored.
const isApp = (names, name) => names.some((n) => n.toLowerCase() === name.toLowerCase());
async function understand(d) {
  if (!d || !['online', 'idle', 'dnd', 'offline'].includes(d.discord_status)) return null;
  const now = { offline: d.discord_status === 'offline', spotify: null, live: false, game: '', app: '', other: '', project: '', names: [] };
  if (now.offline) return now;
  if (on.music && d.listening_to_spotify) now.spotify = d.spotify || null;
  for (const a of Array.isArray(d.activities) ? d.activities : []) {
    const name = clean(a?.name);
    if (a?.type === 1) now.live ||= on.games && /twitch/i.test(`${name} ${a.url}`);
    if (a?.type !== 0 || !name) continue;                     // 0: "playing", which Discord says about any program
    if (on.games) now.names.push(name);
    const known = doing.apps.find((app) => isApp(app.names, name));
    if (known) {
      if (!on.apps) continue;
      now.app ||= known.says;
      // "Workspace: veebee-site". Only a name from the list is ever used, spelled as it is there.
      const folder = clean(a.state).replace(/^(workspace:|working on|in)\s*/i, '');
      now.project ||= ME.projects.find((p) => p.toLowerCase() === folder.toLowerCase()) ?? '';
    } else if (await isGame(name)) { if (on.games) now.game ||= name; }
    else if (on.apps) now.other ||= name;
  }
  return now;
}

// ---- weather -------------------------------------------------------------------
// The words for the WMO codes, up to and including each number.
const SKIES = [[1, 'clear'], [2, 'partly cloudy'], [3, 'cloudy'], [48, 'foggy'], [57, 'drizzling'], [67, 'raining'], [77, 'snowing'], [82, 'raining'], [86, 'snowing'], [99, 'stormy']];
const json = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw r; return r.json(); };
let asked = 0, answered = 0;
async function askWeather() {
  asked = Date.now();
  try {
    const code = (await json(WEATHER)).current.weather_code;
    if (!Number.isInteger(code) || code < 0) throw code;
    weather = SKIES.find(([to]) => code <= to)?.[1] ?? null;
    answered = Date.now();
  } catch { if (Date.now() - answered > KEEP.weather) weather = null; }
  write();
}

// ---- GitHub: [{ date, count }], a day each, oldest first ------------------------
async function askGitHub() {
  for (const url of [GITHUB, new URL('../assets/github.json', import.meta.url)]) {
    try {
      const days = (await json(url)).contributions.filter((d) => /^\d{4}-\d\d-\d\d$/.test(d.date) && Number.isInteger(d.count));
      if (days.length > 300) return days;
    } catch { /* the next one */ }
  }
  return null;
}

// ---- the light: the strongest colour of the album cover, or null for white --------
let lightFor = null, onLight = () => {};
async function light() {
  const url = songNow() ? String(presence.spotify.album_art_url ?? '') : null;
  if (url === lightFor) return;
  lightFor = url;
  const colour = url && url.startsWith('https://i.scdn.co/') ? await strongest(url).catch(() => null) : null;
  if (url === lightFor) onLight(colour, url !== null);
}
async function strongest(url) {
  const picture = new Image(), size = 32;
  picture.crossOrigin = 'anonymous';                          // without permission to read it, this fails
  picture.src = url;
  await picture.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.drawImage(picture, 0, 0, size, size);
  const { data } = c.getImageData(0, 0, size, size), hues = Array.from({ length: 24 }, () => [0, 0, 0, 0]);
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255], most = Math.max(r, g, b), d = most - Math.min(r, g, b);
    if (d < 0.12) continue;                                   // grey, or too dark to have a colour
    const hue = (most === r ? (g - b) / d + 6 : most === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6, weight = d * d;
    const h = hues[Math.floor(hue * 4) % 24];
    h[0] += r * weight; h[1] += g * weight; h[2] += b * weight; h[3] += weight;
  }
  const best = hues.reduce((a, b) => (b[3] > a[3] ? b : a));
  if (best[3] < 0.01 * size * size) return null;              // hardly any colour in it
  const most = Math.max(...best.slice(0, 3));
  return best.slice(0, 3).map((v) => Math.max(v / most, 0.08));   // as bright as light can be
}

// ---- start -----------------------------------------------------------------------
// playing(names): the names of the games and programs that run, when Discord sends something. light(colour or null, music): called when it changes. days(list): once, if there are any.
export function startNow(to) {
  onLight = to.light; onPlaying = to.playing;
  write();
  document.fonts.ready.then(write);                           // names are measured in their own font
  let width = 0;
  new ResizeObserver(() => { if (width !== (width = innerWidth)) write(); }).observe(section);
  if (presence === undefined) {
    connect();
    lost = setTimeout(receive, 5000, null);                   // no answer: go on without
    const hurry = () => { if (again && !document.hidden) { tries = 0; connect(); } };
    addEventListener('online', hurry); document.addEventListener('visibilitychange', hurry);
  }
  if (on.weather) askWeather();
  if (on.tiles) askGitHub().then((days) => { if (days) to.days(days); });
  let seen = false;
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) progress(); }).observe(section);
  setInterval(() => {
    if (document.hidden) return;
    if (on.weather && Date.now() - asked > 15 * MINUTE) askWeather();
    if (minute !== clock.format(Date.now())) write();
    if (seen) progress();
  }, 1000);
}
