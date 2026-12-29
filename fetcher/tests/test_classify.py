import pytest

from fetcher.classify import SNIPPET_LEN, classify, is_english, is_student_title
from fetcher.models import Job


def job(title, tags="", description=""):
    return Job(source="Test", source_id="1", title=title, company="ACME", url="https://x",
               tags=tags, description=description)


@pytest.mark.parametrize("title, expected_type, expected_field", [
    ("Werkstudent Softwareentwicklung (m/w/d)", "werkstudent", "software"),
    ("Working Student – Data Scientist (m/f/d)", "werkstudent", "data"),
    ("Werkstudent AI Engineer (m/w/d)", "werkstudent", "ai"),
    ("Praktikum Machine Learning im Bereich Computer Vision", "internship", "ai"),
    ("Pflichtpraktikum Informatik (Webprogrammierung)", "internship", "software"),
    ("Masterarbeit: Embedded Linux auf FPGA", "thesis", "hardware"),
    ("Bachelorarbeit Cyber Security", "thesis", "other"),
    ("Werkstudent*in IT Support (m/w/d)", "werkstudent", "other"),
    ("Working Student Frontend Developer (f/m/d)", "werkstudent", "software"),
    ("Werkstudent Frontend-Entwicklung", "werkstudent", "software"),
    # Engineering roles at chip fabs stay (real titles from 2026-10-29):
    ("Werkstudent/Praktikum - 3D-Druck und Microcontroller-Programmierung (w/m/div)", "werkstudent", "software"),
    ("Werkstudent Software für die Instandhaltungsplanung", "werkstudent", "software"),
    ("Werkstudent IT Consulting & Cloud Integration - SAP CI Umfeld", "werkstudent", "software"),
])
def test_keeps_student_tech_jobs(title, expected_type, expected_field):
    tags = classify(job(title))
    assert tags is not None
    assert tags["type"] == expected_type
    assert expected_field in tags["fields"]


@pytest.mark.parametrize("title", [
    "Werkstudent - Frontend Academy (w/m/div)",        # chip-fab "frontend", not web UI
    # Hands-on maintenance / repair / technician roles (real titles from 2026-10-29):
    "Praktikum Entwicklung eines TPM-Standards für die Instandhaltung im Halbleiterwerk",
    "Werkstudent*in im Bereich Global Repair Shop",
    "Werkstudent (m/w/d) im Kalibrierlabor",
    "Werkstudent Technische Ausrüstung - Elektro-/Energietechnik (m/w/d)",
    "Werkstudent Marketing (m/w/d)",                   # not tech
    "Senior Software Engineer (m/w/d)",                # not a student job
    "Software Engineer (m/w/d)",                       # no student type
    "Ausbildung Fachinformatiker Anwendungsentwicklung",  # vocational training
    "Betriebspraktikum für Schüler:innen (m/w/d)",      # school pupils
    "Doktorand Machine Learning",                      # PhD
    "Studentische Hilfskraft Softwareentwicklung",     # HiWi (excluded on purpose)
    "Werkstudent*in im Sales Development",             # 'development' but sales
])
def test_drops_other_jobs(title):
    assert classify(job(title)) is None


def test_type_from_source_category_tags():
    tags = classify(job("Deep learning for plasma diagnostics", tags="Master theses / Compulsory internship"))
    assert tags["types"] == ["thesis", "internship"]
    assert tags["fields"] == ["ai"]


def test_description_needs_several_terms():
    one_term = "Wir nutzen Software für unsere Kunden."
    assert classify(job("Werkstudent (m/w/d)", description=one_term)) is None
    many = "Python, SQL und Machine Learning für Datenanalysen mit Cloud-Infrastruktur."
    assert classify(job("Werkstudent (m/w/d)", description=many)) is not None


def test_description_cannot_rescue_non_tech_title():
    text = "AI tools, Python scripts, cloud software and machine learning are part of our stack."
    assert classify(job("Werkstudent Social Media und Content", description=text)) is None


def test_bi_and_it_are_case_sensitive():
    assert classify(job("Masterarbeit: Co-Bi catalyst recovery")) is None
    assert "data" in classify(job("Werkstudent BI Reporting"))["fields"]


@pytest.mark.parametrize("title, description, expected", [
    ("Working Student Data Engineer", "", True),
    ("Werkstudent Softwareentwicklung (m/w/d)", "", False),
    ("Werkstudent", "Die Arbeitssprache im Team ist Englisch.", True),
    ("Werkstudent", "Wir sind ein Team und suchen dich für die Entwicklung von Software " * 6, False),
    ("Intern", "You will join our team and work with the latest tools in the cloud. " * 4, True),
])
def test_english_detection(title, description, expected):
    assert is_english(title, description) is expected


def test_snippet_is_trimmed():
    tags = classify(job("Werkstudent Software", description="word " * 200))
    assert len(tags["snippet"]) <= SNIPPET_LEN + 1
    assert tags["snippet"].endswith("…")


def test_is_student_title():
    assert is_student_title("Werkstudent*in im Bereich TCAD")
    assert is_student_title("Internship - Data and Workflows for AI")
    assert not is_student_title("Senior Staff Engineer Digital IP")
    assert not is_student_title("Ausbildung Mechatroniker (w/m/d) 2027")


def test_office_and_design_tools_are_not_tech_evidence():
    desc = ("Du bearbeitest Foto- und Videomaterial mit Software-Tools wie PowerPoint, Adobe Creative Cloud "
            "und Camtasia. Du studierst Mediendesign, Psychologie, (Wirtschafts-)Informatik oder Ähnliches.")
    assert classify(job("Werkstudent - Frontend Academy (w/m/div)", description=desc)) is None


def test_consulting_title_cannot_be_rescued_by_description():
    desc = "Python machine learning data analysis cloud software for climate risk models."
    assert classify(job("Working Student in Consulting | Climate Risk and Decarbonisation", description=desc)) is None


@pytest.mark.parametrize("title, description", [
    ("Werkstudent*in im Bereich Tape-Out Engineering",
     "Du unterstützt beim Chip-Design und automatisierst Abläufe mit Python-Skripten und Datenbanken."),
    ("Working Student - Digital Functional Verification (f/m/div)",
     "Verification of semiconductor IP: write testbenches, automate regressions in Python on Linux, analyse coverage."),
    ("Masterarbeit Predictive Maintenance",
     "Du entwickelst Machine-Learning-Modelle in Python zur Datenanalyse von Sensordaten und baust Software-Pipelines."),
    ("Werkstudent vorausschauende Wartung",
     "Du entwickelst Machine-Learning-Modelle in Python zur Datenanalyse von Sensordaten und baust Software-Pipelines."),
    ("Masterarbeit zur vorausschauenden Wartung",
     "Du entwickelst Machine-Learning-Modelle in Python zur Datenanalyse von Sensordaten und baust Software-Pipelines."),
    ("Masterarbeit Predictive-Maintenance",
     "Du entwickelst Machine-Learning-Modelle in Python zur Datenanalyse von Sensordaten und baust Software-Pipelines."),
])
def test_chip_fab_engineering_roles_stay(title, description):
    assert classify(job(title, description=description)) is not None



# --- Lena's false hits (2026-10-31): none of these may be tagged AI/ML ---

def not_ai(result):
    return result is None or "ai" not in result["fields"]


def test_climate_consulting_with_ai_category_tag_is_dropped():
    r = classify(job("Germany | Working Student in Consulting | Climate Risk and Decarbonisation",
                     tags="AI Software Development", description="Python and AI for climate models."))
    assert r is None


def test_one_passing_ai_mention_does_not_make_a_job_ai():
    desc = ("You verify digital chip designs with SystemVerilog and Python scripts, automate regression "
            "tests in Linux and work with the hardware team. We also explore AI in our tool chain.")
    r = classify(job("Working Student - Digital Functional Verification (f/m/div)", description=desc))
    assert r is not None and not_ai(r) and "hardware" in r["fields"]


def test_backoffice_operations_is_dropped():
    desc = "Du pflegst Daten im CRM, nutzt Software-Tools, Python-Skripte, SQL und KI-Assistenten."
    assert classify(job("Werkstudent Backoffice Operations (m/w/d) - deutschlandweit im Homeoffice",
                        description=desc)) is None


@pytest.mark.parametrize("title", [
    "Werkstudent (m/w/d) im Kalibrierlabor",
    "Werkstudent Elektrotechnik (m/w/d)",
    "Praktikant/Werkstudent Elektrotechnik",
])
def test_lab_and_electrical_roles_are_never_ai(title):
    assert not_ai(classify(job(title, description="Messtechnik, Elektronik, Prüfstände und KI.")))


@pytest.mark.parametrize("title", [
    "Studentische Hilfskraft mit anschließender Abschlussarbeit - Infrastrukturgestützte Lokalisierung",
    "Wissenschaftliche Hilfskraft (m/w/d) Machine Learning",
    "HiWi Masterarbeit Computer Vision",
])
def test_hiwi_posts_are_dropped_even_with_a_thesis(title):
    assert classify(job(title)) is None


def test_two_ai_terms_in_the_description_still_count():
    desc = "Du trainierst neuronale Netze mit PyTorch und evaluierst Large Language Models in Python."
    r = classify(job("Werkstudent (m/w/d) Forschung", description=desc))
    assert r is not None and "ai" in r["fields"]


def test_snippet_skips_the_company_intro():
    intro = "Who we are: True North Partners is a consultancy with offices in Amsterdam, Dubai and London. " * 3
    role = "Your tasks: You analyse climate risk data with Python and build dashboards for clients. " * 4
    s = classify(job("Working Student Data Analytics", description=intro + role))["snippet"]
    assert s.startswith("Your tasks")


def test_snippet_keeps_postings_without_a_role_heading():
    text = "Wir suchen eine*n Werkstudent*in für Softwareentwicklung in Python und Java. " * 5
    assert classify(job("Werkstudent Softwareentwicklung", description=text))["snippet"].startswith("Wir suchen")


def test_snippet_ignores_task_words_inside_a_sentence():
    text = "Bei uns warten spannende Aufgaben in der Softwareentwicklung mit Python und Java auf dich. " * 4
    assert classify(job("Werkstudent Softwareentwicklung", description=text))["snippet"].startswith("Bei uns")


@pytest.mark.parametrize("title, tags", [
    ("Werkstudent (m/w/d) Berechtigungsmanagement / IAM", "Informatiker/in"),
    ("Werkstudent Kundenportal (m/w/d)", "Fachinformatiker/in - Anwendungsentwicklung"),
    ("Werkstudent Event-Streaming Plattform (m/w/d)", "Fachinformatiker/in - Anwendungsentwicklung"),
    ("Werkstudent Security Operations Center (m/w/d)", "Informatiker/in"),
    ("Working Student Operations Research", "Software Development"),
])
def test_reliable_occupation_tags_still_count(title, tags):
    assert classify(job(title, tags=tags)) is not None


def test_snippet_does_not_start_at_about_the_role_inside_a_sentence():
    text = ("We care about the role of technology in society and build software in Python and Java. " * 4)
    assert classify(job("Werkstudent Softwareentwicklung", description=text))["snippet"].startswith("We care")


@pytest.mark.parametrize("title", [
    "Werkstudent*in HR-Administration (m/w/d) - Personalsachbearbeitung & KI",
    "Werkstudent (w/m/d) Recruiting & HR Operations - IT-Business",
    "Werkstudent Tax Technology VAT (w/m/d)",
    "Praktikant / Werkstudent Fördermittelberatung - Business Tax (m/w/d)",
    "Werkstudent GTM (m/w/d)",
    "Working Student Research-Based Venture Development & Funding Strategy",
    "Payments and Reconciliations Intern (f/m/d)",
    "Werkstudent SEO & AI Search Visibility (m/w/d)",
    "Praktikum im Rahmen des WAT-Unterrichts möglich",
    "Praktikum im Rahmen einer Umschulung Fachinformatiker für Anwendungsentwicklung",
])
def test_office_roles_that_mention_ai_or_it_are_dropped(title):
    assert classify(job(title, tags="Informatiker/in")) is None


@pytest.mark.parametrize("title", [
    "Werkstudent Data Engineer im Controlling (m/w/d)",
    "Werkstudent Softwareentwicklung Steuer-Tools (m/w/d)",
    "Werkstudent Business Intelligence im Controlling",
    "Werkstudent Power BI Finance",
    "Werkstudent BI im Controlling (m/w/d)",
    "Werkstudent IT-Security Prüfung",
])
def test_tech_work_in_office_departments_stays(title):
    assert classify(job(title)) is not None


def test_personalisierung_is_not_a_personnel_role():
    assert classify(job("Werkstudent Personalisierung und Recommender Systems", tags="Informatiker/in")) is not None


# Business informatics (Wirtschaftsinformatik), added 2026-11-05: IT consulting, SAP/ERP,
# IT governance and process work are in; tax, strategy and plain consulting stay out.
@pytest.mark.parametrize("title, tags", [
    ("Werkstudent IT Consulting & Cloud Integration - SAP CI Umfeld (Mensch*)", ""),
    ("Werkstudent IT Beratung (Financial Services) (w/m/d)", ""),
    ("Bachelorarbeit / Masterarbeit IT Consulting", ""),
    ("Werkstudent:in SAP Entwicklung (m/w/d)", ""),
    ("Working Student IT Governance & Compliance (f/m/d)", ""),
    ("Praktikum Data Governance (m/w/d)", ""),
    ("Werkstudent IT-Audit (m/w/d)", ""),
    ("Werkstudent Process Mining / Celonis (m/w/d)", ""),
    ("Praktikum Digitalisierung von Geschäftsprozessen", ""),
    ("Werkstudent Digital Consulting (m/w/d)", ""),
    ("Werkstudent (m/w/d) Wirtschaftsinformatik", ""),
    ("Werkstudent ERP-Einführung (m/w/d)", ""),
    ("Werkstudent (m/w/d) im Projektteam", "Wirtschaftsinformatiker/in (Hochschule)"),
])
def test_business_informatics_jobs_are_kept(title, tags):
    tags_ = classify(job(title, tags=tags))
    assert tags_ is not None, title
    assert "business" in tags_["fields"]


@pytest.mark.parametrize("title, tags", [
    ("Praktikant (m/w/d) Management Consulting Reise", "Unternehmensberater/in"),
    ("Werkstudent Steuerberatung / TAX (w/m/d)", "Jurist/in"),
    ("Werkstudent Strategy Consulting (m/w/d)", ""),
    ("Werkstudent Corporate Governance (m/w/d)", ""),
    ("Praktikant prüfungsnahe Beratung - Assurance (Financial Services) (w/m/d)", "Betriebswirt/in (Hochschule)"),
    # Code review 2026-11-05: "it" inside Kredit/Credit/Audit, or a tool name, must not rescue office roles.
    ("Werkstudent Kreditrisikomanagement (m/w/d)", ""),
    ("Werkstudent Credit Risk Management", ""),
    ("Werkstudent Kreditberatung", ""),
    ("Werkstudent Audit Consulting", ""),
    ("Werkstudent Buchhaltung (SAP)", ""),
    ("Werkstudent Controlling mit SAP", ""),
    ("Werkstudent Einkauf SAP", ""),
    ("Werkstudent CRM Marketing", ""),
    ("Werkstudent Sales Salesforce", ""),
    ("Werkstudent HR Digital Transformation", ""),
    ("Werkstudent Business Analyst Finance", ""),
])
def test_other_consulting_and_governance_stays_out(title, tags):
    assert classify(job(title, tags=tags)) is None


def test_manufacturing_process_tag_is_not_business_it():
    j = job("Werkstudent Entwicklung, experimentelle Validierung eines Schnelltests",
            tags="Fachwirt/in - Fertigungs- und Prozessmanagement")
    assert classify(j) is None


MARKETING = ("Micron and NVIDIA power the AI era: machine learning, deep learning, data analytics, cloud software, "
             "Python and embedded firmware run through everything we do.")


def global_job(title, company, description=MARKETING):
    return Job(source=company, source_id="1", title=title, company=company, url="https://x",
               description=description, city="global", cities=["global"])


@pytest.mark.parametrize("title, company", [  # kept by marketing descriptions in the live run of 2026-12-03
    ("Intern - Facilities Mechanical Engineering", "Micron"),
    ("Intern - F10 HVM Photo PEE", "Micron"),
    ("Process Improvement Specialist Intern - 2027", "Amazon"),
    ("Werkstudent (w/m/d) – SAP Discovery Showroom Event & Tour Support", "SAP"),
    ("Werkstudent – Support Ausbildungsteam (w/m/div)", "Infineon"),  # also EXCLUDE: Ausbildung… compounds
    ("SAP iXp Intern - People & Culture Business Partner", "SAP"),  # "SAP" is the employer, not the skill
    ("Intern AI & Management Consulting (Value Engineering)", "Celonis"),  # consulting, not engineering
])
def test_global_companies_need_tech_in_title_or_tags(title, company):
    assert classify(global_job(title, company)) is None


def test_global_companies_keep_tech_titles_and_city_boards_keep_description_evidence():
    assert classify(global_job("SAP Labs iXp Intern - Software Developer", "SAP"))["fields"] == ["software"]
    assert classify(global_job("Intern – Yield Analysis & AI", "Micron"))["fields"] == ["ai"]
    # The same description still counts for a city-board posting, also when it is a global company's.
    assert classify(job("Werkstudent Fertigungssteuerung", description=MARKETING)) is not None
    dresden = global_job("Werkstudent Fertigungssteuerung", "Infineon")
    dresden.city, dresden.cities = "dresden", ["dresden", "global"]
    assert classify(dresden) is not None
    assert classify(job("Werkstudent – Support Ausbildungsteam (w/m/div)", description=MARKETING)) is None


def test_facilities_is_hands_on_work():
    assert classify(job("Intern - Facilities Mechanical Engineering", tags="Elektrotechnik")) is None
    assert classify(job("Intern - Electrical Engineering", tags="Elektrotechnik")) is not None
    assert classify(job("Intern, Facilities AI Engineering"))["fields"] == ["ai"]


@pytest.mark.parametrize("title", [
    "Praktikum Medieninformatik (m/w/d)",
    "Werkstudent UX/UI Design (m/w/d)",
    "Praktikant Webentwicklung",
    "Working Student Frontend Development",
    "Intern - Product Designer",
    "Unity 3D Praktikum Spieleentwicklung",
    "Masterarbeit Augmented Reality in der Fertigung",
    "Working Student Motion & Graphic Design",
    "Working Student (f/m/d) – Video & Media Production",
])
def test_media_informatics(title):
    assert "media" in classify(job(title))["fields"]


@pytest.mark.parametrize("title", [
    "Werkstudent Social Media",
    "Praktikum Architektur und Design",
    "Werkstudent Marketing und Content (UX)",  # an office role that mentions UX
    "Gaming Marketing Intern",
])
def test_design_and_marketing_without_informatics_stay_out(title):
    assert classify(job(title)) is None


def test_media_needs_the_title_or_tags():
    text = "Python, SQL and cloud software for a great user experience and user interface."
    assert classify(job("Werkstudent Projektteam", description=text))["fields"] == ["data", "software"]


def test_chip_and_hardware_design_is_not_media():
    assert "media" not in classify(job("Intern - Physical Product Design Engineer, ASIC"))["fields"]
    assert "media" not in classify(job("Werkstudent Frontend Process Integration Halbleiter"))["fields"]
