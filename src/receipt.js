// Turns stats into receipt lines, then into HTML or plain text.
// Every value that came from the data is escaped before it touches HTML.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n = (x) => Math.round(x).toLocaleString('en-US');
const mins = (ms) => n(ms / 60_000);
const hm = (ms) => { const m = Math.round(ms / 60_000); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${MON[m - 1]} ${dd}, ${y}`; };
const range = (a, b) => { const [ya, ma, da] = a.split('-').map(Number), [yb, mb, db] = b.split('-').map(Number); return ya === yb ? `${MON[ma - 1]} ${da} to ${MON[mb - 1]} ${db}, ${yb}` : `${day(a)} to ${day(b)}`; };
const hour = (h) => `${h % 12 || 12} ${h < 12 ? 'a.m.' : 'p.m.'}`;
const song = (t) => `${t.track} · ${t.artist}`;

// Line types: title, sub, rule, head, row(l, r), item(text), note, bars, total(l, r), barcode, gap
export function buildLines(s, meta = {}) {
  const L = [];
  const head = (t) => L.push({ t: 'rule' }, { t: 'head', text: t });
  const row = (l, r) => L.push({ t: 'row', l, r });
  const item = (text) => L.push({ t: 'item', text });
  const note = (text) => L.push({ t: 'note', text });

  L.push({ t: 'title', text: 'Wrapped, extended' }, { t: 'sub', text: "the receipt Wrapped didn't print" });
  L.push({ t: 'gap' });
  row('Order', '#' + orderNo(s));
  row('Period', range(s.totals.from, s.totals.to));
  row('Cashier', 'AI DJ');
  if (meta.sample) row('Customer', 'sample data');

  head('Your year');
  row('Minutes listened', n(s.totals.minutes));
  row('Plays', n(s.totals.plays));
  row('Different songs', n(s.totals.tracks));
  row('Different artists', n(s.totals.artists));
  row('Days you pressed play', n(s.totals.days));

  head('Top artists');
  s.topArtists.forEach((a, i) => row(`${i + 1}  ${a.name}`, mins(a.ms) + ' min'));
  head('Top songs');
  s.topTracks.forEach((t, i) => row(`${i + 1}  ${t.track}`, t.plays + 'x'));

  if (s.afterWrapped) {
    head("The part Wrapped didn't count");
    note(`Wrapped stopped counting Nov 15. Since then:`);
    row('Minutes since Nov 16', n(s.afterWrapped.minutes));
    if (s.afterWrapped.top) { note(`On repeat, ${s.afterWrapped.top.plays} times:`); item(song(s.afterWrapped.top)); }
  }

  head('Listening clock');
  L.push({ t: 'bars', values: s.clock.byHour });
  row('Peak hour', hour(s.clock.peakHour));
  row('After midnight (12 to 5 a.m.)', Math.round(s.clock.nightShare * 100) + '%');

  if (s.obsession) {
    head('Obsession day');
    item(song(s.obsession));
    row(day(s.obsession.day), `played ${s.obsession.plays} times`);
  }
  if (s.skipped.length) {
    head("Couldn't commit");
    for (const t of s.skipped) row(t.track, `skipped ${t.skips} of ${t.starts}`);
  }
  if (s.session) {
    head('Longest session');
    row(day(s.session.day) + ', ' + hour(s.session.startHour), hm(s.session.ms));
    row('Songs', n(s.session.tracks));
    if (s.session.lastTrack) { note('The song that ended it:'); item(song({ track: s.session.lastTrack, artist: s.session.lastArtist })); }
  }
  if (s.comfort) {
    head('Comfort song');
    item(song(s.comfort));
    note(`Not your #1, but you came back to it on ${s.comfort.days} different days.`);
  }
  if (s.ghosted) {
    head('Ghosted');
    item(song(s.ghosted));
    row(`${s.ghosted.plays} plays, then nothing`, '');
    row('Last played', day(s.ghosted.lastDay));
  }
  if (s.searches?.top.length) {
    head('Searched, never played');
    for (const q of s.searches.top) row(`"${q.query}"`, q.times > 1 ? `${q.times}x` : '');
  }
  if (s.savedNeverPlayed?.never) {
    head('Saved, never played');
    row('Liked songs with 0 plays', `${s.savedNeverPlayed.never} of ${s.savedNeverPlayed.saved}`);
    if (s.savedNeverPlayed.example) item('e.g. ' + song(s.savedNeverPlayed.example));
  }
  if (s.abandoned && s.abandoned.unplayed) {
    head('Abandoned playlist');
    item(s.abandoned.name);
    row('Never played', `${s.abandoned.unplayed} of ${s.abandoned.size} songs`);
  }
  if (s.banned) {
    head('Hidden from you');
    row('Songs you banned', n(s.banned.count));
  }
  if (s.labels.length || s.segment) {
    head('What the ads think you are');
    for (const l of s.labels) item(l);
    if (s.segment) { note(`To ${s.segment.artist}, you're filed under:`); item(s.segment.segment); }
  }

  L.push({ t: 'rule' });
  if (s.cost) row(`Premium, ${s.cost.months} mo at $${s.cost.price.toFixed(2)}`, '$' + (s.cost.price * s.cost.months).toFixed(2));
  L.push({ t: 'total', l: 'Total hours', r: n(s.totals.ms / 3_600_000) });
  if (s.cost) L.push({ t: 'total', l: 'Cost per hour', r: '$' + s.cost.perHour.toFixed(2) });
  L.push({ t: 'gap' }, { t: 'sub', text: 'Thank you for listening' }, { t: 'sub', text: 'No refunds on skipped songs' });
  L.push({ t: 'barcode', seed: orderNo(s) });
  if (meta.link) L.push({ t: 'sub', text: 'make yours: ' + meta.link });
  return L;
}

function orderNo(s) {
  const k = `${s.totals.ms}|${s.totals.plays}|${s.totals.from}`;
  let h = 2166136261;
  for (const c of k) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return String(h >>> 0).padStart(10, '0').slice(0, 10);
}

export function toHtml(lines) {
  return lines.map((x) => {
    switch (x.t) {
      case 'title': return `<h2 class="r-title">${esc(x.text)}</h2>`;
      case 'sub': return `<p class="r-sub">${esc(x.text)}</p>`;
      case 'gap': return `<div class="r-gap"></div>`;
      case 'rule': return `<div class="r-rule" aria-hidden="true"></div>`;
      case 'head': return `<h3 class="r-head">${esc(x.text)}</h3>`;
      case 'row': return `<p class="r-row"><span>${esc(x.l)}</span><b>${esc(x.r)}</b></p>`;
      case 'item': return `<p class="r-item">${esc(x.text)}</p>`;
      case 'note': return `<p class="r-note">${esc(x.text)}</p>`;
      case 'total': return `<p class="r-row r-total"><span>${esc(x.l)}</span><b>${esc(x.r)}</b></p>`;
      case 'bars': {
        const max = Math.max(...x.values) || 1;
        const bars = x.values.map((v, i) => `<i style="height:${Math.max(4, (v / max) * 100).toFixed(1)}%" title="${hour(i)}"></i>`).join('');
        return `<div class="r-bars" role="img" aria-label="Listening by hour of day">${bars}</div><p class="r-axis"><span>12a</span><span>6a</span><span>12p</span><span>6p</span><span>11p</span></p>`;
      }
      case 'barcode': return `<div class="r-barcode" aria-hidden="true">${barcode(x.seed)}</div><p class="r-sub">${esc(x.seed)}</p>`;
      default: return '';
    }
  }).join('');
}

function barcode(seed) {
  let h = Number(seed) || 1, x = 0, out = '';
  const r = () => ((h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0) % 4) + 1;
  while (x < 236) { const w = r(); out += `<rect x="${x}" width="${w}" height="44"/>`; x += w + r(); }
  return `<svg viewBox="0 0 240 44" preserveAspectRatio="none">${out}</svg>`;
}

// Plain text version, 40 columns, for the Copy button.
export function toText(lines, width = 40) {
  const center = (t) => ' '.repeat(Math.max(0, Math.floor((width - t.length) / 2))) + t;
  const wrap = (t) => {
    const rows = []; let cur = '';
    for (const w of t.split(' ')) {
      if (cur && (cur + ' ' + w).length > width) { rows.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
    }
    return [...rows, cur].join('\n');
  };
  // label left, value right; if they don't fit on one line, the value drops to its own line
  const pair = (l, r) => {
    if (l.length + r.length + 1 <= width) return l + ' '.repeat(width - l.length - r.length) + r;
    return wrap(l) + (r ? '\n' + r.padStart(width) : '');
  };
  const out = [];
  for (const x of lines) {
    if (x.t === 'title') out.push(center(x.text.toUpperCase()));
    else if (x.t === 'sub') out.push(center(x.text));
    else if (x.t === 'gap') out.push('');
    else if (x.t === 'rule') out.push('-'.repeat(width));
    else if (x.t === 'head') out.push(x.text.toUpperCase());
    else if (x.t === 'row' || x.t === 'total') out.push(pair(x.l, x.r));
    else if (x.t === 'item' || x.t === 'note') out.push(wrap(x.text));
    else if (x.t === 'bars') {
      const max = Math.max(...x.values) || 1;
      out.push(x.values.map((v) => ' ▁▂▃▄▅▆▇█'[Math.round((v / max) * 8)]).join(''));
    } else if (x.t === 'barcode') out.push(center('|| ||| | || ||| || |'), center(x.seed));
  }
  return out.join('\n');
}
