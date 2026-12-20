import os
import sqlite3
import requests
import pandas as pd
import pystac_client
import planetary_computer
import rasterio
from pyproj import Transformer
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel

app = FastAPI(title="AgroHydro-Sim API", version="2.0.0")

DB_PATH = "data/agrohydro.db"
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
STAC_API_URL = "https://planetarycomputer.microsoft.com/api/stac/v1"

os.makedirs("data", exist_ok=True)
os.makedirs("web", exist_ok=True)
app.mount("/static", StaticFiles(directory="web"), name="static")

def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS parseller (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ad TEXT NOT NULL,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            maks_ndvi REAL,
            son_ndvi REAL,
            onerilen_kc REAL
        )
    """)
    conn.commit()
    conn.close()

init_db()

class ParcelCreate(BaseModel):
    ad: str
    lat: float
    lon: float
    maks_ndvi: float | None = None
    son_ndvi: float | None = None
    onerilen_kc: float | None = None

@app.get("/")
def read_index():
    return FileResponse("web/index.html")

@app.get("/api/parcels")
def get_parcels():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = conn.execute("SELECT * FROM parseller ORDER BY id DESC").fetchall()
    conn.close()
    return [dict(r) for r in rows]

@app.post("/api/parcels")
def save_parcel(p: ParcelCreate):
    conn = sqlite3.connect(DB_PATH)
    cur = conn.execute(
        "INSERT INTO parseller (ad, lat, lon, maks_ndvi, son_ndvi, onerilen_kc) VALUES (?, ?, ?, ?, ?, ?)",
        (p.ad.strip(), p.lat, p.lon, p.maks_ndvi, p.son_ndvi, p.onerilen_kc),
    )
    conn.commit()
    new_id = cur.lastrowid
    conn.close()
    return {"id": new_id, "status": "ok"}

@app.delete("/api/parcels/{parcel_id}")
def delete_parcel(parcel_id: int):
    conn = sqlite3.connect(DB_PATH)
    conn.execute("DELETE FROM parseller WHERE id = ?", (parcel_id,))
    conn.commit()
    conn.close()
    return {"status": "deleted"}

@app.get("/api/weather")
def get_weather(lat: float, lon: float, kc: float = 0.70):
    try:
        params = {
            "latitude": lat,
            "longitude": lon,
            "daily": ["temperature_2m_max", "precipitation_sum", "et0_fao_evapotranspiration"],
            "timezone": "auto"
        }
        res = requests.get(OPEN_METEO_URL, params=params, timeout=15).json()["daily"]
        df = pd.DataFrame(res)
        df["etc"] = (df["et0_fao_evapotranspiration"] * kc).round(2)
        df["net"] = (df["precipitation_sum"] - df["etc"]).round(2)
        return {
            "dates": df["time"].tolist(),
            "temp_max": df["temperature_2m_max"].tolist(),
            "precip": df["precipitation_sum"].tolist(),
            "et0": df["et0_fao_evapotranspiration"].tolist(),
            "etc": df["etc"].tolist(),
            "net": df["net"].tolist(),
            "total_deficit": round(float(df["net"].sum()), 1),
            "total_precip": round(float(df["precipitation_sum"].sum()), 1),
            "total_etc": round(float(df["etc"].sum()), 1),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/ndvi")
def get_ndvi(lat: float, lon: float):
    try:
        katalog = pystac_client.Client.open(
            STAC_API_URL,
            modifier=planetary_computer.sign_inplace,
        )
        arama = katalog.search(
            collections=["sentinel-2-l2a"],
            intersects={"type": "Point", "coordinates": [lon, lat]},
            datetime="2025-04-01/2025-09-30",
            query={"eo:cloud_cover": {"lt": 15}},
        )
        ogeler = sorted(list(arama.items()), key=lambda x: x.datetime)[::2]
        sonuclar = []
        for oge in ogeler:
            tarih = oge.datetime.strftime("%Y-%m-%d")
            try:
                with rasterio.open(oge.assets["B04"].href) as src_red, rasterio.open(oge.assets["B08"].href) as src_nir:
                    donusturucu = Transformer.from_crs("EPSG:4326", src_red.crs, always_xy=True)
                    x, y = donusturucu.transform(lon, lat)
                    red_d = float(list(src_red.sample([(x, y)]))[0][0])
                    nir_d = float(list(src_nir.sample([(x, y)]))[0][0])
                    if (nir_d + red_d) > 0:
                        ndvi = (nir_d - red_d) / (nir_d + red_d)
                        sonuclar.append({"time": tarih, "ndvi": round(ndvi, 3)})
            except Exception:
                continue

        if not sonuclar:
            return {"dates": [], "values": [], "max_ndvi": None, "last_ndvi": None, "recommended_kc": None}

        df = pd.DataFrame(sonuclar).groupby("time", as_index=False)["ndvi"].mean()
        max_ndvi = round(float(df["ndvi"].max()), 3)
        last_ndvi = round(float(df["ndvi"].iloc[-1]), 3)
        rec_kc = round(float(min(max(1.25 * last_ndvi + 0.1, 0.15), 1.20)), 2)

        return {
            "dates": df["time"].tolist(),
            "values": df["ndvi"].round(3).tolist(),
            "max_ndvi": max_ndvi,
            "last_ndvi": last_ndvi,
            "recommended_kc": rec_kc,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
