"""Global tech companies on Ashby (public job board API), for the Global companies board.

One request per company returns every listed posting with its description (a complete feed).
Each posting names its main and secondary places with a structured address; those in Europe or
Asia are kept (fetcher/regions.py), so "Remote, Global" or a region like "European Union" drops.
A company that closed its board (404) only skips itself, like greenhouse.py. OpenAI's board (~15 MB,
over net.MAX_BYTES, no student roles in 2026-12) is left out on purpose.
"""
from __future__ import annotations

import time

import requests

from fetcher.models import MAX_DESCRIPTION, Job
from fetcher.net import get_json, to_day
from fetcher.regions import board_cities, place

NAME = "Ashby"

API = "https://api.ashbyhq.com/posting-api/job-board/{org}"

# Ashby organisation -> name as students know it.
COMPANIES = {
    "snowflake": "Snowflake",
    "doctolib": "Doctolib",
    "deepl": "DeepL",
    "elevenlabs": "ElevenLabs",
    "notion": "Notion",
    "cohere": "Cohere",
    "mollie": "Mollie",
    "alan": "Alan",
    "qonto": "Qonto",
    "n8n": "n8n",
    "supabase": "Supabase",
    "airwallex": "Airwallex",
    "thoughtworks": "Thoughtworks",
}


def _place(loc: dict) -> str | None:
    """'Tokyo, Japan' from one location entry: the structured address, else the place text."""
    addr = (loc.get("address") or {}).get("postalAddress") or {}
    country = addr.get("addressCountry")
    return place(addr.get("addressLocality") or loc.get("location") or "", country) if country else place(
        loc.get("location") or "")


def parse(data: dict, company: str) -> list[Job]:
    jobs = []
    for p in data.get("jobs") or []:
        found = list(dict.fromkeys(x for x in map(_place, [p, *(p.get("secondaryLocations") or [])]) if x))
        if not (p.get("id") and p.get("title") and p.get("jobUrl") and p.get("isListed", True) and found):
            continue
        city, cities = board_cities(found)
        jobs.append(Job(
            source=NAME,
            source_id=p["id"],
            title=p["title"].strip(),
            company=company,
            url=p["jobUrl"],
            location=" · ".join(found),
            city=city,
            cities=cities,
            posted_at=to_day(p.get("publishedAt")),
            tags=", ".join(dict.fromkeys(filter(None, [p.get("department"), p.get("team")]))),
            description=(p.get("descriptionPlain") or "")[:MAX_DESCRIPTION],
        ))
    return jobs


def fetch() -> list[Job]:
    jobs: list[Job] = []
    for org, company in COMPANIES.items():
        try:
            data = get_json(API.format(org=org), params={"includeCompensation": "false"})
        except requests.HTTPError as err:
            if err.response is None or err.response.status_code != 404:
                raise
            print(f"::warning title=Ashby board gone::{org} (404); remove it from COMPANIES")
            continue
        jobs.extend(parse(data, company))
        time.sleep(0.3)
    return jobs
