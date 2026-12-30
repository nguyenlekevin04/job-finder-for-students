"""SupabaseStore against a fake HTTP session (no network)."""
import json

import requests

from fetcher.store import SupabaseStore, get_store, JsonFileStore, to_row


class FakeResponse:
    def __init__(self, method, url, status=200, body=None, headers=None):
        self.ok = status < 400
        self.status_code = status
        self._body = body if body is not None else []
        self.headers = headers or {}
        self.text = json.dumps(self._body)
        self.url = url
        self.request = type("R", (), {"method": method})()

    def json(self):
        return self._body


class FakeSession(requests.Session):
    def __init__(self, existing=None, total=3):
        super().__init__()
        self.calls = []
        self.existing = existing or []
        self.total = total

    def request(self, method, url, params=None, headers=None, data=None, **kw):
        self.calls.append({"method": method, "url": url, "params": params or {}, "headers": headers or {},
                           "body": json.loads(data) if data else None})
        if method == "GET" and "firstSeen:first_seen" in (params or {}).get("select", ""):
            return FakeResponse(method, url, body=self.existing)
        if method == "GET":
            return FakeResponse(method, url, status=206, headers={"Content-Range": f"0-0/{self.total}"})
        return FakeResponse(method, url, status=201)


def job(jid):
    return {"id": jid, "title": "Werkstudent Software", "company": "ACME", "location": "Dresden", "remote": False,
            "type": "werkstudent", "types": ["werkstudent"], "fields": ["software"], "englishFriendly": True,
            "postedAt": None, "deadline": None, "links": [{"source": "A", "url": "https://a"}], "snippet": ""}


def test_previous_reads_jobs_with_web_field_names():
    session = FakeSession(existing=[{"id": "old", "firstSeen": "2026-09-01", "lastSeen": "2026-10-27"}])
    store = SupabaseStore("https://abc.supabase.co/", "sb_secret_x", session=session)
    assert store.previous() == {"old": {"id": "old", "firstSeen": "2026-09-01", "lastSeen": "2026-10-27"}}
    select = session.calls[0]["params"]["select"]
    assert "englishFriendly:english_friendly" in select and "lastSeen:last_seen" in select and "links" in select


def test_save_upserts_deletes_closed_by_id_and_logs_run():
    session = FakeSession()
    store = SupabaseStore("https://abc.supabase.co/", "sb_secret_x", session=session)
    kept = [{**job("a"), "firstSeen": "2026-09-01", "lastSeen": "2026-10-28"}]
    total = store.save(kept, {"gone1", "gone2"}, {"A": {"ok": True, "count": 2}}, "2026-10-28T05:00:00+00:00")
    assert total == 3

    upsert = next(c for c in session.calls if c["method"] == "POST" and c["url"].endswith("/jobs"))
    assert upsert["url"] == "https://abc.supabase.co/rest/v1/jobs"
    assert upsert["params"] == {"on_conflict": "id"}
    assert "merge-duplicates" in upsert["headers"]["Prefer"]
    row = upsert["body"][0]
    assert row["first_seen"] == "2026-09-01" and row["last_seen"] == "2026-10-28" and row["english_friendly"] is True

    delete = next(c for c in session.calls if c["method"] == "DELETE")
    assert delete["params"] == {"id": "in.(gone1,gone2)"}

    run = next(c for c in session.calls if c["url"].endswith("/fetch_runs"))
    assert run["body"] == {"generated_at": "2026-10-28T05:00:00+00:00", "job_count": 3,
                           "sources": {"A": {"ok": True, "count": 2}}}


def test_save_without_removals_deletes_nothing():
    session = FakeSession()
    SupabaseStore("https://x.supabase.co", "sb_secret_x", session=session).save([], set(), {}, "t")
    assert not any(c["method"] == "DELETE" for c in session.calls)


def test_auth_header_only_for_jwt_keys():
    assert "Authorization" not in SupabaseStore("https://x.supabase.co", "sb_secret_abc", session=FakeSession()).session.headers
    legacy = SupabaseStore("https://x.supabase.co", "eyJhbGciOi.payload.sig", session=FakeSession())
    assert legacy.session.headers["Authorization"] == "Bearer eyJhbGciOi.payload.sig"
    assert legacy.session.headers["apikey"] == "eyJhbGciOi.payload.sig"


def test_errors_are_raised():
    class Failing(FakeSession):
        def request(self, method, url, **kw):
            return FakeResponse(method, url, status=401, body={"message": "Invalid API key"})
    store = SupabaseStore("https://x.supabase.co", "bad", session=Failing())
    try:
        store.previous()
    except RuntimeError as err:
        assert "401" in str(err)
    else:
        raise AssertionError("expected RuntimeError")


def test_row_mapping_covers_every_column():
    row = to_row({**job("a"), "firstSeen": "2026-10-28", "lastSeen": "2026-10-28"})
    assert set(row) == {"id", "title", "company", "location", "remote", "type", "types", "fields",
                        "english_friendly", "posted_at", "deadline", "first_seen", "last_seen", "links", "snippet",
                        "hours_min", "hours_max", "pay_amount", "pay_unit", "german_level", "city", "cities", "skills"}
    assert row["cities"] == row["skills"] == []  # never null: the column is NOT NULL


def test_get_store_picks_backend(monkeypatch, tmp_path):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    assert isinstance(get_store(tmp_path / "j.json"), JsonFileStore)
    monkeypatch.setenv("SUPABASE_URL", "https://x.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_x")
    assert isinstance(get_store(tmp_path / "j.json"), SupabaseStore)


def test_base_url_accepts_rest_suffix():
    for url in ["https://x.supabase.co", "https://x.supabase.co/", "https://x.supabase.co/rest/v1",
                "https://x.supabase.co/rest/v1/", " https://x.supabase.co/rest/v1// ",
                "https://x.supabase.co/rest/v1/jobs?select=id"]:
        assert SupabaseStore(url, "sb_secret_x", session=FakeSession()).base == "https://x.supabase.co/rest/v1"


def test_closed_reads_tombstones_and_tolerates_a_missing_table():
    class Tomb(FakeSession):
        def request(self, method, url, **kw):
            if url.endswith("/closed_jobs") and method == "GET":
                return FakeResponse(method, url, body=[{"id": "a", "closed_on": "2026-10-20"}])
            return super().request(method, url, **kw)

    class Missing(FakeSession):
        def request(self, method, url, **kw):
            return FakeResponse(method, url, status=404, body={"code": "PGRST205"})

    assert SupabaseStore("https://x.supabase.co", "sb_secret_x", session=Tomb()).closed() == {"a": "2026-10-20"}
    assert SupabaseStore("https://x.supabase.co", "sb_secret_x", session=Missing()).closed() is None


def test_save_closed_adds_drops_and_prunes():
    session = FakeSession()
    SupabaseStore("https://x.supabase.co", "sb_secret_x", session=session).save_closed(
        {"new": "2026-10-30"}, {"back", "new"}, "2026-10-30")
    post = next(c for c in session.calls if c["method"] == "POST")
    assert post["url"].endswith("/closed_jobs") and post["body"] == [{"id": "new", "closed_on": "2026-10-30"}]
    deletes = [c["params"] for c in session.calls if c["method"] == "DELETE"]
    assert {"id": "in.(back)"} in deletes and {"closed_on": "lt.2026-09-30"} in deletes


def test_json_store_keeps_tombstones(tmp_path):
    store = JsonFileStore(tmp_path / "jobs.json")
    store.save([], set(), {}, "t")
    store.save_closed({"a": "2026-10-30", "old": "2026-09-01"}, set(), "2026-10-30")
    store.save([], set(), {}, "t2")  # the next run keeps them
    assert store.closed() == {"a": "2026-10-30", "old": "2026-09-01"}
    store.save_closed({}, {"a"}, "2026-10-30")
    assert store.closed() == {}  # "a" reopened, "old" expired


def test_closed_pages_past_the_row_cap():
    rows = [{"id": f"{i:04d}", "closed_on": "2026-10-20"} for i in range(1500)]

    class Paged(FakeSession):
        def request(self, method, url, params=None, **kw):
            self.calls.append(params)
            o, n = int(params["offset"]), int(params["limit"])
            return FakeResponse(method, url, body=rows[o:o + n])

    s = Paged()
    assert len(SupabaseStore("https://x.supabase.co", "sb_secret_x", session=s).closed()) == 1500
    assert [c["offset"] for c in s.calls] == ["0", "1000"]


def test_missing_optional_columns_are_skipped_with_a_warning(capsys):
    class OldDb(FakeSession):
        """A database without the city and german_level columns."""
        def request(self, method, url, params=None, headers=None, data=None, **kw):
            body = json.loads(data) if data else None
            select = (params or {}).get("select", "")
            if url.endswith("/jobs") and method == "GET" and "city" in select:
                return FakeResponse(method, url, status=400, body={"code": "42703", "message": "column jobs.city does not exist"})
            if url.endswith("/jobs") and method == "POST" and body and "german_level" in body[0]:
                return FakeResponse(method, url, status=400,
                                    body={"code": "PGRST204", "message": "Could not find the 'german_level' column of 'jobs' in the schema cache"})
            return super().request(method, url, params=params, headers=headers, data=data, **kw)

    store = SupabaseStore("https://x.supabase.co", "sb_secret_x", session=OldDb())
    store.previous()
    store.save([{**job("a"), "firstSeen": "2026-11-01", "lastSeen": "2026-11-03"}], set(), {}, "t")
    posted = [c for c in store.session.calls if c["method"] == "POST" and c["url"].endswith("/jobs")]
    assert "city" not in posted[-1]["body"][0] and "german_level" not in posted[-1]["body"][0]
    assert "title" in posted[-1]["body"][0]
    assert capsys.readouterr().out.count("::warning title=Column missing::") == 2


def test_a_missing_required_column_still_fails():
    class Broken(FakeSession):
        def request(self, method, url, **kw):
            return FakeResponse(method, url, status=400, body={"code": "42703", "message": "column jobs.title does not exist"})
    import pytest
    with pytest.raises(RuntimeError):
        SupabaseStore("https://x.supabase.co", "sb_secret_x", session=Broken()).previous()
