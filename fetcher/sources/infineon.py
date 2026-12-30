"""Infineon careers (Eightfold): every Dresden job, plus student jobs in Europe and Asia
for the "Global companies" board (a Dresden student job shows on both boards).

The list API has no descriptions, so the full posting is fetched only for
titles that look like student jobs.
"""
from __future__ import annotations

import re
import time

from fetcher.classify import is_student_title
from fetcher.models import MAX_DESCRIPTION, Job
from fetcher.net import clean_text, get_json, to_day
from fetcher.regions import board_cities, places

NAME = "Infineon"

BASE = "https://jobs.infineon.com"
SEARCH = f"{BASE}/api/pcsx/search"
DETAIL = f"{BASE}/api/pcsx/position_details"
PAGE = 10  # the API returns 10 positions per page
MAX_PAGES = 15
GLOBAL_MAX_PAGES = 40
FEED_SLACK = 2  # postings that may close while paging
# The site's "Join as" filter for the global list (2026-12: about 230 postings worldwide).
STUDENT_FILTER = {"filter_join_as": ["student/intern", "student/intern/trainee"]}

# Every description opens with the same slogan ("#WeAreIn … Are you in?").
INTRO = re.compile(r"^.{0,600}?Are you in\?\s*", re.S)
# …and end with the company profile and recruiter contact ("#WeAreIn for driving …").
OUTRO = re.compile(r"\s*#WeAreIn for driving\b.*$", re.S)


def parse_search(data: dict) -> list[Job]:
    jobs = []
    for p in (data.get("data") or {}).get("positions") or []:
        locations = p.get("locations") or []
        if not (p.get("id") and p.get("name")) or not any("dresden" in loc.lower() for loc in locations):
            continue
        jobs.append(Job(
            source=NAME,
            source_id=str(p["id"]),
            title=p["name"].strip(),
            company="Infineon",
            url=f"{BASE}/careers/job/{p['id']}",
            location="Dresden",
            posted_at=to_day(p.get("postedTs")),
        ))
    return jobs


def parse_global(data: dict) -> list[Job]:
    """Student postings with at least one place in Europe or Asia ("Munich, BY, DE" style places)."""
    jobs = []
    for p in (data.get("data") or {}).get("positions") or []:
        found = places(p.get("standardizedLocations") or [], codes=True)
        if not (p.get("id") and p.get("name") and found):
            continue
        city, cities = board_cities(found)
        jobs.append(Job(
            source=NAME,
            source_id=str(p["id"]),
            title=p["name"].strip(),
            company="Infineon",
            url=f"{BASE}/careers/job/{p['id']}",
            location=" · ".join(found),
            city=city,
            cities=cities,
            posted_at=to_day(p.get("postedTs")),
        ))
    return jobs


def parse_detail(data: dict) -> str:
    """Description text of one posting, without the shared intro."""
    text = clean_text(((data.get("data") or {}).get("jobDescription")))
    return OUTRO.sub("", INTRO.sub("", text))[:MAX_DESCRIPTION]


def is_last_page(data: dict, page: int) -> bool:
    """True when page `page` (0-based) ends the feed: a short page or the reported count reached."""
    body = data.get("data") or {}
    count = body.get("count")
    return len(body.get("positions") or []) < PAGE or (count is not None and (page + 1) * PAGE >= count)


def search(params: dict, max_pages: int) -> dict:
    """Every page of one search, as one reply. Raises when the list looks cut off."""
    positions: list[dict] = []
    total = 0
    for page in range(max_pages):
        data = get_json(SEARCH, params={"domain": "infineon.com", "query": "", **params, "start": page * PAGE})
        body = data.get("data") or {}
        total = total or body.get("count") or 0
        positions += body.get("positions") or []
        if is_last_page(data, page):
            break
        time.sleep(0.4)
    else:  # a cut-off list would make the missing postings count as closed
        raise RuntimeError(f"{NAME}: more than {max_pages * PAGE} postings; raise MAX_PAGES")
    # An empty or short page before the reported end. A slack of 2 tolerates postings that
    # close while the pages are being fetched, so that alone never fails the source.
    if total and len(positions) < min(total, max_pages * PAGE) - FEED_SLACK:
        raise RuntimeError(f"{NAME}: feed ended early: got {len(positions)} of {total}")
    return {"data": {"positions": positions}}


def fetch() -> list[Job]:
    jobs = parse_search(search({"location": "Dresden", "filter_distance": 30}, MAX_PAGES))
    by_id = {j.source_id: j for j in jobs}
    for g in parse_global(search({"location": "", **STUDENT_FILTER}, GLOBAL_MAX_PAGES)):
        if g.source_id in by_id:  # a Dresden job that is also a student job: on both boards
            by_id[g.source_id].location, by_id[g.source_id].cities = g.location, g.cities
        else:
            jobs.append(g)
    for job in jobs:
        if is_student_title(job.title):
            try:
                job.description = parse_detail(get_json(DETAIL, params={
                    "position_id": job.source_id, "domain": "infineon.com", "hl": "en"}))
            except Exception as err:  # a missing description is fine; keep the job
                print(f"  Infineon detail {job.source_id} failed: {err}")
            time.sleep(0.4)
    return jobs
