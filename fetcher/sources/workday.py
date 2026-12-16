"""Global tech companies on Workday: student postings in Europe and Asia (the "Global companies" board).

Each tenant is its own source (NAME = the company, so "Apply at NVIDIA"). The list is filtered to
the tenant's intern/student job type (facet ids are read from the first reply, never hardcoded),
postings whose place is clearly outside the allowlist (fetcher/regions.py) are skipped, and only
student-looking titles get their detail page, which names every location. Paging and dates work
like the GlobalFoundries source.
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass

from fetcher.classify import is_student_title
from fetcher.models import Job
from fetcher.net import clean_text, get_json, post_json, to_day
from fetcher.regions import board_cities, place, places
from fetcher.sources.globalfoundries import FEED_SLACK, PAGE, is_last_page, posted_on

MAX_PAGES = 20
STUDENT_TYPE = re.compile(r"intern|student|trainee", re.I)
# English facet names and dates ("Posted Today"): Samsung answers our German Accept-Language in German.
EN = {"Accept-Language": "en"}
MULTI = re.compile(r"^\d+ Locations$", re.I)  # "2 Locations": only the detail page names them


@dataclass(frozen=True)
class Tenant:
    NAME: str
    host: str  # "nvidia.wd5"
    tenant: str
    site: str
    MAY_BE_EMPTY: bool = False

    @property
    def api(self) -> str:
        return f"https://{self.host}.myworkdayjobs.com/wday/cxs/{self.tenant}/{self.site}"

    @property
    def page(self) -> str:
        return f"https://{self.host}.myworkdayjobs.com/{self.site}"

    def fetch(self) -> list[Job]:
        return fetch(self)


TENANTS = [
    Tenant("NVIDIA", "nvidia.wd5", "nvidia", "NVIDIAExternalCareerSite"),
    Tenant("Intel", "intel.wd1", "intel", "External"),
    Tenant("Micron", "micron.wd1", "micron", "External"),
    Tenant("Marvell", "marvell.wd1", "marvell", "MarvellCareers"),
    # Its intern type lists mostly the Americas (2026-12: none in Europe or Asia), so 0 is normal.
    Tenant("Samsung", "sec.wd3", "sec", "Samsung_Careers", MAY_BE_EMPTY=True),
]


def student_facet(data: dict) -> list[str]:
    """Ids of the tenant's intern/student job types (facet "workerSubType")."""
    return [v["id"] for f in data.get("facets") or [] if f.get("facetParameter") == "workerSubType"
            for v in f.get("values") or [] if v.get("id") and STUDENT_TYPE.search(v.get("descriptor") or "")]


def parse_list(data: dict) -> list[dict]:
    """Postings that may be in Europe or Asia: an allowlisted place, or "N Locations" (see the detail)."""
    out = []
    for p in data.get("jobPostings") or []:
        loc = (p.get("locationsText") or "").strip()
        if p.get("title") and p.get("externalPath") and (place(loc) or MULTI.match(loc)):
            out.append(p)
    return out


def parse_detail(data: dict) -> tuple[list[str], str, str | None]:
    """(allowlisted places, description, posted day) of one posting."""
    info = data.get("jobPostingInfo") or {}
    locs = [info.get("location") or "", *(info.get("additionalLocations") or [])]
    found = places(locs, (info.get("country") or {}).get("descriptor"))
    return found, clean_text(info.get("jobDescription"))[:4000], to_day(info.get("startDate"))


def make_job(t: Tenant, p: dict, found: list[str], description: str, posted: str | None) -> Job:
    city, cities = board_cities(found)
    return Job(
        source=t.NAME,
        source_id=(p.get("bulletFields") or [p["externalPath"]])[0],
        title=p["title"].strip(),
        company=t.NAME,
        url=f"{t.page}{p['externalPath']}",
        location=" · ".join(found),
        city=city,
        cities=cities,
        posted_at=posted or posted_on(p.get("postedOn")),
        description=description,
    )


def fetch(t: Tenant) -> list[Job]:
    first = post_json(f"{t.api}/jobs", {"appliedFacets": {}, "limit": PAGE, "offset": 0, "searchText": ""}, headers=EN)
    facet = student_facet(first)
    if not facet:  # without it the whole company list (thousands) would be read
        raise RuntimeError(f"{t.NAME}: no intern/student job type on the site; check the Workday facets")
    rows: list[dict] = []
    total = seen = 0
    for page in range(MAX_PAGES):
        time.sleep(0.4)
        data = post_json(f"{t.api}/jobs", {"appliedFacets": {"workerSubType": facet}, "limit": PAGE,
                                           "offset": page * PAGE, "searchText": ""}, headers=EN)
        total = total or data.get("total") or 0
        seen += len(data.get("jobPostings") or [])
        rows.extend(parse_list(data))
        if is_last_page(data, page, total):
            break
    else:  # a cut-off list would make the missing postings count as closed
        raise RuntimeError(f"{t.NAME}: more than {MAX_PAGES * PAGE} postings; raise MAX_PAGES")
    if total and seen < min(total, MAX_PAGES * PAGE) - FEED_SLACK:
        raise RuntimeError(f"{t.NAME}: feed ended early: got {seen} of {total}")
    jobs, unread = [], 0
    for p in rows:
        if not is_student_title(p["title"]):
            continue
        time.sleep(0.4)
        listed = place(p.get("locationsText") or "")
        try:
            found, description, posted = parse_detail(get_json(f"{t.api}{p['externalPath']}", headers=EN))
        except Exception as err:  # a missing description is fine
            print(f"  {t.NAME} detail {p['externalPath']} failed: {err}")
            found, description, posted = [], "", None
            unread += not listed
        found = found or ([listed] if listed else [])  # the list's place when the detail names none
        if found:
            jobs.append(make_job(t, p, found, description, posted))
    # A "2 Locations" posting whose detail failed can't be placed; leaving it out would close it.
    if unread:
        raise RuntimeError(f"{t.NAME}: {unread} multi-location postings could not be read")
    return jobs
