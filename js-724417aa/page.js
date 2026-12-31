// The ordinary parts of the page: the links from me.js and the navbar. Works without graphics.
import { ME } from './me.js';

for (const a of document.querySelectorAll('[data-link]')) a.href = ME.links[a.dataset.link];
// My Roblox games, if there are any.
for (const { name, link } of ME.robloxGames ?? []) {
  const a = Object.assign(document.createElement('a'), { textContent: name, href: link, target: '_blank', rel: 'noopener' }), all = document.querySelector('.games');
  all.append(a); all.hidden = false;
}
document.getElementById('year').textContent = new Date().getFullYear();

// The words under my name. One that the mouse or the keyboard is on is lit, and the 1x is out,
// or on YouTube my name turns into VBX.
// lit: that word, x: its middle on screen (main.js: the V's light goes there).
export const contactWords = { lit: null, x: 0 };
const contact = document.getElementById('contact');
let pointed = null, focused = null;
const HOLD = 180;                    // ms a finger rests on a word before my name changes
let hold = 0, held = false, finger = false;
function light() {
  const lit = contactWords.lit = pointed || focused;
  contact.classList.toggle('out', !!lit);
  contact.classList.toggle('vbx', lit?.dataset.link === 'youtube');   // my name there
  for (const el of contact.querySelectorAll('.words > *')) el.classList.toggle('lit', el === lit);
  if (lit) { const box = lit.getBoundingClientRect(); contactWords.x = box.left + box.width / 2; }
}
for (const el of contact.querySelectorAll('.words > *')) {
  el.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') { pointed = el; light(); } });
  el.addEventListener('pointerleave', () => { clearTimeout(hold); if (pointed) { pointed = null; light(); } });
  // A finger: holding it does what pointing does, and then letting go doesn't open the link. A tap just opens it.
  el.addEventListener('pointerdown', (e) => {
    held = false; finger = e.pointerType === 'touch';
    clearTimeout(hold);
    if (finger) hold = setTimeout(() => { held = true; pointed = el; light(); }, HOLD);
  });
  // Still holding, it can slide on to the other words. Only sideways counts, so it may drift off the row; the page stays put.
  el.addEventListener('pointermove', (e) => {
    if (!held || !finger) return;
    const box = el.getBoundingClientRect();
    const over = document.elementFromPoint(e.clientX, box.top + box.height / 2)?.closest('.words > *');
    if (over && over !== pointed) { pointed = over; light(); }
  });
  el.addEventListener('touchmove', (e) => { if (held && e.cancelable) e.preventDefault(); }, { passive: false });
  el.addEventListener('click', (e) => { if (held) e.preventDefault(); held = false; });
  el.addEventListener('contextmenu', (e) => { if (finger) e.preventDefault(); });
  el.addEventListener('dragstart', (e) => { if (finger) e.preventDefault(); });
  el.addEventListener('focus', () => { if (el.matches(':focus-visible')) { focused = el; light(); } });
  el.addEventListener('blur', () => { if (focused === el) { focused = null; light(); } });
}

// ---------------------------------------------------------------- the navbar
// A link for every section with data-nav, in the order of the page: a new section only needs that
// attribute and its colour in css.
const SHOWS_AFTER = 1000;           // ms after the page appears
const nav = document.getElementById('nav'), list = document.getElementById('nav-list'), menu = nav.querySelector('button');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
// How a click scrolls. main.js replaces it with Lenis.
export const scroll = { to: (y) => scrollTo({ top: y, behavior: still ? 'auto' : 'smooth' }) };

const sections = [...document.querySelectorAll('[data-nav]')].map((el) => {
  const li = document.createElement('li'), link = document.createElement('a');
  link.href = `#${el.id}`; link.textContent = el.dataset.nav;
  li.append(link); list.append(li);
  return { el, link, top: 0 };
});

// Where to scroll to: its object and text in the middle of the screen, or from the top if they don't fit.
export function placeOf(el) {
  if (!el.nextElementSibling) return document.documentElement.scrollHeight - innerHeight;   // the last one: the very bottom, with the footer
  const parts = el.querySelector('.frame, .trace') ? [...el.children] : [el];
  const boxes = parts.map((e) => e.getBoundingClientRect()), top = Math.min(...boxes.map((b) => b.top)), height = Math.max(...boxes.map((b) => b.bottom)) - top;
  return Math.max(scrollY + top - Math.max((innerHeight - height) / 2, 0), 0);
}
nav.addEventListener('click', (e) => {
  const link = e.target.closest('a'), el = link && document.querySelector(link.hash);
  if (!el) return;
  e.preventDefault();
  openMenu(false);
  el.tabIndex = -1; el.focus({ preventScroll: true });        // the keyboard goes on from there
  scroll.to(el.id === 'open' ? 0 : placeOf(el));
});

// Phone: the names on a full black screen. The rest of the page can't be reached meanwhile.
function openMenu(open) {
  nav.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', open);
  menu.textContent = open ? 'Close' : 'Menu';
  for (const el of document.querySelectorAll('main, footer')) el.inert = open;
}
menu.addEventListener('click', () => openMenu(!nav.classList.contains('open')));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { openMenu(false); menu.focus(); } });
matchMedia('(min-width: 701px)').addEventListener('change', () => openMenu(false));

// It fades in a moment after the page appears: main.js gives <html> the class live or still, and without
// that the css shows the page by itself after 3 s.
const show = () => nav.classList.add('shown');
new MutationObserver((_, watch) => {
  if (!document.documentElement.matches('.live, .still')) return;
  watch.disconnect();
  setTimeout(show, SHOWS_AFTER);
}).observe(document.documentElement, { attributeFilter: ['class'] });
setTimeout(show, 3000 + SHOWS_AFTER);

// Which section this is. Touches the page only when that changes.
let current = null;
function follow() {
  const y = scrollY;
  let now = null;
  for (const s of sections) if (s.top <= y + innerHeight / 2) now = s;
  if (now === current) return;
  current?.link.removeAttribute('aria-current');
  now?.link.setAttribute('aria-current', 'true');
  current = now;
}
function measure() {
  for (const s of sections) s.top = s.el.getBoundingClientRect().top + scrollY;
  follow();
}
addEventListener('scroll', follow, { passive: true });

new ResizeObserver(measure).observe(document.body);
