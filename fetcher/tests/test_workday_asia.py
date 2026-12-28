from fetcher.sources.workday import asia_facet


def test_asia_facet_prefers_the_country_filter_and_reads_groups():
    group = {"facetParameter": "locationMainGroup", "values": [
        {"facetParameter": "locationCountry", "values": [{"id": "vn", "descriptor": "Vietnam"}, {"id": "us", "descriptor": "United States"}]},
        {"facetParameter": "locations", "values": [{"id": "1", "descriptor": "Ho Chi Minh City"}, {"id": "2", "descriptor": "Hanoi"}]}]}
    assert asia_facet({"facets": [group]}) == {"locationCountry": ["vn"]}
    assert asia_facet({"facets": [group["values"][1]]}) == {"locations": ["1", "2"]}
    assert asia_facet({"facets": [{"facetParameter": "locations", "values": [{"id": "3", "descriptor": "Paris"}]}]}) == {}


def test_asia_rows_keep_office_names_and_the_two_vietnam_titles_count_as_tech():
    from fetcher.classify import classify
    from fetcher.models import Job
    from fetcher.sources.workday import parse_list
    data = {"jobPostings": [{"title": "Intern", "externalPath": "/x", "locationsText": "SINGAPORE PIONEER PLANT"}]}
    assert parse_list(data) == [] and len(parse_list(data, any_place=True)) == 1
    for title in ("P&G LEAD GEN - Data & Automation Intern", "Test Engineer Intern, Vietnam"):
        assert classify(Job(source="x", source_id="1", title=title, company="C", url="https://x", city="", cities=["global"]))
