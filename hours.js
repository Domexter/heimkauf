// Reads OpenStreetMap opening hours, German public holidays included.
import OpeningHours from 'opening_hours';
process.env.TZ = 'Europe/Berlin'; // the library works in local time

const parsed = new Map();
export function makeIsOpen(state = '') {
  return (store, from, to) => {
    if (!store.hours) return null;
    const key = state + '|' + store.hours;
    if (!parsed.has(key)) {
      let oh = null;
      try { oh = new OpeningHours(store.hours, { lat: store.lat, lon: store.lon, address: { country_code: 'de', state } }); } catch { /* unreadable */ }
      parsed.set(key, oh);
    }
    const oh = parsed.get(key);
    if (!oh) return null;
    try {
      const a = new Date(from);
      if (oh.getUnknown(a)) return null;
      if (!oh.getState(a)) return false;
      const change = oh.getNextChange(a);
      return !change || change.getTime() >= to;
    } catch { return null; }
  };
}
