// Pure ranking logic. Runs on the server (real timetable) and in the browser (demo town).
// plan(from, to, date) must resolve to a list of journeys:
//   { start, end, legs: [{ mode, name, headsign, start, end, from, to, stops }] }   (times in ms)
//   stops: intermediate stops, each { name, lat, lon, arr }

export const MIN = 60_000;
const MAX_WALK_M = 900;      // straight line, stop to shop
const WALK_M_PER_MIN = 80;
const STREET_FACTOR = 1.3;   // streets are longer than the straight line
const WAIT_GUESS = 10;       // minutes lost on average when you have to board again

export function metres(a, b) {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6_371_000;
}
export const walkMin = (a, b) => Math.max(1, Math.ceil((metres(a, b) * STREET_FACTOR) / WALK_M_PER_MIN));
export const earliest = list => list.reduce((a, b) => (!a || b.end < a.end ? b : a), null);

// Every place on the journey where you could break off to shop.
function breakPoints(journey, origin, home, depart) {
  const { legs } = journey;
  const points = [{ ...origin, t: depart, kind: 'start', leg: -1 }];
  const rides = legs.map((l, i) => i).filter(i => legs[i].mode !== 'WALK');
  if (rides.length) {
    const first = rides[0], last = rides.at(-1);
    if (first > 0) points.push({ ...legs[first].from, t: legs[first - 1].end, kind: 'before', leg: first - 1 });
    for (const i of rides) {
      for (const s of legs[i].stops) points.push({ ...s, t: s.arr, kind: 'between', leg: i, cut: true });
      points.push({ ...legs[i].to, t: legs[i].end, kind: i === last ? 'last' : 'change', leg: i });
    }
  }
  points.push({ ...home, t: journey.end, kind: 'home', leg: legs.length - 1 });
  return points;
}

function stepsUntil(journey, p) {
  return journey.legs.slice(0, p.leg + 1).map((l, i) => {
    const cut = i === p.leg && p.cut;
    return step(l, cut ? p : l.to, cut ? p.t : l.end);
  });
}
const step = (l, to = l.to, end = l.end) => ({
  type: l.mode === 'WALK' ? 'walk' : 'ride', mode: l.mode, name: l.name, headsign: l.headsign,
  from: l.from.name, to: to.name, start: l.start, end,
});

// Done shopping: the best journeys home from the shop, soonest arrival first.
export async function goHome({ from, home, depart, plan }) {
  const list = (await plan(from, home, depart)).sort((a, b) => a.end - b.end || b.start - a.start);
  // Skip any journey that leaves no later and arrives no earlier than one already kept
  const kept = [];
  for (const j of list) if (!kept.some(k => k.start >= j.start)) kept.push(j);
  return kept.slice(0, 4).map(j => ({ start: j.start, end: j.end, steps: j.legs.map(l => step(l)) }));
}

export async function findOptions({ origin, home, depart, shopMin, stores, plan, isOpen, limit = 5 }) {
  const base = earliest(await plan(origin, home, depart));
  if (!base) return { baseline: null, options: [], closed: 0 };

  // 1. Cheap estimate for every shop near the journey
  const best = new Map();
  const closed = new Set();
  const points = breakPoints(base, origin, home, depart);
  // stores can be a list, or a function that looks them up around the points
  if (typeof stores === 'function') stores = await stores(points);
  for (const p of points) {
    for (const s of stores) {
      if (Math.abs(s.lat - p.lat) > 0.0085 || metres(s, p) > MAX_WALK_M) continue;
      const walk = walkMin(p, s);
      const arrive = p.t + walk * MIN;
      const leave = arrive + shopMin * MIN;
      const open = isOpen(s, arrive, leave);
      if (open === false) { closed.add(s.id); continue; }
      const onFoot = leave + walkMin(s, home) * MIN;
      const guess = p.kind === 'last' || p.kind === 'home'
        ? onFoot
        : Math.min(onFoot, leave + (walk + WAIT_GUESS) * MIN + (base.end - p.t));
      if (!best.has(s.id) || guess < best.get(s.id).guess) best.set(s.id, { s, p, walk, arrive, leave, open, guess });
    }
  }
  for (const id of best.keys()) closed.delete(id);

  // 2. Real timetable from the most promising shops to home
  const shortlist = [...best.values()].sort((a, b) => a.guess - b.guess).slice(0, limit);
  const settled = await Promise.allSettled(shortlist.map(c => plan({ ...c.s, name: c.s.name }, home, c.leave)));
  if (shortlist.length && settled.every(r => r.status === 'rejected')) throw settled[0].reason;

  const options = settled.flatMap((r, i) => {
    const onward = r.status === 'fulfilled' && earliest(r.value);
    if (!onward) return [];
    const { s, p, walk, arrive, leave, open } = shortlist[i];
    return [{
      store: { id: s.id, name: s.name, brand: s.brand, address: s.address, lat: s.lat, lon: s.lon },
      hoursKnown: open === true,
      via: p.name, kind: p.kind, walk, arrive, leave, end: onward.end,
      later: Math.round((onward.end - base.end) / MIN),
      // Can be 0 when shopping fills time you would have spent waiting anyway
      detour: Math.max(0, Math.round((onward.end - base.end) / MIN) - shopMin),
      steps: [
        ...stepsUntil(base, p),
        { type: 'walk', mode: 'WALK', from: p.name, to: s.name, start: p.t, end: arrive },
        { type: 'shop', to: s.name, start: arrive, end: leave },
        ...onward.legs.map(l => step(l)),
      ],
    }];
  }).sort((a, b) => a.end - b.end || a.walk - b.walk);

  return {
    baseline: { start: base.start, end: base.end, steps: base.legs.map(l => step(l)) },
    options, closed: closed.size,
  };
}
