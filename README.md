# AgroHydro-Sim · v2.0

A local, Turkish-language tool for comparing seven-day rainfall with estimated crop water demand at a saved point. The pilot location is **Cumra_3** in Çumra, Konya, Türkiye (37.5340° N, 32.7420° E). No field sensors are required.

**Research question** — How much can a change in the assumed crop coefficient shift the weekly rainfall balance when the weather stays the same?

[Worked example and limitations](docs/experiment.md) · [Reference balance check](scripts/check_2025.py) · [API](src/api.py)

## Try it

From the project root, run the example in PowerShell. Python is the only requirement for this mode.

```powershell
python .\preview.py
```

Open [the preview](http://127.0.0.1:8042/) if it does not open automatically. The preview uses illustrative weather at every location. Only the pilot coordinates use the archived 2025 vegetation series. Other demo points use fictional observations. Changes stay in memory. Select **Kc etkisini karşılaştır** to compare two historical coefficients under the same weather inputs.

## Run the application

Use Python 3.12 or newer. The installation and integration tests were run on Python 3.12 on Linux. No frontend build is required. Stop a running server with Ctrl+C.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn src.api:app --reload --port 8000
```

Open [the dashboard](http://127.0.0.1:8000/) or [the interactive API docs](http://127.0.0.1:8000/docs). SQLite creates data/agrohydro.db on first launch. **Çumra pilotunu seç** fills the pilot coordinates. Click **Kaydet** to save and load the analysis. The plus button accepts a new point via map or keyboard. Search, select or delete individual records in the interface.

Run from the repository root because the API uses relative paths. Keep the server on loopback. There is no user authentication. Saved points are local, but location queries go to external services. Map requests reveal the viewed area. Keep private coordinates, credentials and databases out of Git.

## Architecture

```mermaid
flowchart TD
  UI["Browser · Leaflet and Chart.js"] --> JS["web/api.js · response validation"]
  JS --> API["FastAPI · src/api.py"]
  API --> DB["SQLite · saved points"]
  API --> Weather["Open-Meteo · weather forecast"]
  API --> STAC["Planetary Computer · Sentinel-2 L2A"]
  UI --> Map["OpenStreetMap · base map"]
```

The page structure, styles, application logic and transport live in separate files under web/. Weather and vegetation requests are independent. The interface discards stale responses when the user switches points.

| Route | Contract |
| --- | --- |
| GET /api/parcels | Saved points in descending ID order |
| POST /api/parcels | JSON with ad (name), lat and lon. Optional satellite summaries are nullable. |
| DELETE /api/parcels/{parcel_id} | Delete a saved point |
| GET /api/weather?lat=…&lon=…&kc=… | Seven days of maximum temperature, rainfall, ET₀, ETc and signed rainfall balance |
| GET /api/ndvi?lat=…&lon=… | April–September 2025 dates, NDVI values, peak, last value and a rounded coefficient |

## Pilot observations

The [pilot series](web/cumra-2025.json) contains 41 point samples selected from April–September 2025. The peak was **0.704 on 3 August**. The last selected sample was **0.554 on 24 September**. These numbers reproduce the original raw-band calculation. They have not been compared with field measurements.

The live dashboard displays this labelled snapshot only at the matching pilot coordinates while it requests the archive. A successful API response replaces it. If the service fails or returns no usable data the snapshot remains available. Other locations never inherit pilot values.

The release environment could query the STAC catalogue but the default GDAL HTTPS reader could not validate the raster host certificate. The series was reproduced separately by reading the required GeoTIFF blocks with certificate-verified HTTP range requests and sampling the blocks with Rasterio. The backend still uses its original reader. A local TLS or network problem can therefore leave other points without observations.

## Interpretation

$$NDVI = (B08 - B04) / (B08 + B04)$$

The API searches for scenes with less than 15% reported cloud cover and samples every other matching scene in chronological order. It reads one red and near-infrared pixel at the selected point, requires a positive denominator and averages repeated dates. It skips unreadable images. A scene-level filter cannot guarantee a clear pixel. No field boundaries, pixel-level cloud mask or explicit reflectance offset correction are used. Check sensor metadata and pixel quality before scientific use.

$$K_c = \min(1.20, \max(0.15, 1.25\,NDVI + 0.10))$$

This mapping is an experimental assumption without local crop calibration. The API returns a two-decimal coefficient. The scenario comparison applies the formula before rounding, so 0.554 gives 0.7925. The dashboard starts with a constant baseline of 0.70. Applying a historical coefficient is an explicit, session-only choice. It cannot establish current crop condition.

$$ET_c = K_c\,ET_0 \qquad B = P - ET_c$$

ET₀ is reference evapotranspiration. ETc is estimated crop demand under standard conditions. Both terms and total rainfall P are in mm/day. The weather endpoint rounds daily ETc and net values to two decimals, then reports weekly totals to one decimal. The comparison uses unrounded products, so small differences can occur. A negative B indicates demand above rainfall. Soil storage, irrigation history, effective rainfall, runoff, stress and drainage are missing. The tool cannot prescribe an irrigation volume or establish savings.

## Reproduce the pilot check

Run the following with the environment above. The first command downloads daily archive values, checks units and verifies all 365 dates. The other two run offline tests. The JavaScript tests require Node.js 22 or newer.

```powershell
.\.venv\Scripts\python.exe scripts\check_2025.py
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
node --test tests/agro.test.mjs
```

The historical script used a nearby coordinate. Repeating the same archive calculation for both inputs on 20 December 2026 returned the following annual **reference** balances.

| Requested point | Rain (mm) | ET₀ (mm) | Rain − ET₀ (mm) |
| --- | ---: | ---: | ---: |
| Legacy archive (37.5700, 32.7800) | 243.20 | 1501.80 | −1258.60 |
| Cumra_3 (37.5340, 32.7420) | 226.70 | 1480.54 | −1253.84 |

The two requests selected different model grid cells. These totals describe reference demand at the grid scale. The seven-day dashboard uses crop ET instead. Archive revisions can change results.

The Python tests use a disposable SQLite database, a local HTTP server, fixture weather and georeferenced test rasters. They exercise the API independently of remote service availability. The earlier Streamlit experiments and the original database are outside this distribution.

## Sources and reuse

- [FAO-56 chapter 6](https://www.fao.org/4/x0490e/x0490e0b.htm) describes standard crop ET. [Chapter 8](https://www.fao.org/4/x0490e/x0490e0e.htm) covers soil water stress and root-zone accounting.
- Weather and archive data by [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Balances and totals are derived here. Check the [free API terms](https://open-meteo.com/en/terms) before commercial use.
- Contains modified Copernicus Sentinel data (2025), accessed via [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a).
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Review the [tile policy](https://operations.osmfoundation.org/policies/tiles/).
- Leaflet, Chart.js and Inter are bundled with notices in web/vendor/.

## AI-assisted development

The project owner supplied the problem, pilot location, model, existing API and design requirements. AI tools assisted with implementation, integration, documentation and tests. The calculations have not been validated against measurements of crop water use or irrigation outcomes.
