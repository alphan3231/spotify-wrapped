// All stat calculations. Pure functions: data in, numbers out.
// Input streams look like { ts, ms, track, artist, album?, skipped? },
// where ts is the UTC time the stream ENDED, in epoch milliseconds.

export const PLAY_MS = 30_000;            // a "play" is at least 30 s
export const SESSION_GAP_MS = 10 * 60_000; // a gap over 10 min starts a new session
const DAY_MS = 86_400_000;

const keyOf = (s) => s.artist + '\u0000' + s.track;

// Local calendar parts for a timestamp in a given IANA time zone.
function partsMaker(tz) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  });
  return (ts) => {
    const p = {};
    for (const x of f.formatToParts(ts)) p[x.type] = x.value;
    return { day: `${p.year}-${p.month}-${p.day}`, month: +p.month, date: +p.day, year: +p.year, hour: +p.hour % 24 };
  };
}

function bump(map, k, init) {
  let v = map.get(k);
  if (!v) { v = init(); map.set(k, v); }
  return v;
}

const topBy = (arr, f, n) => [...arr].sort((a, b) => f(b) - f(a)).slice(0, n);

export function computeStats(streams, extras = {}, opts = {}) {
  const tz = opts.tz || 'UTC';
  const parts = partsMaker(tz);
  const rows = streams
    .filter((s) => s.track && s.artist && s.ms > 0 && Number.isFinite(s.ts))
    .sort((a, b) => a.ts - b.ts)
    .map((s) => ({ ...s, key: keyOf(s), ...parts(s.ts) }));
  if (!rows.length) return null;

  const isSkip = (r) => r.skipped === true || r.ms < PLAY_MS;
  const first = rows[0], last = rows[rows.length - 1];

  // ---- per track / artist / day tallies
  const tracks = new Map(), artists = new Map(), days = new Set(), months = new Set();
  const clock = new Array(24).fill(0);
  const dayTrack = new Map();
  let totalMs = 0, plays = 0, skips = 0;

  for (const r of rows) {
    totalMs += r.ms;
    days.add(r.day); months.add(r.year * 100 + r.month);
    clock[r.hour] += r.ms;
    const t = bump(tracks, r.key, () => ({ track: r.track, artist: r.artist, ms: 0, plays: 0, skips: 0, starts: 0, days: new Set(), firstTs: r.ts, lastPlayTs: 0 }));
    const a = bump(artists, r.artist, () => ({ name: r.artist, ms: 0, plays: 0 }));
    t.ms += r.ms; a.ms += r.ms; t.starts++;
    if (isSkip(r)) { skips++; t.skips++; continue; }
    plays++; t.plays++; a.plays++;
    t.days.add(r.day); t.lastPlayTs = r.ts;
    bump(dayTrack, r.day + '\u0001' + r.key, () => ({ day: r.day, t, n: 0 })).n++;
  }
  const trackList = [...tracks.values()];

  // ---- the year at a glance
  const totals = {
    ms: totalMs, minutes: Math.round(totalMs / 60_000), plays, skips,
    skipRate: skips / rows.length, tracks: tracks.size, artists: artists.size,
    days: days.size, from: first.day, to: last.day,
  };
  const topArtists = topBy([...artists.values()], (a) => a.ms, 5);
  const topTracks = topBy(trackList, (t) => t.plays, 5).map(pick);

  // ---- listening clock: night owl or day listener
  const night = clock.slice(0, 5).reduce((x, y) => x + y, 0);
  const peakHour = clock.indexOf(Math.max(...clock));
  const clockStat = { byHour: clock, peakHour, nightShare: night / totalMs };

  // ---- obsession day: one song, played the most times in one day
  let obsession = null;
  for (const v of dayTrack.values()) if (!obsession || v.n > obsession.n) obsession = v;
  obsession = obsession && { ...pick(obsession.t), day: obsession.day, plays: obsession.n };

  // ---- couldn't commit: started a lot, skipped most of the time
  const skipped = topBy(trackList.filter((t) => t.starts >= 5 && t.skips / t.starts >= 0.5), (t) => t.skips, 3)
    .map((t) => ({ ...pick(t), skips: t.skips, starts: t.starts }));

  // ---- longest session and the song that ended it
  let best = null, cur = null;
  for (const r of rows) {
    const start = r.ts - r.ms;
    if (!cur || start - cur.end > SESSION_GAP_MS) {
      if (cur && (!best || cur.end - cur.start > best.end - best.start)) best = cur;
      cur = { start, end: r.ts, n: 0, lastPlay: null };
    }
    cur.end = r.ts; cur.n++;
    if (!isSkip(r)) cur.lastPlay = r;
  }
  if (cur && (!best || cur.end - cur.start > best.end - best.start)) best = cur;
  const session = best && {
    ms: best.end - best.start, tracks: best.n, startTs: best.start, endTs: best.end,
    day: parts(best.start).day, startHour: parts(best.start).hour,
    lastTrack: best.lastPlay?.track ?? null, lastArtist: best.lastPlay?.artist ?? null,
  };

  // ---- comfort song: not your #1, the one you quietly came back to on the most days
  const top3 = new Set(topTracks.slice(0, 3).map((t) => t.artist + '\u0000' + t.track));
  const comfortT = topBy(trackList.filter((t) => !top3.has(t.artist + '\u0000' + t.track)), (t) => t.days.size, 1)[0];
  const comfort = comfortT && { ...pick(comfortT), days: comfortT.days.size };

  // ---- ghosted: played a lot, then nothing for the last 60+ days
  const cutoff = last.ts - 60 * DAY_MS;
  const ghostT = topBy(trackList.filter((t) => t.plays >= 10 && t.lastPlayTs && t.lastPlayTs < cutoff), (t) => t.plays, 1)[0];
  const ghosted = ghostT && {
    ...pick(ghostT), plays: ghostT.plays, lastDay: parts(ghostT.lastPlayTs).day,
    daysSince: Math.floor((last.ts - ghostT.lastPlayTs) / DAY_MS),
  };

  // ---- the part Wrapped didn't count (Nov 16 onward, in the latest year)
  const y = last.year;
  const after = rows.filter((r) => r.year === y && (r.month === 12 || (r.month === 11 && r.date >= 16)));
  let afterWrapped = null;
  if (after.length) {
    const m = new Map();
    for (const r of after) if (!isSkip(r)) bump(m, r.key, () => ({ track: r.track, artist: r.artist, plays: 0 })).plays++;
    const topA = topBy([...m.values()], (t) => t.plays, 1)[0] || null;
    afterWrapped = { year: y, minutes: Math.round(after.reduce((s, r) => s + r.ms, 0) / 60_000), top: topA };
  }

  // ---- cost per hour
  const price = Number(opts.price);
  const hours = totalMs / 3_600_000;
  const cost = price > 0 && hours > 0 ? { price, months: months.size, hours, perHour: (price * months.size) / hours } : null;

  // ---- extras from other files in the download
  const played = new Set(trackList.filter((t) => t.plays > 0).map((t) => t.artist + '\u0000' + t.track));
  const extra = {
    searches: searchedNotPlayed(extras.searches, trackList),
    savedNeverPlayed: savedNeverPlayed(extras.library, played),
    abandoned: abandonedPlaylist(extras.playlists, played),
    labels: cleanLabels(extras.inferences).slice(0, 4),
    banned: extras.banned?.length ? { count: extras.banned.length, example: extras.banned[0] } : null,
    segment: marquee(extras.marquee, topArtists),
  };

  return { totals, topArtists, topTracks, clock: clockStat, obsession, skipped, session, comfort, ghosted, afterWrapped, cost, ...extra };
}

const pick = (t) => ({ track: t.track, artist: t.artist, ms: t.ms, plays: t.plays });

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Search terms that never turned into a play: no played artist or song matches them.
export function searchedNotPlayed(searches, trackList) {
  if (!searches?.length) return null;
  const names = new Set();
  for (const t of trackList) if (t.plays) { names.add(norm(t.track)); names.add(norm(t.artist)); }
  const nameList = [...names].filter((n) => n.length >= 3);
  const counts = new Map();
  for (const s of searches) {
    const q = norm(s.query);
    if (q.length < 3) continue;
    const hit = nameList.some((n) => n.startsWith(q) || q.includes(n));
    if (!hit) counts.set(q, (counts.get(q) || 0) + 1);
  }
  const top = topBy([...counts.entries()], (e) => e[1], 3).map(([query, times]) => ({ query, times }));
  return { total: searches.length, unmatched: [...counts.values()].reduce((a, b) => a + b, 0), top };
}

export function savedNeverPlayed(library, played) {
  if (!library?.length) return null;
  const never = library.filter((t) => !played.has(t.artist + '\u0000' + t.track));
  return { saved: library.length, never: never.length, example: never[0] || null };
}

// The playlist with the biggest share of songs you never played this year.
export function abandonedPlaylist(playlists, played) {
  const scored = (playlists || []).filter((p) => p.tracks.length >= 5).map((p) => {
    const unplayed = p.tracks.filter((t) => !played.has(t.artist + '\u0000' + t.track)).length;
    return { name: p.name, size: p.tracks.length, unplayed, share: unplayed / p.tracks.length, lastModified: p.lastModified };
  });
  return topBy(scored, (p) => p.share * 1000 + p.size, 1)[0] || null;
}

// Spotify's ad labels look like "3P_Custom_Eggo Buyers_30Jan2023_US". Keep the readable middle.
export function cleanLabels(list) {
  if (!list?.length) return [];
  const out = new Set();
  for (const raw of list) {
    if (/^[0-9a-f-]{30,}$/i.test(raw) || /DEPRECATED|Wrapped_|Eligible/i.test(raw)) continue;
    let s = raw.replace(/^[13]P_/, '').replace(/^(Custom|Neustar|Experian|Acxiom|Oracle|Epsilon)_/i, '')
      .replace(/_\d{1,2}[A-Za-z]{3,9}\d{4}/g, '').replace(/_[A-Z]{2}$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    if (s.length >= 5 && s.length <= 40 && /[a-z]/.test(s)) out.add(s);
  }
  // Stable but varied pick: sort by a cheap hash so the same file gives the same labels.
  const h = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return [...out].sort((a, b) => h(a) - h(b));
}

// Marquee.json tags artists with a listener segment ("Light listeners", ...). Show it for the top artist.
function marquee(list, topArtists) {
  if (!list?.length || !topArtists.length) return null;
  const want = new Map(list.map((m) => [m.artist, m.segment]));
  for (const a of topArtists) if (want.has(a.name)) return { artist: a.name, segment: want.get(a.name) };
  return null;
}
