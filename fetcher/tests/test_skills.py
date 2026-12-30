"""Skills named in a posting (fetcher/terms.py extract_skills)."""
import pytest

from fetcher.terms import extract_skills


@pytest.mark.parametrize("text, skills", [
    ("Kenntnisse in Python, R, SQL und Power BI", ["Python", "R", "SQL", "Power BI"]),
    ("Experience with C/C++ or JavaScript (React)", ["JavaScript", "C", "C++", "React"]),
    ("Embedded C on Linux; Go, Rust", ["C", "Go", "Rust", "Linux"]),
    ("PostgreSQL, C# and .NET", ["C#", "SQL"]),
    ("You excel at R&D, react fast and go to market. Vitamin C is free.", []),
    ("Our Go-to-market team, a spark of creativity", []),
    ("Bewerbung an jobs@firma.net oder www.firma.net", []),
    ("Prepare Go/No-Go decisions. Intel(R) Core, (C) 2026 ACME, Gebäude C, Dresden", []),
    ("SAP R/3 Kenntnisse", ["SAP"]),
    ("Excel in a fast-paced team, React to incidents", []),
    ("Tools (Python, R), (R, MATLAB), .NET", ["Python", "C#", "R", "MATLAB"]),
    ("Grundlagen im maschinellen Lernen, LLMs", ["Machine Learning", "LLMs"]),
])
def test_extract_skills(text, skills):
    assert extract_skills("ACME GmbH", "Working Student", "", text) == skills


def test_own_product_is_not_a_skill():
    assert extract_skills("SAP", "SAP iXp Intern", "", "SAP and Python") == ["Python"]
    assert extract_skills("Amazon", "SDE Intern", "", "AWS, Java") == ["Java"]
