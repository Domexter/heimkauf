// A made-up town with a tiny timetable, so the app can be tried and tested offline.
import { MIN, metres, walkMin } from './planner.js';

const at = (name, x, y) => ({ name, lat: 51 + y / 111.2, lon: 10 + x / 70 }); // x, y in km
export const places = [
  at('Musterstadt, Hafenbüro', 0, 0.2), at('Musterstadt, Lindenweg 8', 6.3, 3.4),
  at('Musterstadt, Universität', 1.5, -0.2), at('Musterstadt, Gartenstraße 21', 5, 0.3),
  at('Musterstadt, Seeblick 3', 6.1, 1.9),
].map((p, i) => ({ ...p, id: 'p' + i }));

const lines = [
  { name: 'S3', mode: 'SUBURBAN', headsign: 'Ostkreuzung', every: 10, first: 4, stops: [
    [at('Hafen', 0, 0), 0], [at('Universität', 1.4, 0), 2], [at('Rathaus', 2.8, 0.1), 5], [at('Marktplatz', 4, 0), 8], [at('Ostkreuzung', 5.2, 0), 11]] },
  { name: 'Bus 112', mode: 'BUS', headsign: 'Waldsiedlung', every: 15, first: 7, stops: [
    [at('Marktplatz', 4.05, 0.04), 0], [at('Stadtpark', 4.8, 0.9), 3], [at('Seeblick', 5.8, 1.9), 7], [at('Lindenweg', 6.1, 3.1), 11], [at('Waldsiedlung', 6.6, 3.9), 14]] },
];

export const stores = [
  ['ALDI Nord', 'Hafenstraße 12', -0.4, 0.35], ['Netto', 'Rathausgasse 4', 2.95, 0.2], ['Lidl', 'Am Markt 9', 4.1, 0.2],
  ['PENNY', 'Parkallee 30', 5.15, 1.0], ['ALDI Nord', 'Seeblick 41', 6.05, 2.15], ['NORMA', 'Waldstraße 2', 6.75, 3.75],
].map(([brand, address, x, y], i) => ({ id: 'd' + i, brand: brand.replace(" Nord", ""), address, ...at(brand, x, y) }));

// Mon-Sat 07:00-21:00, closed on Sundays
export function isOpen(_, from, to) {
  const a = new Date(from), b = new Date(to);
  const h = d => d.getHours() + d.getMinutes() / 60;
  return a.getDay() !== 0 && a.getDate() === b.getDate() && h(a) >= 7 && h(b) <= 21;
}

const walkLeg = (from, to, start) => ({ mode: 'WALK', from, to, start, end: start + walkMin(from, to) * MIN, stops: [] });
const near = (a, b) => metres(a, b) <= 1000;

function ride(line, i, j, ready) {
  const [from, offA] = line.stops[i], [to, offB] = line.stops[j];
  const period = line.every * MIN, shift = (line.first + offA) * MIN;
  const start = Math.ceil((ready - shift) / period) * period + shift;
  const when = off => start + (off - offA) * MIN;
  return { mode: line.mode, name: line.name, headsign: line.headsign, from, to, start, end: when(offB),
    stops: line.stops.slice(i + 1, j).map(([s, off]) => ({ ...s, arr: when(off) })) };
}

export async function plan(from, to, depart) {
  const found = [];
  const finish = legs => found.push({ start: legs[0].start, end: legs.at(-1).end, legs });
  if (walkMin(from, to) <= 30) finish([walkLeg(from, to, depart)]);
  const go = (legs, pos, t, used) => {
    for (const line of lines) {
      if (used.includes(line)) continue;
      line.stops.forEach(([a], i) => {
        if (!near(pos, a)) return;
        const w = walkLeg(pos, a, t);
        for (let j = i + 1; j < line.stops.length; j++) {
          const r = ride(line, i, j, w.end);
          const next = [...legs, w, r];
          if (near(r.to, to)) finish([...next, walkLeg(r.to, to, r.end)]);
          go(next, r.to, r.end, [...used, line]);
        }
      });
    }
  };
  go([], from, depart, []);
  return found;
}
