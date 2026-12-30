"""Amazon jobs (amazon.jobs search feed): every Dresden job (AWS / Amazon Linux), plus intern
postings in Europe and Asia for the "Global companies" board."""
from __future__ import annotations

import re
import time
from datetime import datetime

from fetcher.models import MAX_DESCRIPTION, Job
from fetcher.net import clean_text, get_json
from fetcher.regions import ASIA, EUROPE, board_cities, places

NAME = "Amazon"

API = "https://www.amazon.jobs/en/search.json"
SITE = "https://www.amazon.jobs"
RESULT_LIMIT = 100
GLOBAL_MAX_PAGES = 10
FEED_SLACK = 2  # postings that may close while paging
# Amazon's own intern flag (a filter, not a ranked search), in every allowlisted country.
GLOBAL_PARAMS = {"is_intern[]": "1", "normalized_country_code[]": [iso3 for iso3, _ in (EUROPE | ASIA).values()],
                 "sort": "recent", "base_query": ""}

# The Dresden office is small, so a day with no openings is normal (no alarm).
MAY_BE_EMPTY = True


def us_date(value: str | None) -> str | None:
    """'October  8, 2026' -> '2026-10-08'."""
    try:
        return datetime.strptime(re.sub(r"\s+", " ", value or "").strip(), "%B %d, %Y").strftime("%Y-%m-%d")
    except ValueError:
        return None


def _job(j: dict, **where) -> Job:
    return Job(
        source=NAME,
        source_id=str(j["id_icims"]),
        title=j["title"].strip(),
        company="Amazon",
        url=f"{SITE}{j['job_path']}",
        posted_at=us_date(j.get("posted_date")),
        tags=j.get("job_category") or "",
        description=clean_text(f"{j.get('description') or ''} {j.get('basic_qualifications') or ''}")[:MAX_DESCRIPTION],
        **where,
    )


def _complete(j: dict) -> bool:
    return bool(j.get("id_icims") and j.get("title") and j.get("job_path"))


def parse(data: dict) -> list[Job]:
    return [_job(j, location="Dresden") for j in data.get("jobs") or []
            if (j.get("city") or "").lower() == "dresden" and _complete(j)]


def parse_global(data: dict) -> list[Job]:
    """Postings whose country is on the allowlist, at their real place ("Dublin, Ireland")."""
    jobs = []
    for j in data.get("jobs") or []:
        found = places([j.get("normalized_location") or j.get("location") or ""], j.get("country_code"))
        if found and _complete(j):
            city, cities = board_cities(found)
            jobs.append(_job(j, location=found[0], city=city, cities=cities))
    return jobs


def check_complete(data: dict) -> None:
    """Raise when the search found more postings (`hits`) than it returned (the result limit)."""
    hits = data.get("hits") or 0
    if hits > len(data.get("jobs") or []):
        # a cut-off list would make the missing postings count as closed
        raise RuntimeError(f"{NAME}: more than {RESULT_LIMIT} postings ({hits} hits); raise RESULT_LIMIT")


def search_global() -> dict:
    """Every page of the intern search, as one reply. Raises when the list looks cut off."""
    rows: list[dict] = []
    hits = 0
    for page in range(GLOBAL_MAX_PAGES):
        data = get_json(API, params={**GLOBAL_PARAMS, "result_limit": RESULT_LIMIT, "offset": page * RESULT_LIMIT})
        hits = hits or data.get("hits") or 0
        rows += data.get("jobs") or []
        if len(data.get("jobs") or []) < RESULT_LIMIT or len(rows) >= hits:
            break
        time.sleep(0.4)
    else:
        raise RuntimeError(f"{NAME}: more than {GLOBAL_MAX_PAGES * RESULT_LIMIT} intern postings; raise GLOBAL_MAX_PAGES")
    if len(rows) < hits - FEED_SLACK:
        raise RuntimeError(f"{NAME}: feed ended early: got {len(rows)} of {hits}")
    return {"jobs": rows}


def fetch() -> list[Job]:
    data = get_json(API, params={"normalized_city_name[]": "Dresden", "result_limit": RESULT_LIMIT, "base_query": ""})
    check_complete(data)
    jobs = parse(data)
    by_id = {j.source_id: j for j in jobs}
    for g in parse_global(search_global()):
        if known := by_id.get(g.source_id):  # a Dresden intern job (on both boards), or a repeat across pages
            known.location, known.cities = g.location, g.cities
        else:
            jobs.append(g)
            by_id[g.source_id] = g
    return jobs
