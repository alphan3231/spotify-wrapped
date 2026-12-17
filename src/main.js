import { computeStats } from './stats.js';
import { loadFiles, emptyData, addFile } from './load.js';
import { sampleFiles } from './sample.js';
import { buildReceipt, linesHtml, toText } from './receipt.js';
import * as sfx from './sound.js';

const $ = (id) => document.getElementById(id);
const E = {
  file: $('file'), drop: $('drop'), status: $('status'), tz: $('tz'), price: $('price'), slow: $('slow'), sound: $('sound'),
  again: $('again'), copy: $('copy'), sample: $('sample'), tag: $('tag'), receipt: $('receipt'), rhead: $('rhead'), secs: $('secs'), rfoot: $('rfoot'),
  view: $('view'), slip: $('slip'), slipH: $('slip-h'), slipSum: $('slip-sum'), slipDet: $('slip-det'), backbar: $('backbar'), back: $('back'),
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const soundOn = () => E.sound.checked;

let data = null, isSample = true, rc = null, openId = null;
const torn = new Set();

// ---- time zones, defaulting to this device's
const here = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const zones = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [here, 'UTC'];
if (!zones.includes(here)) zones.unshift(here);
E.tz.innerHTML = zones.map((z) => `<option${z === here ? ' selected' : ''}>${esc(z)}</option>`).join('');

const extrasOf = (d) => ({ searches: d.searches, library: d.library, banned: d.banned, playlists: d.playlists, inferences: d.inferences, marquee: d.marquee });
const setStatus = (text, err = false) => { E.status.textContent = text; E.status.classList.toggle('err', err); };

// ---- drawing the receipt
const TILT = [-1.8, 1.4, -1.1, 2, -1.5, 1.2];
function render({ print = false, sound = false } = {}) {
  const stats = computeStats(data.streams, extrasOf(data), { tz: E.tz.value, price: E.price.value });
  if (!stats) { setStatus("Couldn't find any songs in those files. Check the zip has StreamingHistory files in it.", true); return; }
  rc = buildReceipt(stats, { sample: isSample });
  for (const id of [...torn]) if (!rc.sections.some((s) => s.id === id)) torn.delete(id);
  E.rhead.innerHTML = linesHtml(rc.head);
  E.secs.innerHTML = rc.sections.map((s, i) => `
    <section class="seg r-sec${torn.has(s.id) ? ' torn' : ''}" id="sec-${s.id}" data-id="${s.id}" style="--i:${i + 1};--rot:${TILT[i % TILT.length]}deg;--dx:calc(${i % 2 ? -1 : 1} * clamp(6px, 2.4vw, 22px))">
      <h3 class="r-h"><button class="r-open" type="button" aria-haspopup="dialog" aria-controls="view">${esc(s.title)}<span class="more">More</span></button></h3>
      ${linesHtml(s.lines)}
    </section>`).join('');
  E.rfoot.innerHTML = linesHtml(rc.foot);
  E.rfoot.style.setProperty('--i', rc.sections.length + 1);
  E.tag.hidden = !isSample;
  E.sample.hidden = isSample;
  edges();
  if (openId) fillSlip(openId);
  if (print) printOut(sound);
}

// A torn piece gets jagged edges, and so do the pieces either side of the gap it left.
function edges() {
  const segs = [...E.receipt.querySelectorAll('.seg')];
  segs.forEach((el, i) => {
    const t = el.classList.contains('torn');
    const before = segs[i - 1]?.classList.contains('torn'), after = segs[i + 1]?.classList.contains('torn');
    el.classList.toggle('zt', i === 0 || t || before);
    el.classList.toggle('zb', i === segs.length - 1 || t || after);
  });
}

let printTimer = 0;
function printOut(sound) {
  clearTimeout(printTimer);
  if (reduced()) return;
  const gap = E.slow.checked ? 520 : 110;
  const n = rc.sections.length + 2;
  E.receipt.style.setProperty('--gap', gap + 'ms');
  E.receipt.classList.remove('printing');
  void E.receipt.offsetWidth;
  E.receipt.classList.add('printing');
  const total = n * gap + 550;
  if (sound && soundOn()) sfx.printRun(total, Array.from({ length: n }, (_, i) => i * gap + 40));
  printTimer = setTimeout(() => E.receipt.classList.remove('printing'), total + 50);
}

// ---- tearing a section off and opening its slip
function fillSlip(id) {
  const s = rc.sections.find((x) => x.id === id);
  if (!s) return close(true);
  E.slipH.textContent = s.title;
  E.slipSum.innerHTML = linesHtml(s.lines);
  E.slipDet.innerHTML = s.detail.length ? linesHtml(s.detail) : '<p class="r-note">Nothing more to add for this one.</p>';
}

function open(id) {
  const el = $('sec-' + id);
  if (!el || openId) return;
  if (torn.has(id) || reduced()) {
    torn.add(id); el.classList.add('torn'); edges();
    if (soundOn()) sfx.swish();
    show(id, el);
    return;
  }
  // tug, rip, then lift the piece out
  if (soundOn()) sfx.tear();
  el.classList.add('tearing');
  setTimeout(() => {
    el.classList.remove('tearing');
    torn.add(id); el.classList.add('torn'); edges();
    setTimeout(() => show(id, el), 380);
  }, 300);
}

function show(id, el) {
  openId = id;
  fillSlip(id);
  E.view.hidden = false; E.backbar.hidden = false;
  E.view.scrollTop = 0;
  document.documentElement.classList.add('locked');
  requestAnimationFrame(() => E.view.classList.add('on'));
  fly(el, E.slip, false);
  E.slip.focus({ preventScroll: true });
}

function close(instant = false) {
  if (!openId) return;
  const el = $('sec-' + openId);
  const id = openId; openId = null;
  E.view.classList.remove('on');
  if (soundOn() && !instant) sfx.swish();
  const done = () => {
    E.view.hidden = true; E.backbar.hidden = true;
    document.documentElement.classList.remove('locked');
    E.slip.style.transform = '';
    el?.querySelector('.r-open')?.focus({ preventScroll: true });
  };
  if (instant || reduced() || !el) return done();
  fly(el, E.slip, true).then(done);
  void id;
}

// Move the slip between the torn piece's spot on the receipt and its open spot.
function fly(fromEl, slip, back) {
  if (reduced()) return Promise.resolve();
  const a = fromEl.getBoundingClientRect(), b = slip.getBoundingClientRect();
  const rot = getComputedStyle(fromEl).getPropertyValue('--rot').trim() || '0deg';
  const piece = `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${Math.min(a.height / b.height, 1)}) rotate(${rot})`;
  const frames = [{ transform: piece, opacity: 0.6 }, { transform: 'none', opacity: 1 }];
  const anim = slip.animate(back ? frames.reverse() : frames, { duration: back ? 380 : 520, easing: 'cubic-bezier(.16,1,.3,1)', fill: back ? 'forwards' : 'none' });
  return anim.finished.then(() => { if (back) anim.cancel(); }).catch(() => {});
}

E.secs.addEventListener('click', (e) => {
  const sec = e.target.closest('.r-sec');
  if (sec) open(sec.dataset.id);
});
E.back.addEventListener('click', () => close());
E.view.addEventListener('click', (e) => { if (e.target === E.view) close(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && openId) close(); });

// ---- data in
function useSample({ print = true, sound = false } = {}) {
  const out = emptyData();
  for (const [name, text] of Object.entries(sampleFiles())) addFile(out, name, text);
  data = out; isSample = true; torn.clear();
  setStatus('Below is a receipt from a made-up listener. Tap any section to tear it off.');
  render({ print, sound });
}

async function useFiles(files) {
  if (!files?.length) return;
  try {
    setStatus('Reading…');
    const out = await loadFiles([...files], setStatus);
    if (!out.streams.length) {
      setStatus(out.read.length
        ? `Read ${out.read.length} files but found no listening history. Your zip needs a StreamingHistory file.`
        : "That doesn't look like a Spotify data download. Drop the my_spotify_data.zip file.", true);
      return;
    }
    data = out; isSample = false; torn.clear();
    setStatus(`Printed from your data: ${out.read.length} files read, ${out.skipped} skipped unread. Tap any section to tear it off.`);
    render({ print: true, sound: true });
    E.receipt.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
  } catch (e) {
    setStatus("Couldn't read that: " + (e?.message || e), true);
  }
}

const pick = () => { sfx.prime(); E.file.click(); };
$('pick').addEventListener('click', pick);
$('pick2').addEventListener('click', pick);
E.drop.addEventListener('pointerdown', () => sfx.prime());
E.file.addEventListener('change', () => { useFiles(E.file.files); E.file.value = ''; });
for (const ev of ['dragenter', 'dragover']) addEventListener(ev, (e) => { e.preventDefault(); E.drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' || !e.relatedTarget) E.drop.classList.remove('over'); });
addEventListener('drop', (e) => { sfx.prime(); useFiles(e.dataTransfer?.files); });

E.again.addEventListener('click', () => { torn.clear(); render({ print: true, sound: true }); });
E.sample.addEventListener('click', () => useSample({ print: true, sound: true }));
E.tz.addEventListener('change', () => render());
E.price.addEventListener('input', () => render());
E.sound.addEventListener('change', () => { if (!soundOn()) sfx.stop(); });
E.copy.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(toText(rc)); setStatus('Receipt copied as text.'); }
  catch { setStatus("Couldn't copy here. Select the receipt and copy it instead.", true); }
});

// ---- how it works: sideways row with arrows and a progress bar
const row = $('row'), fill = $('barfill');
const step = () => (row.querySelector('.step')?.offsetWidth || 280) + 32;
$('prev').addEventListener('click', () => row.scrollBy({ left: -step(), behavior: 'smooth' }));
$('next').addEventListener('click', () => row.scrollBy({ left: step(), behavior: 'smooth' }));
const progress = () => { const max = row.scrollWidth - row.clientWidth; fill.style.width = (max > 0 ? 18 + (row.scrollLeft / max) * 82 : 100) + '%'; };
row.addEventListener('scroll', progress, { passive: true });
addEventListener('resize', progress);
row.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') row.scrollBy({ left: step(), behavior: 'smooth' }); if (e.key === 'ArrowLeft') row.scrollBy({ left: -step(), behavior: 'smooth' }); });
progress();

// ---- sections rise into place once, as they arrive
const risers = document.querySelectorAll('.how-head, #row, .card, .faq > div, .faq .pics, .back .halves');
if ('IntersectionObserver' in window && !reduced()) {
  const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { rootMargin: '0px 0px -10% 0px' });
  risers.forEach((el) => { el.classList.add('rise'); io.observe(el); });
}

useSample({ print: true, sound: false });
