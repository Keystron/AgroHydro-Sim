"""Local integration tests. API imports and writes happen only in a temporary directory."""

from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest import TestCase, mock
import os
import shutil
import socket
import tempfile
import threading
import time
import unittest
import requests
import uvicorn
import rasterio
import numpy as np

from scripts.check_2025 import summarize, DAYS

ROOT = Path(__file__).resolve().parents[1]


class APIIntegration(TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        previous = Path.cwd()
        os.chdir(tmp.name)
        cls.addClassCleanup(os.chdir, previous)
        shutil.copytree(ROOT / "web", "web")
        from src import api

        cls.api = api
        cls.client = requests.Session()
        cls.client.trust_env = False
        cls.addClassCleanup(cls.client.close)
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        cls.url = "http://127.0.0.1:" + str(sock.getsockname()[1])
        server = uvicorn.Server(uvicorn.Config(api.app, log_level="error"))
        worker = threading.Thread(
            target=server.run, kwargs={"sockets": [sock]}, daemon=True
        )
        worker.start()

        def stop():
            server.should_exit = True
            worker.join(6)
            sock.close()

        cls.addClassCleanup(stop)
        for _ in range(100):
            if server.started:
                break
            time.sleep(0.05)
        if not server.started:
            raise RuntimeError("Local API did not start")

    def get(self, path):
        response = self.client.get(self.url + path, timeout=5)
        response.raise_for_status()
        return response

    def test_web_routes(self):
        self.assertIn("/static/app.js", self.get("/").text)
        for name in (
            "app.js",
            "styles.css",
            "api.js",
            "icons.js",
            "vendor/leaflet.js",
            "vendor/chart.umd.js",
        ):
            self.assertTrue(self.get("/static/" + name).content)
        self.assertEqual(
            self.client.get(self.url + "/data/agrohydro.db", timeout=3).status_code, 404
        )

    def test_create_read_delete(self):
        path = "/api/parcels"
        self.assertEqual(self.get(path).json(), [])
        values = {"ad": " Çumra 3 ", "lat": 37.534, "lon": 32.742}
        response = self.client.post(self.url + path, json=values, timeout=4)
        response.raise_for_status()
        row = self.get(path).json()[0]
        self.assertEqual(row["ad"], "Çumra 3")
        self.assertEqual(row["id"], response.json()["id"])
        self.assertIsNone(row["son_ndvi"])
        self.client.delete(
            self.url + path + "/" + str(row["id"]), timeout=4
        ).raise_for_status()
        self.assertEqual(self.get(path).json(), [])

    def test_missing_name(self):
        r = self.client.post(
            self.url + "/api/parcels", json={"lat": 0, "lon": 0, "name": "A"}, timeout=4
        )
        self.assertEqual(r.status_code, 422)

    def test_forecast(self):
        daily = dict(
            time=DAYS[:7],
            temperature_2m_max=[22] * 7,
            precipitation_sum=[0, 2, 3, 0, 0, 1, 0],
            et0_fao_evapotranspiration=[4] * 7,
        )
        with mock.patch.object(self.api.requests, "get") as weather:
            weather.return_value.json.return_value = {"daily": daily}
            data = self.get("/api/weather?lat=37.534&lon=32.742&kc=0.75").json()
            self.assertEqual(weather.call_args.kwargs["params"]["latitude"], 37.534)
            self.assertEqual(data["total_deficit"], -15)
            self.assertEqual(data["total_etc"], 21)
            self.assertEqual(data["net"], [-3, -1, 0, -3, -3, -2, -3])

    def test_sentinel_point(self):
        # Synthetic, georeferenced local GeoTIFFs. The real raster reader and CRS transform run.
        images = []
        for day, red, nir in [(1, 148, 852), (2, 250, 750), (3, 223, 777)]:
            assets = {}
            for key, value in [("B04", red), ("B08", nir)]:
                path = Path(f"{day}-{key}.tif")
                with rasterio.open(
                    path,
                    "w",
                    driver="GTiff",
                    width=2,
                    height=2,
                    count=1,
                    dtype="uint16",
                    crs="EPSG:4326",
                    transform=rasterio.transform.from_origin(32.74, 37.54, 0.01, 0.01),
                ) as dst:
                    dst.write(np.array([[value, 0], [0, 0]], dtype="uint16"), 1)
                assets[key] = SimpleNamespace(href=str(path))
            images.append(
                SimpleNamespace(
                    datetime=datetime(2025, 6, day, tzinfo=timezone.utc), assets=assets
                )
            )
        with mock.patch.object(self.api.pystac_client.Client, "open") as catalog:
            search = catalog.return_value.search
            search.return_value.items.return_value = images[::-1]
            data = self.get("/api/ndvi?lat=37.534&lon=32.742").json()
            self.assertEqual(
                search.call_args.kwargs["intersects"]["coordinates"], [32.742, 37.534]
            )
            self.assertEqual(data["values"], [0.704, 0.554])
            self.assertEqual(data["recommended_kc"], 0.79)
            self.assertEqual(data["max_ndvi"], 0.704)
            self.assertEqual(data["last_ndvi"], 0.554)

    def test_empty_catalog(self):
        with mock.patch.object(self.api.pystac_client.Client, "open") as catalog:
            catalog.return_value.search.return_value.items.return_value = []
            data = self.get("/api/ndvi?lat=37.534&lon=32.742").json()
            self.assertEqual(data["values"], [])
            self.assertIsNone(data["recommended_kc"])


class ArchiveCheck(TestCase):
    def test_reference_balance(self):
        sample = dict(
            time=DAYS, precipitation_sum=[1] * 365, et0_fao_evapotranspiration=[3] * 365
        )
        self.assertEqual(summarize(sample)[-1], -730)
        sample["precipitation_sum"][0] = None
        with self.assertRaises(ValueError):
            summarize(sample)


if __name__ == "__main__":
    unittest.main()
