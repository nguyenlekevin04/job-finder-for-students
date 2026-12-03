"""Employers whose career sites run on Greenhouse (public job board API): Berlin companies, and
global tech companies ("unicorns") read in every allowlisted place for the Global companies board.

One request per company returns every open posting with its description, so the
feed is complete: a posting the board stops listing has closed. Berlin companies keep only Berlin
postings, global ones every posting in Europe or Asia (fetcher/regions.py); the classifier decides
which are student tech jobs. Links go to the
Greenhouse-hosted posting (job-boards.greenhouse.io), the employer's own job page.

Add a company: find its board token (the name in boards.greenhouse.io/<token>), check
https://boards-api.greenhouse.io/v1/boards/<token>/jobs answers, and add it below.
"""
from __future__ import annotations

import html
import re
import time

import requests

from fetcher.models import Job
from fetcher.net import clean_text, get_json, to_day
from fetcher.regions import board_cities, places

NAME = "Greenhouse"

API = "https://boards-api.greenhouse.io/v1/boards/{token}/jobs"
SITE = "https://job-boards.greenhouse.io/{token}/jobs/{id}"

# Board token -> company name as students know it.
COMPANIES = {
    "hellofresh": "HelloFresh",
    "n26": "N26",
    "raisin": "Raisin",
    "traderepublicbank": "Trade Republic",
    "commercetools": "commercetools",
    "wolt": "Wolt",
    "contentful": "Contentful",
}
# Global companies: every posting in Europe or Asia. Some have no student roles today; new ones appear by themselves.
GLOBAL = {
    "databricks": "Databricks",
    "stripe": "Stripe",
    "datadog": "Datadog",
    "figma": "Figma",
    "celonis": "Celonis",
    "mongodb": "MongoDB",
    "agoda": "Agoda",
    "scaleai": "Scale AI",
    "anthropic": "Anthropic",
    "helsing": "Helsing",
    "gitlab": "GitLab",
    "wizinc": "Wiz",
}


def parse(data: dict, token: str, company: str) -> list[Job]:
    jobs = []
    for p in data.get("jobs") or []:
        place = ((p.get("location") or {}).get("name") or "").strip()
        if not (p.get("id") and p.get("title")) or "berlin" not in place.lower():
            continue
        departments = ", ".join(d.get("name") or "" for d in p.get("departments") or [])
        jobs.append(Job(
            source=NAME,
            source_id=f"{token}:{p['id']}",
            title=p["title"].strip(),
            company=company,
            url=SITE.format(token=token, id=p["id"]),
            location="Berlin",
            city="berlin",
            posted_at=to_day(p.get("first_published") or p.get("updated_at")),
            tags=departments,  # e.g. "Engineering", "Data" (short and reliable, like a category)
            description=clean_text(html.unescape(p.get("content") or ""))[:4000],
        ))
    return jobs


def parse_global(data: dict, token: str, company: str) -> list[Job]:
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
            description=clean_text(html.unescape(p.get("content") or ""))[:4000],
        ))
    return jobs


def board(token: str) -> dict | None:
    """A company's postings; None when the company closed its board (404)."""
    try:
        return get_json(API.format(token=token), params={"content": "true"})
    except requests.HTTPError as err:
        # A closed board (404, GetYourGuide 2026-12) only drops that company: its jobs close like any
        # unlisted posting. Any other error fails the source (postings stay unknown).
        if err.response is None or err.response.status_code != 404:
            raise
        print(f"::warning title=Greenhouse board gone::{token} (404); remove it from COMPANIES or GLOBAL")
        return None


def fetch() -> list[Job]:
    jobs: list[Job] = []
    for companies, parser in ((COMPANIES, parse), (GLOBAL, parse_global)):
        for token, company in companies.items():
            if (data := board(token)) is not None:
                jobs.extend(parser(data, token, company))
            time.sleep(0.3)
    return jobs
