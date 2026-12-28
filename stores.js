// Downloads every German discounter from OpenStreetMap once, so the app never queries Overpass per user.
// Refresh with: npm run stores
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { toStore } from './store-format.js';

const FILE = new URL('./data/stores.json', import.meta.url);
const QUERY = `[out:json][timeout:300];
area["ISO3166-1"="DE"]["admin_level"="2"]->.de;
nwr["shop"="supermarket"]["brand"~"^(aldi|lidl|penny|netto|norma)",i](area.de);
out center tags;`;

export async function download() {
  console.log('Downloading German discounters from OpenStreetMap. This can take a few minutes.');
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST', body: new URLSearchParams({ data: QUERY }),
    headers: { 'User-Agent': `heimkauf/0.1.0 (${process.env.CONTACT})` },
    signal: AbortSignal.timeout(330_000),
  });
  if (!res.ok) throw new Error(`Overpass answered ${res.status}. Try again in a few minutes.`);
  const data = await res.json();
  const stores = data.elements.map(toStore).filter(Boolean);
  if (stores.length < 1000) throw new Error(`Only ${stores.length} stores came back (${data.remark ?? 'incomplete answer'}). Old data kept.`);
  await mkdir(new URL('.', FILE), { recursive: true });
  const tmp = new URL('./data/stores.tmp', import.meta.url);
  await writeFile(tmp, JSON.stringify(stores));
  await rename(tmp, FILE);
  console.log(`Saved ${stores.length} stores.`);
  return stores;
}

export async function loadStores() {
  try { return JSON.parse(await readFile(FILE, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; return download(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.CONTACT) { console.error('Set CONTACT in .env first (see .env.example).'); process.exit(1); }
  await download();
}
