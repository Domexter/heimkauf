// Timetable and address search via Transitous (MOTIS API). Spec: github.com/motis-project/motis openapi.yaml
import { AppError } from './store-format.js';
const BASE = 'https://api.transitous.org/api';
const LIMIT = Number(process.env.PLAN_DAILY_LIMIT) || 700;
const cache = new Map();
let day = '', used = 0;

export { AppError };

async function get(path, params, ttl) {
  const url = `${BASE}${path}?${new URLSearchParams(params)}`;
  const hit = cache.get(url);
  if (hit && hit.until > Date.now()) return hit.data;
  if (path.endsWith('/plan')) {
    const today = new Date().toDateString();
    if (today !== day) { day = today; used = 0; }
    if (++used > LIMIT) throw new AppError('limit', 429);
  }
  let res;
  try {
    res = await fetch(url, {
      // Browsers identify the app by Referer; an extra header would only trigger a CORS preflight
      headers: globalThis.document ? {} : { 'User-Agent': `heimkauf/0.1.0 (${process.env.CONTACT})` },
      signal: AbortSignal.timeout(20_000),
    });
  } catch { throw new AppError('upstream', 502); }
  if (!res.ok) {
    console.error('Transitous', res.status, path); // no coordinates in the log
    throw new AppError(res.status === 429 ? 'limit' : 'upstream', 502);
  }
  const data = await res.json();
  if (cache.size > 2000) for (const k of [...cache.keys()].slice(0, 1000)) cache.delete(k);
  cache.set(url, { data, until: Date.now() + ttl });
  return data;
}

const ms = s => Date.parse(s);
const place = p => ({ name: p.name, lat: p.lat, lon: p.lon });

export function normalise(itinerary, from, to) {
  const legs = itinerary.legs.map(l => ({
    mode: l.mode, name: l.displayName || l.routeShortName || l.mode, headsign: l.headsign,
    from: place(l.from), to: place(l.to), start: ms(l.startTime), end: ms(l.endTime),
    stops: (l.intermediateStops ?? [])
      .filter(s => s.arrival && !s.cancelled && s.dropoffType !== 'NOT_ALLOWED')
      .map(s => ({ ...place(s), arr: ms(s.arrival) })),
  }));
  // The API calls coordinates START and END
  if (legs.length) { legs[0].from.name = from.name; legs.at(-1).to.name = to.name; }
  return { start: ms(itinerary.startTime), end: ms(itinerary.endTime), legs };
}

export async function plan(from, to, depart) {
  const data = await get('/v6/plan', {
    fromPlace: `${from.lat},${from.lon}`, toPlace: `${to.lat},${to.lon}`,
    time: new Date(Math.ceil(depart / 60_000) * 60_000).toISOString(),
    detailedLegs: 'false', numItineraries: '3', language: 'de',
  }, 120_000);
  return [...(data.itineraries ?? []), ...(data.direct ?? [])]
    .filter(i => i.legs?.length && !i.legs.some(l => l.cancelled))
    .map(i => normalise(i, from, to))
    .filter(i => i.start >= depart - 60_000);
}

export async function geocode(text) {
  const list = await get('/v1/geocode', { text, language: 'de' }, 86_400_000);
  return list.filter(m => !m.country || m.country === 'DE').slice(0, 6).map(m => {
    const area = m.areas?.find(a => a.default)?.name;
    const street = m.type === 'ADDRESS' && m.street ? [m.street, m.houseNumber].filter(Boolean).join(' ') : m.name;
    return {
      name: [street, area && area !== street ? area : ''].filter(Boolean).join(', '),
      lat: m.lat, lon: m.lon,
      state: m.areas?.find(a => Number(a.adminLevel) === 4)?.name,
    };
  });
}
