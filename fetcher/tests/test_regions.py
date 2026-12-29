import json

import pytest

from fetcher.regions import board_cities, country_code, place, places
from fetcher.sources import amazon, infineon, smartrecruiters, workday


@pytest.mark.parametrize("country, allowed", [
    ("Germany", True), ("DE", True), ("GBR", True), ("Switzerland", True), ("Serbia", True),
    ("Norway", True), ("China", True), ("PRC", True), ("Korea, Republic of", True), ("Israel", True),
    ("India", True), ("Singapore", True),
    ("United States of America", False), ("USA", False), ("Canada", False), ("Brazil", False), ("Russia", False),
    ("Belarus", False), ("Turkey", False), ("Australia", False), ("Remote", False), ("", False), (None, False),
])
def test_allowlist(country, allowed):
    assert (country_code(country) is not None) == allowed


@pytest.mark.parametrize("location, country, codes, expected", [
    ("China, Shanghai", None, False, "Shanghai, China"),            # Workday: country first
    ("Penang, Malaysia - Grande", None, False, "Penang, Malaysia"),  # Micron: country after the city
    ("Fab 10N/X, Singapore", None, False, "Singapore"),              # a site name is no city
    ("MSB, Singapore", None, False, "Singapore"),                    # nor a site code
    ("Hiroshima - Fab 15, Japan", None, False, "Hiroshima, Japan"),
    ("Munich, BY, DE", None, True, "Munich, Germany"),               # Infineon: ISO codes
    ("SG", None, True, "Singapore"),
    # Infineon writes "City, STATE, COUNTRY": only the last part is the country.
    ("Berlin, BE, DE", None, True, "Berlin, Germany"),
    ("Jena, TH, DE", None, True, "Jena, Germany"),
    ("Rostock, MV, DE", None, True, "Rostock, Germany"),
    ("Kokomo, IN, US", None, True, None),
    ("Boise, ID, US", None, True, None),
    ("Meridian, ID", None, False, None),                             # Idaho, not Indonesia
    ("Minneapolis, MN", None, False, None),                          # Minnesota, not Mongolia
    ("US, CA, Santa Clara", None, False, None),
    ("Boise, ID - Main Site", "United States of America", False, None),
    ("Zurich", "Switzerland", False, "Zurich, Switzerland"),
    ("Rugby, England, GBR", "GBR", False, "Rugby, United Kingdom"),
    ("Germany, Remote", None, False, "Germany"),
    ("Moscow, Russia", None, False, None),
    # Unicorn boards (Greenhouse, Lever, Ashby):
    ("CH-Zurich-Europaallee", None, False, "Zurich, Switzerland"),
    ("JP-Tokyo", None, False, "Tokyo, Japan"),
    ("US-CA-Menlo Park", None, False, None),
    ("Dublin", None, False, "Dublin, Ireland"),
    ("Singapore", None, False, "Singapore"),
    ("Bangkok based", None, False, "Bangkok, Thailand"),
    ("Dublin, CA", None, False, None),  # a hub name only counts on its own
    ("Remote - Switzerland", None, False, "Switzerland"),
    ("Remote, Global", None, False, None),
    ("Remote, United States", None, False, None),
    ("London, England", None, False, "London, United Kingdom"),
    ("Bosnia", None, False, "Bosnia and Herzegovina"),
    ("Remote", None, False, None),
    ("3 Locations", None, False, None),
])
def test_place(location, country, codes, expected):
    assert place(location, country, codes) == expected


def test_places_keeps_only_the_allowlist_in_order():
    assert places(["Poland, Warsaw", "US, CA, Santa Clara", "Germany, Munich", "Germany, Munich"], "Poland") == [
        "Warsaw, Poland", "Munich, Germany"]


def test_board_cities():
    assert board_cities(["Munich, Germany", "Dresden, Germany"]) == ("dresden", ["dresden", "global"])
    assert board_cities(["Zurich, Switzerland"]) == ("global", ["global"])


def load(fixture_text, name):
    return json.loads(fixture_text(name))


def test_workday_list_skips_the_americas(fixture_text):
    rows = workday.parse_list(load(fixture_text, "workday_nvidia.json"))
    assert [r["locationsText"] for r in rows] == [
        "China, Shanghai", "2 Locations", "2 Locations", "Switzerland, Zurich", "Taiwan, Taipei",
        "Germany, Wuerselen", "Israel, Yokneam"]  # no Santa Clara, Toronto or Yerevan


def test_workday_student_facet_is_read_from_the_reply(fixture_text):
    assert workday.student_facet(load(fixture_text, "workday_nvidia.json")) == ["0c40f6bd1d8f10adf6dae42e46d44a17"]


def test_workday_multi_location_detail(fixture_text):
    found, description, posted = workday.parse_detail(load(fixture_text, "workday_nvidia_detail.json"))
    assert found == ["Warsaw, Poland", "Munich, Germany"]
    assert description and posted == "2026-12-03"


def test_workday_us_only_detail_is_dropped(fixture_text):
    found, _, _ = workday.parse_detail(load(fixture_text, "workday_intel_us_detail.json"))
    assert found == []


def test_workday_fetch(monkeypatch, fixture_text):
    monkeypatch.setattr("time.sleep", lambda _s: None)
    listing, detail = load(fixture_text, "workday_nvidia.json"), load(fixture_text, "workday_nvidia_detail.json")
    us = load(fixture_text, "workday_intel_us_detail.json")
    bodies = []
    monkeypatch.setattr(workday, "post_json", lambda url, body, **kw: bodies.append(body) or listing)
    # One "2 Locations" posting is in Poland and Germany, the other only in the Americas.
    monkeypatch.setattr(workday, "get_json", lambda url, **kw: detail if "Sales-Operations" in url
                        else us if "AI-Inference" in url else {})
    jobs = workday.TENANTS[0].fetch()
    assert bodies[1]["appliedFacets"] == {"workerSubType": ["0c40f6bd1d8f10adf6dae42e46d44a17"]}
    by_title = {j.title: j for j in jobs}
    sales = by_title["Sales Operations Intern - 2027"]
    assert (sales.location, sales.city, sales.cities) == ("Warsaw, Poland · Munich, Germany", "global", ["global"])
    assert sales.url.startswith("https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite/job/")
    assert "Software Engineering Intern, AI Inference Systems - Summer 2027" not in by_title
    # An empty detail reply keeps the place the list named.
    assert by_title["Research Scientist Intern - 2027"].location == "Zurich, Switzerland"


def test_workday_unreadable_multi_location_posting_fails_the_source(monkeypatch, fixture_text):
    monkeypatch.setattr("time.sleep", lambda _s: None)
    listing = load(fixture_text, "workday_nvidia.json")
    monkeypatch.setattr(workday, "post_json", lambda url, body, **kw: listing)

    def get_json(url, **kw):
        if "Sales-Operations" in url:
            raise OSError("timeout")
        return {}

    monkeypatch.setattr(workday, "get_json", get_json)
    with pytest.raises(RuntimeError, match="NVIDIA: 1 multi-location postings could not be read"):
        workday.TENANTS[0].fetch()


def test_infineon_global(fixture_text):
    jobs = infineon.parse_global(load(fixture_text, "infineon_global.json"))
    assert [(j.location, j.city, j.cities) for j in jobs] == [
        ("Dresden, Germany", "dresden", ["dresden", "global"]),  # also on the Dresden board
        ("Munich, Germany", "global", ["global"]),
        ("Singapore", "global", ["global"]),
        ("Malacca, Malaysia", "global", ["global"]),
        ("Villach, Austria", "global", ["global"]),
        ("Shanghai, China", "global", ["global"]),
    ]  # Leominster, MA, US is dropped


def test_infineon_berlin_job_reaches_the_berlin_board_and_us_jobs_are_dropped():
    data = {"data": {"positions": [
        {"id": 1, "name": "Working Student Software", "standardizedLocations": ["Berlin, BE, DE"]},
        {"id": 2, "name": "Intern Software", "standardizedLocations": ["Kokomo, IN, US"]},
    ]}}
    jobs = infineon.parse_global(data)
    assert [(j.source_id, j.city, j.cities, j.location) for j in jobs] == [
        ("1", "berlin", ["berlin", "global"], "Berlin, Germany")]


def test_infineon_fetch_marks_dresden_student_jobs_global(monkeypatch, fixture_text):
    monkeypatch.setattr("time.sleep", lambda _s: None)
    glob = load(fixture_text, "infineon_global.json")
    dresden_id = glob["data"]["positions"][0]["id"]
    dresden = {"data": {"count": 2, "positions": [
        {"id": dresden_id, "name": "Werkstudent X", "locations": ["Dresden, Germany"]},
        {"id": 1, "name": "Process Engineer", "locations": ["Dresden, Germany"]}]}}
    monkeypatch.setattr(infineon, "get_json", lambda url, params: (
        {} if url == infineon.DETAIL else dresden if params["location"] == "Dresden" else glob))
    jobs = infineon.fetch()
    assert len(jobs) == 7  # 2 Dresden jobs + 5 more from the global list
    assert (jobs[0].city, jobs[0].cities, jobs[0].location) == ("dresden", ["dresden", "global"], "Dresden, Germany")
    assert (jobs[1].city, jobs[1].cities, jobs[1].location) == ("dresden", [], "Dresden")


def test_amazon_global(fixture_text):
    jobs = amazon.parse_global(load(fixture_text, "amazon_global.json"))
    assert len(jobs) == 8  # Seattle is dropped
    assert jobs[0].location == "Wenden, Germany" and jobs[0].cities == ["global"]
    assert jobs[5].location == "Dublin, Ireland"
    assert all(j.url.startswith("https://www.amazon.jobs/") for j in jobs)


def test_smartrecruiters_sap_global(fixture_text):
    jobs = smartrecruiters.parse_global(load(fixture_text, "smartrecruiters_sap.json"), "SAPITBusinessSysteme", "SAP")
    assert [(j.location, j.city, j.cities) for j in jobs] == [
        ("Dresden, Germany", "dresden", ["dresden", "global"]),
        ("Walldorf, Germany", "global", ["global"]),
        ("Beijing/Dalian/Shanghai/Guangzhou/Shenzhen/Chengdu, China", "global", ["global"]),
        ("Feltham, United Kingdom", "global", ["global"]),
        ("Bengaluru, India", "global", ["global"]),
    ]  # New York and Sao Leopoldo are dropped
    assert jobs[1].tags.startswith("Internship")


@pytest.mark.parametrize("location, expected", [
    ("Dublin, IE", "Dublin, Ireland"),  # Pinterest: the code confirms the hub's own country
    ("Zurich, CH", "Zurich, Switzerland"),
    ("Basel", "Basel, Switzerland"),
    ("Dublin, CA", None),
    ("Berlin, CT", None),
    ("Meridian, ID", None),
])
def test_a_hub_with_its_own_country_code(location, expected):
    assert place(location) == expected
