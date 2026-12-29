"""Bundesagentur für Arbeit – official Jobsuche API (public key).

Docs: https://jobsuche.api.bund.dev
"""
from __future__ import annotations

import base64
import time
from urllib.parse import quote, unquote

from fetcher.net import get_json, status_code, to_day
from fetcher.models import CITIES, Job

NAME = "Arbeitsagentur"
# Search results are capped (100 per query), so a missing posting may still be open.
FEED = "partial"

API = "https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v6/jobs"
HEADERS = {"X-API-Key": "jobboerse-jobsuche"}

# Broad search terms; the classifier filters the results afterwards.
QUERIES = [
    "Werkstudent Informatik",
    "Werkstudent Softwareentwicklung",
    "Werkstudent Data",
    "Werkstudent KI",
    "Werkstudent Machine Learning",
    "Werkstudent IT",
    "Werkstudent Elektrotechnik",
    "Werkstudent Embedded",
    "Werkstudent Wirtschaftsinformatik",
    "Werkstudent IT-Consulting",
    "Werkstudent SAP",
    "Werkstudent Medieninformatik",
    "Werkstudent UX",
    "Werkstudent Webentwicklung",
    "Working Student",
    "Praktikum Informatik",
    "Praktikum Softwareentwicklung",
    "Praktikum Data Science",
    "Praktikum Machine Learning",
    "Praktikum IT",
    "Praktikum Elektrotechnik",
    "Praktikum Wirtschaftsinformatik",
    "Praktikum Medieninformatik",
    "Praktikum UX",
    "Praktikum Webentwicklung",
    "Praktikum Spieleentwicklung",
    "Abschlussarbeit Informatik",
    "Abschlussarbeit Elektrotechnik",
    "Abschlussarbeit Wirtschaftsinformatik",
    "Masterarbeit",
    "Bachelorarbeit",
]


def parse(data: dict, city: str = "dresden") -> list[Job]:
    jobs = []
    for j in data.get("ergebnisliste") or []:
        ref = j.get("referenznummer")
        if not ref or not j.get("stellenangebotsTitel"):
            continue
        addr = ((j.get("stellenlokationen") or [{}])[0] or {}).get("adresse") or {}
        jobs.append(Job(
            source=NAME,
            source_id=ref,
            title=j["stellenangebotsTitel"],
            company=j.get("firma") or "Unknown",
            url=f"https://www.arbeitsagentur.de/jobsuche/jobdetail/{quote(ref)}",
            location=addr.get("ort") or CITIES[city],
            city=city,
            posted_at=to_day((j.get("veroeffentlichungszeitraum") or {}).get("von")
                             or j.get("datumErsteVeroeffentlichung")),
            tags=", ".join(b for b in dict.fromkeys([j.get("hauptberuf"), *(j.get("alleBerufe") or [])]) if b),
        ))
    return jobs


def fetch() -> list[Job]:
    by_ref: dict[str, Job] = {}
    for city, name in CITIES.items():  # 30 km around each city; they don't overlap
        for was in QUERIES:
            params = {"was": was, "wo": name, "umkreis": "30", "size": "100", "page": "1"}
            for job in parse(get_json(API, headers=HEADERS, params=params), city):
                by_ref.setdefault(job.source_id, job)
            time.sleep(0.3)
    return list(by_ref.values())


DETAIL = "https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobdetails/"


def state_from_status(code: int | None) -> str:
    """The detail API answers 200 for a live posting and 404 once it is gone."""
    return {200: "open", 404: "closed", 410: "closed"}.get(code, "unknown")


def check(url: str) -> str:
    ref = unquote(url.rstrip("/").rsplit("/", 1)[-1])
    return state_from_status(status_code(DETAIL + base64.b64encode(ref.encode()).decode(), headers=HEADERS))
