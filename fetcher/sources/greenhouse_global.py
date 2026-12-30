"""Global tech companies ("unicorns") on Greenhouse, for the Global companies board.

Same API and links as greenhouse.py (it reuses board() and the URLs), but its own source, so a
failing unicorn board only leaves unicorn links unconfirmed, never the Berlin companies'. Every
posting with a place in Europe or Asia is kept (fetcher/regions.py). Anthropic's board (~11 MB, no
student roles in 2026-12) is left out on purpose: big boards cost every run, and one over net.MAX_BYTES
would fail the source.
"""
from __future__ import annotations

import html
import re
import time

from fetcher.models import MAX_DESCRIPTION, Job
from fetcher.net import clean_text, to_day
from fetcher.regions import board_cities, places
from fetcher.sources.greenhouse import SITE, board

NAME = "Greenhouse Global"

# Board token -> company name as students know it. Some have no student roles today; new ones appear by themselves.
COMPANIES = {
    "databricks": "Databricks",
    "stripe": "Stripe",
    "datadog": "Datadog",
    "figma": "Figma",
    "celonis": "Celonis",
    "mongodb": "MongoDB",
    "agoda": "Agoda",
    "scaleai": "Scale AI",
    "helsing": "Helsing",
    "gitlab": "GitLab",
    "wizinc": "Wiz",
    # Asia-heavy (user, 2026-12-16: Vietnam, Singapore, Taiwan pay better than most of Asia)
    "appier": "Appier",
    "axon": "Axon",
    "govtech": "GovTech Singapore",
    "binance": "Binance",
    "okx": "OKX",
    # Media, design and games (for Medieninformatik students)
    "pinterest": "Pinterest",
    "epicgames": "Epic Games",
    "asana": "Asana",
    "bitmovin": "Bitmovin",
    "zattoo": "Zattoo",
    "deliveroo": "Deliveroo",
}


def parse(data: dict, token: str, company: str) -> list[Job]:
    """Postings with a place in Europe or Asia: from the location ("Berlin; Munich", "Dublin"), else its offices."""
    jobs = []
    for p in data.get("jobs") or []:
        name = (p.get("location") or {}).get("name") or ""
        found = places(re.split(r"[;|•]", name)) or places(
            [o.get("location") or o.get("name") or "" for o in p.get("offices") or []])
        if not (p.get("id") and p.get("title") and found):
            continue
        city, cities = board_cities(found)
        jobs.append(Job(
            source=NAME,
            source_id=f"{token}:{p['id']}",
            title=p["title"].strip(),
            company=company,
            url=SITE.format(token=token, id=p["id"]),
            location=" · ".join(found),
            city=city,
            cities=cities,
            posted_at=to_day(p.get("first_published") or p.get("updated_at")),
            tags=", ".join(d.get("name") or "" for d in p.get("departments") or []),
            description=clean_text(html.unescape(p.get("content") or ""))[:MAX_DESCRIPTION],
        ))
    return jobs


def fetch() -> list[Job]:
    jobs: list[Job] = []
    for token, company in COMPANIES.items():
        if (data := board(token)) is not None:
            jobs.extend(parse(data, token, company))
        time.sleep(0.3)
    return jobs
