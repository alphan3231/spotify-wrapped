// POST /api/report: saves one anonymous error report as a private file in Vercel Blob,
// under reports/<date>/<kind>-<random>.json. Browse them in the Vercel dashboard
// (Storage → your Blob store) or with `npm run errors`.
//
// No IP address, user agent string or cookie is stored: only what clean() lets through.
import { put } from '@vercel/blob';
import { clean } from './_clean.js';

const MAX_BYTES = 8_000;
// A light guard against floods, per running instance: at most 60 reports a minute.
let windowStart = 0, count = 0;

export async function POST(request) {
  const now = Date.now();
  if (now - windowStart > 60_000) { windowStart = now; count = 0; }
  if (++count > 60) return new Response(null, { status: 429 });

  const text = await request.text();
  if (text.length > MAX_BYTES) return new Response(null, { status: 413 });
  let body;
  try { body = JSON.parse(text); } catch { return new Response(null, { status: 400 }); }

  const report = clean(body);
  if (!report) return new Response(null, { status: 400 });
  report.at = new Date(now).toISOString();

  const day = report.at.slice(0, 10);
  await put(`reports/${day}/${report.kind}.json`, JSON.stringify(report, null, 2), {
    access: 'private', addRandomSuffix: true, contentType: 'application/json',
  });
  return new Response(null, { status: 204 });
}
