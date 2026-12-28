# Heimkauf

Live: https://domexter.github.io/heimkauf/

Enter where you are and where you live. Heimkauf finds the bus or train home and the discounter (ALDI, Lidl, Netto, NORMA, PENNY) that costs you the least extra time.

## Run it

Needs Node 22.9 or newer.

    npm install
    cp .env.example .env     # then set CONTACT to your email or website
    npm start                # http://localhost:3000

The first start downloads all German discounters from OpenStreetMap into `data/stores.json`. Refresh them now and then with `npm run stores` and a restart.
`http://localhost:3000/?demo` shows a made-up town with no outside requests. `npm test` runs the tests.

## Phone version without a server

`npm run phone` writes `index.html`, one file that contacts the timetable and store services straight from the browser. Put it on any static HTTPS host, such as GitHub Pages. Add `?demo` to its address for the made-up town. It looks up shops with each search through overpass.private.coffee, with overpass-api.de as backup, so use the server version for many users.

## How it ranks

1. Get the fastest journey home from the departure time.
2. Take every stop on it, including those you would ride past, and find discounters within 900 m that are open for your whole visit.
3. Estimate each shop's detour and keep the best five.
4. Ask the timetable for the real journey from each of the five to your home, starting when you finish shopping.
5. Sort by arrival at home. Detour = extra time minus shopping time.

One search uses up to 6 journey requests.

**Done shopping** asks for the next journeys home from the chosen shop, starting now (1 request). The last trip stays on the phone for 8 hours, so it survives a page reload.

## Files

- `public/planner.js`: ranking, no outside dependencies
- `transit.js`: Transitous (journeys, address search), cache, daily limit
- `phone/`: serverless version and its build script
- `stores.js`: store download. `hours.js`: opening hours and public holidays
- `public/index.html`: interface in English and German. `public/demo.js`: demo town

## Limits

- Only shops near the fastest route are considered. A slower route could pass a better shop.
- Walks to a shop are estimated from straight-line distance.
- Shops missing from OpenStreetMap are not found. Shops without opening hours there are marked.
- "Netto" covers both Netto Marken-Discount and the northern Netto.

## Before going public

- Transitous is for open-source, non-commercial apps. Publish the code, and contact them before exceeding about 720 journey requests a day (about 120 searches here): https://transitous.org/api/
- For a commercial app or more traffic, host MOTIS yourself (https://github.com/motis-project/motis) and check the licence of each timetable feed. Change `BASE` in `transit.js`.
- Add an Impressum and a privacy notice. Addresses pass through your server to Transitous.
- Add HTTPS and per-visitor rate limiting at your reverse proxy. Browsers only share location over HTTPS.

## Licences

Code: MIT. Barlow font: OFL (`public/fonts/LICENSE`). `opening_hours`: LGPL-3.0. Store data: © OpenStreetMap contributors, ODbL. Timetables: https://transitous.org/sources/
