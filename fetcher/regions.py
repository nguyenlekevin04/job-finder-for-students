"""Which countries the "Global companies" board covers (Otto, 2026-12): Europe and Asia only.

Europe = EU, EEA, UK, Switzerland and the Western Balkans. Asia = East, Southeast and South
Asia plus Israel. Everything else is dropped, Russia and Belarus included, and so is any place
whose country can't be read ("Remote", "3 Locations"): never guess.
"""
from __future__ import annotations

import re

from fetcher.models import CITIES

# ISO 3166 alpha-2, alpha-3, English name.
EUROPE = {
    "AT": ("AUT", "Austria"), "BE": ("BEL", "Belgium"), "BG": ("BGR", "Bulgaria"), "HR": ("HRV", "Croatia"),
    "CY": ("CYP", "Cyprus"), "CZ": ("CZE", "Czechia"), "DK": ("DNK", "Denmark"), "EE": ("EST", "Estonia"),
    "FI": ("FIN", "Finland"), "FR": ("FRA", "France"), "DE": ("DEU", "Germany"), "GR": ("GRC", "Greece"),
    "HU": ("HUN", "Hungary"), "IE": ("IRL", "Ireland"), "IT": ("ITA", "Italy"), "LV": ("LVA", "Latvia"),
    "LT": ("LTU", "Lithuania"), "LU": ("LUX", "Luxembourg"), "MT": ("MLT", "Malta"), "NL": ("NLD", "Netherlands"),
    "PL": ("POL", "Poland"), "PT": ("PRT", "Portugal"), "RO": ("ROU", "Romania"), "SK": ("SVK", "Slovakia"),
    "SI": ("SVN", "Slovenia"), "ES": ("ESP", "Spain"), "SE": ("SWE", "Sweden"),
    "IS": ("ISL", "Iceland"), "LI": ("LIE", "Liechtenstein"), "NO": ("NOR", "Norway"),
    "GB": ("GBR", "United Kingdom"), "CH": ("CHE", "Switzerland"),
    "AL": ("ALB", "Albania"), "BA": ("BIH", "Bosnia and Herzegovina"), "ME": ("MNE", "Montenegro"),
    "MK": ("MKD", "North Macedonia"), "RS": ("SRB", "Serbia"), "XK": ("XKX", "Kosovo"),
}
ASIA = {
    "CN": ("CHN", "China"), "HK": ("HKG", "Hong Kong"), "MO": ("MAC", "Macao"), "TW": ("TWN", "Taiwan"),
    "JP": ("JPN", "Japan"), "KR": ("KOR", "South Korea"), "MN": ("MNG", "Mongolia"),
    "SG": ("SGP", "Singapore"), "MY": ("MYS", "Malaysia"), "TH": ("THA", "Thailand"), "VN": ("VNM", "Vietnam"),
    "ID": ("IDN", "Indonesia"), "PH": ("PHL", "Philippines"), "KH": ("KHM", "Cambodia"), "LA": ("LAO", "Laos"),
    "MM": ("MMR", "Myanmar"), "BN": ("BRN", "Brunei"), "TL": ("TLS", "Timor-Leste"),
    "IN": ("IND", "India"), "PK": ("PAK", "Pakistan"), "BD": ("BGD", "Bangladesh"), "LK": ("LKA", "Sri Lanka"),
    "NP": ("NPL", "Nepal"), "BT": ("BTN", "Bhutan"), "MV": ("MDV", "Maldives"),
    "IL": ("ISR", "Israel"),
}
# Other spellings job sites use for allowlisted countries (lower case).
ALIASES = {
    "czech republic": "CZ", "uk": "GB", "great britain": "GB", "england": "GB", "scotland": "GB", "wales": "GB",
    "northern ireland": "GB", "prc": "CN", "korea": "KR", "republic of korea": "KR", "korea, republic of": "KR",
    "viet nam": "VN", "the netherlands": "NL", "holland": "NL", "deutschland": "DE", "schweiz": "CH",
    "macedonia": "MK", "hong kong sar": "HK", "taiwan, roc": "TW", "bosnia": "BA",
}
# Tech hubs that job boards name without a country ("Dublin", "Bangkok based"). Used only when the
# whole place text is that one name, so Workday's "Dublin, CA" never reads as Ireland.
# shortcut: a bare "London" or "Paris" is taken as the European one; drop a name if a source proves otherwise.
HUBS = {
    "london": "GB", "manchester": "GB", "edinburgh": "GB", "dublin": "IE", "paris": "FR", "amsterdam": "NL",
    "berlin": "DE", "munich": "DE", "münchen": "DE", "hamburg": "DE", "frankfurt": "DE", "cologne": "DE", "köln": "DE",
    "zurich": "CH", "zürich": "CH", "geneva": "CH", "basel": "CH", "vienna": "AT", "brussels": "BE", "stockholm": "SE",
    "copenhagen": "DK", "oslo": "NO", "helsinki": "FI", "madrid": "ES", "barcelona": "ES", "lisbon": "PT",
    "milan": "IT", "warsaw": "PL", "krakow": "PL", "kraków": "PL", "prague": "CZ", "budapest": "HU",
    "bucharest": "RO", "sofia": "BG", "athens": "GR", "tallinn": "EE", "belgrade": "RS",
    "tel aviv": "IL", "haifa": "IL", "singapore": "SG", "tokyo": "JP", "seoul": "KR", "taipei": "TW",
    "hong kong": "HK", "shanghai": "CN", "beijing": "CN", "shenzhen": "CN", "bangkok": "TH",
    "kuala lumpur": "MY", "jakarta": "ID", "manila": "PH", "hanoi": "VN", "ho chi minh city": "VN",
    "bangalore": "IN", "bengaluru": "IN", "gurugram": "IN", "gurgaon": "IN", "hyderabad": "IN", "pune": "IN",
    "mumbai": "IN", "chennai": "IN", "noida": "IN", "new delhi": "IN", "delhi": "IN",
}
_LOOKUP: dict[str, str] = {k.lower(): k for k in (*EUROPE, *ASIA)}
_LOOKUP |= {iso3.lower(): k for k, (iso3, _) in (EUROPE | ASIA).items()}
_LOOKUP |= {name.lower(): k for k, (_, name) in (EUROPE | ASIA).items()}
_LOOKUP |= ALIASES


def country_code(country: str | None) -> str | None:
    """ISO alpha-2 code of an allowlisted country (code, alpha-3 or name), else None."""
    return _LOOKUP.get((country or "").strip().lower())


def country_name(code: str) -> str:
    return (EUROPE | ASIA)[code][1]


def place(location: str, country: str | None = None, codes: bool = False) -> str | None:
    """'Zurich, Switzerland' for a location on the allowlist, else None.

    `location` is a job site's place text ("China, Shanghai", "Penang, Malaysia - Grande",
    "Munich, BY, DE", "CH-Zurich-…", or just a hub from HUBS: "Dublin"). When the source states the `country` separately, that decides; otherwise
    the part naming an allowlisted country does. With `codes` (a source writing "City, STATE, CC")
    only the last part is the country, so "Berlin, BE, DE" isn't Belgium; without it two-letter
    parts never count, so "Meridian, ID" never reads as Indonesia. The city
    is the part on the far side from the country; parts with digits ("Fab 10N/X"), all-caps site
    codes ("MSB") and parts without Latin letters are left out.
    """
    # "CH-Zurich-Europaallee", "US-CA-Menlo Park" (Snowflake): an ISO code, maybe a state, then the city.
    if m := re.fullmatch(r"([A-Z]{2})-(?:[A-Z]{2}-)?([^-]+)(?:-.*)?", (location or "").strip()):
        location, codes = f"{m[2]}, {m[1]}", True
    parts = [re.sub(r"\s+based$", "", p.strip(), flags=re.I) for p in re.split(r",|\s+-\s+", location or "")]
    parts = [p for p in parts if p]
    if codes:
        found = [(len(parts) - 1, c)] if parts and (c := country_code(parts[-1])) else []
    else:
        found = [(i, c) for i, p in enumerate(parts) if (c := country_code(p)) and len(p) > 2]
    code = country_code(country) if country else (found[0][1] if found else None)
    if not country and not found and parts:
        hub = HUBS.get(parts[0].lower())
        # "Dublin, IE" (Pinterest): the code confirms the hub's own country; "Dublin, CA" doesn't.
        if len(parts) == 1 or (len(parts) == 2 and parts[1] == hub):
            code = hub
    if code is None:
        return None
    idx = next((i for i, c in found if c == code), None)
    others = parts[:1] if idx is None or idx > 0 else parts[1:][-1:]
    city = next((p for p in others if re.search(r"[a-z]", p) and not re.search(r"\d", p)
                 and p.lower() != "remote"), None)
    name = country_name(code)
    return name if not city or city.lower() == name.lower() else f"{city}, {name}"


def places(locations: list[str], country: str | None = None, codes: bool = False) -> list[str]:
    """The allowlisted places of a posting, in order, without repeats. `country` belongs to the first."""
    out = [place(loc, country if i == 0 else None, codes) for i, loc in enumerate(locations)]
    return list(dict.fromkeys(p for p in out if p))


def board_cities(found: list[str]) -> tuple[str, list[str]]:
    """(city, cities) of a global job: our board cities among its places come first, then "global"."""
    board = [key for key, name in CITIES.items() if f"{name}, Germany" in found]
    return (board[0] if board else "global"), [*board, "global"]
