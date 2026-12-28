import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { makeIsOpen } from './hours.js';
import { findOptions, goHome } from './public/planner.js';
import { loadStores } from './stores.js';
import { AppError, geocode, plan } from './transit.js';

if (!process.env.CONTACT) {
  console.error('Set CONTACT in .env first: copy .env.example to .env and add your email or website.');
  process.exit(1);
}
const stores = await loadStores();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2' };
const FILES = new Set(['/index.html', '/planner.js', '/demo.js', '/fonts/500.woff2', '/fonts/700.woff2']);

function place(p) {
  const ok = p && typeof p.name === 'string' && Number.isFinite(p.lat) && Number.isFinite(p.lon)
    && p.lat > 47 && p.lat < 55.2 && p.lon > 5.5 && p.lon < 15.5;
  if (!ok) throw new AppError('place', 400);
  return { name: p.name.slice(0, 200), lat: p.lat, lon: p.lon, state: typeof p.state === 'string' ? p.state.slice(0, 40) : '' };
}
async function body(req) {
  let s = '';
  for await (const c of req) if ((s += c).length > 5000) throw new AppError('input', 413);
  try { return JSON.parse(s); } catch { throw new AppError('input', 400); }
}

async function api(req, url) {
  if (url.pathname === '/api/health') return { ok: true, stores: stores.length };
  // POST keeps addresses out of access logs
  if (req.method !== 'POST') throw new AppError('input', 405);
  const b = (await body(req)) ?? {};
  if (url.pathname === '/api/geocode') {
    const text = String(b.text ?? '').trim().slice(0, 120);
    return text.length < 3 ? [] : geocode(text);
  }
  if (url.pathname === '/api/journeys') {
    const depart = Number(b.depart);
    if (!Number.isFinite(depart)) throw new AppError('input', 400);
    return goHome({ from: place(b.from), home: place(b.home), depart, plan });
  }
  if (url.pathname === '/api/options') {
    const origin = place(b.origin), home = place(b.home);
    const shopMin = Math.round(b.shopMin), depart = Number(b.depart);
    if (!(shopMin >= 5 && shopMin <= 90) || !Number.isFinite(depart)) throw new AppError('input', 400);
    const brands = Array.isArray(b.brands) ? b.brands : [];
    return findOptions({
      origin, home, depart, shopMin, plan, isOpen: makeIsOpen(home.state),
      stores: brands.length ? stores.filter(s => brands.includes(s.brand)) : stores,
    });
  }
  throw new AppError('input', 404);
}

createServer(async (req, res) => {
  const send = (status, type, data) => res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' }).end(data);
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return send(200, 'application/json', JSON.stringify(await api(req, url)));
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    if (!FILES.has(path)) return send(404, 'text/plain', 'Not found');
    send(200, TYPES[extname(path)], await readFile(new URL('./public' + path, import.meta.url)));
  } catch (e) {
    if (!(e instanceof AppError)) console.error(e);
    send(e.status ?? 500, 'application/json', JSON.stringify({ error: e.code ?? 'server' }));
  }
}).listen(process.env.PORT || 3000, () => console.log(`${stores.length} stores loaded. Open http://localhost:${process.env.PORT || 3000}`));
