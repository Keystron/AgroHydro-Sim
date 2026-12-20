"""Local, temporary UI preview. No production API, database, or remote sensors."""

import argparse
import json
import mimetypes
from pathlib import Path
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlsplit, parse_qs
import webbrowser

WEB = Path(__file__).resolve().parent / "web"
items = [
    {"id": 1, "ad": "Cumra_3", "lat": 37.5340, "lon": 32.7420},
    {"id": 2, "ad": "Örnek parsel A", "lat": 37.5451, "lon": 32.7150},
    {"id": 3, "ad": "Örnek parsel B", "lat": 37.5142, "lon": 32.7690},
]


class Preview(BaseHTTPRequestHandler):
    def send(self, data, kind="application/json", status=200):
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlsplit(self.path)
        q = parse_qs(url.query)
        if url.path == "/":
            html = (WEB / "index.html").read_text(encoding="utf-8")
            self.send(
                html.replace(
                    "<head>", '<head><meta name="agro-preview" content="true">'
                ).encode(),
                "text/html; charset=utf-8",
            )
        elif url.path.startswith("/static/"):
            path = (WEB / url.path[8:]).resolve()
            if path.is_file() and WEB in path.parents:
                self.send(
                    path.read_bytes(),
                    (
                        "text/javascript"
                        if path.suffix == ".js"
                        else mimetypes.guess_type(path)[0] or "application/octet-stream"
                    ),
                )
            else:
                self.send_error(404)
        elif url.path == "/api/parcels":
            self.send(items)
        elif url.path == "/api/weather":
            k = float(q.get("kc", [0.70])[0])
            et0 = [4.9, 5.2, 4.1, 3.8, 4.5, 5.3, 5.7]
            precip = [0, 1.2, 3.5, 6.1, 0.8, 0, 0.4]
            etc = [round(v * k, 2) for v in et0]
            net = [round(p - v, 2) for p, v in zip(precip, etc)]
            self.send(
                dict(
                    dates=[f"2026-05-{day:02d}" for day in range(11, 18)],
                    temp_max=[22, 21, 19, 19, 22, 21, 23],
                    et0=et0,
                    precip=precip,
                    etc=etc,
                    net=net,
                    total_deficit=round(sum(net), 1),
                    total_precip=round(sum(precip), 1),
                    total_etc=round(sum(etc), 1),
                )
            )
        elif url.path == "/api/ndvi":
            if q.get("lat") == ["37.534"] and q.get("lon") == ["32.742"]:
                return self.send((WEB / "cumra-2025.json").read_bytes())
            self.send(
                dict(
                    dates=[
                        "2025-" + d
                        for d in "04-04 04-20 05-07 05-19 06-05 06-17 07-03 07-14 07-29 08-19 09-02".split()
                    ],
                    values=[
                        0.19,
                        0.24,
                        0.37,
                        0.34,
                        0.49,
                        0.56,
                        0.65,
                        0.63,
                        0.704,
                        0.621,
                        0.554,
                    ],
                    max_ndvi=0.704,
                    last_ndvi=0.554,
                    recommended_kc=0.79,
                )
            )
        else:
            self.send_error(404)

    def do_POST(self):
        if self.path != "/api/parcels":
            return self.send_error(404)
        row = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        row["id"] = max((x["id"] for x in items), default=0) + 1
        items.append(row)
        self.send(row)

    def do_DELETE(self):
        if not self.path.startswith("/api/parcels/"):
            return self.send_error(404)
        items[:] = [p for p in items if str(p["id"]) != self.path.split("/")[-1]]
        self.send({"ok": True})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    httpd = HTTPServer(("127.0.0.1", 8042), Preview)
    print("Demo: http://127.0.0.1:8042  |  Ctrl+C")
    if not args.no_browser:
        webbrowser.open("http://127.0.0.1:8042/")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        httpd.server_close()
