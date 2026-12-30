"""Global tech companies on Lever (public postings API): Palantir, for the Global companies board.

One request per company returns every open posting with its description (a complete feed). Postings
in Europe or Asia are kept (`country` is an ISO code; fetcher/regions.py); remote-only ones without a
country drop. A company that closed its board (404) only skips itself, like greenhouse.py.
"""
from __future__ import annotations

import time

import requests

from fetcher.models import MAX_DESCRIPTION, Job
from fetcher.net import get_json, to_day
from fetcher.regions import board_cities, places

NAME = "Lever"

API = "https://api.lever.co/v0/postings/{company}"

# Lever company id -> name as students know it.
COMPANIES = {"palantir": "Palantir", "ninjavan": "Ninja Van", "nium": "Nium"}


def parse(data: list, company: str) -> list[Job]:
    jobs = []
    for p in data or []:
        cat = p.get("categories") or {}
        found = places(cat.get("allLocations") or [cat.get("location") or ""], p.get("country") or "", codes=True)
        if not (p.get("id") and p.get("text") and p.get("hostedUrl") and found):
            continue
        city, cities = board_cities(found)
        jobs.append(Job(
            source=NAME,
            source_id=p["id"],
            title=p["text"].strip(),
            company=company,
            url=p["hostedUrl"],
            location=" · ".join(found),
            city=city,
            cities=cities,
            posted_at=to_day((p.get("createdAt") or 0) / 1000 or None),
            tags=", ".join(filter(None, [cat.get("team"), cat.get("commitment")])),
            description=(p.get("descriptionPlain") or "")[:MAX_DESCRIPTION],
        ))
    return jobs


def fetch() -> list[Job]:
    jobs: list[Job] = []
    for company_id, company in COMPANIES.items():
        try:
            data = get_json(API.format(company=company_id), params={"mode": "json"})
        except requests.HTTPError as err:
            if err.response is None or err.response.status_code != 404:
                raise
            print(f"::warning title=Lever board gone::{company_id} (404); remove it from COMPANIES")
            continue
        jobs.extend(parse(data, company))
        time.sleep(0.3)
    return jobs
