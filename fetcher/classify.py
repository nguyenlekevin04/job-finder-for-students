"""Decide whether a posting is a student tech job, and tag it.

classify(job) returns a dict of tags, or None when the job should be dropped.
All matching is keyword-based; tune the lists below to change what gets in.
"""
from __future__ import annotations

import re

from fetcher.models import CITIES, Job

# ---------------------------------------------------------------- job type --
# Order matters only for picking the primary type when several match.
TYPE_PATTERNS: dict[str, re.Pattern] = {
    "werkstudent": re.compile(
        r"werkstudent|werk-student|working[- ]student|studentische[rn]? (mitarbeit|aushilf)|studentenjob",
        re.I),
    "internship": re.compile(
        r"praktik(um|ant|anti|antin)|pflichtpraktik|internship|\binterns?\b|\bpraxissemester|studentenpraktik",
        re.I),
    "thesis": re.compile(
        r"abschlussarbeit|bachelorarbeit|masterarbeit|diplomarbeit|studienarbeit|bachelor-?arbeit|master-?arbeit"
        r"|\bthes[ie]s\b|bachelor'?s? thes|master'?s? thes|abschlussthema",
        re.I),
}

# Postings that are never what we want, even if a type keyword appears.
EXCLUDE = re.compile(
    r"\bausbildung\w*|auszubildende|\bazubi|duales? studium|dualer student|schüler|\bpupils?\b"
    r"|doktorand|\bph\.? ?d\b|postdoc|professur|\bsenior\b|\bteam ?lead|gruppenleit|abteilungsleit"
    # HiWi posts are excluded on purpose (user requirement), also "HiWi mit anschließender Abschlussarbeit".
    r"|studentische[rn]? hilfskr|wissenschaftliche[rn]? hilfskr|\bhiwis?\b"
    # School placements and retraining, not university students.
    r"|unterricht|schulpraktik|umschulung",
    re.I)

# --------------------------------------------------------------- tech field --
FIELD_PATTERNS: dict[str, re.Pattern] = {
    "ai": re.compile(
        r"\b(ai|ki)\b|\bki-|künstliche[rn]? intelligenz|artificial intelligence|machine[- ]learning"
        r"|maschinelle[sn]? lernen|deep[- ]learning|\bml\b|\bmlops|neural|neuronale|\bllms?\b|large language"
        r"|\bnlp\b|natural language|computer[- ]vision|bildverarbeitung|image processing|genai|generative"
        r"|reinforcement learning|neuromorph|sprachmodell|chatbot",
        re.I),
    "data": re.compile(
        r"data[- ]scien|data (?:&|and) automation|data[- ]analy|data[- ]engineer|datenanaly|datenwissenschaft|datenbank|datenmanagement"
        r"|big data|\banalytics\b|business intelligence|power ?bi|\bsql\b|tableau|data warehouse"
        r"|\betl\b|statistik|statistics|data[- ]driven|daten-?science",
        re.I),
    "software": re.compile(
        r"software|informatik|computer science|programmier|programming|\bcoding\b"
        r"|(web|app|frontend|front-end|backend|back-end|full-?stack|spiele|game)[- ]?(entwickl|develop|engineer)"
        # Bare "frontend" is left out: at chip makers it means the wafer fab, not web UI.
        r"|backend|back-end|full-?stack|devops|cloud|\bpython\b|\bjava\b|javascript"
        r"|typescript|c\+\+|\bc#|\.net\b|\breact\b|angular|\bgolang\b|\brust\b|kubernetes|\blinux\b"
        r"|testautomat|test automation|qa engineer|anwendungsentwickl|fachinformatik|it-?entwickl"
        r"|developer|softwareentwickl|webentwickl|app-entwickl|plug-?in-entwickl|\bapi\b|algorithm",
        re.I),
    "hardware": re.compile(
        r"embedded|\btest engineer\b|fpga|\basic\b|vlsi|mikroelektronik|microelectronic|halbleiter|semiconductor"
        r"|chip[- ]?design|elektrotechnik|electrical engineering|elektronik|electronics|hardware"
        r"|robotik|robotics|roboter|mechatronik|mechatronics|firmware|signalverarbeitung|signal processing"
        r"|informationstechnik|nachrichtentechnik|schaltungsentw|circuit design|integrated circuit",
        re.I),
    # Media informatics (Medieninformatik): UX/UI, web, games, XR, computer graphics, visual, motion and
    # video design. Not marketing, social media or content writing. Title and tags only (see _desc_fields).
    "media": re.compile(
        r"medieninformatik|media informatics|medientechn|media technolog|multimedia|interaktive medien|interactive media"
        r"|\bu[xi]\b|user experience|user interface|user research|experience research|usability|interaction design"
        r"|human[- ]computer|mensch-(computer|maschine)-interaktion|\bhci\b|\b(digital )?product designer|\bproduct design\b(?! engineer)"
        r"|web-?(entwickl|design|develop|programmier)|(front-?end|web)[- ]?(entwickl|develop|engineer|design)"
        r"|(game|games|gaming|spiele)[- ]?(entwickl|develop|programm|engineer|design)|\bunity ?3d\b|unreal engine|level design"
        r"|augmented reality|virtual reality|mixed reality|\b[vx]r\b|\bar/vr\b"
        r"|computergra(f|ph)ik|computer graphics|technical art|3d[- ]?(animation|visuali|artist|grafik|graphics)|motion (&|and|und) graphic|motion[- ]?(design|graphics)"
        r"|(visual|graphics?)[- ]design|grafik-?design|(video|media)[- ]?produ[ck]tion|mediengestalt",
        re.I),
    # Business informatics (Wirtschaftsinformatik): IT consulting, SAP/ERP/CRM, IT governance and
    # compliance, process management, IT project management. Plain "consulting" or "governance"
    # is not enough: strategy, tax or HR consulting stays out (user, 2026-11-05).
    "business": re.compile(
        r"wirtschaftsinformatik|business informatics|information systems|\bwinfo\b"
        r"|\b(it|sap|erp|crm|tech|technology|digital|technologie|prozess|process|data)[- ]?(consult\w*|berat\w*)"
        r"|\bsap\b|\bs/4 ?hana|\berp\b|\bcrm\b|salesforce|servicenow|microsoft dynamics|\bdynamics 365|power platform"
        r"|\b(it|data|daten|security|cyber)[- ]?governance|governance,? risk|\bgrc\b|\bit[- ]?compliance|\bit[- ]?audit"
        r"|\bit[- ]?revision|\bisms\b|informationssicherheitsmanagement|\bit[- ]?risk|\bit[- ]?risiko"
        r"|\bit[- ]?projekt\w*|\bit[- ]?project|\bit[- ]?strateg\w*|enterprise architect\w*|unternehmensarchitektur"
        # Not bare "Prozessmanagement": BA tags it on manufacturing roles ("Fertigungs- und Prozessmanagement").
        r"|geschäftsprozess\w*|business process\w*|process mining|\bbpmn?\b"
        r"|prozessdigitalisierung|digitale transformation|digital transformation|requirements engineer\w*"
        r"|anforderungsmanagement|\bit[- ]?business[- ]?analy\w*|business analyst",
        re.I),
    "other": re.compile(
        r"it[- ]?security|cyber[- ]?security|it-sicherheit|informationssicherheit|\bhpc\b"
        r"|high[- ]performance computing|quantum computing|quantencomput|computational|bioinformatik"
        r"|systemadministr|netzwerktechn|network engineer|it[- ]support"
        r"|it[- ]administr|it[- ]infrastru",
        re.I),
}
# "IT" only as a capitalised word, so "it" in English sentences doesn't count.
IT_WORD = re.compile(r"\bIT\b|\bIT-")
BI_WORD = re.compile(r"\bBI\b(?!-)")

# Titles with these words are non-tech roles; their descriptions alone can't make them tech.
NON_TECH_TITLE = re.compile(
    r"design|grafik|graphic|marketing|social media|content|redaktion|editor|sales|vertrieb|verkauf"
    r"|übersetz|translat|sprachprüf|analyst - investment|investment|finance|finanz|buchhalt|accounting"
    r"|controlling|\bhr\b|human resources|personal|recruit|legal|recht|jurist|einkauf|procurement"
    r"|kunden|customer success|assistenz|event|kommunikation|communication|\bpr\b|logistik"
    r"|metal|flotation|chemi|recycling|biolog|medizin|pharma|oxide|werkstoff|keramik|korrosion"
    r"|consulting|beratung|back ?office|\bclimate\b|klima|nachhaltig|sustainab",
    re.I)
# Titles that are non-tech even when an aggregator's category tags say otherwise. Word-bounded
# and narrower than NON_TECH_TITLE: BA occupation tags ("Informatiker/in") are reliable and
# must keep titles like "Berechtigungsmanagement" (contains "recht") or "Kundenportal".
NON_TECH_TAG_BLOCK = re.compile(
    r"\b(marketing|social media|seo|sales|vertrieb|verkauf|human resources|hr|recruit\w*|personal(abteilung|wesen|sachbearbeit\w*|referent\w*|management|administration)|legal|jurist\w*"
    r"|finance|finanz\w*|buchhalt\w*|accounting|controlling|einkauf|procurement|consulting|beratung|\w*beratung"
    r"|back ?office|climate|klima\w*|nachhaltig\w*|sustainab\w*|tax|steuer\w*|treasury|assurance|audit|prüfung"
    r"|fördermittel\w*|growth|gtm|go-to-market|business development|versicherungsmathematik|kommunikation"
    r"|flottenmanagement|venture\w*|funding|payments?|reconciliations?)\b",
    re.I)
# Consulting, audit or governance that is IT work itself. Narrower than the "business" field: a tool
# name in the title (SAP, CRM, Salesforce) must not rescue accounting, sales or HR roles.
IT_OFFICE_TITLE = re.compile(
    r"wirtschaftsinformatik|\b(it|sap|erp|tech|technology|technologie|digital)[- ]?(consult|berat)\w*"
    r"|\bit[- ]?(governance|audit|compliance|revision|risk|risiko)\w*|\b(data|cyber|security)[- ]?governance",
    re.I)
# A title that names hands-on tech work keeps the job even next to a word above
# ("Data Engineer im Controlling", "Softwareentwicklung Steuer-Tools").
STRONG_TECH_TITLE = re.compile(
    r"software|entwickl|developer|(?<!value )engineer|informatik|programmier|data scien|machine learning|deep learning"
    r"|\bml\b|backend|frontend|full-?stack|devops|data analy|datenanaly|integration|\bdata\b"
    r"|business intelligence|power ?bi|security|sicherheit|recommender", re.I)
MIN_DESC_HITS = 3
MIN_AI_DESC_HITS = 2  # description-only evidence for AI/ML needs this many distinct AI terms

# Hands-on maintenance, repair, technician and building-services roles. Chip fabs post
# many of these; they aren't jobs for CS/AI students (Otto, 2026-10-29). Engineering
# work (design, automation, test, firmware, process/yield analysis) stays in. A title
# that also names software/data/AI work keeps the job. "Predictive maintenance" /
# "vorausschauende Wartung" is a data/ML topic, not hands-on work, so it stays in.
HANDS_ON_TITLE = re.compile(
    r"instandhalt|(?<!vorausschauenden )(?<!vorausschauende )wartung|reparatur|\brepair|(?<!predictive[ -])maintenance|servicetechni|mechatroniker|\btechniker|technician"
    r"|kalibrier|calibration|facilit(y|ies)|gebäude(technik|management)|technische ausrüstung|\btga\b",
    re.I)

# Phrases that look techy but aren't (removed before matching).
# Phrases that contain tech words but say nothing about the role ("Adobe Creative Cloud",
# "Software-Tools wie PowerPoint").
NOISE = re.compile(r"business develop\w*|sales develop\w*|personalentwickl\w*|organisationsentwickl\w*"
                   r"|creative cloud|software[- ]?tools?\b", re.I)

FIELD_LABELS = {
    "ai": "AI / ML",
    "data": "Data",
    "software": "Software",
    "hardware": "Electrical / Embedded",
    "media": "Media & UX",
    "business": "Business IT",
    "other": "Other CS",
}

# ------------------------------------------------------------------ language --
EN_WORDS = re.compile(r"\b(the|and|you|your|we|our|with|for|of|to|are|will|is|in|on|as|this|team)\b", re.I)
DE_WORDS = re.compile(r"\b(und|der|die|das|wir|sie|du|dich|mit|für|ist|ein|eine|zu|bei|auf|von|deine?|unser)\b", re.I)
EN_REQUIRED = re.compile(
    r"(working|work|team|company|office) language[^.]{0,30}english|arbeitssprache[^.]{0,30}englisch"
    r"|english[- ]speaking|no german (is )?(required|needed)|german (is )?not required"
    r"|deutschkenntnisse (sind )?nicht (erforderlich|notwendig)|english only", re.I)
EN_TITLE = re.compile(r"working student|intern(ship)?\b|thes[ie]s|engineer|developer|scientist|research", re.I)
DE_TITLE = re.compile(r"werkstudent|praktik|arbeit\b|entwickl|informatik|studentische|m/w/d|w/m/d", re.I)

SNIPPET_LEN = 700


def _types(text: str) -> list[str]:
    found = []
    for name, pat in TYPE_PATTERNS.items():
        m = pat.search(text)
        if m:
            found.append((m.start(), name))
    return [name for _, name in sorted(found)]


def _fields(text: str) -> set[str]:
    text = NOISE.sub(" ", text)
    found = {name for name, pat in FIELD_PATTERNS.items() if pat.search(text)}
    if IT_WORD.search(text):
        found.add("other")
    if BI_WORD.search(text):
        found.add("data")
    return found


def _desc_fields(text: str) -> set[str]:
    """Fields from free text. AI/ML needs MIN_AI_DESC_HITS distinct terms: one passing
    mention ("we also use AI") is the most common false AI/ML tag (Lena, 2026-10-31)."""
    fields = _fields(text)
    ai_terms = {m.group(0).lower() for m in FIELD_PATTERNS["ai"].finditer(NOISE.sub(" ", text))}
    if len(ai_terms) < MIN_AI_DESC_HITS:
        fields.discard("ai")
    fields.discard("media")  # "great user experience" is in every product company's text
    return fields


def _field_hits(text: str) -> int:
    """Number of distinct tech keywords in free text (used for weaker evidence)."""
    text = NOISE.sub(" ", text)
    hits = set()
    for name, pat in FIELD_PATTERNS.items():
        if name == "media":
            continue
        hits.update(m.group(0).lower() for m in pat.finditer(text))
    return len(hits)


def is_english(title: str, description: str) -> bool:
    if EN_REQUIRED.search(description):
        return True
    if len(description) >= 200:
        en, de = len(EN_WORDS.findall(description)), len(DE_WORDS.findall(description))
        return en >= 8 and en > de * 1.5
    # Little text: judge by the title alone.
    return bool(EN_TITLE.search(title)) and not DE_TITLE.search(title)


# Where the role itself starts in a posting. Text before it is usually the company intro
# ("Who we are… offices in Amsterdam, Dubai…"), which tells a student nothing (Lena).
ROLE_START = re.compile(
    r"\b(your (tasks|role|responsibilities|mission)|what you('ll| will) do|key tasks"
    r"|deine aufgaben|ihre aufgaben|das erwartet dich|was dich erwartet|was sie erwartet|deine rolle|ihre rolle)\b"
    # Bare words only as a heading ("Aufgaben:"), not inside a sentence ("spannende Aufgaben warten").
    r"|\b(responsibilities|aufgaben(gebiet)?|tasks|the role|about the role|stellenbeschreibung)\s*:",
    re.I)
ROLE_START_WITHIN = 2500  # only skip an intro, never most of the posting


def snippet(job: Job) -> str:
    text = job.description or job.tags
    text = re.sub(r"\s+", " ", text).strip()
    m = ROLE_START.search(text, 1, ROLE_START_WITHIN)
    if m and len(text) - m.start() >= 200:  # enough left to be worth showing
        text = text[m.start():]
    if len(text) <= SNIPPET_LEN:
        return text
    cut = text[:SNIPPET_LEN].rsplit(" ", 1)[0]
    return cut.rstrip(" ,.;:-") + "…"


def is_student_title(title: str) -> bool:
    """Cheap pre-check: is this title worth fetching details for?

    Company career feeds list every role; sources use this to request the
    full posting only for likely student jobs. classify() still decides.
    """
    return bool(_types(title)) and not EXCLUDE.search(title)


def classify(job: Job) -> dict | None:
    # Global companies' jobs outside our cities: their descriptions are long marketing text
    # ("powering the AI era"), so only title and tags count, and the company's own name in a title
    # ("SAP iXp Intern - Sales") is no skill. Their jobs in a board city keep the city boards' rules.
    is_global = "global" in job.cities and not set(job.cities) & set(CITIES)
    title = re.sub(rf"\b{re.escape(job.company)}\b", " ", job.title, flags=re.I) if is_global else job.title
    # Title + reliable short context. Tags can't make a clearly non-tech title tech
    # (aggregator categories like "AI" on a climate-consulting role).
    non_tech = bool(NON_TECH_TAG_BLOCK.search(job.title)) and not _fields(title)
    strong = title if non_tech else f"{title} {job.tags}"

    if EXCLUDE.search(job.title):
        return None
    # Office roles (HR, tax, consulting, sales…) that merely mention AI or IT are not tech jobs
    # (Berlin, 2026-10-31: "HR-Administration … & KI", "Recruiting & HR Operations - IT-Business").
    # Consulting, audit or governance that names IT work is business informatics, not an office role.
    if NON_TECH_TAG_BLOCK.search(job.title) and not (STRONG_TECH_TITLE.search(job.title) or BI_WORD.search(job.title)
                                                    or IT_OFFICE_TITLE.search(job.title)):
        return None

    # Type: from title or source category; description only as a fallback for
    # werkstudent/internship, never thesis (descriptions often mention theses in passing).
    types = _types(strong)
    if not types:
        desc_types = [t for t in _types(job.description[:600]) if t != "thesis"]
        types = desc_types[:1]
    if not types:
        return None

    # Field: title/tags are enough. Free text alone needs several distinct tech
    # terms, and can't rescue a title that is clearly a non-tech role.
    fields = _fields(strong)
    if (not fields and not is_global and not NON_TECH_TITLE.search(job.title)
            and _field_hits(job.description) >= MIN_DESC_HITS):
        fields = _desc_fields(job.description)
    if not fields:
        return None
    if HANDS_ON_TITLE.search(job.title) and not (_fields(title) & {"ai", "data", "software"}):
        return None

    order = list(FIELD_LABELS)
    return {
        "type": types[0],
        "types": types,
        "fields": sorted(fields, key=order.index),
        "englishFriendly": is_english(job.title, job.description),
        "snippet": snippet(job),
    }
