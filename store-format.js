// Shared by the server and the phone version
export class AppError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}

export const brandOf = b => [['ALDI', /^aldi/i], ['Lidl', /^lidl/i], ['PENNY', /^penny/i], ['Netto', /^netto/i], ['NORMA', /^norma/i]]
  .find(([, r]) => r.test(b))?.[0];

export function toStore(e) {
  const t = e.tags ?? {}, pos = e.center ?? e;
  if (!Number.isFinite(pos.lat) || !brandOf(t.brand ?? '')) return null;
  return {
    id: e.type[0] + e.id, name: t.brand, brand: brandOf(t.brand), lat: pos.lat, lon: pos.lon,
    address: [[t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', '),
    hours: t.opening_hours,
  };
}
