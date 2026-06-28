# Helsinki Isochrone Map

An interactive heatmap that shows the **optimal area to live** in Helsinki based on travel times from multiple addresses. Add your workplace, gym, family's home — the map reveals where you can reach all of them fastest.

![Screenshot placeholder](docs/screenshot.png)

## Features

- **Add 1–6 addresses** — markers appear on the map instantly
- **Four transport modes** — public transit, walking, cycling, car
- **Isochrone bands** — 15 / 30 / 45 / 60 minute rings per address
- **Intersection heatmap** — when multiple addresses are selected, the overlapping zones highlight areas reachable from *all* of them within the time limit
  - Green = ≤ 15 min from every address
  - Yellow = ≤ 30 min
  - Orange = ≤ 45 min
  - Red = ≤ 60 min

## Tech stack

| Layer | Tool |
|---|---|
| Frontend | React 18 + Vite + TypeScript |
| Map | MapLibre GL JS + CartoDB Dark Matter tiles |
| Walk / bike / car routing | [Valhalla](https://valhalla1.openstreetmap.de) (public instance, no key needed) |
| Public transit routing | [Digitransit / HSL](https://digitransit.fi) (free API key required) |
| Geocoding | [Nominatim](https://nominatim.openstreetmap.org) (OpenStreetMap) |
| Polygon intersection | Turf.js |

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:5173 — walk, bike, and car modes work out of the box. For **public transit**, add a free API key (see below).

## Public transit (Digitransit)

1. Register for a free key at https://portal.digitransit.fi/
2. Copy `.env.example` → `.env`
3. Paste your key: `VITE_DIGITRANSIT_KEY=your_key_here`
4. Restart the dev server

## Build for production

```bash
npm run build
npm run preview
```

## Data sources & attribution

- Routing: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors via Valhalla
- Transit: © [HSL / Digitransit](https://digitransit.fi)
- Map tiles: © [CartoDB](https://carto.com/attributions) © OpenStreetMap contributors
- Geocoding: © [Nominatim / OpenStreetMap](https://nominatim.org)
