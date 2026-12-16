"""Greenhouse (global list), Lever and Ashby: unicorns on the Global companies board."""
import json

import requests

from fetcher import main
from fetcher import net
from fetcher.sources import ashby, greenhouse, greenhouse_global, lever


def load(fixture_text, name):
    return json.loads(fixture_text(name))


def test_greenhouse_global_resolves_hubs_and_drops_the_americas(fixture_text):
    jobs = greenhouse_global.parse(load(fixture_text, "greenhouse_global.json"), "stripe", "Stripe")
    assert [(j.location, j.city, j.cities) for j in jobs] == [
        ("Dublin, Ireland", "global", ["global"]),
        ("Singapore", "global", ["global"]),
        ("Bangkok, Thailand", "global", ["global"]),       # "Bangkok based"
        ("Berlin, Germany · Munich, Germany", "berlin", ["berlin", "global"]),  # also on the Berlin board
    ]  # "N/A", Toronto and Washington, DC drop
    assert all(j.url.startswith("https://job-boards.greenhouse.io/stripe/jobs/") and main.safe_link(j.source, j.url)
               for j in jobs)
    assert {j.source for j in jobs} == {"Greenhouse Global"}  # its own source: Berlin's Greenhouse links stay safe


def test_an_oversized_board_fails_the_source_without_retries(monkeypatch):
    calls = []

    def huge(*a, **kw):
        calls.append(1)
        raise net.TooLarge("reply over the limit")

    monkeypatch.setattr(net._session, "get", huge)
    monkeypatch.setattr(greenhouse_global.time, "sleep", lambda s: None)
    monkeypatch.setattr(greenhouse_global, "COMPANIES", {"big": "Big"})
    import pytest
    with pytest.raises(net.TooLarge):
        greenhouse_global.fetch()  # not skipped like a 404: its jobs stay unknown, never closed
    assert calls == [1]


def test_lever(fixture_text):
    jobs = lever.parse(load(fixture_text, "lever.json"), "Spotify")
    assert [j.location for j in jobs] == ["Stockholm, Sweden", "London, United Kingdom", "Singapore"]  # no New York
    assert all(j.cities == ["global"] and main.safe_link(j.source, j.url) for j in jobs)
    assert jobs[0].posted_at and len(jobs[0].posted_at) == 10


def test_ashby(fixture_text):
    jobs = ashby.parse(load(fixture_text, "ashby.json"), "Snowflake")
    assert [j.location.split(" · ")[:3] for j in jobs] == [
        ["Chuo-ku, Japan"],  # the address's locality
        ["Germany", "Bosnia and Herzegovina", "Romania"],  # every European country of a "Remote Europe" role
        ["Germany", "Bosnia and Herzegovina", "Romania"],
    ]  # Menlo Park/Bellevue, "Remote, Global" and "European Union" drop
    assert all(main.safe_link(j.source, j.url) for j in jobs)


def test_a_closed_board_skips_only_that_company(monkeypatch):
    def fake(url, params=None):
        if "gone" in url:
            err = requests.HTTPError("404")
            err.response = type("R", (), {"status_code": 404})()
            raise err
        return [] if "lever" in url else {"jobs": []}

    for module in (lever, ashby, greenhouse_global):
        monkeypatch.setattr(greenhouse if module is greenhouse_global else module, "get_json", fake)
        monkeypatch.setattr(module.time, "sleep", lambda s: None)
        monkeypatch.setattr(module, "COMPANIES", {"gone": "Gone", "ok": "OK"})
        assert module.fetch() == []
