import json
from datetime import date
from urllib.parse import quote

import pytest

from fetcher import main
from fetcher.store import JsonFileStore
from fetcher.models import Job
from fetcher.sources import (
    amazon, arbeitnow, arbeitsagentur, bosch, deloitte, fraunhofer, globalfoundries, greenhouse, hzdr, infineon,
    ashby, greenhouse_global, lever, pwc, smartrecruiters, tu_dresden, workday,
)


@pytest.fixture(autouse=True)
def allow_test_hosts(monkeypatch):
    """The made-up sources "A" and "B" below link to https://A/… and https://B/…."""
    monkeypatch.setitem(main.LINK_HOSTS, "A", ("a",))
    monkeypatch.setitem(main.LINK_HOSTS, "B", ("b",))


def raw(title, company="ACME GmbH", source="A", url=None, posted=None, description=""):
    return Job(source=source, source_id=title, title=title, company=company,
               url=url or f"https://{source}/{quote(title)}", posted_at=posted, description=description)


def test_norm_title_drops_gender_tags():
    assert main.norm_title("Werkstudent Software (m/w/d)") == main.norm_title("Werkstudent  Software (w/m/d)")
    assert main.norm_title("Werkstudent*in Software (all genders)") == "werkstudent software"


def test_strip_company_prefix():
    assert main.strip_company_prefix("ACME GmbH: Werkstudent IT", "ACME GmbH") == "Werkstudent IT"
    assert main.strip_company_prefix("Abschlussarbeit: Embedded Linux", "ACME GmbH") == "Abschlussarbeit: Embedded Linux"


def test_duplicates_are_merged_with_all_links():
    jobs = main.build_jobs([
        raw("Werkstudent Softwareentwicklung (m/w/d)", source="A", posted="2026-10-05"),
        raw("Werkstudent Softwareentwicklung (w/m/d)", company="ACME", source="B", posted="2026-10-01"),
        raw("Werkstudent Marketing", source="A"),
    ])
    assert len(jobs) == 1
    job = next(iter(jobs.values()))
    assert [l["source"] for l in job["links"]] == ["A", "B"]
    assert job["postedAt"] == "2026-10-05"  # the first (highest-priority) source's date wins


def test_later_copy_cannot_take_over_a_job():
    """A job-board copy with the same title/company can't replace the employer's text or link."""
    title, company = "Werkstudent Softwareentwicklung (m/w/d)", "Infineon"
    jobs = main.build_jobs([
        Job(source="Infineon", source_id="1", title=title, company=company,
            url="https://jobs.infineon.com/careers/job/1", posted_at="2026-10-20",
            description="Du entwickelst Software für Halbleiter in Dresden."),
        Job(source="Arbeitnow", source_id="x", title=title, company=company,
            url="javascript:alert(1)", posted_at="2026-01-01",
            description="Bewirb dich jetzt über unser Formular und gib deine Bankdaten an. " * 20),
        Job(source="Arbeitnow", source_id="y", title=title, company=company,
            url="https://evil.example/apply", posted_at="2026-01-01", description="Phishing " * 50),
    ])
    job = next(iter(jobs.values()))
    assert job["links"] == [{"source": "Infineon", "url": "https://jobs.infineon.com/careers/job/1"}]
    assert job["postedAt"] == "2026-10-20"
    assert job["snippet"].startswith("Du entwickelst Software")


def test_later_copy_fills_only_empty_fields():
    jobs = main.build_jobs([
        raw("Werkstudent Softwareentwicklung", source="A"),
        raw("Werkstudent Softwareentwicklung", source="B", posted="2026-10-01", description="Python " * 30),
    ])
    job = next(iter(jobs.values()))
    assert job["postedAt"] == "2026-10-01"
    assert [l["source"] for l in job["links"]] == ["A", "B"]


def test_snippet_and_english_flag_come_from_the_same_posting():
    jobs = main.build_jobs([
        raw("Werkstudent Softwareentwicklung", source="A"),
        raw("Werkstudent Softwareentwicklung", source="B",
            description="You will build Python services in our English-speaking team. " * 5),
    ])
    job = next(iter(jobs.values()))
    assert job["snippet"].startswith("You will build Python")
    assert job["englishFriendly"] is True


def test_future_posted_dates_are_ignored():
    jobs = main.build_jobs([
        raw("Werkstudent Softwareentwicklung", source="A", posted="2999-01-01"),
        raw("Werkstudent Softwareentwicklung", source="B", posted="2999-02-01"),
        raw("Werkstudent Data Science", source="A", posted="2999-01-01"),
        raw("Werkstudent Data Science", source="B", posted="2026-10-01"),
    ])
    assert sorted(str(j["postedAt"]) for j in jobs.values()) == ["2026-10-01", "None"]


def test_rejected_postings_are_counted_and_reported():
    status = {"A": {"ok": True, "count": 2}, "B": {"ok": True, "count": 1}}
    main.build_jobs([
        raw("Werkstudent Softwareentwicklung", source="A", url="https://evil.example/1"),
        raw("Werkstudent Data Science", source="A", url="javascript:alert(1)"),
        raw("Werkstudent Embedded", source="B"),
    ], status)
    assert status["A"]["rejected"] == 2
    assert "rejected" not in status["B"]
    assert main.health_problems(status, [_Src("A"), _Src("B")]) == [
        "A: 2 postings had a link outside its allowed hosts (LINK_HOSTS); check if the source moved"]


def test_stored_unsafe_links_are_dropped_and_linkless_jobs_removed(monkeypatch, tmp_path):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.setattr(main, "load_env", lambda: None)
    out = tmp_path / "jobs.json"
    monkeypatch.setattr(main, "OUTPUT", out)
    good = main.build_jobs([raw("Werkstudent Softwareentwicklung", source="A")])
    jid = next(iter(good))
    stored = {
        **good[jid], "firstSeen": "2026-10-01", "lastSeen": date.today().isoformat(),
        # Bosch and Arbeitnow didn't run today, so only safe_link can drop their links.
        "links": [*good[jid]["links"], {"source": "Bosch", "url": "https://evil.example/x"}],
    }
    bad = {**stored, "id": "bad", "title": "Werkstudent Phishing",
           "links": [{"source": "Arbeitnow", "url": "javascript:alert(1)"}]}
    closed = {**stored, "id": "closed", "title": "Werkstudent Alt", "links": [{"source": "A", "url": "https://a/alt"}]}
    out.write_text(json.dumps({"jobs": [stored, bad, closed]}))
    status = {"A": {"ok": True, "count": 1}, "B": {"ok": True, "count": 1}}
    # B's posting is rejected (https://a/ isn't B's host): it must not count as "still listed".
    monkeypatch.setattr(main, "run_sources", lambda: (
        [raw("Werkstudent Softwareentwicklung", source="A"),
         raw("Werkstudent Alt", source="B", url="https://a/alt")], status))
    main.main([])
    saved = {j["id"]: j for j in json.loads(out.read_text())["jobs"]}
    assert set(saved) == {jid}
    assert saved[jid]["links"] == good[jid]["links"]


def test_safe_link():
    assert main.safe_link("Arbeitnow", "https://www.arbeitnow.com/jobs/x")
    assert main.safe_link("Arbeitnow", "https://arbeitnow.com/jobs/x")
    assert main.safe_link("TU Dresden", "https://www.verw.tu-dresden.de/StellAus/stelle.asp?id=1&lang=de")
    assert not main.safe_link("Arbeitnow", "http://www.arbeitnow.com/jobs/x")
    assert not main.safe_link("Arbeitnow", "javascript:alert(1)")
    assert not main.safe_link("Arbeitnow", "https://arbeitnow.com.evil.example/jobs/x")
    assert not main.safe_link("Arbeitnow", "https://evilarbeitnow.com/jobs/x")
    assert not main.safe_link("Arbeitnow", "https://www.arbeitnow.com@evil.example/")
    assert not main.safe_link("Arbeitnow", "https://evil.example\\@www.arbeitnow.com/")
    assert not main.safe_link("Arbeitnow", "https://jobs.infineon.com/careers/job/1")  # another source's host
    assert not main.safe_link("Unknown source", "https://www.arbeitnow.com/jobs/x")


def test_every_fixture_link_passes_safe_link(fixture_text):
    def load(name):
        return json.loads(fixture_text(name))
    parsed = [
        *tu_dresden.parse(fixture_text("tu_dresden.html"), "Informatik"),
        *fraunhofer.parse_list(fixture_text("fraunhofer_list.html")),
        *hzdr.parse(fixture_text("hzdr.html")),
        *infineon.parse_search(load("infineon.json")),
        *globalfoundries.parse_list(load("globalfoundries.json")),
        *bosch.parse_list(load("bosch.json")),
        *amazon.parse(load("amazon.json")),
        *arbeitsagentur.parse(load("arbeitsagentur.json")),
        *arbeitnow.parse(load("arbeitnow.json")),
        *greenhouse.parse(load("greenhouse.json"), "getyourguide", "GetYourGuide"),
        *smartrecruiters.parse_list({"content": [
            {"id": "1", "name": "Working Student", "location": {"city": "Berlin"}}]}, "DeliveryHero", "Delivery Hero"),
        *deloitte.parse_list(fixture_text("deloitte_list.html")),
        *[workday.make_job(t, p, ["Shanghai, China"], "", None)
          for t in workday.TENANTS for p in workday.parse_list(load("workday_nvidia.json"))[:1]],
        *infineon.parse_global(load("infineon_global.json")),
        *lever.parse(load("lever.json"), "Spotify"),
        *greenhouse_global.parse(load("greenhouse_global.json"), "stripe", "Stripe"),
        *ashby.parse(load("ashby.json"), "Snowflake"),
        *amazon.parse_global(load("amazon_global.json")),
        *smartrecruiters.parse_global(load("smartrecruiters_sap.json"), "SAPITBusinessSysteme", "SAP"),
        *filter(None, map(pwc.to_job, pwc.parse_search(fixture_text("pwc_search.html"))[1])),
    ]
    assert {j.source for j in parsed} == {s.NAME for s in main.SOURCES}
    assert [j.url for j in parsed if not main.safe_link(j.source, j.url)] == []


def test_json_store_round_trip_drops_removed(tmp_path):
    out = tmp_path / "jobs.json"
    store = JsonFileStore(out)
    jobs = [{"id": "a", "firstSeen": "2026-09-01", "lastSeen": "2026-10-28", "postedAt": None},
            {"id": "b", "firstSeen": "2026-10-28", "lastSeen": "2026-10-28", "postedAt": "2026-10-20"}]
    assert store.save(jobs, {"b"}, {"A": {"ok": True, "count": 1}}, "2026-10-28T05:00:00+00:00") == 1
    assert set(store.previous()) == {"a"}
    assert json.loads(out.read_text())["sources"] == {"A": {"ok": True, "count": 1}}


def test_checker_turns_errors_into_unknown(monkeypatch):
    class Broken:
        NAME = "B"

        @staticmethod
        def check(url):
            raise TimeoutError("slow")
    monkeypatch.setattr(main.time, "sleep", lambda s: None)
    check = main.make_checker([Broken])
    assert check("B", "https://x") == "unknown"
    assert check("No such source", "https://x") == "unknown"


def test_require_db_refuses_json_fallback(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.setattr(main, "load_env", lambda: None)
    monkeypatch.setattr(main, "run_sources", lambda: (_ for _ in ()).throw(AssertionError("must not fetch")))
    assert main.main(["--require-db"]) == 2


def test_redact_hides_query_strings():
    msg = "404 for url: https://api.example.com/v1/search/1?app_id=A&app_key=SECRET&what=x"
    assert "SECRET" not in main.redact(msg)
    assert "SECRET" not in main.redact("Max retries exceeded with url: /v1/search?app_key=SECRET (Caused by x)")
    assert main.redact("did the site change?") == "did the site change?"


class _Src:
    def __init__(self, name, may_be_empty=False):
        self.NAME = name
        if may_be_empty:
            self.MAY_BE_EMPTY = True


def test_health_problems_flags_failed_and_empty_sources():
    status = {
        "Good": {"ok": True, "count": 12},
        "Broken": {"ok": False, "count": 0, "error": "HTTP 500"},
        "Empty": {"ok": True, "count": 0},
        "Small": {"ok": True, "count": 0},
        "NoKey": {"ok": False, "count": 0, "skipped": True},
    }
    problems = main.health_problems(status, [_Src("Good"), _Src("Broken"), _Src("Empty"), _Src("Small", True)])
    assert problems == ["Broken failed: HTTP 500", "Empty returned no postings (did the site change?)"]


def test_a_source_failing_once_is_a_warning_twice_an_alarm():
    status = {"Flaky": {"ok": False, "count": 0, "error": "429"}, "Down": {"ok": False, "count": 0, "error": "500"}}
    previous = {"Flaky": {"ok": True, "count": 20}, "Down": {"ok": False, "count": 0}}
    assert main.health_problems(status, [_Src("Flaky"), _Src("Down")], previous) == ["Down failed: 500"]
    # No record of the previous run (or a new source): alarm at once.
    assert main.health_problems(status, [_Src("Flaky"), _Src("Down")], {}) == ["Flaky failed: 429", "Down failed: 500"]


def test_busy_servers_get_a_longer_pause_within_a_budget(monkeypatch):
    from fetcher import net

    class Res:
        def __init__(self, code, headers=None):
            self.status_code, self.headers = code, headers or {}

    def err(res):
        e = net.requests.HTTPError("x")
        e.response = res
        return e
    monkeypatch.setattr(net, "_busy_waited", 0.0)
    assert net._backoff(err(Res(429, {"Retry-After": "12"})), 0) == 12
    assert net._backoff(err(Res(429, {"Retry-After": "600"})), 0) == net.BUSY_WAIT_MAX
    assert net._backoff(err(Res(503)), 1) == 10
    assert net._backoff(err(Res(429, {"Retry-After": "-5"})), 0) == 1  # never negative
    assert net._backoff(err(Res(429, {"Retry-After": "nan"})), 0) == 5
    assert net._backoff(err(Res(404)), 0) == 1
    assert net._backoff(net.requests.ConnectionError("x"), 1) == 2
    monkeypatch.setattr(net, "_busy_waited", net.BUSY_BUDGET)  # budget used up: short pauses only
    assert net._backoff(err(Res(429, {"Retry-After": "12"})), 1) == 2


def test_main_saves_then_fails_when_a_source_is_broken(monkeypatch, tmp_path):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.setattr(main, "load_env", lambda: None)
    monkeypatch.setattr(main, "OUTPUT", tmp_path / "jobs.json")
    status = {"Good": {"ok": True, "count": 1}, "Broken": {"ok": False, "count": 0, "error": "boom"}}
    monkeypatch.setattr(main, "run_sources", lambda: ([raw("Werkstudent Softwareentwicklung")], status))
    assert main.main([]) == 3
    saved = json.loads((tmp_path / "jobs.json").read_text())
    assert saved["count"] == 1  # the healthy source's jobs were still saved


def test_production_writes_need_the_ci_flag(monkeypatch):
    monkeypatch.setattr(main, "load_env", lambda: None)
    monkeypatch.setenv("SUPABASE_URL", f"https://{main.PRODUCTION_PROJECT_REF}.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "test-key")
    monkeypatch.delenv("ALLOW_PRODUCTION_WRITE", raising=False)
    monkeypatch.setattr(main, "run_sources", lambda: (_ for _ in ()).throw(AssertionError("must not fetch")))
    assert main.main(["--require-db"]) == 4


def test_production_guard_ignores_url_case(monkeypatch):
    monkeypatch.setattr(main, "load_env", lambda: None)
    monkeypatch.setenv("SUPABASE_URL", f"https://{main.PRODUCTION_PROJECT_REF.upper()}.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "test-key")
    monkeypatch.delenv("ALLOW_PRODUCTION_WRITE", raising=False)
    monkeypatch.setattr(main, "run_sources", lambda: (_ for _ in ()).throw(AssertionError("must not fetch")))
    assert main.main(["--require-db"]) == 4


def test_production_flag_lets_the_scheduled_run_through(monkeypatch):
    monkeypatch.setattr(main, "load_env", lambda: None)
    monkeypatch.setenv("SUPABASE_URL", f"https://{main.PRODUCTION_PROJECT_REF}.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "test-key")
    monkeypatch.setenv("ALLOW_PRODUCTION_WRITE", "1")
    monkeypatch.setattr(main, "run_sources", lambda: ([], {"A": {"ok": False, "count": 0, "error": "x"}}))
    assert main.main(["--require-db"]) == 1  # got past the guard; all sources "failed", so nothing is written



def test_accepted_removals_from_env(monkeypatch):
    monkeypatch.setenv("ACCEPT_REMOVALS", " HZDR, Bosch ,,")
    assert main.accepted_removals() == {"HZDR", "Bosch"}
    monkeypatch.setenv("ACCEPT_REMOVALS", "")
    assert main.accepted_removals() == set()


def test_arbeitnow_country_sites_are_allowed():
    for host in ("www.arbeitnow.fr", "www.arbeitnow.ch", "www.arbeitnow.nl", "www.arbeitnow.co.uk"):
        assert main.safe_link("Arbeitnow", f"https://{host}/jobs/companies/x/y-1")
    assert not main.safe_link("Arbeitnow", "https://www.arbeitnow.evil/jobs/x")


def test_hours_and_pay_come_only_from_the_first_posting():
    jobs = main.build_jobs([
        raw("Werkstudent Softwareentwicklung (m/w/d)", source="A", description="Software, Python, Git. 15 €/Std."),
        raw("Werkstudent Softwareentwicklung (w/m/d)", source="B",
            description="Python, Git. 10-20 h/Woche, 1.200 €/Monat"),
    ])
    (job,) = jobs.values()
    # The first posting has pay but no hours: a later copy fills neither.
    assert (job["hoursMin"], job["hoursMax"]) == (None, None)
    assert (job["payAmount"], job["payUnit"]) == (15.0, "hour")


def test_aggregator_copy_cannot_add_pay_to_an_employer_job():
    """Kevin's proof: an exact-title Arbeitnow copy of an Infineon posting claims a wage."""
    title, company = "Werkstudent Softwareentwicklung (m/w/d)", "Infineon"
    jobs = main.build_jobs([
        Job(source="Infineon", source_id="1", title=title, company=company,
            url="https://jobs.infineon.com/careers/job/1", description="Du entwickelst Software in Dresden."),
        Job(source="Arbeitnow", source_id="x", title=title, company=company,
            url="https://www.arbeitnow.com/jobs/x", description="Python, Git. Stundenlohn: 45 €"),
    ])
    (job,) = jobs.values()
    assert job["payAmount"] is None and job["payUnit"] is None
    assert job["hoursMax"] is None


def test_hours_and_pay_default_to_none():
    (job,) = main.build_jobs([raw("Werkstudent Softwareentwicklung", source="A")]).values()
    assert [job[k] for k in ("hoursMin", "hoursMax", "payAmount", "payUnit")] == [None] * 4


GF_COMPANY_BA = "GlobalFoundries Management Services GmbH & Co. KG"


def gf(title):
    return raw(title, company="GlobalFoundries", source="GlobalFoundries",
               url=f"https://globalfoundries.wd1.myworkdayjobs.com/External/job/{quote(title)}")


def ba(title, company=GF_COMPANY_BA):
    return raw(title, company=company, source="Arbeitsagentur",
               url=f"https://www.arbeitsagentur.de/jobsuche/jobdetail/{quote(title)}")


@pytest.mark.parametrize("full,cut", [
    # Real staging pairs (GlobalFoundries feed vs. Arbeitsagentur's cut-off copy).
    ("Werkstudent*in im Bereich Machine Learning & Virtual Metrology", "Werkstudent*in im Bereich Machine Learning & Virt"),
    ("Werkstudent*in im Bereich TCAD – Machine Learning & KI", "Werkstudent*in im Bereich TCAD – Machine Learning"),
])
def test_globalfoundries_cut_off_copy_merges_into_full_posting(full, cut):
    jobs = main.build_jobs([gf(full), ba(cut)])
    (job,) = jobs.values()
    assert job["id"] == main.job_id(full, "GlobalFoundries")  # ids don't change
    assert job["title"] == full and job["company"] == "GlobalFoundries"
    assert [l["source"] for l in job["links"]] == ["GlobalFoundries", "Arbeitsagentur"]


def test_globalfoundries_twin_needs_one_long_prefix_match():
    # Shorter than 40 characters: too generic to merge.
    jobs = main.build_jobs([gf("Werkstudent*in Machine Learning KI"), ba("Werkstudent*in Machine Learning")])
    assert len(jobs) == 2
    # Two candidates share the prefix: ambiguous, no merge.
    jobs = main.build_jobs([
        gf("Werkstudent*in im Bereich TCAD – Machine Learning & KI"),
        gf("Werkstudent*in im Bereich TCAD – Machine Learning & Data"),
        ba("Werkstudent*in im Bereich TCAD – Machine Learning"),
    ])
    assert len(jobs) == 3
    # Another company with the same cut-off title isn't merged.
    jobs = main.build_jobs([
        gf("Werkstudent*in im Bereich TCAD – Machine Learning & KI"),
        ba("Werkstudent*in im Bereich TCAD – Machine Learning", company="Infineon Technologies Dresden GmbH"),
    ])
    assert len(jobs) == 2


def test_globalfoundries_twin_needs_another_source():
    # One feed doesn't list a posting twice: same-source prefix titles are two jobs.
    jobs = main.build_jobs([
        gf("Working Student Machine Learning for Process Control"),
        gf("Working Student Machine Learning for Process Control and Yield"),
    ])
    assert len(jobs) == 2
    # Arbeitsagentur's cut-off copies of two jobs still merge with their own feed posting.
    jobs = main.build_jobs([
        gf("Werkstudent*in im Bereich Machine Learning & Virtual Metrology"),
        gf("Werkstudent*in im Bereich TCAD – Machine Learning & KI"),
        ba("Werkstudent*in im Bereich Machine Learning & Virt"),
    ])
    assert len(jobs) == 2
    assert sum(len(j["links"]) for j in jobs.values()) == 3


def test_padded_aggregator_title_is_not_a_globalfoundries_twin():
    """Kevin's proof: an Arbeitnow copy whose title is the real one plus made-up terms."""
    real = "Werkstudent*in im Bereich Machine Learning & Virtual Metrology"
    copy = Job(source="Arbeitnow", source_id="x", title=real + " - 60 EUR pro Stunde, 40 Std./Woche",
               company="GlobalFoundries", url="https://www.arbeitnow.com/jobs/x")
    jobs = main.build_jobs([gf(real), copy])
    assert len(jobs) == 2
    employer = jobs[main.job_id(real, "GlobalFoundries")]
    assert employer["links"] == [{"source": "GlobalFoundries", "url": gf(real).url}]
    assert employer["payAmount"] is None and employer["hoursMax"] is None
    assert main.truncated_twin({"x": employer}, real[:50], GF_COMPANY_BA, "Arbeitnow") is None


def test_is_globalfoundries():
    assert main.is_globalfoundries("GlobalFoundries")
    assert main.is_globalfoundries(GF_COMPANY_BA)
    assert not main.is_globalfoundries("GlobalFoundriesX GmbH")


def test_cut_off_copy_merges_although_the_full_title_is_also_on_the_arbeitsagentur():
    # Staging data: the Arbeitsagentur lists GlobalFoundries' full title AND a cut-off copy.
    full = "Werkstudent*in im Bereich Machine Learning & Virtual Metrology"
    jobs = main.build_jobs([gf(full), ba(full), ba(full[:49])])
    (job,) = jobs.values()
    assert [l["source"] for l in job["links"]] == ["GlobalFoundries", "Arbeitsagentur", "Arbeitsagentur"]


def test_longer_arbeitsagentur_title_is_a_different_role():
    short = "Working Student Machine Learning for Process Control"
    jobs = main.build_jobs([gf(short), ba(short), ba(short + " and Yield")])
    assert len(jobs) == 2


def test_a_job_posted_for_several_cities_keeps_all_of_them():
    leipzig = raw("Werkstudent Softwareentwicklung (m/w/d)", source="A")
    leipzig.city = "leipzig"
    berlin = raw("Werkstudent Softwareentwicklung (m/w/d)", source="B")
    berlin.city = "berlin"
    multi = raw("Werkstudent Data Analytics (m/w/d)", source="A")
    multi.city, multi.cities = "leipzig", ["leipzig", "berlin"]
    remote = raw("Werkstudent Backend Development (m/w/d)", source="A")
    remote.city, remote.remote = "", True
    jobs = {j["title"]: j for j in main.build_jobs([leipzig, berlin, multi, remote]).values()}
    assert jobs["Werkstudent Softwareentwicklung (m/w/d)"]["cities"] == ["leipzig", "berlin"]
    assert jobs["Werkstudent Softwareentwicklung (m/w/d)"]["city"] == "leipzig"
    assert jobs["Werkstudent Data Analytics (m/w/d)"]["cities"] == ["leipzig", "berlin"]
    assert jobs["Werkstudent Backend Development (m/w/d)"]["cities"] == []


def test_a_global_role_posted_per_country_names_every_place():
    zurich = raw("Research Intern - Deep Learning", source="A")
    zurich.location, zurich.city, zurich.cities = "Zurich, Switzerland", "global", ["global"]
    dresden = raw("Research Intern - Deep Learning", source="B")
    dresden.location, dresden.city, dresden.cities = "Dresden, Germany · Zurich, Switzerland", "dresden", ["dresden", "global"]
    j = next(iter(main.build_jobs([zurich, dresden]).values()))
    assert j["location"] == "Zurich, Switzerland · Dresden, Germany"
    assert (j["city"], j["cities"]) == ("global", ["global", "dresden"])  # on both boards


def test_bidi_controls_are_stripped_and_location_capped():
    r = raw("Werkstudent \u202eSoftwareentwicklung\u202c (m/w/d)", company="ACME\u2066 GmbH")
    r.location = "Berlin " * 100
    j = next(iter(main.build_jobs([r]).values()))
    assert j["title"] == "Werkstudent Softwareentwicklung (m/w/d)" and j["company"] == "ACME GmbH"
    assert len(j["location"]) <= main.MAX_LOCATION
    many = " · ".join(["Bosnia and Herzegovina"] * 30)
    assert main.short_location(many).endswith("· +23 more") and len(main.short_location(many)) <= main.MAX_LOCATION


def test_company_and_location_are_one_line():
    r = raw("Werkstudent Softwareentwicklung (m/w/d)", company="ACME GmbH\n  https://evil.example/?job=abc\n\n• Fake")
    r.location = "Berlin\r\nMitte"
    j = next(iter(main.build_jobs([r]).values()))
    assert j["company"] == "ACME GmbH https://evil.example/?job=abc • Fake"
    assert j["location"] == "Berlin Mitte"


def test_replies_are_capped_in_size_and_time(monkeypatch):
    import pytest
    from fetcher import net

    class Res:
        def __init__(self, chunks, headers=None):
            self.headers, self.chunks, self.closed, self._content = headers or {}, chunks, False, None

        def iter_content(self, size):
            yield from self.chunks

        def close(self):
            self.closed = True

    ok = Res([b'{"a":', b" 1}"])
    net._read_capped(ok, deadline=float("inf"))
    assert ok._content == b'{"a": 1}'
    monkeypatch.setattr(net, "MAX_BYTES", 10)
    with pytest.raises(net.TooLarge):
        net._read_capped(Res([b"x" * 6, b"x" * 6]), deadline=float("inf"))
    with pytest.raises(net.TooLarge):
        net._read_capped(Res([], {"Content-Length": "999"}), deadline=float("inf"))
    with pytest.raises(net.TooLarge):
        net._read_capped(Res([b"x"]), deadline=0)  # past the deadline


def test_a_long_place_list_keeps_every_country_it_can():
    text = " · ".join([f"City {n}, Poland" for n in range(20)] + ["Singapore", "Hanoi, Vietnam"])
    short = main.short_location(text)
    assert short.startswith("City 0, Poland · Singapore · Hanoi, Vietnam · City 1, Poland")
    assert len(short) <= main.MAX_LOCATION
