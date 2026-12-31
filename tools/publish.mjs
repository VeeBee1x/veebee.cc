// Puts the last commit of this project on https://veebee.cc: node tools/publish.mjs   (--try: everything but the push)
//
// The site is served from another repository. What is only there stays, and so do the avatars and kills, which that one
// keeps up to date itself. Browsers and Cloudflare keep js and css for hours, so the page uses a copy of both in folders
// with a new name each time: old and new code can never get mixed.
// Never open an address in the new folders before the page itself names them: Cloudflare remembers the 404 for 4 hours.
// If that happened: commit something and publish again.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const LIVE = 'https://github.com/VeeBee1x/veebee.cc.git', MAIL = '160273957+VeeBee1x@users.noreply.github.com';
const ITS_OWN = ['assets/avatars', 'assets/skins/stattrak.json'];
const home = join(import.meta.dirname, '..'), live = mkdtempSync(join(tmpdir(), 'veebee-live-'));
const git = (where, ...a) => execFileSync('git', a, { cwd: where, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const at = (f) => join(live, f);

try {
  if (git(home, 'status', '--porcelain', '--untracked-files=no')) throw new Error('Commit your changes first.');
  const name = git(home, 'rev-parse', '--short=8', 'HEAD');
  git(live, 'clone', '-q', '-c', 'core.autocrlf=false', LIVE, '.');
  git(home, '-c', 'core.autocrlf=false', 'archive', '-o', at('new.tar'), 'HEAD', '--', '.', ':!archive');
  execFileSync('tar', ['-xf', 'new.tar'], { cwd: live }); rmSync(at('new.tar'));
  for (const f of ITS_OWN) { rmSync(at(f), { recursive: true, force: true }); git(live, 'checkout', '-q', 'HEAD', '--', f); }

  // The copies from before the last one can go: nobody has a page open that long.
  const last = git(live, 'show', 'HEAD:index.html').match(/"js-(\w+)\//)?.[1];
  for (const f of readdirSync(live)) if (/^(js|css)-\w+$/.test(f) && !f.endsWith(`-${last}`)) rmSync(at(f), { recursive: true });
  for (const f of ['js', 'css']) cpSync(at(f), at(`${f}-${name}`), { recursive: true });
  const renamed = (f) => {
    const was = readFileSync(at(f), 'utf8'), now = was.replace(/(["'(]\/?)(js|css)\//g, `$1$2-${name}/`);
    writeFileSync(at(f), now);
    for (const [, path] of now.matchAll(/["'(]\/?((?:js|css)-\w+\/[\w./-]+)/g)) if (!existsSync(at(path))) throw new Error(`${f} asks for ${path}, which isn't there.`);
  };
  ['index.html', 'credits/index.html', ...readdirSync(at(`js-${name}`)).filter((f) => f.endsWith('.js')).map((f) => `js-${name}/${f}`)].forEach(renamed);

  git(live, 'add', '-A');
  if (!git(live, 'status', '--porcelain')) console.log('Nothing new.');
  else if (process.argv.includes('--try')) { console.log(git(live, 'diff', '--cached', '--stat')); console.log(`Not pushed. Look at it in ${live}`); process.exit(); }
  else {
    git(live, '-c', 'user.name=VeeBee', '-c', `user.email=${MAIL}`, 'commit', '-q', '-m', git(home, 'log', '-1', '--format=%s'));
    git(live, 'push', '-q', 'origin', 'HEAD:main');
    console.log(`Pushed ${name}. It is on https://veebee.cc in about a minute.`);
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
if (!process.argv.includes('--try')) rmSync(live, { recursive: true, force: true });
