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
from fetcher.models import MAX_DESCRIPTION, Job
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
    # Read every posting in ASIA instead of the intern job type (most tenants don't offer one).
    asia_only: bool = False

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
    # Media and design (for Medieninformatik students); some days no student role in Europe or Asia.
    Tenant("Adobe", "adobe.wd5", "adobe", "external_experienced", MAY_BE_EMPTY=True),
    Tenant("Logitech", "logitech.wd5", "logitech", "Logitech", MAY_BE_EMPTY=True),
    # Its intern type lists only the Americas (2026-12), so its Asian postings are read by country.
    Tenant("Samsung", "sec.wd3", "sec", "Samsung_Careers", MAY_BE_EMPTY=True, asia_only=True),
    # Banks, insurers and tech with offices in Vietnam (user, 2026-12-29); some days without interns.
    Tenant("NAB", "nab.wd3", "nab", "nab_careers", MAY_BE_EMPTY=True, asia_only=True),
    Tenant("Citi", "citi.wd5", "citi", "2", MAY_BE_EMPTY=True, asia_only=True),
    Tenant("MUFG", "mufgub.wd3", "mufgub", "MUFG-Careers", MAY_BE_EMPTY=True, asia_only=True),
    Tenant("DBS", "dbs.wd3", "dbs", "DBS_Careers", MAY_BE_EMPTY=True, asia_only=True),
    Tenant("Mastercard", "mastercard.wd1", "mastercard", "CorporateCareers", MAY_BE_EMPTY=True, asia_only=True),
    Tenant("AIA", "aia.wd3", "aia", "External", MAY_BE_EMPTY=True, asia_only=True),
    Tenant("Manulife", "manulife.wd3", "manulife", "MFCJH_Jobs", MAY_BE_EMPTY=True, asia_only=True),
    Tenant("Cisco", "cisco.wd5", "cisco", "Cisco_Careers", MAY_BE_EMPTY=True, asia_only=True),
    Tenant("P&G", "pg.wd5", "pg", "1000", MAY_BE_EMPTY=True, asia_only=True),
    Tenant("ABB", "abb.wd3", "abb", "External_Career_Page", MAY_BE_EMPTY=True, asia_only=True),
    Tenant("Microchip", "microchiphr.wd5", "microchiphr", "External", MAY_BE_EMPTY=True, asia_only=True),
]
ASIA = re.compile(r"viet ?nam|ho chi minh|ha ?noi|da nang|singapore|taiwan|taipei|hsinchu", re.I)


def student_facet(data: dict) -> list[str]:
    """Ids of the tenant's intern/student job types (facet "workerSubType")."""
    return [v["id"] for f in data.get("facets") or [] if f.get("facetParameter") == "workerSubType"
            for v in f.get("values") or [] if v.get("id") and STUDENT_TYPE.search(v.get("descriptor") or "")]


def asia_facet(data: dict) -> dict[str, list[str]]:
    """The filter for ASIA's postings: the tenant's country facet, else its location facet. {} when it has none there."""
    found: dict[str, list[str]] = {}

    def walk(facet: dict) -> None:
        for v in facet.get("values") or []:
            if v.get("facetParameter"):  # a group of facets ("locationMainGroup")
                walk(v)
            elif v.get("id") and ASIA.search(v.get("descriptor") or ""):
                found.setdefault(facet["facetParameter"], []).append(v["id"])
    for f in data.get("facets") or []:
        if f.get("facetParameter"):
            walk(f)
    param = next((k for k in found if "country" in k.lower()), None) or max(found, key=lambda k: len(found[k]), default=None)
    return {param: found[param]} if param else {}


def parse_list(data: dict, any_place: bool = False) -> list[dict]:
    """Postings that may be in Europe or Asia: an allowlisted place, or "N Locations" (see the detail).
    any_place: the reply is already filtered by country; office names ("PIONEER PLANT") are fine."""
    out = []
    for p in data.get("jobPostings") or []:
        loc = (p.get("locationsText") or "").strip()
        if p.get("title") and p.get("externalPath") and (any_place or place(loc) or MULTI.match(loc)):
            out.append(p)
    return out


def parse_detail(data: dict) -> tuple[list[str], str, str | None]:
    """(allowlisted places, description, posted day) of one posting."""
    info = data.get("jobPostingInfo") or {}
    locs = [info.get("location") or "", *(info.get("additionalLocations") or [])]
    found = places(locs, (info.get("country") or {}).get("descriptor"))
    return found, clean_text(info.get("jobDescription"))[:MAX_DESCRIPTION], to_day(info.get("startDate"))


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
    if t.asia_only:
        facets = asia_facet(first)
        if not facets:
            if not first.get("facets"):  # no filters at all: the site changed, don't read it as "no jobs"
                raise RuntimeError(f"{t.NAME}: no location filter on the site; check the Workday facets")
            return []
    elif student_facet(first):
        facets = {"workerSubType": student_facet(first)}
    else:  # without it the whole company list (thousands) would be read
        raise RuntimeError(f"{t.NAME}: no intern/student job type on the site; check the Workday facets")
    rows: list[dict] = []
    total = seen = 0
    for page in range(MAX_PAGES):
        time.sleep(0.4)
        data = post_json(f"{t.api}/jobs", {"appliedFacets": facets, "limit": PAGE,
                                           "offset": page * PAGE, "searchText": ""}, headers=EN)
        total = total or data.get("total") or 0
        seen += len(data.get("jobPostings") or [])
        rows.extend(parse_list(data, t.asia_only))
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
