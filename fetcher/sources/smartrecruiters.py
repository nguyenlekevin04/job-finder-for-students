"""Employers on SmartRecruiters (public postings API): Delivery Hero and Vattenfall in Berlin, and
SAP everywhere in Europe and Asia for the "Global companies" board (SAP moved its careers site to
SmartRecruiters in 2026; its Dresden and Berlin jobs also show on those city boards).

Same API as the Bosch source. The list has no descriptions, so the full posting is fetched only
for titles that look like student jobs. Each Berlin company's list must fit in one page, or the
source fails (a cut-off list would make the missing postings count as closed).
"""
from __future__ import annotations

import time

from fetcher.classify import is_student_title
from fetcher.models import CITIES, Job
from fetcher.net import get_json, to_day
from fetcher.regions import board_cities, places
from fetcher.sources.bosch import FEED_SLACK, _label, is_last_page, parse_detail

NAME = "SmartRecruiters"

API = "https://api.smartrecruiters.com/v1/companies/{company}/postings"
SITE = "https://jobs.smartrecruiters.com/{company}/{id}"
PAGE = 100
GLOBAL_MAX_PAGES = 25  # SAP: about 1,300 postings worldwide (2026-12)

# SmartRecruiters company id -> (name as students know it, board cities to read).
COMPANIES: dict[str, tuple[str, tuple[str, ...]]] = {
    "DeliveryHero": ("Delivery Hero", ("berlin",)),
    "Vattenfall": ("Vattenfall", ("berlin",)),
}
# Global companies: every posting is read, and those in Europe or Asia kept.
GLOBAL = {"SAPITBusinessSysteme": "SAP", "Grab": "Grab"}
# Too big to read worldwide (Bosch: ~5,000 postings): only these countries (ISO codes).
# Bosch Global Software Technologies in Ho Chi Minh City posts most of Bosch's Asian internships.
BY_COUNTRY = {"BoschGroup": ("Bosch", ("vn", "sg", "tw"))}


def _tags(p: dict) -> str:
    return " ".join(filter(None, [_label(p.get("experienceLevel")), _label(p.get("function"))]))


def parse_list(data: dict, company_id: str, company: str, city: str = "berlin") -> list[Job]:
    jobs = []
    for p in data.get("content") or []:
        loc = p.get("location") or {}
        if not (p.get("id") and p.get("name")) or (loc.get("city") or "").lower() != CITIES[city].lower():
            continue
        jobs.append(Job(
            source=NAME,
            source_id=f"{company_id}:{p['id']}",
            title=p["name"].strip(),
            company=company,
            url=SITE.format(company=company_id, id=p["id"]),
            location=CITIES[city],
            city=city,
            posted_at=to_day(p.get("releasedDate")),
            tags=_tags(p),
        ))
    return jobs


def parse_global(data: dict, company_id: str, company: str) -> list[Job]:
    """Postings in an allowlisted country (the API states it as an ISO code), at their real place."""
    jobs = []
    for p in data.get("content") or []:
        loc = p.get("location") or {}
        found = places([loc.get("fullLocation") or loc.get("city") or ""], loc.get("country") or "")
        if not (p.get("id") and p.get("name") and found):
            continue
        city, cities = board_cities(found)
        jobs.append(Job(
            source=NAME,
            source_id=f"{company_id}:{p['id']}",
            title=p["name"].strip(),
            company=company,
            url=SITE.format(company=company_id, id=p["id"]),
            location=found[0],
            city=city,
            cities=cities,
            posted_at=to_day(p.get("releasedDate")),
            tags=_tags(p),
        ))
    return jobs


def read_all(company_id: str, country: str | None = None) -> dict:
    """Every page of a company's postings, as one reply. Raises when the list looks cut off."""
    content: list[dict] = []
    total = 0
    for page in range(GLOBAL_MAX_PAGES):
        params = {"limit": PAGE, "offset": page * PAGE, **({"country": country} if country else {})}
        data = get_json(API.format(company=company_id), params=params)
        total = total or data.get("totalFound") or 0
        content += data.get("content") or []
        if is_last_page(data, page):
            break
        time.sleep(0.3)
    else:  # a cut-off list would make the missing postings count as closed
        raise RuntimeError(f"{NAME}: {company_id} has more than {GLOBAL_MAX_PAGES * PAGE} postings; raise GLOBAL_MAX_PAGES")
    if total and len(content) < min(total, GLOBAL_MAX_PAGES * PAGE) - FEED_SLACK:
        raise RuntimeError(f"{NAME}: {company_id} feed ended early: got {len(content)} of {total}")
    return {"content": content}


def fetch() -> list[Job]:
    jobs: list[Job] = []
    for company_id, (company, cities) in COMPANIES.items():
        for city in cities:
            data = get_json(API.format(company=company_id), params={"city": CITIES[city], "limit": PAGE})
            if (data.get("totalFound") or 0) > PAGE:
                raise RuntimeError(f"{NAME}: {company} has more than {PAGE} postings in {CITIES[city]}; add paging")
            jobs.extend(parse_list(data, company_id, company, city))
            time.sleep(0.3)
    for company_id, company in GLOBAL.items():
        jobs.extend(parse_global(read_all(company_id), company_id, company))
    for company_id, (company, countries) in BY_COUNTRY.items():
        for country in countries:
            jobs.extend(parse_global(read_all(company_id, country), company_id, company))
    for job in jobs:
        if is_student_title(f"{job.title} {job.tags}"):
            company_id, posting = job.source_id.split(":", 1)
            try:
                job.description = parse_detail(get_json(f"{API.format(company=company_id)}/{posting}"))
            except Exception as err:  # a missing description is fine; keep the job
                print(f"  {NAME} detail {job.source_id} failed: {err}")
            time.sleep(0.3)
    return jobs
