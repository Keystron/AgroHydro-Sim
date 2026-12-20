"""Recompute 2025 reference balances at two distinct coordinates, without a satellite assumption."""

from datetime import date, timedelta
from decimal import Decimal
import requests

ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
POINTS = {"Legacy archive": (37.57, 32.78), "Cumra_3": (37.534, 32.742)}
DAYS = [(date(2025, 1, 1) + timedelta(days=i)).isoformat() for i in range(365)]


def summarize(daily):
    if daily["time"] != DAYS:
        raise ValueError("Expected all 365 days of 2025 in chronological order")
    totals = []
    for key in ("precipitation_sum", "et0_fao_evapotranspiration"):
        values = daily[key]
        if len(values) != len(DAYS) or any(v is None for v in values):
            raise ValueError(f"Incomplete {key}")
        numbers = [Decimal(str(v)) for v in values]
        if not all(v.is_finite() and v >= 0 for v in numbers):
            raise ValueError(f"Invalid {key}")
        totals.append(sum(numbers))
    rain, et0 = totals
    return rain, et0, rain - et0


def check(name, latitude, longitude):
    response = requests.get(
        ARCHIVE,
        params={
            "latitude": latitude,
            "longitude": longitude,
            "start_date": DAYS[0],
            "end_date": DAYS[-1],
            "daily": [
                "temperature_2m_max",
                "precipitation_sum",
                "et0_fao_evapotranspiration",
            ],
            "timezone": "Europe/Istanbul",
        },
        timeout=30,
    )
    response.raise_for_status()
    data = response.json()
    for key in ["precipitation_sum", "et0_fao_evapotranspiration"]:
        if data["daily_units"][key] != "mm":
            raise ValueError(f"Unexpected unit for {key}")
    rain, et0, balance = summarize(data["daily"])
    print(
        f"{name} ({latitude}, {longitude}) -> grid ({data['latitude']}, {data['longitude']})"
    )
    print(f"2025 | Rain {rain:.2f} mm | ET0 {et0:.2f} mm | P - ET0 {balance:.2f} mm")


if __name__ == "__main__":
    for label, point in POINTS.items():
        check(label, *point)
