// Replaces the server: the phone talks to Transitous and Overpass directly.
import { makeIsOpen } from '../hours.js';
import { findOptions, goHome } from '../public/planner.js';
import { AppError, toStore } from '../store-format.js';
import { geocode, plan } from '../transit.js';

const SERVERS = ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const seen = new Map();

async function storesNear(points) {
  const spots = [...new Set(points.map(p => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`))].sort();
  const key = spots.join(';');
  if (seen.has(key)) return seen.get(key);
  const query = `[out:json][timeout:25];(${spots.map(s => `nwr["shop"="supermarket"]["brand"~"^(aldi|lidl|penny|netto|norma)",i](around:1000,${s});`).join('')});out center tags;`;
  for (const url of SERVERS) {
    try {
      const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(30_000) });
      if (!res.ok) continue;
      const data = await res.json();
      if (/error|timed out/i.test(data.remark ?? '')) continue;
      const list = data.elements.map(toStore).filter(Boolean);
      seen.set(key, list);
      return list;
    } catch { /* try the next server */ }
  }
  throw new AppError('stores', 502);
}

export const api = {
  journeys: q => goHome({ ...q, plan }),
  geocode: ({ text }) => geocode(text),
  options: q => findOptions({
    ...q, plan, isOpen: makeIsOpen(q.home.state),
    stores: async points => (await storesNear(points)).filter(s => !q.brands.length || q.brands.includes(s.brand)),
  }),
};
