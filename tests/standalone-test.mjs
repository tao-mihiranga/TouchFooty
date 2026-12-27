// Verifies the generated single-file build (touch-footy-3d.html):
//  - is genuinely self-contained (no module imports, one inline script)
//  - fails loudly with a useful message when WebGL is unavailable,
//    instead of leaving a blank page
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const html = fs.readFileSync('touch-footy-3d.html', 'utf8');
const errors = [];
const ok = (label, cond, extra = '') => {
  if (cond) console.log(`  ok  ${label}`);
  else { errors.push(label + (extra ? ` (${extra})` : '')); console.log(`  FAIL ${label} ${extra}`); }
};

ok('single file is self-contained', !/<script[^>]*src=/.test(html) && !/<link[^>]*stylesheet/.test(html));
ok('no external module imports', !/type="module"/.test(html));
ok('inline script present', (html.match(/<script>/g) || []).length === 1);
ok('size is plausible', html.length > 300_000, `${(html.length / 1024).toFixed(0)}kB`);
ok('credit "by Tao Mihiranga" is on the loading card', /<div class="by">by <b>Tao Mihiranga<\/b><\/div>/.test(html));
ok('credit is in the page title and author meta', /<title>[^<]*by Tao Mihiranga[^<]*<\/title>/.test(html) && /<meta name="author" content="Tao Mihiranga"/.test(html));

// run it with no WebGL, as a browser without GL support would
const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'file:///touch-footy-3d.html',
  beforeParse(window) {
    window.HTMLCanvasElement.prototype.getContext = () => null;
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  },
});

await new Promise((r) => setTimeout(r, 300));
const doc = dom.window.document;
const boot = doc.getElementById('boot');
const bootErr = doc.getElementById('bootErr');
const bootSub = doc.getElementById('bootSub');

ok('boot screen still visible (not blank)', boot && !boot.classList.contains('gone'));
ok('error is surfaced to the player', bootErr && bootErr.textContent.trim().length > 0, bootErr?.textContent?.slice(0, 80));
ok('boot copy is friendly', /went wrong/i.test(bootSub?.textContent ?? ''), bootSub?.textContent);

if (errors.length) {
  console.log(`\n${errors.length} FAILURES`);
  process.exitCode = 1;
} else {
  console.log('\nstandalone build OK');
}
