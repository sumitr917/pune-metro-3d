# Pune Metro 3D · पुणे मेट्रो

A realistic 3D train-driving simulator of Pune Metro, built with three.js (WebGL 2).

**▶ Play in your browser: https://sumitr917.github.io/pune-metro-3d/** (Chrome or Edge on a laptop or desktop, or a phone or tablet held sideways; choose Low quality on integrated graphics)

![Aerial view along the Mutha riverside](docs/screenshots/1-aerial-mutha-riverside.jpg)

| Driver's cab | Station platform |
|---|---|
| ![Cab view](docs/screenshots/2-cab-view.jpg) | ![Station platform](docs/screenshots/3-station-platform.jpg) |

**The whole game is one offline file:** `docs/index.html` (also built as `dist/PuneMetro3D.html`). It needs no internet, no server and no install: download it and double-click it to open it in Chrome or Edge.

*Unofficial fan-made simulator, not affiliated with or endorsed by Maha Metro, PMRDA or Pune IT City Metro.*

## What's in it

Station lists are as of December 2026.

- **Built from the real map:** the track alignment, station positions, streets (with river bridges and flyovers), rivers, canals, lakes, parks and grounds, and about 15,000 building footprints within ~330 m of the lines all come from OpenStreetMap. Where the map has no buildings, generated ones fill the gaps.
- **Landmarks on their real footprints:** Shaniwar Wada, Aga Khan Palace, the Balewadi sports-complex stadium, COEP and University main buildings, the District Court, Pune Junction, PCMC Bhavan, Mahatma Phule Mandai, Omkareshwar and Dagdusheth temples, Balgandharva Rangmandir, and the Parvati and Chaturshringi hill temples.
- **Line 1 (Purple):** PCMC → Swargate. The line is elevated through Pimpri, Kasarwadi, Dapodi and Khadki, then dips down a ramp and open cut into twin tunnels. It ends with 5 underground stations: Shivaji Nagar, District Court, Kasba Peth, Mahatma Phule Mandai and Swargate. Range Hills is built but not yet open, so trains pass through without stopping.
- **Line 2 (Aqua):** 16 elevated stations, Vanaz → Ramwadi (with the current names: Paud Phata, SNDT College, PMC, District Court, RTO Pune, Yerwada).
- **Line 3 (Pink):** 23 elevated stations, Maan → District Court, through Hinjawadi, Wakad, Balewadi, Baner and the University. 19 are in service; the 4 that are not yet open are passed without stopping.
- **District Court** is the interchange for all three lines.
- Each line can be driven in either direction.
- **Realistic rendering:**
  - physically based materials with procedurally painted textures (concrete formwork with monsoon streaks, Warli art on piers, Puneri wadas and peth buildings, society compounds, shop boards in Marathi and English)
  - real-time sun shadows and a physical sky with clouds
  - image-based lighting, tone mapping, bloom at night and ambient occlusion (High/Ultra)
  - a Pune December sun path, with golden hour, night and monsoon
- **Elevated stations:** a corrugated metal roof on white lattice arch trusses, white tree columns, polished granite platforms, glass balustrades and blue-grey wall cladding.
- **The city:**
  - streets under the viaduct with medians, footpaths and street lights, only where a real road runs under the line, with junctions and signals where real side roads meet it
  - traffic: autos, two-wheelers, cars, PMPML buses and tempos
  - pedestrians in trousers, sarees and kurtas
  - trees (rain tree, gulmohar, ashoka, palm), the Mula, Mutha, Mula-Mutha and Pavana rivers at their real widths with hyacinth, and the hills
- **The trains**, modelled on photos of the real rolling stock:
  - Lines 1 and 2: Titagarh aluminium cars. Silver lower body, a glossy black window zone between line-colour stripes, and black-and-silver doors with narrow windows. The black cab front has a line-colour outline, a tall windscreen beside a framed evacuation door, a band at coupler height that sweeps into the side stripe, vertical LED lamp strips, a marker light, a roof-level destination display and the Pune Metro roundel.
  - Line 3: Alstom Metropolis cars. Magenta wrap with a plum window band, rounded cab with a panoramic windscreen.
  - 3 cars with plug doors, pantograph and bogies, plus LED destination displays.
  - A fully enclosed cab, so you only see outside through the windows. It has a driver's desk with the speed display (DMI), a train-management screen, CCTV, labelled push buttons, master controller, emergency-brake mushroom, driver's seat and wiper.
- **Driving:**
  - traction and brake notches with jerk limits
  - ATP speed supervision with emergency braking on overspeed
  - optional ATO (automatic driving)
  - door interlocks, a timetable and stopping-accuracy scoring
  - passengers boarding and alighting
- **Sound:** synthesised motor and wheel sounds, horn and door chimes. Rain is not heard or seen under station roofs or underground. Underground there is no street traffic noise, only the tunnel's own rumble and ventilation hum.
- **Announcements:** spoken in Marathi, then Hindi, then English by your computer's own offline voices. The messages are destination, next station (with interchange), arriving, terminus and "stand away from the doors". If no Marathi voice is installed, the Hindi voice reads the Marathi text. To change the wording, edit `src/audio/announcements.js` and rebuild.

## Controls

| Key | Action |
|---|---|
| W / ↑ | Notch up (less brake → coast → more power) |
| S / ↓ | Notch down (less power → brake) |
| C | Coast (neutral) |
| E | Emergency brake · Q resets it |
| A | Toggle ATO (automatic driving) |
| O / X | Open doors (platform side) / close doors |
| Space | Horn |
| 1–5 | Camera: cab, chase, orbit, track-side, platform |
| Mouse drag / wheel | Look around / zoom |
| T, [ and ] | Jump to the next time-of-day preset / shift the clock back or forward 30 min |
| N | Cycle weather (clear / haze / monsoon) |
| Tab | Compact HUD (station list is hidden on narrow windows) · H help · M mute |
| P / Esc or ❚❚ (top right) | Pause menu: resume, restart the journey, controls, sound on/off, back to menu |

**Phones and tablets:** on-screen controls appear automatically on a touch screen.

| Touch | Action |
|---|---|
| ▲ POWER / ▼ BRAKE (right) | Tap to move one notch, hold to keep moving · COAST for neutral |
| EMERG | Emergency brake; it turns into RESET while the brake is on |
| OPEN / CLOSE, ATO, HORN (left) | Doors, automatic driving, horn (hold) |
| CAM · TIME · SKY · ? | Next camera · time of day · weather · help |
| ❚❚ (top right) | Pause menu (the game also pauses by itself when you switch apps) |
| Drag · pinch · double-tap | Look around · zoom · reset the view |

Low quality is selected by default on touch screens. Android Chrome goes fullscreen and locks to landscape when you start; on iPhone, turn the phone sideways. Add `#touch` to the URL to try the touch layout on a desktop.

**How to drive:**
1. Wait for the departure time, then notch up.
2. Keep under the permitted speed (the orange arc on the DMI).
3. Brake so you stop within ±1.2 m of the yellow "3 STOP" board.
4. Open the doors, let passengers board, close the doors and wait for the departure time.

## Quality settings

| Setting | Best for |
|---|---|
| Low | Older integrated GPUs |
| Medium | Intel Iris Xe and similar (the default on integrated GPUs) |
| High | Adds ambient occlusion and per-frame shadows |
| Ultra | Dedicated GPUs |

Resolution adapts automatically to keep the frame rate smooth.

## Building from source

The source lives in `src/` and needs Node 18 or newer.

```
npm install
npm run build      # writes dist/PuneMetro3D.html and docs/index.html (minified, fully self-contained)
npm run dev        # rebuilds on every change (with source maps)
```

The map comes from `src/core/mapdata.js`, which is generated from OpenStreetMap extracts cached in `tools/osm/cache/`. To refresh it, re-run the Overpass queries in `tools/osm/fetch.sh`, then run `node tools/osm/build-map.mjs`.

`build.mjs` bundles `src/main.js` with esbuild and inlines it, together with three.js, into `src/index.html`. No textures are downloaded: every texture is painted procedurally on canvas when the game loads.

## Project layout

```
src/core     math, noise, geometry batching, Pune line/station data
src/render   renderer + post-processing, sky/lighting, textures, materials
src/world    route alignment, viaduct, stations, city, terrain, trees, people, traffic
src/train    train model + cab, train physics / ATP / ATO
src/game     timetable, stops, scoring, boarding
src/audio    synthesised sound + announcements
src/ui       HUD and DMI
tools/osm    OpenStreetMap extract + converter that generates src/core/mapdata.js
```

## Disclaimer

This is an unofficial, fan-made simulator. It is not affiliated with or endorsed by Maha Metro, PMRDA or Pune IT City Metro.

## Map data

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database Licence (ODbL 1.0).
