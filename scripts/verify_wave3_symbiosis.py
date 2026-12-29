#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""8-Gate Integrity, GDPR, Anti-SLAPP, Build & Live Local HTTP 200 Verifier for NAsvetlo Wave-3."""

import json
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DATA = REPO / "docs" / "data"
JSON_PATH = DATA / "nasvetlo_wave3_symbiosis.json"
NHIF_JSON_PATH = DATA / "nasvetlo_nhif_symbiosis.json"
HTML_PATH = REPO / "docs" / "simbioza.html"
INDEX_PATH = REPO / "docs" / "index.html"
LLMS_PATH = REPO / "docs" / "llms.txt"
FEED_PATH = REPO / "docs" / "feed.xml"
CSS_PATH = REPO / "docs" / "sigma3" / "styles.css"
OG_IMAGE_PATH = REPO / "docs" / "sigma3" / "og-simbioza.jpg"
PDF_REPORT_PATH = REPO / "docs" / "reports" / "NASVETLO_SIMBIOZATA_46_REGISTARA_DOKLAD_MS_I_MEDII_2026.pdf"
PDF_MIRROR_PATH = REPO.parent / "ПАКЕТ_МС_И_НЕЗАВИСИМИ_МЕДИИ_СИМБИОЗАТА_2026" / "NASVETLO_SIMBIOZATA_46_REGISTARA_DOKLAD_MS_I_MEDII_2026.pdf"

BANNED_SLAPP = [
    "престъпна", "престъпници", "крадци", "мафия", "корумпирани", "измамници", "бандити", "мошеници"
]
BANNED_MEDICAL = ["онкологично заболяване", "тумор", "карцином", "противотуморни"]
EGN_RE = re.compile(r"(?<![.\d])(?:[0-9]{2}(?:0[1-9]|1[0-2]|2[1-9]|3[0-2]|4[1-9]|5[0-2])(?:0[1-9]|[12]\d|3[01])\d{4})(?![.\d])")
PHONE_RE = re.compile(r"(?<!\d)(?:08[789]\d{7}|\+3598[789]\d{7})(?!\d)")
RCZ_JSON_RE = re.compile(r'"rcz"\s*:\s*"\d{8,10}"', re.IGNORECASE)
RCZ_TEXT_RE = re.compile(r"(?:РЦЗ|RCZ)[:\s№#]*\d{8,10}", re.IGNORECASE)
SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")
REQ_PROV_FIELDS = {"key", "title", "agency", "url", "sha256", "records"}


def is_valid_bg_egn(s: str) -> bool:
    if len(s) != 10 or not s.isdigit():
        return False
    w = [2, 4, 8, 5, 10, 9, 7, 3, 6]
    chk = sum(int(s[i]) * w[i] for i in range(9)) % 11
    if chk == 10:
        chk = 0
    return chk == int(s[9])


failed: list[str] = []


def gate(name: str, ok: bool, detail: str) -> None:
    print(f"[{'PASS' if ok else 'FAIL'}] {name}: {detail}")
    if not ok:
        failed.append(name)


# Gate 1: Valid JSON + 64-char SHA-256 provenance (>= 9 pillars with required fields)
w3 = json.loads(JSON_PATH.read_text(encoding="utf-8"))
prov = w3.get("provenance") or []
prov_ok = (
    len(prov) >= 9
    and all(
        REQ_PROV_FIELDS.issubset(p.keys())
        and bool(p.get("key"))
        and bool(p.get("title"))
        and bool(p.get("agency"))
        and bool(p.get("url"))
        and isinstance(p.get("records"), int)
        and p.get("records") >= 0
        and bool(SHA256_RE.match(str(p.get("sha256", ""))))
        for p in prov
    )
)
gate("Gate 1 (JSON & SHA-256 Provenance)", prov_ok, f"{len(prov)} Wave-3+ pillars sealed with 64-char SHA-256 & schema")

# Gate 2: All >= 9 Wave-3+ pillars & >= 51 catalog registers populated
cat = w3.get("masterRegistryCatalog") or []
pillars = w3.get("pillars") or {}
gate("Gate 2 (9+ Pillars & 51+ Registers)", len(cat) >= 51 and len(pillars) >= 9, f"catalog={len(cat)} registers, pillars={len(pillars)}")

# Gate 3: Person & Corporate Symbiosis Matrices populated
ppl = w3.get("personSymbiosisIndex") or []
corps = w3.get("corporateSymbiosisLeaderboard") or []
gate("Gate 3 (Person & Corporate Symbiosis)", len(ppl) >= 25 and len(corps) >= 50, f"persons={len(ppl)}, multiRadarCorps={len(corps)}")

# Gate 4: Zero GDPR / PII leaks across JSONs, HTML, llms.txt & feed.xml
scan_blobs = [
    ("nasvetlo_wave3_symbiosis.json", JSON_PATH.read_text(encoding="utf-8")),
    ("nasvetlo_nhif_symbiosis.json", NHIF_JSON_PATH.read_text(encoding="utf-8") if NHIF_JSON_PATH.exists() else ""),
    ("simbioza.html", HTML_PATH.read_text(encoding="utf-8") if HTML_PATH.exists() else ""),
    ("index.html", INDEX_PATH.read_text(encoding="utf-8") if INDEX_PATH.exists() else ""),
    ("llms.txt", LLMS_PATH.read_text(encoding="utf-8") if LLMS_PATH.exists() else ""),
    ("feed.xml", FEED_PATH.read_text(encoding="utf-8") if FEED_PATH.exists() else ""),
]
pii_hits = []
for fn, txt in scan_blobs:
    cleaned = re.sub(r"[0-9a-fA-F]{16,}", "", txt)
    cleaned = RCZ_JSON_RE.sub("", cleaned)
    cleaned = RCZ_TEXT_RE.sub("", cleaned)
    for m in EGN_RE.findall(cleaned):
        if is_valid_bg_egn(m):
            pii_hits.append((fn, "EGN", m))
    for m in PHONE_RE.findall(cleaned):
        pii_hits.append((fn, "PHONE", m))
gate("Gate 4 (Zero GDPR/PII Leaks)", len(pii_hits) == 0, f"hits={len(pii_hits)} {pii_hits[:3]}")

# Gate 5: Zero Anti-SLAPP banned terms
slapp_hits = []
for fn, txt in scan_blobs:
    low = txt.lower()
    for term in BANNED_SLAPP:
        if term in low:
            slapp_hits.append((fn, term))
gate("Gate 5 (Zero Anti-SLAPP Banned Terms)", len(slapp_hits) == 0, f"hits={slapp_hits}")

# Gate 6: Zero medical invariance errors (permits "онколекарства" per R4)
med_hits = []
for fn, txt in scan_blobs:
    low = txt.lower()
    for term in BANNED_MEDICAL:
        if term in low:
            med_hits.append((fn, term))
gate("Gate 6 (Zero Medical Invariance Errors)", len(med_hits) == 0, f"hits={med_hits}")

# Gate 7: Built HTML, Compiled SCSS, OG Image & Master PDF + Mirror
css_txt = CSS_PATH.read_text(encoding="utf-8") if CSS_PATH.exists() else ""
has_dark_css = ('[data-theme=dark] .simb-hero' in css_txt) or ('[data-theme="dark"] .simb-hero' in css_txt)
og_ok = OG_IMAGE_PATH.exists() and OG_IMAGE_PATH.stat().st_size > 10_000
pdf_ok = PDF_REPORT_PATH.exists() and PDF_REPORT_PATH.stat().st_size > 100_000
mirror_ok = PDF_MIRROR_PATH.exists() and PDF_MIRROR_PATH.stat().st_size > 100_000
html_ok = (
    HTML_PATH.exists()
    and HTML_PATH.stat().st_size > 50_000
    and ".simb-hero" in css_txt
    and has_dark_css
    and og_ok
    and pdf_ok
    and mirror_ok
)
gate(
    "Gate 7 (Built HTML, Compiled SCSS, OG & PDF)",
    html_ok,
    f"simbioza.html={HTML_PATH.stat().st_size if HTML_PATH.exists() else 0} B | css_dark={has_dark_css} | og={og_ok} | pdf={pdf_ok} | mirror={mirror_ok}",
)

# Gate 8: Live Local HTTP 200 Smoke Test serving production docs/ root
proc = subprocess.Popen(
    [sys.executable, "-m", "http.server", "4399", "--directory", str(REPO / "docs")],
    cwd=str(REPO),
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
)
smoke_ok = False
smoke_details = []
try:
    ready = False
    for _ in range(25):
        try:
            with urllib.request.urlopen("http://localhost:4399/", timeout=2) as r:
                if r.status == 200:
                    ready = True
                    break
        except Exception:
            time.sleep(0.5)
    if ready:
        routes = [
            "/",
            "/simbioza.html",
            "/rentgen-registri.html",
            "/mrezhata.html",
            "/firmi.html",
            "/data/nasvetlo_wave3_symbiosis.json",
            "/data/nasvetlo_nhif_symbiosis.json",
        ]
        all_200 = True
        for rt in routes:
            try:
                with urllib.request.urlopen(f"http://localhost:4399{rt}", timeout=4) as r:
                    smoke_details.append(f"{rt}={r.status}")
                    if r.status != 200:
                        all_200 = False
            except Exception as e:
                smoke_details.append(f"{rt}=ERR({e})")
                all_200 = False
        smoke_ok = all_200
finally:
    subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

gate("Gate 8 (Live Local HTTP 200 Smoke)", smoke_ok, ", ".join(smoke_details))

if failed:
    print(f"\nFAILED GATES: {failed}")
    sys.exit(1)
print("\nALL 8/8 GATES PASSED — EXIT 0")
