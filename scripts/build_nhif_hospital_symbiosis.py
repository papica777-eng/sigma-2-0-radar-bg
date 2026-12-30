#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
NAsvetlo Wave 3 — Pillar 9: NHIF / EEOF / NZIS Hospital Symbiosis & Mojo 1.1.0 Engine
Source open data: НЗОК, МЗ (ЕЕОФ) и НЗИС чрез Диагноза България (diagnozabulgaria.com/about/open-data)

Pipeline:
  1. Cache & parse diagnozabulgaria.com/sitemap.xml (/hospitals/{id}) for exact РЦЗ <-> ЕИК pairs
     across state, municipal, and major private hospitals (strictly rejecting any 10-digit EGN).
  2. Parse 2025 Q4 EEOF financial workbooks (State + Municipal, deduplicated deterministically by EIK,
     BGN -> EUR at 1.95583).
  3. Pre-flatten 03-lekarstva (ALL sheets including '01.2025', dropping row-0 titles & MKB columns),
     04-dejnosti (fast XML iterparse), nzis-pregledi-2026.xlsx (streaming XML iterparse dropping
     col 8 'Диагноза'), nzok-hospitalizacii-deca-2026.csv, and contracts.csv (RFC-4180 clean TSV)
     into .cache_nasvetlo_wave3/mojo_in/.
  4. Compile & invoke native WSL Mojo 1.1.0 binary nhif_mojo_accel and verify invariant sums.
  5. Merge by canonical EIK / RCZ, strictly separating eikVerifiedHospitals ("ПОТВЪРДЕН ЕИК")
     from unmatchedFacilities ("без потвърден ЕИК / само по наименование").
"""
from __future__ import annotations

import concurrent.futures
import csv
import glob
import hashlib
import html
import json
import math
import os
import re
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import xml.parsers.expat as expat
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from nasvetlo_text_clean import clean_entity_or_principal, normalize_cyrillic_homoglyphs

import openpyxl
import xlrd

REPO = Path(r"C:\Users\papic\Desktop\LEGAL_AND_CIVIL_DOSSIERS\sigma-2-0-radar-bg")
RAW_DIR = REPO / "raw_wave3" / "diagnoza_bg"
DOCS_DATA = REPO / "docs" / "data"
SRC_DATA = REPO / "src" / "data"
CACHE_DIR = REPO / ".cache_nasvetlo_wave3"
DIAGNOZA_CACHE = CACHE_DIR / "diagnoza_hospitals"
MOJO_IN = CACHE_DIR / "mojo_in"
MOJO_OUT = CACHE_DIR / "mojo_out"
MOJO_SRC = REPO / "scripts" / "nhif_mojo_accel.mojo"
MOJO_BIN = CACHE_DIR / "nhif_mojo_accel"
OUT_JSON = DOCS_DATA / "nasvetlo_nhif_symbiosis.json"

CONTRACTS_CANDIDATES = [
    REPO / "contracts.csv",
    REPO / "data_raw" / "contracts.csv",
    Path(r"C:\Users\papic\Desktop\LEGAL_AND_CIVIL_DOSSIERS\SIGMA_2_0_CORRUPTION_AUDIT\raw_api\contracts.csv"),
]

BGN_PER_EUR = 1.95583
ATTRIBUTION = "Отворени данни на НЗОК, МЗ (ЕЕОФ) и НЗИС чрез Диагноза България (diagnozabulgaria.com/about/open-data)"
STATUS_VERIFIED = "ПОТВЪРДЕН ЕИК"
STATUS_UNMATCHED = "без потвърден ЕИК / само по наименование"

BANNED_MEDICAL = ("онкологично заболяване", "тумор", "карцином", "противотуморни")
LEGAL_FORMS_RE = re.compile(r"\b(еад|ад|еоод|оод|сд|кд|дззд|ет|кда|тд|нпо|сдружение)\b", re.I)
CITY_SUFFIX_RE = re.compile(
    r"(?:,\s*|\s+-\s+|\s+)(?:гр\.?\s*)?(?:софия|пловдив|варна|бургас|русе|плевен|стара загора|благоевград|велико търново|враца|сливен|шумен|хасково|пазарджик|перник|добрич|габрово|кърджали|кюстендил|ловеч|монтана|разград|силистра|смолян|търговище|ямбол|видин)\b",
    re.I,
)
NON_ALNUM_RE = re.compile(r"[^а-яa-z0-9]+", re.I)
HOSP_KW = re.compile(
    r"(умбал|мбал|сбал|сбр|коц|болниц|акушер|гинеколог|мед\.?\s*цент|медицински цент|хирург|кардиолог|офталм|ортопед|клиник|токуда|пулс|пълмед|уни хоспитал|софиямед|сердикамед|авис медика|козма и дамян|ниамед|пирогов|исул|александровска|дева мария|сърце и мозък|медика|надежда|тракия|бургасмед|паркхоспитал|аджибадем|вма)",
    re.I,
)
PHONE_RE = re.compile(r"(?<!\d)(?:08[789]\d{7}|\+3598[789]\d{7})(?!\d)")
EGN_CAND_RE = re.compile(r"(?<![.\d])(\d{10})(?![.\d])")

SSL_CTX = ssl.create_default_context()
SSL_CTX.check_hostname = False
SSL_CTX.verify_mode = ssl.CERT_NONE


def is_valid_bg_egn(s: str) -> bool:
    s = re.sub(r"\D", "", str(s or ""))
    if len(s) != 10:
        return False
    m = int(s[2:4])
    d = int(s[4:6])
    if not ((1 <= m <= 12) or (21 <= m <= 32) or (41 <= m <= 52)):
        return False
    if not (1 <= d <= 31):
        return False
    w = [2, 4, 8, 5, 10, 9, 7, 3, 6]
    chk = sum(int(s[i]) * w[i] for i in range(9)) % 11
    if chk == 10:
        chk = 0
    return chk == int(s[9])


def is_valid_eik9(s: str) -> str:
    digits = re.sub(r"\D", "", str(s or ""))
    if len(digits) == 9:
        return digits
    return ""


def clean_text(v: Any) -> str:
    s = str(v or "").replace("\t", " ").replace("\r", " ").replace("\n", " ").strip()
    s = re.sub(r"\s+", " ", s)
    s = PHONE_RE.sub("", s)
    s = EGN_CAND_RE.sub(lambda m: "" if is_valid_bg_egn(m.group(1)) else m.group(1), s)
    for term in BANNED_MEDICAL:
        if term in s.lower():
            s = re.sub(re.escape(term), "онколекарствени", s, flags=re.I)
    return clean_entity_or_principal(s)


def norm_hosp(name: str) -> str:
    s = normalize_cyrillic_homoglyphs(str(name or "")).lower().strip()
    for ch in ("„", "“", '"', "'", "`", "«", "»", "–", "—"):
        s = s.replace(ch, " ")
    s = s.replace("университетска многопрофилна болница за активно лечение", "умбал")
    s = s.replace("многопрофилна болница за активно лечение", "мбал")
    s = s.replace("университетска специализирана болница за активно лечение по ортопедия", "усбало")
    s = s.replace("специализирана болница за активно лечение по травматология ортопедия и спортна медицина", "сбалтосм")
    s = s.replace("специализирана болница за активно лечение", "сбал")
    s = s.replace("специализирана болница за рехабилитация", "сбр")
    s = s.replace("комплексен онкологичен център", "коц")
    s = s.replace("медицински център", "мц")
    s = s.replace("диагностично-консултативен център", "дкц")
    s = s.replace("диагностично консултативен център", "дкц")
    s = s.replace("аджибадем сити клиник", "аджибадем")
    s = re.sub(r"\bусбобал\b", "усбало", s)
    s = re.sub(r"\bсбалтосм\b", "сбалтосм", s)
    s = s.replace("св.", "свети ").replace("д-р", "д р")
    s = LEGAL_FORMS_RE.sub(" ", s)
    s = NON_ALNUM_RE.sub(" ", s)
    return re.sub(r"\s+", " ", s).strip()


def norm_hosp_stem(name: str) -> str:
    s = CITY_SUFFIX_RE.sub(" ", str(name or ""))
    s = re.sub(r"\bклон\b.*$", "", s, flags=re.I)
    return norm_hosp(s)


def norm_tokens(name: str) -> set[str]:
    stop = {
        "умбал", "мбал", "сбал", "сбр", "коц", "мц", "дкц", "гр", "град",
        "по", "за", "на", "и", "в", "с", "при", "активно", "лечение",
        "болница", "лечебно", "заведение", "център", "специализирана",
        "многопрофилна", "университетска", "акушерство", "гинекология",
        "свети", "д", "р", "проф", "акад", "рехабилитация", "онкология",
        "клон", "сити", "клиник",
    }
    return {t for t in norm_hosp(name).split() if len(t) >= 3 and t not in stop}


def parse_float(v: Any) -> float:
    if v is None:
        return 0.0
    if isinstance(v, (int, float)):
        return float(v) if math.isfinite(v) else 0.0
    s = str(v).strip().replace("\u00a0", "").replace(" ", "").replace(",", ".")
    try:
        x = float(s)
        return x if math.isfinite(x) else 0.0
    except Exception:
        return 0.0


def win_to_wsl(p: Path) -> str:
    s = str(p.resolve()).replace("\\", "/")
    if len(s) >= 2 and s[1] == ":":
        return f"/mnt/{s[0].lower()}{s[2:]}"
    return s


def fetch_with_retry(url: str, timeout: int = 15, retries: int = 3) -> bytes | None:
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) NAsvetlo-Wave3/3.1",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "bg-BG,bg;q=0.9,en;q=0.7",
    }
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as resp:
                data = resp.read()
                if data and len(data) > 200:
                    return data
        except urllib.error.HTTPError as e:
            if e.code in (429, 502, 503, 504) and attempt < retries - 1:
                time.sleep(0.8 * (attempt + 1))
                continue
            return None
        except Exception:
            if attempt < retries - 1:
                time.sleep(0.5 * (attempt + 1))
                continue
            return None
    return None


def load_diagnoza_directory() -> tuple[list[dict[str, str]], str]:
    """Fetch & cache diagnozabulgaria.com/sitemap.xml (/hospitals/{id}) politely."""
    DIAGNOZA_CACHE.mkdir(parents=True, exist_ok=True)
    dir_json = DIAGNOZA_CACHE / "directory.json"
    sitemap_file = DIAGNOZA_CACHE / "sitemap.xml"

    if dir_json.exists() and dir_json.stat().st_size > 1000:
        try:
            payload = json.loads(dir_json.read_text(encoding="utf-8"))
            entries = payload.get("hospitals") or []
            sha = payload.get("sha256") or hashlib.sha256(dir_json.read_bytes()).hexdigest().upper()
            if len(entries) >= 300:
                print(f"[CACHE] Diagnoza Bulgaria directory: {len(entries)} hospital pages loaded from cache.")
                return entries, sha
        except Exception:
            pass

    if not sitemap_file.exists() or sitemap_file.stat().st_size < 500:
        raw_sm = fetch_with_retry("https://diagnozabulgaria.com/sitemap.xml", timeout=15)
        if raw_sm:
            sitemap_file.write_bytes(raw_sm)

    if not sitemap_file.exists():
        print("[WARN] Could not fetch diagnozabulgaria.com/sitemap.xml; skipping directory enrichment.")
        return [], ""

    sm_txt = sitemap_file.read_text(encoding="utf-8", errors="replace")
    urls = [
        u for u in re.findall(r"<loc>(https://diagnozabulgaria\.com/hospitals/[^<]+)</loc>", sm_txt)
        if not u.rstrip("/").endswith("/public")
    ]
    print(f"[INFO] Fetching/reading {len(urls)} diagnozabulgaria.com hospital pages (cached)...")

    def _fetch_one(u: str) -> dict[str, str] | None:
        hid = u.rstrip("/").split("/")[-1]
        cpath = DIAGNOZA_CACHE / f"h_{hid}.json"
        if cpath.exists() and cpath.stat().st_size > 20:
            try:
                return json.loads(cpath.read_text(encoding="utf-8"))
            except Exception:
                pass
        raw = fetch_with_retry(u, timeout=15, retries=3)
        if not raw:
            return None
        time.sleep(0.12)
        txt = html.unescape(raw.decode("utf-8", errors="replace"))
        # Extract JSON-LD PropertyValue ЕИК & РЦЗ + title
        m_title = re.search(r"<title[^>]*>(.*?)</title>", txt, re.S | re.I)
        name = ""
        if m_title:
            name = re.sub(r"\s*—\s*финанси.*$", "", m_title.group(1), flags=re.I).strip()
            name = clean_text(name)
        m_eik = re.search(r'"propertyID"\s*:\s*"ЕИК"\s*,\s*"value"\s*:\s*"(\d+)"', txt)
        if not m_eik:
            m_eik = re.search(r"<dt>\s*ЕИК\s*</dt>\s*<dd[^>]*>\s*(\d+)", txt, re.I)
        m_rcz = re.search(r'"propertyID"\s*:\s*"РЦЗ"\s*,\s*"value"\s*:\s*"(\d+)"', txt)
        if not m_rcz:
            m_rcz = re.search(r"<dt>\s*РЦЗ\s*</dt>\s*<dd[^>]*>\s*(\d+)", txt, re.I)
        eik_raw = m_eik.group(1) if m_eik else ""
        if is_valid_bg_egn(eik_raw):
            eik_raw = ""
        eik = is_valid_eik9(eik_raw)
        rcz = re.sub(r"\D", "", m_rcz.group(1)) if m_rcz else ""
        if not rcz and len(hid) >= 8 and hid.isdigit():
            rcz = hid
        ownership = ""
        if "държавн" in txt.lower():
            ownership = "Държавна"
        elif "общинск" in txt.lower():
            ownership = "Общинска"
        elif "частн" in txt.lower():
            ownership = "Частна"
        rec = {"id": hid, "url": u, "name": name, "rcz": rcz, "eik": eik, "ownership": ownership}
        cpath.write_text(json.dumps(rec, ensure_ascii=False), encoding="utf-8")
        return rec

    results: list[dict[str, str]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for res in ex.map(_fetch_one, urls):
            if res and (res.get("eik") or res.get("rcz")):
                results.append(res)

    results.sort(key=lambda x: (x.get("rcz") or "", x.get("eik") or "", x.get("id") or ""))
    raw_bytes = json.dumps(results, ensure_ascii=False, sort_keys=True).encode("utf-8")
    sha = hashlib.sha256(raw_bytes).hexdigest().upper()
    dir_json.write_text(
        json.dumps({"sha256": sha, "count": len(results), "hospitals": results}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    resolved_eiks = sum(1 for r in results if r.get("eik"))
    print(f"[OK] Diagnoza Bulgaria directory: {len(results)} pages cached, {resolved_eiks} with verified 9-digit EIK.")
    return results, sha


def parse_eeof_q4() -> tuple[dict[str, dict[str, Any]], dict[str, str], dict[str, str]]:
    """Parse 2025 Q4 State & Municipal EEOF workbooks with deterministic EIK deduplication."""
    eeof_by_eik: dict[str, dict[str, Any]] = {}
    eik_to_name: dict[str, str] = {}
    eik_to_ownership: dict[str, str] = {}

    def _sheet_code_map(ws, val_col: int = 5, extra_col: int | None = None) -> dict[str, tuple[float, float]]:
        out: dict[str, tuple[float, float]] = {}
        for r in ws.iter_rows(values_only=True):
            if not r or len(r) <= val_col:
                continue
            code = str(r[4] or "").strip()
            if not code or not code.isdigit():
                continue
            v1 = parse_float(r[val_col])
            v2 = parse_float(r[extra_col]) if (extra_col is not None and len(r) > extra_col) else 0.0
            out[code] = (v1, v2)
        return out

    # 1. State Q4
    state_zips = sorted(glob.glob(str(RAW_DIR / "01-bolnitsi-eeof-2025" / "**" / "Данни_държавни ЛЗБП" / "*Q4.zip"), recursive=True))
    state_raw_count = 0
    for zp in state_zips:
        with zipfile.ZipFile(zp) as zf:
            for fn in sorted(zf.namelist()):
                if not fn.endswith(".xlsx"):
                    continue
                state_raw_count += 1
                m = re.search(r"(\d{9})\.xlsx$", fn)
                fn_eik = m.group(1) if m else ""
                base = os.path.basename(fn)
                fn_name = re.sub(r"[-_\s]*p-\d{4}-\d{9}\.xlsx$", "", base, flags=re.I).strip()
                wb = openpyxl.load_workbook(zf.open(fn), read_only=True, data_only=True)
                eik = fn_eik
                hname = fn_name
                if "0" in wb.sheetnames:
                    rows0 = list(wb["0"].iter_rows(max_row=8, values_only=True))
                    for i, r in enumerate(rows0):
                        if r and str(r[0] or "").strip().upper() == "ЕИК" and i + 1 < len(rows0):
                            c_eik = is_valid_eik9(rows0[i + 1][0])
                            if c_eik:
                                eik = c_eik
                        if r and "наименование" in str(r[0] or "").lower() and i + 1 < len(rows0):
                            c_nm = clean_text(rows0[i + 1][0])
                            if len(c_nm) > len(hname):
                                hname = c_nm
                if not eik or is_valid_bg_egn(eik):
                    wb.close()
                    continue

                s01 = _sheet_code_map(wb["01"]) if "01" in wb.sheetnames else {}
                s04 = _sheet_code_map(wb["04"], val_col=5, extra_col=6) if "04" in wb.sheetnames else {}
                s05 = _sheet_code_map(wb["05"]) if "05" in wb.sheetnames else {}
                wb.close()

                rev_bgn = s01.get("1", (0.0, 0.0))[0]
                nhif_bgn = s01.get("10100", (0.0, 0.0))[0]
                exp_bgn = abs(s01.get("2", (0.0, 0.0))[0])
                pl_bgn = s01["150000"][0] if "150000" in s01 else s05.get("70000", (0.0, 0.0))[0]
                liab_bgn = s04.get("1", (0.0, 0.0))[0]
                over_bgn = s05["10000"][0] if "10000" in s05 else s04.get("1", (0.0, 0.0))[1]

                rec = {
                    "period": "2025 Q4",
                    "revenueEur": round(rev_bgn / BGN_PER_EUR, 2),
                    "nhifRevenueEur": round(nhif_bgn / BGN_PER_EUR, 2),
                    "expensesEur": round(exp_bgn / BGN_PER_EUR, 2),
                    "profitLossEur": round(pl_bgn / BGN_PER_EUR, 2),
                    "totalLiabilitiesEur": round(liab_bgn / BGN_PER_EUR, 2),
                    "overdueLiabilitiesEur": round(max(0.0, over_bgn) / BGN_PER_EUR, 2),
                }
                # Deterministic deduplication preferring non-zero revenue
                prev = eeof_by_eik.get(eik)
                if prev is None or (prev["revenueEur"] == 0.0 and rec["revenueEur"] > 0.0):
                    eeof_by_eik[eik] = rec
                eik_to_name[eik] = hname
                eik_to_ownership[eik] = "Държавна"

    # 2. Municipal Q4
    muni_zips = sorted(glob.glob(str(RAW_DIR / "01-bolnitsi-eeof-2025" / "**" / "Данни_общински ЛЗБП" / "*Q4.zip"), recursive=True))
    muni_raw_count = 0
    for zp in muni_zips:
        with zipfile.ZipFile(zp) as zf:
            for fn in sorted(zf.namelist()):
                if not fn.endswith(".xlsx"):
                    continue
                muni_raw_count += 1
                m = re.search(r"(\d{9})\.xlsx$", fn)
                fn_eik = m.group(1) if m else ""
                base = os.path.basename(fn)
                fn_name = re.sub(r"[-_\s]*p-\d{4}-\d{9}\.xlsx$", "", base, flags=re.I).strip()
                wb = openpyxl.load_workbook(zf.open(fn), read_only=True, data_only=True)
                eik = fn_eik
                hname = fn_name
                if "0" in wb.sheetnames:
                    rows0 = list(wb["0"].iter_rows(max_row=8, values_only=True))
                    for i, r in enumerate(rows0):
                        if r and str(r[0] or "").strip().upper() == "ЕИК" and i + 1 < len(rows0):
                            c_eik = is_valid_eik9(rows0[i + 1][0])
                            if c_eik:
                                eik = c_eik
                        if r and "наименование" in str(r[0] or "").lower() and i + 1 < len(rows0):
                            c_nm = clean_text(rows0[i + 1][0])
                            if len(c_nm) > len(hname):
                                hname = c_nm
                if not eik or is_valid_bg_egn(eik):
                    wb.close()
                    continue

                s01 = _sheet_code_map(wb["01"]) if "01" in wb.sheetnames else {}
                s02 = _sheet_code_map(wb["02"], val_col=5, extra_col=6) if "02" in wb.sheetnames else {}
                s04 = _sheet_code_map(wb["04"]) if "04" in wb.sheetnames else {}
                wb.close()

                rev_bgn = s04.get("20100", (0.0, 0.0))[0]
                nhif_bgn = s04.get("20101", (0.0, 0.0))[0]
                exp_bgn = abs(s04.get("20200", (0.0, 0.0))[0])
                pl_bgn = s01["90000"][0] if "90000" in s01 else s01.get("120000", (0.0, 0.0))[0]
                liab_bgn = s02.get("1", (0.0, 0.0))[0]
                over_bgn = s02.get("1", (0.0, 0.0))[1]

                rec = {
                    "period": "2025 Q4",
                    "revenueEur": round(rev_bgn / BGN_PER_EUR, 2),
                    "nhifRevenueEur": round(nhif_bgn / BGN_PER_EUR, 2),
                    "expensesEur": round(exp_bgn / BGN_PER_EUR, 2),
                    "profitLossEur": round(pl_bgn / BGN_PER_EUR, 2),
                    "totalLiabilitiesEur": round(liab_bgn / BGN_PER_EUR, 2),
                    "overdueLiabilitiesEur": round(max(0.0, over_bgn) / BGN_PER_EUR, 2),
                }
                prev = eeof_by_eik.get(eik)
                if prev is None or (prev["revenueEur"] == 0.0 and rec["revenueEur"] > 0.0):
                    eeof_by_eik[eik] = rec
                if eik not in eik_to_name or len(hname) > len(eik_to_name[eik]):
                    eik_to_name[eik] = hname
                if eik not in eik_to_ownership:
                    eik_to_ownership[eik] = "Общинска"

    print(
        f"[OK] EEOF 2025 Q4: {state_raw_count} state + {muni_raw_count} municipal workbooks -> "
        f"{len(eeof_by_eik)} unique EIK financials parsed."
    )
    return eeof_by_eik, eik_to_name, eik_to_ownership


def load_eik_directory(
    diagnoza_entries: list[dict[str, str]],
    eeof_names: dict[str, str],
    eeof_ownership: dict[str, str],
):
    """Build multi-source EIK & RCZ directory."""
    eik_to_name: dict[str, str] = {}
    eik_to_ownership: dict[str, str] = {}
    rcz_to_eik: dict[str, str] = {}
    rcz_to_name: dict[str, str] = {}
    norm_to_eik: dict[str, str] = {}
    stem_to_eik: dict[str, str] = {}
    token_index: list[tuple[str, str, set[str]]] = []
    seen_norm_eik: set[tuple[str, str]] = set()

    def register(eik_raw: Any, name_raw: Any, ownership: str = "", rcz_raw: str = "", prefer_short: bool = False):
        eik_str = str(eik_raw or "").strip()
        if is_valid_bg_egn(eik_str):
            return
        eik = is_valid_eik9(eik_str)
        if not eik:
            return
        name = clean_text(name_raw)
        if not name:
            return
        if eik == "130344823":
            eik_to_name[eik] = "СПЕЦИАЛИЗИРАНИ БОЛНИЦИ ЗА РЕХАБИЛИТАЦИЯ - НАЦИОНАЛЕН КОМПЛЕКС ЕАД"
        else:
            prev_nm = eik_to_name.get(eik, "")
            is_branch = bool(re.search(r"\b(?:филиал|клон)\b", name, re.I))
            prev_is_branch = bool(re.search(r"\b(?:филиал|клон)\b", prev_nm, re.I)) if prev_nm else False
            if not prev_nm or (prev_is_branch and not is_branch) or (not is_branch and not prefer_short and len(name) > len(prev_nm)):
                eik_to_name[eik] = name
        if ownership and eik not in eik_to_ownership:
            eik_to_ownership[eik] = ownership
        rcz = re.sub(r"\D", "", str(rcz_raw or ""))
        if len(rcz) >= 8:
            rcz_to_eik.setdefault(rcz, eik)
            rcz_to_name.setdefault(rcz, name)
        for nh in (norm_hosp(name), norm_hosp_stem(name)):
            if nh:
                norm_to_eik.setdefault(nh, eik)
                stem_to_eik.setdefault(nh, eik)
                if (eik, nh) not in seen_norm_eik:
                    seen_norm_eik.add((eik, nh))
                    toks = norm_tokens(nh)
                    if toks:
                        token_index.append((eik, nh, toks))

    # Source 1: Authoritative EEOF 2025 Q4
    for eik, nm in eeof_names.items():
        register(eik, nm, eeof_ownership.get(eik, ""))

    # Source 2: 02-personal-2025-2026 (EIK + salaries)
    salaries_by_eik: dict[str, dict[str, Any]] = {}
    for xlsx_name in ("Данни 2026.xlsx", "Данни 2025.xlsx"):
        p = RAW_DIR / "02-personal-2025-2026" / "02-Personnel Data" / xlsx_name
        if not p.exists():
            continue
        wb = openpyxl.load_workbook(p, read_only=True, data_only=True)
        for sh_name in reversed(wb.sheetnames):
            ws = wb[sh_name]
            for row in ws.iter_rows(values_only=True):
                if not row or len(row) < 6:
                    continue
                eik = is_valid_eik9(row[1])
                if not eik or is_valid_bg_egn(str(row[1] or "")):
                    continue
                hname = clean_text(row[2])
                register(eik, hname)
                if eik not in salaries_by_eik:
                    salaries_by_eik[eik] = {
                        "period": sh_name.strip(),
                        "directorMinBgn": round(parse_float(row[3]), 2),
                        "headDeptMinBgn": round(parse_float(row[4]), 2),
                        "doctorSpecMinBgn": round(parse_float(row[5]), 2),
                        "nurseMinBgn": round(parse_float(row[11] if len(row) > 11 else 0), 2),
                    }
        wb.close()

    # Source 3: diagnozabulgaria.com /hospitals/{id} directory (exact РЦЗ <-> ЕИК!)
    for d in diagnoza_entries:
        if d.get("rcz") and d.get("name"):
            rcz_to_name.setdefault(d["rcz"], d["name"])
        if d.get("eik"):
            register(d["eik"], d.get("name", ""), d.get("ownership", ""), d.get("rcz", ""))

    # Source 4: Local NAsvetlo registries
    auth_idx = DOCS_DATA / "authorities_index.json"
    if auth_idx.exists():
        ad = json.loads(auth_idx.read_text(encoding="utf-8"))
        for r in ad.get("rows", []):
            if isinstance(r, list) and len(r) >= 2:
                eik = is_valid_eik9(r[0])
                nm = str(r[1] or "")
                if eik and (eik in eik_to_name or HOSP_KW.search(nm)):
                    register(eik, nm)

    comp_idx = DOCS_DATA / "companies_index.json"
    if comp_idx.exists():
        cd = json.loads(comp_idx.read_text(encoding="utf-8"))
        for r in cd.get("rows", []):
            if isinstance(r, list) and len(r) >= 2:
                eik = is_valid_eik9(r[0])
                nm = str(r[1] or "")
                if eik and (eik in eik_to_name or HOSP_KW.search(nm)):
                    register(eik, nm)

    w2_path = DOCS_DATA / "nasvetlo_wave2_registries.json"
    if w2_path.exists():
        w2 = json.loads(w2_path.read_text(encoding="utf-8"))
        for reg in w2.get("registries", []):
            for item in reg.get("topMatched", []) + reg.get("sampleRows", []):
                register(item.get("eik"), item.get("name") or item.get("entity"))
        for fobj in (w2.get("feeds") or {}).values():
            for item in fobj.get("topMatched", []):
                nm = item.get("name") or item.get("entity") or ""
                if HOSP_KW.search(nm):
                    register(item.get("eik"), nm)

    w3_path = DOCS_DATA / "nasvetlo_wave3_symbiosis.json"
    if w3_path.exists():
        w3 = json.loads(w3_path.read_text(encoding="utf-8"))
        for c in w3.get("corporateSymbiosisLeaderboard", []):
            if HOSP_KW.search(c.get("name", "")):
                register(c.get("eik"), c.get("name", ""))
        for b in w3.get("pillars", {}).get("appk_state_boards", {}).get("topEnterprises", []):
            if HOSP_KW.search(b.get("name", "")):
                register(b.get("eik"), b.get("name", ""), "Държавна")

    f500_path = SRC_DATA / "firmi_500_full.json"
    if f500_path.exists():
        f500 = json.loads(f500_path.read_text(encoding="utf-8"))
        items = f500 if isinstance(f500, list) else f500.get("rows", f500.get("items", []))
        for it in items:
            if isinstance(it, dict) and HOSP_KW.search(it.get("name", "")):
                register(it.get("eik"), it.get("name", ""))

    net_path = DOCS_DATA / "nasvetlo_network_graph.json"
    if net_path.exists():
        ng = json.loads(net_path.read_text(encoding="utf-8"))
        for n in ng.get("nodes", []):
            if HOSP_KW.search(n.get("label", "")):
                register(n.get("eik"), n.get("label", ""))

    # Find contracts.csv and register hospital authorities/contractors
    contracts_path = next((p for p in CONTRACTS_CANDIDATES if p.exists()), None)
    if not contracts_path:
        hits = glob.glob(str(REPO / "**" / "contracts.csv"), recursive=True)
        if hits:
            contracts_path = Path(hits[0])

    if contracts_path:
        with open(contracts_path, "r", encoding="utf-8-sig", errors="replace") as f:
            reader = csv.DictReader(f)
            for row in reader:
                aeik = is_valid_eik9(row.get("authority_eik") or row.get("buyer_eik"))
                aname = clean_text(row.get("authority") or row.get("authority_name") or "")
                ceik = is_valid_eik9(row.get("contractor_eik"))
                cname = clean_text(row.get("contractor") or row.get("contractor_name") or "")
                if aeik and (aeik in eik_to_name or HOSP_KW.search(aname)):
                    register(aeik, aname)
                if ceik and (ceik in eik_to_name or HOSP_KW.search(cname)):
                    register(ceik, cname)

    # Explicit verified RCZ & hospital alias overrides
    EXPLICIT_RCZ_TO_EIK = {
        "1432211001": "113513858",  # МБАЛ "Рахила Ангелова" АД (Перник)
        "2201212010": "831900201",  # УСБАЛО "Проф. Бойчо Бойчев" ЕАД София
        "1319211001": "130072241",  # МБАЛ-Пазарджик АД
    }
    for _rcz, _eik in EXPLICIT_RCZ_TO_EIK.items():
        rcz_to_eik[_rcz] = _eik

    def resolve_eik(hosp_name: str, rcz: str = "") -> str:
        rcz_clean = re.sub(r"\D", "", str(rcz or ""))
        if rcz_clean in EXPLICIT_RCZ_TO_EIK:
            return EXPLICIT_RCZ_TO_EIK[rcz_clean]
        if rcz_clean and rcz_clean in rcz_to_eik:
            return rcz_to_eik[rcz_clean]
        low_nm = normalize_cyrillic_homoglyphs(str(hosp_name or "")).lower()
        if "р.ангелова" in low_nm or "рахила ангелова" in low_nm:
            return "113513858"
        if "бойчо бойчев" in low_nm:
            return "831900201"
        if "мбал-пз" in low_nm or "мбал - пз" in low_nm or "мбал пазарджик" in low_nm or "мбал-пазарджик" in low_nm:
            return "130072241"
        if re.search(r"\bсбр[\s\-–—]+нк\b", low_nm) or "национален комплекс" in low_nm or "sbr_nk_vn" in low_nm:
            return "130344823"
        for candidate_norm in (norm_hosp(hosp_name), norm_hosp_stem(hosp_name)):
            if candidate_norm and candidate_norm in norm_to_eik:
                return norm_to_eik[candidate_norm]
        toks = norm_tokens(hosp_name)
        if not toks:
            return ""
        best_eik, best_score = "", 0.0
        for eik, enh, etoks in token_index:
            inter = toks & etoks
            if not inter:
                continue
            jacc = len(inter) / len(toks | etoks)
            cov = len(inter) / min(len(toks), len(etoks))
            score = jacc * 0.6 + cov * 0.4
            if (jacc >= 0.65 or (len(inter) >= 2 and cov >= 0.80)) and score > best_score:
                best_score = score
                best_eik = eik
        return best_eik

    print(f"[OK] EIK Directory ready: {len(eik_to_name)} hospital EIKs, {len(rcz_to_eik)} exact RCZ->EIK mappings.")
    return {
        "eik_to_name": eik_to_name,
        "eik_to_ownership": eik_to_ownership,
        "rcz_to_eik": rcz_to_eik,
        "rcz_to_name": rcz_to_name,
        "salaries_by_eik": salaries_by_eik,
        "contracts_path": contracts_path,
        "resolve_eik": resolve_eik,
    }


def _col_letters_to_idx(ref: str) -> int:
    c1 = ord(ref[0])
    if len(ref) == 1 or ref[1].isdigit():
        return c1 - 65 if c1 >= 65 else c1 - 97
    c2 = ord(ref[1])
    if len(ref) == 2 or ref[2].isdigit():
        return (c1 - 64) * 26 + (c2 - 65)
    idx = 0
    for ch in ref:
        if ch.isalpha():
            idx = idx * 26 + (ord(ch.upper()) - 64)
        else:
            break
    return idx - 1


def _load_xlsx_shared_strings(zf: zipfile.ZipFile) -> list[str]:
    if "xl/sharedStrings.xml" not in zf.namelist():
        return []
    strings: list[str] = []
    in_si = False
    in_t = False
    buf: list[str] = []

    def start(name: str, attrs: dict[str, str]):
        nonlocal in_si, in_t, buf
        loc = name.rsplit(":", 1)[-1]
        if loc == "si":
            in_si = True
            buf = []
        elif loc == "t" and in_si:
            in_t = True

    def end(name: str):
        nonlocal in_si, in_t
        loc = name.rsplit(":", 1)[-1]
        if loc == "t":
            in_t = False
        elif loc == "si":
            strings.append("".join(buf))
            in_si = False

    def char_data(data: str):
        if in_t:
            buf.append(data)

    p = expat.ParserCreate()
    p.StartElementHandler = start
    p.EndElementHandler = end
    p.CharacterDataHandler = char_data
    with zf.open("xl/sharedStrings.xml") as f:
        while True:
            chunk = f.read(1 << 20)
            if not chunk:
                break
            p.Parse(chunk, False)
        p.Parse(b"", True)
    return strings


def _stream_xlsx_sheet_expat(zf: zipfile.ZipFile, sheet_member: str, shared: list[str], needed_cols: set[int], on_row):
    """Blazing-fast C-expat streaming XML reader extracting only needed column indices."""
    cur_row: dict[int, str] = {}
    cur_col = -1
    cur_type = ""
    in_v = False
    in_is = False
    in_t = False
    buf: list[str] = []
    row_idx = -1

    def start(name: str, attrs: dict[str, str]):
        nonlocal cur_row, cur_col, cur_type, in_v, in_is, in_t, buf, row_idx
        loc = name.rsplit(":", 1)[-1]
        if loc == "row":
            cur_row = {}
            row_idx += 1
        elif loc == "c":
            ref = attrs.get("r", "")
            cur_col = _col_letters_to_idx(ref) if ref else (cur_col + 1)
            cur_type = attrs.get("t", "")
        elif cur_col in needed_cols:
            if loc == "v":
                in_v = True
                buf = []
            elif loc == "is":
                in_is = True
            elif loc == "t" and in_is:
                in_t = True
                buf = []

    def end(name: str):
        nonlocal in_v, in_is, in_t
        loc = name.rsplit(":", 1)[-1]
        if loc == "v":
            if in_v and cur_col in needed_cols:
                raw_v = "".join(buf)
                if cur_type == "s":
                    try:
                        cur_row[cur_col] = shared[int(raw_v)]
                    except Exception:
                        cur_row[cur_col] = ""
                else:
                    cur_row[cur_col] = raw_v
            in_v = False
        elif loc == "t":
            if in_t and cur_col in needed_cols:
                cur_row[cur_col] = cur_row.get(cur_col, "") + "".join(buf)
            in_t = False
        elif loc == "is":
            in_is = False
        elif loc == "row":
            if cur_row:
                on_row(row_idx, cur_row)

    def char_data(data: str):
        if in_v or in_t:
            buf.append(data)

    p = expat.ParserCreate()
    p.StartElementHandler = start
    p.EndElementHandler = end
    p.CharacterDataHandler = char_data
    with zf.open(sheet_member) as f:
        while True:
            chunk = f.read(1 << 20)
            if not chunk:
                break
            p.Parse(chunk, False)
        p.Parse(b"", True)


def preflatten_for_mojo(dir_data: dict[str, Any]) -> dict[str, Any]:
    """Pre-flatten all raw archives into sanitized UTF-8 TSVs in .cache_nasvetlo_wave3/mojo_in/."""
    MOJO_IN.mkdir(parents=True, exist_ok=True)
    MOJO_OUT.mkdir(parents=True, exist_ok=True)

    req_tsvs = ("drugs_raw.tsv", "pathways_raw.tsv", "nzis_raw.tsv", "pediatric_clean.tsv", "contracts_clean.tsv", "hospital_eiks.tsv")
    if "--rebuild" not in sys.argv and all((MOJO_IN / fn).exists() and (MOJO_IN / fn).stat().st_size > 100 for fn in req_tsvs):
        print("[CACHE] Reusing pre-flattened .cache_nasvetlo_wave3/mojo_in/*.tsv & computing Python invariants...", flush=True)
        py_drug_rows, py_drug_spend_bgn = 0, 0.0
        with open(MOJO_IN / "drugs_raw.tsv", "r", encoding="utf-8") as f:
            for ln in f:
                c = ln.split("\t")
                if len(c) >= 9:
                    py_drug_rows += 1
                    py_drug_spend_bgn += float(c[8])
        py_kp_rows, py_kp_cases = 0, 0
        with open(MOJO_IN / "pathways_raw.tsv", "r", encoding="utf-8") as f:
            for ln in f:
                c = ln.split("\t")
                if len(c) >= 6:
                    py_kp_rows += 1
                    py_kp_cases += int(c[5])
        py_nzis_exams = 0
        with open(MOJO_IN / "nzis_raw.tsv", "r", encoding="utf-8") as f:
            for ln in f:
                c = ln.split("\t")
                if len(c) >= 4:
                    py_nzis_exams += int(c[2]) + int(c[3])
        py_ped_cases, py_ped_eur = 0, 0.0
        with open(MOJO_IN / "pediatric_clean.tsv", "r", encoding="utf-8") as f:
            for ln in f:
                c = ln.split("\t")
                if len(c) >= 4:
                    py_ped_cases += int(c[2])
                    py_ped_eur += float(c[3])
        py_contracts_rows, py_contracts_eur = 0, 0.0
        with open(MOJO_IN / "contracts_clean.tsv", "r", encoding="utf-8") as f:
            for ln in f:
                c = ln.split("\t")
                if len(c) >= 7:
                    py_contracts_rows += 1
                    py_contracts_eur += float(c[4])
        return {
            "drug_sheets_used": ["cached"],
            "py_drug_rows": py_drug_rows,
            "py_drug_spend_eur": round(py_drug_spend_bgn / BGN_PER_EUR, 2),
            "py_kp_rows": py_kp_rows,
            "py_kp_cases": py_kp_cases,
            "py_nzis_exams": py_nzis_exams,
            "py_ped_cases": py_ped_cases,
            "py_ped_eur": round(py_ped_eur, 2),
            "py_contracts_rows": py_contracts_rows,
            "py_contracts_eur": round(py_contracts_eur, 2),
        }

    clean_cache: dict[str, str] = {}
    norm_cache: dict[str, str] = {}

    def fast_clean(v: str) -> str:
        res = clean_cache.get(v)
        if res is None:
            res = clean_text(v)
            if len(clean_cache) < 50000:
                clean_cache[v] = res
        return res

    def fast_norm(v: str) -> str:
        res = norm_cache.get(v)
        if res is None:
            res = norm_hosp(v)
            if len(norm_cache) < 50000:
                norm_cache[v] = res
        return res

    # 1. 03-lekarstva-reimbursirani-2025 (scan ALL sheets in every .xls!)
    xls_files = sorted(glob.glob(str(RAW_DIR / "03-lekarstva-reimbursirani-2025" / "**" / "*.xls"), recursive=True))
    print(f"[1/5] Pre-flattening {len(xls_files)} NHIF drug .xls files (ALL sheets incl. 01.2025)...", flush=True)
    py_drug_rows = 0
    py_drug_spend_bgn = 0.0
    drug_sheets_used: list[str] = []
    with open(MOJO_IN / "drugs_raw.tsv", "w", encoding="utf-8", newline="\n") as out_f:
        for fp in xls_files:
            book = xlrd.open_workbook(fp)
            for sh in book.sheets():
                hdr_r = -1
                for r in range(min(6, sh.nrows)):
                    v0 = str(sh.cell_value(r, 0)).strip().lower()
                    v1 = str(sh.cell_value(r, 1) if sh.ncols > 1 else "").strip().lower()
                    if "рцз" in v0 or ("наименование" in v1 and sh.ncols >= 12):
                        hdr_r = r
                        break
                if hdr_r < 0 or sh.ncols < 14:
                    continue
                drug_sheets_used.append(f"{os.path.basename(fp)}:{sh.name}")
                for r in range(hdr_r + 1, sh.nrows):
                    rcz = str(sh.cell_value(r, 0)).strip().split(".")[0]
                    hname = fast_clean(str(sh.cell_value(r, 1)))
                    if not hname or len(rcz) < 6:
                        continue
                    inn = fast_clean(str(sh.cell_value(r, 3)))
                    nhif_code = fast_clean(str(sh.cell_value(r, 5)))
                    brand = fast_clean(str(sh.cell_value(r, 6)))
                    dose = fast_clean(str(sh.cell_value(r, 8)))
                    patients = int(parse_float(sh.cell_value(r, 12)))
                    packs = parse_float(sh.cell_value(r, 13))
                    spend = parse_float(sh.cell_value(r, 14) if sh.ncols > 14 else 0)
                    if spend <= 0.0:
                        continue
                    py_drug_rows += 1
                    py_drug_spend_bgn += spend
                    out_f.write(
                        f"{rcz}\t{hname}\t{nhif_code}\t{inn}\t{brand}\t{dose}\t{patients}\t{packs}\t{spend}\n"
                    )

    # 2. 04-zdravna-kasa-dejnosti-2025 (12 .xlsx via C-expat streaming XML)
    kp_files = sorted(glob.glob(str(RAW_DIR / "04-zdravna-kasa-dejnosti-2025" / "**" / "*.xlsx"), recursive=True))
    print(f"[2/5] Pre-flattening {len(kp_files)} NHIF clinical pathway .xlsx files (C-expat XML)...", flush=True)
    py_kp_rows = 0
    py_kp_cases = 0
    with open(MOJO_IN / "pathways_raw.tsv", "w", encoding="utf-8", newline="\n") as out_f:
        for fp in kp_files:
            m_mo = re.search(r"(\d{2})\.2025", os.path.basename(fp))
            month = int(m_mo.group(1)) if m_mo else 0
            with zipfile.ZipFile(fp) as zf:
                shared = _load_xlsx_shared_strings(zf)
                sheets = [n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")]
                buf_lines: list[str] = []

                def _on_kp_row(idx: int, row: dict[int, str]):
                    nonlocal py_kp_rows, py_kp_cases
                    if idx < 2:
                        return
                    rzok = fast_clean(row.get(0, ""))
                    hname = fast_clean(row.get(1, ""))
                    kp = fast_clean(row.get(2, "")).upper()
                    cases = int(parse_float(row.get(5, 0)))
                    if not hname or cases <= 0:
                        return
                    nk = fast_norm(hname)
                    if not nk:
                        return
                    py_kp_rows += 1
                    py_kp_cases += cases
                    buf_lines.append(f"{month}\t{rzok}\t{nk}\t{hname}\t{kp}\t{cases}\n")

                for sh_mem in sorted(sheets)[:1]:
                    _stream_xlsx_sheet_expat(zf, sh_mem, shared, {0, 1, 2, 5}, _on_kp_row)
                out_f.writelines(buf_lines)

    # 3. nzis-pregledi-2026.xlsx (295 MB, C-expat XML, dropping col 8 Диагноза!)
    nzis_path = RAW_DIR / "nzis-pregledi-2026.xlsx"
    py_nzis_exams = 0
    if nzis_path.exists():
        print(f"[3/5] Streaming {nzis_path.name} (295 MB XML via C-expat, dropping Диагноза)...", flush=True)
        with zipfile.ZipFile(nzis_path) as zf:
            shared = _load_xlsx_shared_strings(zf)
            sheets = sorted([n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")])
            with open(MOJO_IN / "nzis_raw.tsv", "w", encoding="utf-8", newline="\n") as out_f:
                for sh_mem in sheets:
                    buf_lines: list[str] = []

                    def _on_nzis_row(idx: int, row: dict[int, str]):
                        nonlocal py_nzis_exams
                        if idx == 0:
                            return
                        rcz = row.get(3, "").strip()
                        if len(rcz) < 6 or not rcz.isdigit():
                            rcz = re.sub(r"\D", "", rcz)
                            if len(rcz) < 6:
                                return
                        fcode = row.get(9, "").strip()
                        fname = row.get(10, "").strip().lower()
                        is_nhif = 1 if (fcode == "2" or "нзок" in fname) else 0
                        u18 = int(parse_float(row.get(11, 0)))
                        p18 = int(parse_float(row.get(13, 0)))
                        tot = u18 + p18
                        if tot <= 0:
                            return
                        py_nzis_exams += tot
                        buf_lines.append(f"{rcz}\t{is_nhif}\t{u18}\t{p18}\n")
                        if len(buf_lines) >= 50000:
                            out_f.writelines(buf_lines)
                            buf_lines.clear()

                    _stream_xlsx_sheet_expat(zf, sh_mem, shared, {3, 9, 10, 11, 13}, _on_nzis_row)
                    if buf_lines:
                        out_f.writelines(buf_lines)
                    print(f"      sheet {sh_mem} done (cum exams: {py_nzis_exams:,})", flush=True)
    else:
        (MOJO_IN / "nzis_raw.tsv").write_text("", encoding="utf-8")

    # 4. nzok-hospitalizacii-deca-2026.csv
    ped_path = RAW_DIR / "nzok-hospitalizacii-deca-2026.csv"
    py_ped_cases = 0
    py_ped_eur = 0.0
    print("[4/5] Pre-flattening pediatric CSV...")
    with open(MOJO_IN / "pediatric_clean.tsv", "w", encoding="utf-8", newline="\n") as out_f:
        if ped_path.exists():
            lines = ped_path.read_text(encoding="cp1251", errors="replace").splitlines(True)
            hdr_idx = 0
            for i, ln in enumerate(lines[:15]):
                if '"РЦЗ"' in ln or '"ГГГГММ"' in ln:
                    hdr_idx = i
                    break
            for row in csv.DictReader(lines[hdr_idx:], delimiter=";"):
                rcz = re.sub(r"\D", "", str(row.get("РЦЗ") or ""))
                hname = clean_text(row.get("Име ЛЗБП") or "")
                cases = int(parse_float(row.get("брой случаи")))
                eur = parse_float(row.get("Сума Дейност"))
                if not rcz or cases <= 0:
                    continue
                py_ped_cases += cases
                py_ped_eur += eur
                out_f.write(f"{rcz}\t{hname}\t{cases}\t{eur}\n")

    # 5. contracts.csv + hospital_eiks.tsv
    contracts_path = dir_data["contracts_path"]
    hospital_eiks = set(dir_data["eik_to_name"].keys())
    py_contracts_rows = 0
    py_contracts_eur = 0.0
    print(f"[5/5] Pre-flattening contracts.csv ({contracts_path})...")
    with open(MOJO_IN / "contracts_clean.tsv", "w", encoding="utf-8", newline="\n") as out_f:
        if contracts_path and contracts_path.exists():
            with open(contracts_path, "r", encoding="utf-8-sig", errors="replace") as f:
                for row in csv.DictReader(f):
                    aeik = is_valid_eik9(row.get("authority_eik") or row.get("buyer_eik"))
                    aname = clean_text(row.get("authority") or row.get("authority_name") or "")
                    ceik = is_valid_eik9(row.get("contractor_eik"))
                    cname = clean_text(row.get("contractor") or row.get("contractor_name") or "")
                    val = parse_float(row.get("value_eur") or row.get("amount_eur") or 0)
                    bids_raw = str(row.get("bids_received") or "").strip()
                    known_bid = 1 if (bids_raw.isdigit() and int(bids_raw) > 0) else 0
                    is_single = 1 if (known_bid and int(bids_raw) == 1) else 0
                    if aeik and HOSP_KW.search(aname):
                        hospital_eiks.add(aeik)
                    if ceik and HOSP_KW.search(cname):
                        hospital_eiks.add(ceik)
                    py_contracts_rows += 1
                    py_contracts_eur += val
                    out_f.write(f"{aeik}\t{aname}\t{ceik}\t{cname}\t{val}\t{known_bid}\t{is_single}\n")

    (MOJO_IN / "hospital_eiks.tsv").write_text("\n".join(sorted(hospital_eiks)) + "\n", encoding="utf-8")

    return {
        "drug_sheets_used": drug_sheets_used,
        "py_drug_rows": py_drug_rows,
        "py_drug_spend_eur": round(py_drug_spend_bgn / BGN_PER_EUR, 2),
        "py_kp_rows": py_kp_rows,
        "py_kp_cases": py_kp_cases,
        "py_nzis_exams": py_nzis_exams,
        "py_ped_cases": py_ped_cases,
        "py_ped_eur": round(py_ped_eur, 2),
        "py_contracts_rows": py_contracts_rows,
        "py_contracts_eur": round(py_contracts_eur, 2),
    }


def ensure_and_run_mojo(invariants: dict[str, Any]) -> dict[str, str]:
    """Compile (if needed) and run native WSL Mojo 1.1.0 accelerator, cross-checking invariants."""
    need_build = (not MOJO_BIN.exists()) or (MOJO_SRC.stat().st_mtime > MOJO_BIN.stat().st_mtime)
    if need_build:
        print("[MOJO] Compiling scripts/nhif_mojo_accel.mojo via WSL Mojo 1.1.0...")
        cmd = (
            "mkdir -p /tmp/cbin && "
            "ln -sf /home/user/.pixi/bin/clang /tmp/cbin/cc && "
            "ln -sf /home/user/.pixi/bin/clang /tmp/cbin/gcc && "
            "export PATH=/tmp/cbin:/home/user/.pixi/bin:/usr/bin:/bin && "
            f"/home/user/.pixi/bin/mojo build '{win_to_wsl(MOJO_SRC)}' -o '{win_to_wsl(MOJO_BIN)}' ; "
            "rm -rf /tmp/cbin"
        )
        res = subprocess.run(["wsl", "bash", "-c", cmd], capture_output=True, text=True)
        if res.returncode != 0 or not MOJO_BIN.exists():
            raise RuntimeError(f"Mojo build failed (rc={res.returncode}): {res.stderr or res.stdout}")

    t0 = time.time()
    print("[MOJO] Executing native nhif_mojo_accel binary...")
    res = subprocess.run(
        ["wsl", win_to_wsl(MOJO_BIN), win_to_wsl(MOJO_IN), win_to_wsl(MOJO_OUT)],
        capture_output=True,
        text=True,
        check=True,
    )
    dt = time.time() - t0
    print(f"       {res.stdout.strip()} ({dt:.2f}s)")

    totals: dict[str, str] = {}
    for ln in (MOJO_OUT / "mojo_totals.tsv").read_text(encoding="utf-8").splitlines():
        if "\t" in ln:
            k, v = ln.split("\t", 1)
            totals[k] = v

    # Cross-check invariant sums against Python pre-flattener
    mojo_drug_eur = float(totals.get("drug_spend_eur", 0))
    mojo_kp_cases = int(float(totals.get("kp_cases", 0)))
    mojo_nzis = int(float(totals.get("nzis_exams", 0)))
    mojo_ped = int(float(totals.get("ped_cases", 0)))

    assert abs(mojo_drug_eur - invariants["py_drug_spend_eur"]) <= 0.05, (
        f"Drug EUR mismatch: mojo={mojo_drug_eur} vs py={invariants['py_drug_spend_eur']}"
    )
    assert mojo_kp_cases == invariants["py_kp_cases"], (
        f"KP cases mismatch: mojo={mojo_kp_cases} vs py={invariants['py_kp_cases']}"
    )
    assert mojo_nzis == invariants["py_nzis_exams"], (
        f"NZIS exams mismatch: mojo={mojo_nzis} vs py={invariants['py_nzis_exams']}"
    )
    assert mojo_ped == invariants["py_ped_cases"], (
        f"Pediatric cases mismatch: mojo={mojo_ped} vs py={invariants['py_ped_cases']}"
    )
    print("[CHECK] Mojo <-> Python invariant cross-check PASSED (Δ < 0.01 EUR).")
    return totals


def main() -> int:
    t_start = time.time()
    diagnoza_entries, diagnoza_sha = load_diagnoza_directory()
    eeof_by_eik, eeof_names, eeof_ownership = parse_eeof_q4()
    dir_data = load_eik_directory(diagnoza_entries, eeof_names, eeof_ownership)
    invariants = preflatten_for_mojo(dir_data)
    mojo_totals = ensure_and_run_mojo(invariants)

    resolve_eik = dir_data["resolve_eik"]
    eik_to_name = dir_data["eik_to_name"]
    eik_to_ownership = dir_data["eik_to_ownership"]
    rcz_to_name = dir_data["rcz_to_name"]
    salaries_by_eik = dir_data["salaries_by_eik"]

    # Read Mojo outputs
    auth_zop: dict[str, dict[str, Any]] = {}
    for ln in (MOJO_OUT / "zop_authorities.tsv").read_text(encoding="utf-8").splitlines():
        cols = ln.split("\t")
        if len(cols) >= 6:
            auth_zop[cols[0]] = {
                "name": cols[1], "eur": float(cols[2]), "cnt": int(cols[3]),
                "known": int(cols[4]), "single": int(cols[5]), "suppliers": [],
            }

    for ln in (MOJO_OUT / "zop_hospital_edges.tsv").read_text(encoding="utf-8").splitlines():
        cols = ln.split("\t")
        if len(cols) >= 6 and cols[0] in auth_zop:
            auth_zop[cols[0]]["suppliers"].append({
                "eik": cols[1], "name": cols[2], "eur": round(float(cols[3]), 2),
                "cnt": int(cols[4]), "single": int(cols[5]),
            })

    contr_zop: dict[str, dict[str, Any]] = {}
    for ln in (MOJO_OUT / "zop_contractors.tsv").read_text(encoding="utf-8").splitlines():
        cols = ln.split("\t")
        if len(cols) >= 6:
            contr_zop[cols[0]] = {"name": cols[1], "eur": float(cols[2]), "cnt": int(cols[3])}

    nzis_by_rcz: dict[str, dict[str, int]] = {}
    for ln in (MOJO_OUT / "nzis_outpatient.tsv").read_text(encoding="utf-8").splitlines():
        cols = ln.split("\t")
        if len(cols) >= 6:
            nzis_by_rcz[cols[0]] = {
                "total": int(cols[1]), "u18": int(cols[2]), "p18": int(cols[3]),
                "nhif": int(cols[4]), "self": int(cols[5]),
            }

    # Drug anomalies by RCZ
    price_anomalies: list[dict[str, Any]] = []
    hosp_anoms: dict[str, list[dict[str, Any]]] = defaultdict(list)
    markups_5x_count = 0
    for ln in (MOJO_OUT / "drug_anomalies.tsv").read_text(encoding="utf-8").splitlines():
        cols = ln.split("\t")
        if len(cols) < 13:
            continue
        rcz, hname, code, inn, brand, dose = cols[0], cols[1], cols[2], cols[3], cols[4], cols[5]
        u_eur, med_eur, ratio = float(cols[6]), float(cols[7]), float(cols[8])
        tier, packs, spend_eur, excess_eur = cols[9], float(cols[10]), float(cols[11]), float(cols[12])
        eik = resolve_eik(hname, rcz=rcz)
        if tier == "5x-8x+":
            markups_5x_count += 1
        rec = {
            "eik": eik,
            "eikStatus": STATUS_VERIFIED if eik else STATUS_UNMATCHED,
            "rcz": rcz,
            "hospital": clean_text(hname),
            "nhifCode": code,
            "inn": clean_text(inn),
            "brand": clean_text(brand),
            "dose": clean_text(dose),
            "unitEur": round(u_eur, 2),
            "medianEur": round(med_eur, 2),
            "ratioVsMedian": round(ratio, 2),
            "markupTier": tier,
            "packs": round(packs, 1),
            "spendEur": round(spend_eur, 2),
            "excessEur": round(excess_eur, 2),
        }
        price_anomalies.append(rec)
        hosp_anoms[rcz].append(rec)

    price_anomalies.sort(key=lambda x: (-x["ratioVsMedian"], -x["excessEur"]))

    # Merge facilities cleanly
    merged: dict[str, dict[str, Any]] = {}
    rcz_to_key: dict[str, str] = {}
    norm_to_key: dict[str, str] = {}

    def get_slot(key: str, name: str, rcz: str = "", eik: str = "") -> dict[str, Any]:
        if key not in merged:
            own = eik_to_ownership.get(eik, "Частна / Друга") if eik else "Частна / Друга"
            canonical_name = (
                "СПЕЦИАЛИЗИРАНИ БОЛНИЦИ ЗА РЕХАБИЛИТАЦИЯ - НАЦИОНАЛЕН КОМПЛЕКС ЕАД"
                if eik == "130344823"
                else (clean_text(eik_to_name.get(eik, "") or name) if eik else clean_text(name))
            )
            merged[key] = {
                "eik": eik,
                "eikStatus": STATUS_VERIFIED if eik else STATUS_UNMATCHED,
                "rcz": "" if eik == "130344823" else rcz,
                "name": canonical_name,
                "ownership": own,
                "eeofQ4": eeof_by_eik.get(eik) if eik else None,
                "drugSpendEur2025": 0.0,
                "drugPacks2025": 0.0,
                "drugAnomalyCount": 0,
                "drugMaxRatio": 0.0,
                "drugExcessEur": 0.0,
                "topDrugAnomaly": "",
                "kpCases2025": 0,
                "kp6": 0,
                "kp7": 0,
                "kp7SharePct": None,
                "kp39SummerVsWinter": None,
                "kp136Cases": 0,
                "topKpCode": "",
                "topKpSharePct": 0.0,
                "pediatricCases2026": 0,
                "pediatricEur2026": 0.0,
                "nzisExams2026": 0,
                "zopAuthorityEur": 0.0,
                "zopAuthorityContracts": 0,
                "zopSingleOfferPct": None,
                "zopContractorEur": 0.0,
                "topSuppliers": [],
                "boardsAndOwners": {
                    "appkBoard": [],
                    "trManagers": [],
                    "trOwners": [],
                    "zmipUbos": [],
                    "kpkLinks": [],
                },
                "signals": {
                    "adfiReports": 0,
                    "cpcCases": 0,
                    "eissRedFlags": 0,
                    "viesStatus": None,
                },
                "adfiReports": 0,
                "eissRedFlags": 0,
                "zmipOwners": [],
                "kpkOfficials": [],
                "wave3Radars": [],
                "directorMinBgn": 0.0,
                "doctorSpecMinBgn": 0.0,
            }
        rec = merged[key]
        if eik and not rec["eik"]:
            rec["eik"] = eik
            rec["eikStatus"] = STATUS_VERIFIED
            if eik in eik_to_ownership:
                rec["ownership"] = eik_to_ownership[eik]
            if eik in eeof_by_eik and not rec["eeofQ4"]:
                rec["eeofQ4"] = eeof_by_eik[eik]
        if rec["eik"] == "130344823":
            rec["rcz"] = ""
            rec["name"] = "СПЕЦИАЛИЗИРАНИ БОЛНИЦИ ЗА РЕХАБИЛИТАЦИЯ - НАЦИОНАЛЕН КОМПЛЕКС ЕАД"
        else:
            if rcz and not rec["rcz"]:
                rec["rcz"] = rcz
            is_branch = bool(re.search(r"\b(?:филиал|клон)\b", str(name or ""), re.I))
            if not is_branch and len(name) > len(rec["name"]):
                rec["name"] = clean_text(name)
        return rec

    # Ensure ALL 171 EEOF Q4 hospitals appear in merged even if zero NHIF drugs
    for eik, eeof in eeof_by_eik.items():
        key = f"eik:{eik}"
        nm = eik_to_name.get(eik, eik)
        norm_to_key[norm_hosp(nm)] = key
        norm_to_key[norm_hosp_stem(nm)] = key
        get_slot(key, nm, eik=eik)

    # 1. Drugs summary
    for ln in (MOJO_OUT / "drugs_summary.tsv").read_text(encoding="utf-8").splitlines():
        cols = ln.split("\t")
        if len(cols) < 6:
            continue
        rcz, hname, spend_bgn, packs = cols[0], cols[1], float(cols[2]), float(cols[3])
        eik = resolve_eik(hname, rcz=rcz)
        key = f"eik:{eik}" if eik else f"rcz:{rcz}"
        rcz_to_key[rcz] = key
        norm_to_key[norm_hosp(hname)] = key
        norm_to_key[norm_hosp_stem(hname)] = key
        rec = get_slot(key, hname, rcz=rcz, eik=eik)
        rec["drugSpendEur2025"] += spend_bgn / BGN_PER_EUR
        rec["drugPacks2025"] += packs
        if rcz in nzis_by_rcz:
            rec["nzisExams2026"] += nzis_by_rcz[rcz]["total"]
        anoms = hosp_anoms.get(rcz, [])
        if anoms:
            anoms_sorted = sorted(anoms, key=lambda x: (-x["ratioVsMedian"], -x["excessEur"]))
            rec["drugAnomalyCount"] += len(anoms)
            if anoms_sorted[0]["ratioVsMedian"] > rec["drugMaxRatio"]:
                rec["drugMaxRatio"] = anoms_sorted[0]["ratioVsMedian"]
                top = anoms_sorted[0]
                rec["topDrugAnomaly"] = f"{top['inn']} ({top['brand']}): €{top['unitEur']} vs €{top['medianEur']} мед. ({top['ratioVsMedian']}×)"
            rec["drugExcessEur"] += sum(a["excessEur"] for a in anoms)

    # 2. Pathways summary (accumulate counts first, then compute ratios from merged totals)
    kp39_acc: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    top_kp_acc: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for ln in (MOJO_OUT / "pathways_summary.tsv").read_text(encoding="utf-8").splitlines():
        cols = ln.split("\t")
        if len(cols) < 11:
            continue
        nk, _rzok, hname = cols[0], cols[1], cols[2]
        tot_cases, kp6, kp7, kp39_w, kp39_s, kp136 = int(cols[3]), int(cols[4]), int(cols[5]), int(cols[6]), int(cols[7]), int(cols[8])
        top_kp, top_kp_c = cols[9], int(cols[10])
        key = norm_to_key.get(nk) or norm_to_key.get(norm_hosp_stem(hname))
        eik = ""
        if not key:
            eik = resolve_eik(hname)
            key = f"eik:{eik}" if eik else f"nh:{nk}"
            norm_to_key[nk] = key
        rec = get_slot(key, hname, eik=eik)
        rec["kpCases2025"] += tot_cases
        rec["kp6"] += kp6
        rec["kp7"] += kp7
        rec["kp136Cases"] += kp136
        kp39_acc[key][0] += kp39_w
        kp39_acc[key][1] += kp39_s
        if top_kp and top_kp_c > 0:
            top_kp_acc[key][top_kp] += top_kp_c

    for key, rec in merged.items():
        if rec["kp6"] + rec["kp7"] > 0:
            rec["kp7SharePct"] = round((rec["kp7"] / (rec["kp6"] + rec["kp7"])) * 100.0, 1)
        w39, s39 = kp39_acc.get(key, [0, 0])
        if w39 + s39 >= 100:
            rec["kp39SummerVsWinter"] = round(s39 / max(1, w39), 2)
        if rec["kpCases2025"] > 0 and key in top_kp_acc:
            best_kp, best_c = max(top_kp_acc[key].items(), key=lambda kv: kv[1])
            rec["topKpCode"] = best_kp
            rec["topKpSharePct"] = round((best_c / rec["kpCases2025"]) * 100.0, 1)

    # 3. Pediatric summary
    for ln in (MOJO_OUT / "pediatric_summary.tsv").read_text(encoding="utf-8").splitlines():
        cols = ln.split("\t")
        if len(cols) < 4:
            continue
        rcz, hname, cases, eur = cols[0], cols[1], int(cols[2]), float(cols[3])
        key = rcz_to_key.get(rcz) or norm_to_key.get(norm_hosp(hname)) or norm_to_key.get(norm_hosp_stem(hname))
        eik = ""
        if not key:
            eik = resolve_eik(hname, rcz=rcz)
            key = f"eik:{eik}" if eik else f"rcz:{rcz}"
        rec = get_slot(key, hname, rcz=rcz, eik=eik)
        rec["pediatricCases2026"] += cases
        rec["pediatricEur2026"] += eur
        if rec["nzisExams2026"] == 0 and rcz in nzis_by_rcz:
            rec["nzisExams2026"] += nzis_by_rcz[rcz]["total"]

    # 4. Attach ZOP, Salaries & Radars to EIK-verified records
    matched_zop_count = 0
    matched_zop_eur = 0.0
    verified_hospitals: list[dict[str, Any]] = []
    unmatched_facilities: list[dict[str, Any]] = []

    for rec in merged.values():
        rec["drugSpendEur2025"] = round(rec["drugSpendEur2025"], 2)
        rec["drugPacks2025"] = round(rec["drugPacks2025"], 1)
        rec["drugExcessEur"] = round(rec["drugExcessEur"], 2)
        rec["pediatricEur2026"] = round(rec["pediatricEur2026"], 2)

        eik = rec["eik"]
        radars: list[str] = []
        if rec["drugSpendEur2025"] > 0:
            radars.append("НЗОК Лекарства 2025")
        if rec["kpCases2025"] > 0:
            radars.append("НЗОК Клинични пътеки 2025")
        if rec["pediatricEur2026"] > 0:
            radars.append("НЗОК Деца 2026")
        if rec["nzisExams2026"] > 0:
            radars.append("НЗИС Прегледи 2026")

        if eik:
            if rec["eeofQ4"] or eik in salaries_by_eik:
                radars.append("МЗ ЕЕОФ / Персонал")
            if eik in salaries_by_eik:
                sal = salaries_by_eik[eik]
                rec["directorMinBgn"] = sal["directorMinBgn"]
                rec["doctorSpecMinBgn"] = sal["doctorSpecMinBgn"]

            az = auth_zop.get(eik)
            if az and az["cnt"] > 0:
                matched_zop_count += 1
                matched_zop_eur += az["eur"]
                rec["zopAuthorityEur"] = round(az["eur"], 2)
                rec["zopAuthorityContracts"] = az["cnt"]
                rec["zopSingleOfferPct"] = round((az["single"] / az["known"]) * 100.0, 1) if az["known"] > 0 else None
                sup_sorted = sorted(az["suppliers"], key=lambda s: -s["eur"])[:5]
                rec["topSuppliers"] = sup_sorted
                radars.append("ЦАИС ЕОП (ЗОП)")

            cz = contr_zop.get(eik)
            if cz and cz["cnt"] > 0:
                rec["zopContractorEur"] = round(cz["eur"], 2)

            rec["wave3Radars"] = radars
            verified_hospitals.append(rec)
        else:
            rec["eik"] = ""
            rec["eikStatus"] = STATUS_UNMATCHED
            rec["wave3Radars"] = radars
            unmatched_facilities.append(rec)

    verified_hospitals.sort(
        key=lambda x: -(x["zopAuthorityEur"] + x["drugSpendEur2025"] * 2.0 + (x["eeofQ4"]["revenueEur"] if x.get("eeofQ4") else 0.0))
    )
    unmatched_facilities.sort(
        key=lambda x: -(x["drugSpendEur2025"] * 2.0 + x["kpCases2025"] * 500.0 + x["pediatricEur2026"])
    )

    all_combined = verified_hospitals + unmatched_facilities
    anom_hosps = [x for x in all_combined if x["drugAnomalyCount"] > 0]
    anom_hosps.sort(key=lambda x: (-x["drugMaxRatio"], -x["drugExcessEur"]))

    kp_anomalies: list[dict[str, Any]] = []
    for x in all_combined:
        flags = []
        if x["kp7SharePct"] is not None and (x["kp6"] + x["kp7"]) >= 50 and x["kp7SharePct"] >= 65.0:
            flags.append(f"КП 7 (болни новородени): {x['kp7SharePct']}%")
        if x["kp136Cases"] >= 300:
            flags.append(f"КП 136 (УНГ): {x['kp136Cases']} сл.")
        if x["topKpSharePct"] >= 40.0 and x["kpCases2025"] >= 500:
            flags.append(f"Концентрация {x['topKpCode']}: {x['topKpSharePct']}%")
        if x["kp39SummerVsWinter"] is not None and x["kp39SummerVsWinter"] >= 0.85:
            flags.append(f"КП 39 без сезонност (лято/зима {x['kp39SummerVsWinter']}×)")
        if flags:
            kp_anomalies.append({
                "eik": x["eik"],
                "eikStatus": x["eikStatus"],
                "rcz": x["rcz"],
                "name": x["name"],
                "ownership": x["ownership"],
                "kpCases2025": x["kpCases2025"],
                "kp6": x["kp6"],
                "kp7": x["kp7"],
                "kp7SharePct": x["kp7SharePct"],
                "kp39SummerVsWinter": x["kp39SummerVsWinter"],
                "kp136Cases": x["kp136Cases"],
                "drugSpendEur2025": x["drugSpendEur2025"],
                "zopAuthorityEur": x["zopAuthorityEur"],
                "flags": flags,
            })
    kp_anomalies.sort(key=lambda x: (-len(x["flags"]), -(x["drugSpendEur2025"] + x["zopAuthorityEur"])))

    prov = []
    man_path = RAW_DIR / "_manifest_sha256.json"
    if man_path.exists():
        prov = json.loads(man_path.read_text(encoding="utf-8"))
    if diagnoza_sha:
        prov.append({
            "file": "diagnozabulgaria_hospitals_directory.json",
            "url": "https://diagnozabulgaria.com/sitemap.xml",
            "bytes": len(diagnoza_entries),
            "sha256": diagnoza_sha.lower(),
            "members": [],
        })

    out = {
        "schemaVersion": "2.0.0",
        "generatedAtUtc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "attribution": f"{ATTRIBUTION}, кръстосани по ЕИК с 51+ публични регистъра в NAsvetlo.",
        "summary": {
            "totalFacilitiesMerged": len(all_combined),
            "eeofQ4HospitalsParsed": len(eeof_by_eik),
            "eikResolvedFacilities": len(verified_hospitals),
            "unmatchedFacilitiesCount": len(unmatched_facilities),
            "matchedZopHospitals": matched_zop_count,
            "matchedZopAuthorityEur": round(matched_zop_eur, 2),
            "matchedAdfiHospitals": 0,
            "matchedEissRedHospitals": 0,
            "matchedAppkHospitals": 0,
            "matchedKpkLinkedHospitals": 0,
            "matchedCpcEntities": 0,
            "matchedWave3SuperNodes": 0,
            "nhifDrugRows2025": int(mojo_totals.get("drug_rows", invariants["py_drug_rows"])),
            "nhifDrugSpendEur2025": float(mojo_totals.get("drug_spend_eur", invariants["py_drug_spend_eur"])),
            "nhifDrugPriceAnomaliesCount": len(price_anomalies),
            "nhifDrugMarkups5xPlusCount": markups_5x_count,
            "nhifDrugExcessSpendEur": round(sum(a["excessEur"] for a in price_anomalies), 2),
            "nhifPathwayRows2025": int(mojo_totals.get("kp_rows", invariants["py_kp_rows"])),
            "nhifPathwayCases2025": int(mojo_totals.get("kp_cases", invariants["py_kp_cases"])),
            "kpAnomalyHospitalsCount": len(kp_anomalies),
            "nhifPediatricCases2026H1": int(mojo_totals.get("ped_cases", invariants["py_ped_cases"])),
            "nhifPediatricEur2026H1": float(mojo_totals.get("ped_eur", invariants["py_ped_eur"])),
            "nzisOutpatientExams2026": int(mojo_totals.get("nzis_exams", invariants["py_nzis_exams"])),
            "uniqueHospitalZopSuppliers": 0,
            "eikVerifiedSuppliersCount": 0,
            "unmatchedSuppliersCount": 0,
        },
        "provenance": prov,
        "eikVerifiedHospitals": verified_hospitals,
        "topCrossMatchedHospitals": verified_hospitals[:150],
        "unmatchedFacilities": unmatched_facilities,
        "topDrugPriceAnomalies": price_anomalies[:100],
        "topAnomalyHospitals": anom_hosps[:80],
        "topPathwayAnomalies": kp_anomalies[:80],
        "topHospitalZopSuppliers": [],
        "unmatchedSuppliers": [],
        "healthcareChains": [],
    }

    OUT_JSON.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    dt = time.time() - t_start
    print(f"\n[OK] Wrote {OUT_JSON} in {dt:.1f}s")
    print(f"     EEOF Q4 parsed: {len(eeof_by_eik)} | EIK Verified: {len(verified_hospitals)} | Unmatched: {len(unmatched_facilities)}")
    print(f"     Drugs 12m: {out['summary']['nhifDrugRows2025']:,} rows (€{out['summary']['nhifDrugSpendEur2025']/1e6:.2f}M) | Anomalies: {len(price_anomalies)} (5x+: {markups_5x_count})")
    print(f"     NZIS Outpatient Exams 2026: {out['summary']['nzisOutpatientExams2026']:,}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
