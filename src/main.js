import { computeStats } from './stats.js';
import { loadFiles, emptyData, addFile } from './load.js';
import { sampleFiles } from './sample.js';
import { buildLines, toHtml, toText } from './receipt.js';

const $ = (id) => document.getElementById(id);
const els = { drop: $('drop'), file: $('file'), status: $('status'), tz: $('tz'), price: $('price'), speed: $('speed'), again: $('again'), copy: $('copy'), sample: $('sample'), paper: $('paper'), feed: $('feed'), printer: $('printer'), tag: $('tag') };

let data = null, isSample = true, lines = [];

// ---- time zone list, defaulting to this device's zone
const here = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const zones = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [here, 'UTC'];
if (!zones.includes(here)) zones.unshift(here);
els.tz.innerHTML = zones.map((z) => `<option${z === here ? ' selected' : ''}>${z.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</option>`).join('');

const extrasOf = (d) => ({ searches: d.searches, library: d.library, banned: d.banned, playlists: d.playlists, inferences: d.inferences, marquee: d.marquee });

function setStatus(text, err = false) {
  els.status.textContent = text;
  els.status.classList.toggle('err', err);
}

function render(animate) {
  const stats = computeStats(data.streams, extrasOf(data), { tz: els.tz.value, price: els.price.value });
  if (!stats) { setStatus("Couldn't find any songs in those files. Check that the zip has StreamingHistory files in it.", true); return; }
  lines = buildLines(stats, { sample: isSample });
  els.paper.innerHTML = toHtml(lines);
  els.tag.hidden = !isSample;
  els.sample.hidden = isSample;
  if (animate) print(); else { stopPrint(); els.feed.style.height = ''; }
}

// ---- the printer: reveal the paper top to bottom in small jerky steps
let raf = 0;
function stopPrint() { cancelAnimationFrame(raf); els.printer.classList.remove('on'); }
function print() {
  stopPrint();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { els.feed.style.height = ''; return; }
  const full = els.paper.offsetHeight;
  const pxPerSec = 260 * Number(els.speed.value || 1);
  const step = 18; // one printed line at a time
  let shown = 0, last = performance.now(), carry = 0;
  els.feed.style.height = '0px';
  els.printer.classList.add('on');
  const follow = els.feed.getBoundingClientRect().top < innerHeight; // only follow if the receipt is on screen
  const tick = (now) => {
    carry += ((now - last) / 1000) * pxPerSec; last = now;
    while (carry >= step) { shown += step; carry -= step; }
    shown = Math.min(shown, full);
    els.feed.style.height = shown + 'px';
    if (follow) {
      const bottom = els.feed.getBoundingClientRect().bottom;
      if (bottom > innerHeight - 40) scrollBy(0, bottom - innerHeight + 40);
    }
    if (shown < full) raf = requestAnimationFrame(tick);
    else { els.feed.style.height = ''; els.printer.classList.remove('on'); }
  };
  raf = requestAnimationFrame(tick);
}

function useSample() {
  const out = emptyData();
  for (const [name, text] of Object.entries(sampleFiles())) addFile(out, name, text);
  data = out; isSample = true;
  setStatus('Showing a receipt made from sample data.');
  render(true);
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
    data = out; isSample = false;
    setStatus(`Printed from your data: ${out.read.length} files read, ${out.skipped} skipped unread.`);
    render(true);
  } catch (e) {
    setStatus("Couldn't read that: " + (e?.message || e), true);
  }
}

// ---- events
els.file.addEventListener('change', () => { useFiles(els.file.files); els.file.value = ''; });
for (const ev of ['dragenter', 'dragover']) addEventListener(ev, (e) => { e.preventDefault(); els.drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' || !e.relatedTarget) els.drop.classList.remove('over'); });
addEventListener('drop', (e) => useFiles(e.dataTransfer?.files));
els.again.addEventListener('click', () => render(true));
els.sample.addEventListener('click', useSample);
els.tz.addEventListener('change', () => render(false));
els.price.addEventListener('input', () => render(false));
els.copy.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(toText(lines)); setStatus('Receipt copied as text.'); }
  catch { setStatus("Couldn't copy here. Select the receipt and copy it instead.", true); }
});

useSample();
