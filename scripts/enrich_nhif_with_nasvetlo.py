#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
NAsvetlo Wave 3 — Pillar 9 End-to-End Healthcare & Pharma Chain Enrichment Engine
Cross-matches docs/data/nasvetlo_nhif_symbiosis.json against ALL NAsvetlo public registers:
  - ЦАИС ЕОП (contracts.csv) -> hospital ZOP authorities + pharma distributors + unmatched suppliers
  - ТРРЮЛНЦ / ЗМИП (cr_deeds/*.json + polite live fetch) -> managers, owners, UBOs for hospitals & top 40 pharma suppliers
  - АППК (appk_state_boards) -> state hospital boards & principals
  - КПК / КПКОНПИ (kpkonpi_cache/*.xml + SIGMA_2_0_ALL_OFFICIALS_571.csv) -> 3-part name & EIK links
  - АДФИ -> Прокуратура (nasvetlo_adfi_prosecutor.json)
  - КЗК (judicial_cache/cpc_zop_*.json + pillars.cpc_antitrust)
  - ЕИСС Съдебни RED флагове (nasvetlo_eiss_audit.json, partyEik + normalized name stem)
  - ЕС VIES ДДС статус (vies_cache + polite live fetch)

Builds healthcareChains (top 40 4-hop chain objects), enforces strict separation of
unmatched entities ("без потвърден ЕИК / само по наименование"), verifies zero PII /
Anti-SLAPP / banned medical substrings, and injects Pillar 9 cleanly into
docs/data/nasvetlo_wave3_symbiosis.json (provenance[8], 52+ catalog registers, leaderboard tags).
"""
from __future__ import annotations

import csv
import glob
import hashlib
import html
import json
import math
import os
import re
import ssl
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from nasvetlo_text_clean import (
    clean_bg_text_typos,
    clean_entity_or_principal,
    clean_person_raw_for_3name,
    fix_hyphenated_title_3name,
    normalize_cyrillic_homoglyphs,
)

REPO = Path(r"C:\Users\papic\Desktop\LEGAL_AND_CIVIL_DOSSIERS\sigma-2-0-radar-bg")
DOCS_DATA = REPO / "docs" / "data"
CACHE_DIR = REPO / ".cache_nasvetlo_wave3"
VIES_CACHE = CACHE_DIR / "vies"

RAW_API = Path(r"C:\Users\papic\Desktop\LEGAL_AND_CIVIL_DOSSIERS\SIGMA_2_0_CORRUPTION_AUDIT\raw_api")
CONTRACTS_CSV = RAW_API / "contracts.csv"
CR_DEEDS_DIR = RAW_API / "cr_deeds"
JUDICIAL_CACHE_DIR = RAW_API / "judicial_cache"
KPK_XML_DIR = Path(r"C:\Users\papic\Desktop\AETERNA-MILLENNIUM-SINGULARITY\data\kpkonpi_cache")

NHIF_JSON = DOCS_DATA / "nasvetlo_nhif_symbiosis.json"
W3_JSON = DOCS_DATA / "nasvetlo_wave3_symbiosis.json"
ADFI_JSON = DOCS_DATA / "nasvetlo_adfi_prosecutor.json"
EISS_JSON = DOCS_DATA / "nasvetlo_eiss_audit.json"
NET_JSON = DOCS_DATA / "nasvetlo_network_graph.json"
KPK_CSV = DOCS_DATA / "SIGMA_2_0_ALL_OFFICIALS_571.csv"

OFFLINE_MODE = "--offline" in sys.argv
ATTRIBUTION = "Отворени данни на НЗОК, МЗ (ЕЕОФ) и НЗИС чрез Диагноза България (diagnozabulgaria.com/about/open-data)"
STATUS_VERIFIED = "ПОТВЪРДЕН ЕИК"
STATUS_UNMATCHED = "без потвърден ЕИК / само по наименование"

BANNED_SLAPP = (
    "престъпна", "престъпници", "крадци", "мафия", "корумпирани", "измамници", "бандити", "мошеници"
)
BANNED_MEDICAL = ("онкологично заболяване", "тумор", "карцином", "противотуморни")
EGN_RE = re.compile(r"(?<![.\d])(?:[0-9]{2}(?:0[1-9]|1[0-2]|2[1-9]|3[0-2]|4[1-9]|5[0-2])(?:0[1-9]|[12]\d|3[01])\d{4})(?![.\d])")
EGN_CAND_RE = re.compile(r"(?<![.\d])(\d{10})(?![.\d])")
PHONE_RE = re.compile(r"(?<!\d)(?:08[789]\d{7}|\+3598[789]\d{7})(?!\d)")
CYR_3NAME_FIND_RE = re.compile(
    r"\b([А-ЯЁ][А-Яа-яЁё\-]{1,24}\s+[А-ЯЁ][А-Яа-яЁё\-]{1,24}\s+[А-ЯЁ][А-Яа-яЁё\-]{1,28})\b"
)
NOT_PERSON_WORDS = {
    "размер", "дяловото", "участие", "държава", "българия", "германия", "швейцария", "франция",
    "австрия", "сащ", "кипър", "еднолично", "дружество", "ограничена", "отговорност",
    "акционерно", "многопрофилна", "болница", "активно", "лечение", "университетска",
    "специализирана", "комплексен", "център", "заличено", "обстоятелство", "чуждестранно",
    "юридическо", "физическо", "упражняващо", "контрол", "пребиваване", "притежавани",
    "права", "република", "софия", "пловдив", "варна", "бургас", "плевен", "русе",
}


def _extract_3names(clean: str) -> list[str]:
    out: list[str] = []
    for m in CYR_3NAME_FIND_RE.findall(clean):
        parts = m.split()
        if len(parts) != 3:
            continue
        # Reject lowercase middle/last words unless all uppercase
        if not (m.isupper() or all(p[0].isupper() and p[1:].islower() for p in parts)):
            continue
        if any(p.lower() in NOT_PERSON_WORDS for p in parts):
            continue
        normed = fix_hyphenated_title_3name(m) if m.isupper() else clean_bg_text_typos(m)
        if normed not in out:
            out.append(normed)
    return out


def parse_cr_deed_fields(deed: dict[str, Any]) -> dict[str, Any]:
    eik = is_valid_eik9(deed.get("uic") or "")
    name = strip_pii(str(deed.get("companyName") or "").strip())
    managers: list[str] = []
    owners: list[str] = []
    ubos: list[str] = []
    distraints: list[str] = []
    pledges: list[str] = []
    capital_bgn: float | None = None

    def _walk(obj: Any) -> None:
        nonlocal capital_bgn
        if isinstance(obj, dict):
            code = str(obj.get("nameCode") or obj.get("fieldIdent") or obj.get("code") or obj.get("fieldCode") or "")
            raw_val = obj.get("htmlData") or obj.get("fieldText") or obj.get("text") or obj.get("value") or ""
            if isinstance(raw_val, str) and raw_val.strip():
                clean = strip_pii(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html.unescape(raw_val)))).strip()
                if "заличено обстоятелство" in clean.lower():
                    pass
                elif code in ("CR_F_7_L", "CR_F_10_L", "CR_F_12_L", "CR_F_13_L", "CR_F_13a_L"):
                    for nm in _extract_3names(clean):
                        if nm not in managers:
                            managers.append(nm)
                elif code in ("CR_F_19_L", "CR_F_23_L"):
                    found_p = _extract_3names(clean)
                    for nm in found_p:
                        if nm not in owners:
                            owners.append(nm)
                    if not found_p and len(clean) >= 4:
                        corp_nm = re.split(r",|\bИдентификация\b|\bРазмер на\b|\bДържава\b", clean)[0].strip()
                        if len(corp_nm) >= 3 and corp_nm not in owners:
                            owners.append(corp_nm[:90])
                elif code in ("CR_F_550_L", "CR_F_550a_L", "CR_F_700_L") or "действителен собственик" in clean.lower():
                    for nm in _extract_3names(clean):
                        if nm not in ubos:
                            ubos.append(nm)
                elif code == "CR_F_26_L" or "запор" in clean.lower():
                    if len(distraints) < 3:
                        distraints.append(clean[:120])
                elif code == "CR_F_28_L" or "особен залог" in clean.lower():
                    if len(pledges) < 3:
                        pledges.append(clean[:120])
                elif code in ("CR_F_31_L", "CR_F_32_L"):
                    m_cap = re.search(r"(\d[\d\s\.,]{0,14})\s*(?:лв|bgn|eur|евро)", clean, re.I)
                    if m_cap:
                        try:
                            capital_bgn = float(m_cap.group(1).replace(" ", "").replace(",", "."))
                        except Exception:
                            pass
            for v in obj.values():
                if isinstance(v, (dict, list)):
                    _walk(v)
        elif isinstance(obj, list):
            for it in obj:
                _walk(it)

    _walk(deed)
    return {
        "eik": eik,
        "name": name,
        "managers": managers[:10],
        "owners": owners[:10],
        "ubos": ubos[:10],
        "distraints": distraints,
        "pledges": pledges,
        "capitalBgn": capital_bgn,
    }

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
    raw = str(s or "").strip()
    if is_valid_bg_egn(raw):
        return ""
    digits = re.sub(r"\D", "", raw)
    return digits if len(digits) == 9 else ""


def strip_pii(text: Any) -> str:
    if not text:
        return ""
    s = PHONE_RE.sub("[REDACTED]", str(text))
    s = EGN_CAND_RE.sub(lambda m: "[EGN]" if is_valid_bg_egn(m.group(1)) else m.group(1), s)
    for term in BANNED_MEDICAL:
        if term in s.lower():
            s = re.sub(re.escape(term), "онколекарствени", s, flags=re.I)
    return s.strip()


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
    s = s.replace("аджибадем сити клиник", "аджибадем")
    s = re.sub(r"\bусбобал\b", "усбало", s)
    s = s.replace("св.", "свети ").replace("д-р", "д р")
    s = LEGAL_FORMS_RE.sub(" ", s)
    s = NON_ALNUM_RE.sub(" ", s)
    return re.sub(r"\s+", " ", s).strip()


def norm_hosp_stem(name: str) -> str:
    s = CITY_SUFFIX_RE.sub(" ", str(name or ""))
    s = re.sub(r"\bклон\b.*$", "", s, flags=re.I)
    return norm_hosp(s)


def norm_3name(name: str) -> str:
    s = clean_person_raw_for_3name(name)
    s = re.sub(r"\s+", " ", s).replace("–", "-").replace("—", "-")
    s = re.sub(r"[^А-Яа-яЁё\-\s]", "", s)
    parts = [p for p in s.split() if len(p) >= 2]
    if len(parts) < 3:
        return ""
    return " ".join(parts[:3]).lower()


def title_3name(norm_key: str) -> str:
    return fix_hyphenated_title_3name(norm_key)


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


def fetch_cached_json(url: str, cache_path: Path, timeout: int = 15, min_bytes: int = 40) -> dict[str, Any] | None:
    if cache_path.exists() and cache_path.stat().st_size >= min_bytes:
        try:
            return json.loads(cache_path.read_text(encoding="utf-8", errors="ignore"))
        except Exception:
            pass
    if OFFLINE_MODE:
        return None
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) NAsvetlo-Wave3/3.1",
        "Accept": "application/json",
    }
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as resp:
                raw = resp.read()
                if raw and len(raw) >= min_bytes:
                    obj = json.loads(raw.decode("utf-8", errors="ignore"))
                    cache_path.parent.mkdir(parents=True, exist_ok=True)
                    cache_path.write_bytes(raw)
                    return obj
                return None
        except urllib.error.HTTPError as e:
            if e.code in (429, 502, 503, 504) and attempt < 2:
                time.sleep(0.8 * (attempt + 1))
                continue
            return None
        except Exception:
            if attempt < 2:
                time.sleep(0.5 * (attempt + 1))
                continue
            return None
    return None



def load_kpk_3name_index() -> dict[str, list[dict[str, str]]]:
    """Load/cache compact 3-part name index from KPK 2022-2026 XMLs."""
    cache_file = CACHE_DIR / "kpk_3name_index.json"
    if cache_file.exists() and cache_file.stat().st_size > 100_000:
        try:
            return json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception:
            pass

    kpk_map: dict[str, list[dict[str, str]]] = defaultdict(list)
    if not KPK_XML_DIR.exists():
        return kpk_map

    xml_files = sorted(KPK_XML_DIR.glob("*.xml"))
    print(f"[KPK] Indexing {len(xml_files)} KPK 2022-2026 XML files...")
    for xf in xml_files:
        m_yr = re.search(r"(202[2-6])", xf.name)
        yr = m_yr.group(1) if m_yr else "2025"
        try:
            tree = ET.parse(xf)
            root = tree.getroot()
        except Exception:
            continue
        for cat in root.iter("Category"):
            for inst in cat.findall("Institution"):
                inst_name = clean_entity_or_principal(strip_pii(inst.attrib.get("Name", "").strip()))
                for person in inst.findall("Person"):
                    pname = (person.findtext("Name") or "").strip()
                    k3 = norm_3name(pname)
                    if not k3:
                        continue
                    pos_el = person.find("Position")
                    pos_name = clean_entity_or_principal(strip_pii((pos_el.findtext("Name") or "").strip())) if pos_el is not None else ""
                    if len(kpk_map[k3]) < 2:
                        kpk_map[k3].append({
                            "name": title_3name(k3),
                            "year": yr,
                            "institution": inst_name,
                            "position": pos_name,
                        })
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(json.dumps(kpk_map, ensure_ascii=False), encoding="utf-8")
    print(f"      Indexed {len(kpk_map):,} unique 3-part KPK official names.")
    return kpk_map


def verify_compliance(blob_str: str, label: str) -> None:
    low = blob_str.lower()
    for t in BANNED_SLAPP:
        assert t not in low, f"Anti-SLAPP term '{t}' found in {label}!"
    for t in BANNED_MEDICAL:
        assert t not in low, f"Banned medical term '{t}' found in {label}!"
    cleaned = re.sub(r"[0-9a-fA-F]{16,}", "", blob_str)
    cleaned = re.sub(r'"rcz"\s*:\s*"\d{8,10}"', '"rcz":"RCZ"', cleaned)
    for m in EGN_RE.findall(cleaned):
        assert not is_valid_bg_egn(m), f"Valid Bulgarian EGN leaked in {label}: {m}"
    phones = PHONE_RE.findall(cleaned)
    assert not phones, f"Phone number leaked in {label}: {phones[:3]}"


def main() -> int:
    t0 = time.time()
    nhif = json.loads(NHIF_JSON.read_text(encoding="utf-8"))
    w3 = json.loads(W3_JSON.read_text(encoding="utf-8"))

    verified_list = nhif.get("eikVerifiedHospitals") or nhif.get("topCrossMatchedHospitals") or []
    unmatched_list = nhif.get("unmatchedFacilities") or []
    known_eiks = {is_valid_eik9(h.get("eik")) for h in verified_list if is_valid_eik9(h.get("eik"))}

    # 1. Stream contracts.csv for ALL hospital authorities, suppliers & unmatched suppliers
    auth_zop = defaultdict(lambda: {"name": "", "eur": 0.0, "cnt": 0, "single": 0, "known": 0, "suppliers": defaultdict(lambda: {"name": "", "eur": 0.0, "cnt": 0, "single": 0})})
    contr_zop = defaultdict(lambda: {"name": "", "eur": 0.0, "cnt": 0})
    unmatched_sup_agg = defaultdict(lambda: {"name": "", "eur": 0.0, "cnt": 0, "single": 0, "hospitals": set()})

    print(f"[1/6] Streaming {CONTRACTS_CSV} for {len(known_eiks)} verified hospital EIKs...")
    with open(CONTRACTS_CSV, "r", encoding="utf-8-sig", errors="replace") as f:
        for row in csv.DictReader(f):
            aeik = is_valid_eik9(row.get("authority_eik") or row.get("buyer_eik"))
            aname = clean_entity_or_principal(strip_pii(row.get("authority") or row.get("authority_name") or ""))
            ceik = is_valid_eik9(row.get("contractor_eik"))
            cname = clean_entity_or_principal(strip_pii(row.get("contractor") or row.get("contractor_name") or ""))
            val = parse_float(row.get("value_eur") or row.get("amount_eur") or 0)
            bids_raw = str(row.get("bids_received") or "").strip()
            known_bid = bids_raw.isdigit() and int(bids_raw) > 0
            is_single = known_bid and int(bids_raw) == 1

            if aeik and (aeik in known_eiks or HOSP_KW.search(aname)):
                rec = auth_zop[aeik]
                if len(aname) > len(rec["name"]):
                    rec["name"] = aname
                rec["eur"] += val
                rec["cnt"] += 1
                if known_bid:
                    rec["known"] += 1
                    if is_single:
                        rec["single"] += 1
                if ceik:
                    s = rec["suppliers"][ceik]
                    if len(cname) > len(s["name"]):
                        s["name"] = cname
                    s["eur"] += val
                    s["cnt"] += 1
                    if is_single:
                        s["single"] += 1
                elif cname:
                    us = unmatched_sup_agg[norm_hosp(cname) or cname]
                    if len(cname) > len(us["name"]):
                        us["name"] = cname
                    us["eur"] += val
                    us["cnt"] += 1
                    if is_single:
                        us["single"] += 1
                    us["hospitals"].add(aeik)

            if ceik and (ceik in known_eiks or HOSP_KW.search(cname)):
                crec = contr_zop[ceik]
                if len(cname) > len(crec["name"]):
                    crec["name"] = cname
                crec["eur"] += val
                crec["cnt"] += 1

    # Aggregate suppliers across all matched hospitals
    all_suppliers_agg = defaultdict(lambda: {"name": "", "eur": 0.0, "cnt": 0, "single": 0, "hospitals": {}})
    for aeik, az in auth_zop.items():
        if aeik not in known_eiks:
            continue
        hname = az["name"]
        for seik, sd in az["suppliers"].items():
            ag = all_suppliers_agg[seik]
            if len(sd["name"]) > len(ag["name"]):
                ag["name"] = sd["name"]
            ag["eur"] += sd["eur"]
            ag["cnt"] += sd["cnt"]
            ag["single"] += sd["single"]
            prev_h = ag["hospitals"].get(aeik)
            if not prev_h:
                ag["hospitals"][aeik] = {"eik": aeik, "name": hname, "eur": sd["eur"], "cnt": sd["cnt"], "single": sd["single"]}
            else:
                prev_h["eur"] += sd["eur"]
                prev_h["cnt"] += sd["cnt"]
                prev_h["single"] += sd["single"]

    top_supplier_eiks = [
        seik for seik, _ in sorted(all_suppliers_agg.items(), key=lambda kv: -kv[1]["eur"])[:40]
    ]
    print(f"      Matched {len(auth_zop)} ZOP hospital authorities, {len(all_suppliers_agg)} unique suppliers.")

    # 2. Load ADFI -> Prosecutor, EISS RED flags, APPK, CPC, KPK (571 + XML), Network Graph
    print("[2/6] Loading ADFI, EISS, APPK, CPC, KPK (571 + XML 2022-2026) & ZMIP...")
    adfi_by_eik: dict[str, list[str]] = defaultdict(list)
    adfi_by_norm: dict[str, int] = defaultdict(int)
    if ADFI_JSON.exists():
        ad = json.loads(ADFI_JSON.read_text(encoding="utf-8"))
        for item in ad.get("reports", []) or ad.get("items", []):
            code = str(item.get("code") or item.get("reportNumber") or "АДФИ")
            for k in ("eik", "authorityEik", "contractorEik"):
                e = is_valid_eik9(item.get(k))
                if e and code not in adfi_by_eik[e]:
                    adfi_by_eik[e].append(code)
            ent = norm_hosp(item.get("entity") or "")
            if ent:
                adfi_by_norm[ent] += 1

    eiss_by_eik: dict[str, int] = defaultdict(int)
    eiss_by_norm: dict[str, int] = defaultdict(int)
    if EISS_JSON.exists():
        ei = json.loads(EISS_JSON.read_text(encoding="utf-8"))
        for rf in ei.get("redFlags", []):
            peik = is_valid_eik9(rf.get("partyEik"))
            if peik:
                eiss_by_eik[peik] += 1
            p_raw = str(rf.get("party") or "")
            for p_norm in (norm_hosp(p_raw), norm_hosp_stem(p_raw)):
                if p_norm:
                    eiss_by_norm[p_norm] += 1

    appk_by_eik: dict[str, dict[str, Any]] = {}
    for b in w3.get("pillars", {}).get("appk_state_boards", {}).get("topEnterprises", []):
        beik = is_valid_eik9(b.get("eik"))
        if beik:
            appk_by_eik[beik] = {
                "principal": strip_pii(b.get("principal") or ""),
                "boardMembers": [strip_pii(m) for m in (b.get("boardMembers") or [])][:10],
            }

    cpc_by_eik: dict[str, int] = defaultdict(int)
    cpc_by_norm: dict[str, int] = defaultdict(int)
    for c in w3.get("pillars", {}).get("cpc_antitrust", {}).get("topMatchedCompanies", []):
        ceik = is_valid_eik9(c.get("eik"))
        if ceik:
            cpc_by_eik[ceik] += int(c.get("cpcCases") or 1)
    for jf in ("cpc_zop_decisions_2026.json", "cpc_zop_prelim_2026.json", "cpc_zop_dossiers_2026.json"):
        jp = JUDICIAL_CACHE_DIR / jf
        if not jp.exists():
            continue
        arr = json.loads(jp.read_text(encoding="utf-8", errors="ignore"))
        if isinstance(arr, dict):
            arr = arr.get("items") or arr.get("rows") or arr.get("decisions") or []
        for it in arr:
            if not isinstance(it, dict):
                continue
            blob = " ".join(str(v) for v in it.values() if isinstance(v, str))
            for m in re.finditer(r"(?<!\d)(\d{9})(?!\d)", blob):
                e = is_valid_eik9(m.group(1))
                if e:
                    cpc_by_eik[e] += 1
            for m in re.finditer(r'([А-ЯA-Z0-9„“"\-\.\s]{3,65}?)\s+\b(ЕООД|ООД|ЕАД|АД)\b', blob, re.I):
                nn = norm_hosp(m.group(1))
                if nn:
                    cpc_by_norm[nn] += 1

    kpk571_by_eik: dict[str, list[str]] = defaultdict(list)
    kpk571_by_3name: dict[str, list[dict[str, str]]] = defaultdict(list)
    if KPK_CSV.exists():
        with open(KPK_CSV, "r", encoding="utf-8-sig", errors="replace") as f:
            for row in csv.DictReader(f):
                oname = strip_pii(row.get("Длъжностно лице") or row.get("official_name") or row.get("name") or "")
                inst = strip_pii(row.get("Основна институция") or "")
                firms_str = str(row.get("Свързани фирми (ЕИК)") or row.get("eik") or "")
                for ceik in re.findall(r"(?<!\d)(\d{9})(?!\d)", firms_str):
                    if oname and oname not in kpk571_by_eik[ceik]:
                        kpk571_by_eik[ceik].append(f"{oname} ({inst})")
                k3 = norm_3name(oname)
                if k3:
                    kpk571_by_3name[k3].append({"name": oname, "institution": inst, "source": "КПК 571"})
                rel_persons = str(row.get("Свързани лица (ТР)") or "")
                for rp in re.split(r"[;,]", rel_persons):
                    rk3 = norm_3name(rp)
                    if rk3:
                        kpk571_by_3name[rk3].append({"name": oname, "institution": inst, "source": "КПК 571 (свързано лице)"})

    kpk_xml_by_3name = load_kpk_3name_index()

    zmips_by_eik: dict[str, list[str]] = defaultdict(list)
    if NET_JSON.exists():
        ng = json.loads(NET_JSON.read_text(encoding="utf-8"))
        nodes = {n.get("id"): n for n in ng.get("nodes", [])}
        for e in ng.get("edges", []):
            src = nodes.get(e.get("source"), {})
            dst = nodes.get(e.get("target"), {})
            if src.get("type") in ("beneficial_owner", "person", "official") and dst.get("eik"):
                lbl = clean_bg_text_typos(strip_pii(src.get("label", "")))
                if lbl:
                    zmips_by_eik[str(dst["eik"])].append(lbl)
            elif dst.get("type") in ("beneficial_owner", "person", "official") and src.get("eik"):
                lbl = clean_bg_text_typos(strip_pii(dst.get("label", "")))
                if lbl:
                    zmips_by_eik[str(src["eik"])].append(lbl)

    w3_by_eik = {is_valid_eik9(c.get("eik")): c for c in w3.get("corporateSymbiosisLeaderboard", []) if is_valid_eik9(c.get("eik"))}

    # 3. CR Deeds (existing 149 + polite fetch for top hospitals & top 40 pharma suppliers)
    CR_DEEDS_DIR.mkdir(parents=True, exist_ok=True)
    # Prioritize private hospitals + top hospitals + top 40 pharma suppliers
    private_hosps = [h["eik"] for h in verified_list if h.get("eik") and "частна" in str(h.get("ownership", "")).lower()]
    top_hosps = [h["eik"] for h in verified_list[:80] if h.get("eik")]
    target_cr_eiks = list(dict.fromkeys(top_supplier_eiks + private_hosps[:50] + top_hosps))

    fetched_cr = 0
    for eik in target_cr_eiks:
        cpath = CR_DEEDS_DIR / f"{eik}.json"
        if cpath.exists() and cpath.stat().st_size > 100:
            continue
        if OFFLINE_MODE or fetched_cr >= 150:
            continue
        res = fetch_cached_json(f"https://portal.registryagency.bg/CR/api/Deeds/{eik}", cpath, timeout=15, min_bytes=100)
        fetched_cr += 1
        if res is not None:
            time.sleep(0.25)

    tr_by_eik: dict[str, dict[str, Any]] = {}
    for jf in sorted(CR_DEEDS_DIR.glob("*.json")):
        if jf.stat().st_size < 100:
            continue
        try:
            deed = json.loads(jf.read_text(encoding="utf-8", errors="ignore"))
            parsed = parse_cr_deed_fields(deed)
            e = parsed["eik"] or is_valid_eik9(jf.stem)
            if e:
                tr_by_eik[e] = parsed
        except Exception:
            continue
    print(f"[3/6] CR Deeds parsed: {len(tr_by_eik)} deeds (+{fetched_cr} fetched).")

    # 4. EU VIES BG VAT check for top 40 pharma suppliers & top private hospitals
    VIES_CACHE.mkdir(parents=True, exist_ok=True)
    vies_by_eik: dict[str, bool | None] = {}
    vies_targets = list(dict.fromkeys(top_supplier_eiks + private_hosps[:30] + top_hosps[:30]))
    for eik in vies_targets:
        vobj = fetch_cached_json(
            f"https://ec.europa.eu/taxation_customs/vies/rest-api/ms/BG/vat/{eik}",
            VIES_CACHE / f"{eik}.json",
            timeout=10,
            min_bytes=20,
        )
        if isinstance(vobj, dict) and "isValid" in vobj:
            vies_by_eik[eik] = bool(vobj["isValid"])
        else:
            vies_by_eik[eik] = None
        if not OFFLINE_MODE and not (VIES_CACHE / f"{eik}.json").exists():
            time.sleep(0.12)
    print(f"[4/6] EU VIES checked: {sum(1 for v in vies_by_eik.values() if v is not None)} entities.")

    def _find_kpk_links(eik: str, person_names: list[str]) -> list[str]:
        links: list[str] = []
        for x in kpk571_by_eik.get(eik, []):
            cx = clean_entity_or_principal(x)
            if cx and cx not in links:
                links.append(cx)
        for p in person_names:
            k3 = norm_3name(p)
            if not k3:
                continue
            for item in kpk571_by_3name.get(k3, []):
                lbl = clean_entity_or_principal(f"{p} — {item['institution']} ({item['source']})")
                if lbl not in links:
                    links.append(lbl)
            for item in kpk_xml_by_3name.get(k3, [])[:1]:
                lbl = clean_entity_or_principal(f"{p} — {item['position']} @ {item['institution']} ({item['year']})")
                if lbl not in links:
                    links.append(lbl)
        return links[:6]

    # 5. Enrich all hospitals & pharma suppliers
    print("[5/6] Enriching hospitals & top 40 pharma distributors + building 4-hop chains...")
    matched_zop_eiks = set()
    total_zop_eur = 0.0
    matched_adfi_eiks = set()
    matched_eiss_count = 0
    matched_appk_count = 0
    matched_kpk_count = 0
    matched_cpc_eiks = set()
    matched_w3_eiks = set()

    def enrich_hospital(h: dict[str, Any], count_stats: bool = False) -> None:
        eik = is_valid_eik9(h.get("eik"))
        radars = [r for r in (h.get("wave3Radars") or []) if r]
        if eik:
            h["eik"] = eik
            h["eikStatus"] = STATUS_VERIFIED
            az = auth_zop.get(eik)
            if az and az["cnt"] > 0:
                h["zopAuthorityEur"] = round(az["eur"], 2)
                h["zopAuthorityContracts"] = az["cnt"]
                h["zopSingleOfferPct"] = round((az["single"] / az["known"]) * 100.0, 1) if az["known"] > 0 else None
                sup_sorted = sorted(az["suppliers"].items(), key=lambda kv: -kv[1]["eur"])[:5]
                h["topSuppliers"] = [
                    {
                        "eik": se,
                        "eikStatus": STATUS_VERIFIED,
                        "name": sd["name"],
                        "eur": round(sd["eur"], 2),
                        "cnt": sd["cnt"],
                        "single": sd["single"],
                    }
                    for se, sd in sup_sorted
                ]
                if "ЦАИС ЕОП (ЗОП)" not in radars:
                    radars.append("ЦАИС ЕОП (ЗОП)")
                if count_stats and eik not in matched_zop_eiks:
                    matched_zop_eiks.add(eik)
                    nonlocal total_zop_eur
                    total_zop_eur += az["eur"]

            cz = contr_zop.get(eik)
            if cz and cz["cnt"] > 0:
                h["zopContractorEur"] = round(cz["eur"], 2)

            # Boards & Owners (APPK + TR + ZMIP + KPK)
            appk_info = appk_by_eik.get(eik, {})
            tr_info = tr_by_eik.get(eik, {})
            zmip_list = sorted(set(zmips_by_eik.get(eik, []) + (tr_info.get("ubos") or [])))[:6]
            all_persons = list(dict.fromkeys(
                (appk_info.get("boardMembers") or [])
                + (tr_info.get("managers") or [])
                + (tr_info.get("owners") or [])
                + zmip_list
            ))
            kpk_links = _find_kpk_links(eik, all_persons)

            h["name"] = clean_entity_or_principal(h.get("name") or "")
            h["boardsAndOwners"] = {
                "principal": clean_entity_or_principal(appk_info.get("principal", ""), is_principal=True),
                "appkBoard": appk_info.get("boardMembers", []),
                "trManagers": [clean_entity_or_principal(x) for x in tr_info.get("managers", []) if x],
                "trOwners": [clean_entity_or_principal(x) for x in tr_info.get("owners", []) if x],
                "zmipUbos": zmip_list,
                "kpkLinks": kpk_links,
            }
            h["zmipOwners"] = zmip_list
            h["kpkOfficials"] = kpk_links

            if appk_info.get("boardMembers"):
                if "АППК Държавно предпр." not in radars:
                    radars.append("АППК Държавно предпр.")
                if count_stats:
                    nonlocal matched_appk_count
                    matched_appk_count += 1
            if zmip_list and "ТР / ЗМИП Собственик" not in radars:
                radars.append("ТР / ЗМИП Собственик")
            if kpk_links:
                if "КПК (2022–2026)" not in radars:
                    radars.append("КПК (2022–2026)")
                if count_stats:
                    nonlocal matched_kpk_count
                    matched_kpk_count += 1

            # Signals (ADFI, CPC, EISS, VIES)
            adfi_cnt = len(adfi_by_eik.get(eik, [])) or adfi_by_norm.get(norm_hosp(h.get("name", "")), 0)
            cpc_cnt = cpc_by_eik.get(eik, 0) or cpc_by_norm.get(norm_hosp(h.get("name", "")), 0)
            eiss_cnt = eiss_by_eik.get(eik, 0) or eiss_by_norm.get(norm_hosp(h.get("name", "")), 0) or eiss_by_norm.get(norm_hosp_stem(h.get("name", "")), 0)
            vies_val = vies_by_eik.get(eik)

            h["adfiReports"] = adfi_cnt
            h["eissRedFlags"] = eiss_cnt
            h["signals"] = {
                "adfiReports": adfi_cnt,
                "adfiCodes": adfi_by_eik.get(eik, [])[:5],
                "cpcCases": cpc_cnt,
                "eissRedFlags": eiss_cnt,
                "viesStatus": ("VALID" if vies_val is True else ("INVALID" if vies_val is False else None)),
            }

            if adfi_cnt > 0:
                if "АДФИ → Прокуратура" not in radars:
                    radars.append("АДФИ → Прокуратура")
                if count_stats:
                    matched_adfi_eiks.add(eik)
            if cpc_cnt > 0:
                if "КЗК Производство" not in radars:
                    radars.append("КЗК Производство")
                if count_stats:
                    matched_cpc_eiks.add(eik)
            if eiss_cnt > 0:
                if "ЕИСС Съдебен RED" not in radars:
                    radars.append("ЕИСС Съдебен RED")
                if count_stats:
                    nonlocal matched_eiss_count
                    matched_eiss_count += 1

            w3c = w3_by_eik.get(eik)
            if w3c:
                if count_stats:
                    matched_w3_eiks.add(eik)
                for r in w3c.get("radars", []):
                    if r not in radars:
                        radars.append(r)
        else:
            h["eik"] = ""
            h["eikStatus"] = STATUS_UNMATCHED
            eiss_cnt = eiss_by_norm.get(norm_hosp(h.get("name", "")), 0) or eiss_by_norm.get(norm_hosp_stem(h.get("name", "")), 0)
            h["eissRedFlags"] = eiss_cnt
            h.setdefault("boardsAndOwners", {"principal": "", "appkBoard": [], "trManagers": [], "trOwners": [], "zmipUbos": [], "kpkLinks": []})
            h.setdefault("signals", {"adfiReports": 0, "adfiCodes": [], "cpcCases": 0, "eissRedFlags": eiss_cnt, "viesStatus": None})

        h["wave3Radars"] = radars

    for h in verified_list:
        enrich_hospital(h, count_stats=True)
    for h in unmatched_list:
        enrich_hospital(h, count_stats=False)

    verified_list.sort(
        key=lambda x: -(x.get("zopAuthorityEur", 0) + x.get("drugSpendEur2025", 0) * 2.0 + (x["eeofQ4"]["revenueEur"] if x.get("eeofQ4") else 0.0))
    )

    hosp_by_eik = {h["eik"]: h for h in verified_list if h.get("eik")}
    for lst_key in ("topAnomalyHospitals", "topPathwayAnomalies"):
        for item in nhif.get(lst_key, []):
            e = is_valid_eik9(item.get("eik"))
            if e and e in hosp_by_eik:
                src_h = hosp_by_eik[e]
                item["eikStatus"] = STATUS_VERIFIED
                item["zopAuthorityEur"] = src_h.get("zopAuthorityEur", 0)
                item["zopSingleOfferPct"] = src_h.get("zopSingleOfferPct")
                item["adfiReports"] = src_h.get("adfiReports", 0)
                item["eissRedFlags"] = src_h.get("eissRedFlags", 0)
                item["wave3Radars"] = src_h.get("wave3Radars", [])
            elif not e:
                item["eik"] = ""
                item["eikStatus"] = STATUS_UNMATCHED

    # Build top 40 pharma/hospital ZOP suppliers with full CR/ZMIP/KPK/CPC/ADFI/VIES links
    top_pharma_suppliers: list[dict[str, Any]] = []
    for seik, sd in sorted(all_suppliers_agg.items(), key=lambda kv: -kv[1]["eur"])[:40]:
        tr_s = tr_by_eik.get(seik, {})
        zmip_s = sorted(set(zmips_by_eik.get(seik, []) + (tr_s.get("ubos") or [])))[:6]
        persons_s = list(dict.fromkeys((tr_s.get("managers") or []) + (tr_s.get("owners") or []) + zmip_s))
        kpk_s = _find_kpk_links(seik, persons_s)
        adfi_s = len(adfi_by_eik.get(seik, []))
        cpc_s = cpc_by_eik.get(seik, 0) or cpc_by_norm.get(norm_hosp(sd["name"]), 0)
        eiss_s = eiss_by_eik.get(seik, 0) or eiss_by_norm.get(norm_hosp(sd["name"]), 0)
        if cpc_s > 0:
            matched_cpc_eiks.add(seik)
        vies_val = vies_by_eik.get(seik)
        top_h = sorted(sd["hospitals"].values(), key=lambda x: -x["eur"])[:5]
        top_h_clean = [
            {"eik": x["eik"], "name": clean_entity_or_principal(x["name"]), "eur": round(x["eur"], 2), "cnt": x["cnt"], "single": x["single"]}
            for x in top_h
        ]
        radars_s = list(w3_by_eik.get(seik, {}).get("radars", []))
        if "Фарма ЗОП" not in radars_s:
            radars_s.append("Фарма ЗОП")
        if kpk_s and "КПК (2022–2026)" not in radars_s:
            radars_s.append("КПК (2022–2026)")
        if cpc_s > 0 and "КЗК Производство" not in radars_s:
            radars_s.append("КЗК Производство")
        if eiss_s > 0 and "ЕИСС Съдебен RED" not in radars_s:
            radars_s.append("ЕИСС Съдебен RED")
        if vies_val is False and "VIES Невалиден ДДС" not in radars_s:
            radars_s.append("VIES Невалиден ДДС")

        top_pharma_suppliers.append({
            "eik": seik,
            "eikStatus": STATUS_VERIFIED,
            "name": sd["name"],
            "eur": round(sd["eur"], 2),
            "contracts": sd["cnt"],
            "singleOfferContracts": sd["single"],
            "singleOfferPct": round((sd["single"] / sd["cnt"]) * 100.0, 1) if sd["cnt"] > 0 else None,
            "hospitalsCount": len(sd["hospitals"]),
            "topHospitals": top_h_clean,
            "trManagers": [clean_entity_or_principal(x) for x in tr_s.get("managers", []) if x],
            "trOwners": [clean_entity_or_principal(x) for x in tr_s.get("owners", []) if x],
            "zmipUbos": zmip_s,
            "kpkLinks": kpk_s,
            "adfiReports": adfi_s,
            "cpcCases": cpc_s,
            "eissRedFlags": eiss_s,
            "viesValid": vies_val,
            "inWave3Radars": radars_s,
        })

    unmatched_suppliers = [
        {
            "eik": "",
            "eikStatus": STATUS_UNMATCHED,
            "name": us["name"],
            "eur": round(us["eur"], 2),
            "contracts": us["cnt"],
            "singleOfferContracts": us["single"],
            "hospitalsCount": len(us["hospitals"]),
        }
        for us in sorted(unmatched_sup_agg.values(), key=lambda x: -x["eur"])[:50]
    ]

    # Build top 40 end-to-end 4-hop healthcareChains
    sup_by_eik = {s["eik"]: s for s in top_pharma_suppliers}
    healthcare_chains: list[dict[str, Any]] = []
    seen_edges: set[tuple[str, str]] = set()
    for h in verified_list:
        heik = h.get("eik", "")
        if not heik or not h.get("topSuppliers"):
            continue
        for sup_edge in h["topSuppliers"][:2]:
            seik = sup_edge.get("eik", "")
            if not seik or (heik, seik) in seen_edges:
                continue
            seen_edges.add((heik, seik))
            s_full = sup_by_eik.get(seik, {})
            tr_s = tr_by_eik.get(seik, {})
            s_managers = s_full.get("trManagers") or tr_s.get("managers", [])
            s_owners = s_full.get("trOwners") or tr_s.get("owners", [])
            s_ubos = s_full.get("zmipUbos") or sorted(set(zmips_by_eik.get(seik, []) + (tr_s.get("ubos") or [])))[:5]
            s_kpk = s_full.get("kpkLinks") or _find_kpk_links(seik, list(dict.fromkeys(s_managers + s_owners + s_ubos)))
            score = sup_edge.get("eur", 0.0) + h.get("drugSpendEur2025", 0.0) * 0.5
            healthcare_chains.append({
                "_score": score,
                "nhifSummary": {
                    "drugSpendEur2025": h.get("drugSpendEur2025", 0.0),
                    "kpCases2025": h.get("kpCases2025", 0),
                    "pediatricEur2026": h.get("pediatricEur2026", 0.0),
                    "nzisExams2026": h.get("nzisExams2026", 0),
                    "drugMaxRatio": h.get("drugMaxRatio", 0.0),
                    "topDrugAnomaly": h.get("topDrugAnomaly", ""),
                },
                "hospital": {
                    "eik": heik,
                    "eikStatus": STATUS_VERIFIED,
                    "rcz": h.get("rcz", ""),
                    "name": h.get("name", ""),
                    "ownership": h.get("ownership", ""),
                    "eeofQ4": h.get("eeofQ4"),
                    "zopAuthorityEur": h.get("zopAuthorityEur", 0.0),
                    "zopSingleOfferPct": h.get("zopSingleOfferPct"),
                },
                "supplier": {
                    "eik": seik,
                    "eikStatus": STATUS_VERIFIED,
                    "name": sup_edge.get("name") or s_full.get("name", seik),
                    "edgeEur": sup_edge.get("eur", 0.0),
                    "edgeContracts": sup_edge.get("cnt", 0),
                    "edgeSingleOffer": sup_edge.get("single", 0),
                    "supplierTotalEur": s_full.get("eur", sup_edge.get("eur", 0.0)),
                    "supplierSingleOfferPct": s_full.get("singleOfferPct"),
                    "viesValid": s_full.get("viesValid", vies_by_eik.get(seik)),
                },
                "ownersAndSignals": {
                    "hospitalBoardsAndOwners": h.get("boardsAndOwners", {}),
                    "supplierManagers": s_managers,
                    "supplierOwners": s_owners,
                    "supplierUbos": s_ubos,
                    "kpkLinks": list(dict.fromkeys((h.get("boardsAndOwners", {}).get("kpkLinks") or []) + s_kpk))[:6],
                    "adfiReports": (h.get("adfiReports", 0) or 0) + (s_full.get("adfiReports", 0) or 0),
                    "cpcCases": (h.get("signals", {}).get("cpcCases", 0) or 0) + (s_full.get("cpcCases", 0) or 0),
                    "eissRedFlags": (h.get("eissRedFlags", 0) or 0) + (s_full.get("eissRedFlags", 0) or 0),
                },
            })
    healthcare_chains.sort(key=lambda x: -x["_score"])
    for c in healthcare_chains:
        c.pop("_score", None)
    healthcare_chains = healthcare_chains[:40]

    # Update NHIF JSON
    nhif["schemaVersion"] = "2.0.0"
    nhif["attribution"] = f"{ATTRIBUTION}, кръстосани по ЕИК с 52 публични регистъра в NAsvetlo."
    nhif["eikVerifiedHospitals"] = verified_list
    nhif["topCrossMatchedHospitals"] = verified_list[:150]
    nhif["unmatchedFacilities"] = unmatched_list
    nhif["topHospitalZopSuppliers"] = top_pharma_suppliers
    nhif["unmatchedSuppliers"] = unmatched_suppliers
    nhif["healthcareChains"] = healthcare_chains

    nhif["summary"]["eikResolvedFacilities"] = len(verified_list)
    nhif["summary"]["unmatchedFacilitiesCount"] = len(unmatched_list)
    nhif["summary"]["matchedZopHospitals"] = len(matched_zop_eiks)
    nhif["summary"]["matchedZopAuthorityEur"] = round(total_zop_eur, 2)
    nhif["summary"]["matchedAdfiHospitals"] = len(matched_adfi_eiks)
    nhif["summary"]["matchedEissRedHospitals"] = matched_eiss_count
    nhif["summary"]["matchedAppkHospitals"] = matched_appk_count
    nhif["summary"]["matchedKpkLinkedHospitals"] = matched_kpk_count
    nhif["summary"]["matchedCpcEntities"] = len(matched_cpc_eiks)
    nhif["summary"]["matchedWave3SuperNodes"] = len(matched_w3_eiks)
    nhif["summary"]["uniqueHospitalZopSuppliers"] = len(all_suppliers_agg)
    nhif["summary"]["eikVerifiedSuppliersCount"] = len(all_suppliers_agg)
    nhif["summary"]["unmatchedSuppliersCount"] = len(unmatched_suppliers)

    nhif_str = json.dumps(nhif, ensure_ascii=False, indent=2)
    verify_compliance(nhif_str, "nasvetlo_nhif_symbiosis.json")
    NHIF_JSON.write_text(nhif_str, encoding="utf-8")
    nhif_sha = hashlib.sha256(NHIF_JSON.read_bytes()).hexdigest().upper()

    # 6. Inject Pillar 9 cleanly into nasvetlo_wave3_symbiosis.json
    print("[6/6] Updating nasvetlo_wave3_symbiosis.json (provenance[8], 52+ catalog, leaderboard tags)...")
    w3["asOfDate"] = "2026-12-29"
    w3["pillars"]["nhif_hospitals_drugs"] = {
        "title": "НЗОК × МЗ ЕЕОФ × НЗИС × ЗОП Болници, Лекарства и Фарма Дистрибутори",
        "attribution": ATTRIBUTION,
        "nhifDrugSpendEur2025": nhif["summary"]["nhifDrugSpendEur2025"],
        "nhifDrugRows2025": nhif["summary"]["nhifDrugRows2025"],
        "nhifDrugPriceAnomaliesCount": nhif["summary"]["nhifDrugPriceAnomaliesCount"],
        "nhifDrugMarkups5xPlusCount": nhif["summary"]["nhifDrugMarkups5xPlusCount"],
        "nhifDrugExcessSpendEur": nhif["summary"]["nhifDrugExcessSpendEur"],
        "nhifPathwayCases2025": nhif["summary"]["nhifPathwayCases2025"],
        "nhifPediatricCases2026H1": nhif["summary"]["nhifPediatricCases2026H1"],
        "nhifPediatricEur2026H1": nhif["summary"]["nhifPediatricEur2026H1"],
        "nzisOutpatientExams2026": nhif["summary"]["nzisOutpatientExams2026"],
        "eeofQ4HospitalsParsed": nhif["summary"]["eeofQ4HospitalsParsed"],
        "eikResolvedFacilities": nhif["summary"]["eikResolvedFacilities"],
        "unmatchedFacilitiesCount": nhif["summary"]["unmatchedFacilitiesCount"],
        "matchedZopHospitals": len(matched_zop_eiks),
        "matchedZopAuthorityEur": round(total_zop_eur, 2),
        "matchedAdfiHospitals": len(matched_adfi_eiks),
        "matchedEissRedHospitals": matched_eiss_count,
        "matchedAppkHospitals": matched_appk_count,
        "matchedKpkLinkedHospitals": matched_kpk_count,
        "uniqueHospitalZopSuppliers": len(all_suppliers_agg),
        "topCrossMatchedHospitals": verified_list[:35],
        "topDrugPriceAnomalies": nhif["topDrugPriceAnomalies"][:30],
        "topPathwayAnomalies": nhif["topPathwayAnomalies"][:30],
        "topHospitalZopSuppliers": top_pharma_suppliers[:25],
        "healthcareChains": healthcare_chains,
        "unmatchedFacilities": unmatched_list[:25],
    }

    # Normalize provenance[8] strictly to {key, title, agency, url, sha256, records}
    new_prov_8 = {
        "key": "nhif_hospitals_drugs",
        "title": "НЗОК / МЗ (ЕЕОФ) / НЗИС — Болници, онколекарства, КП и ЗОП (чрез Диагноза България)",
        "agency": "НЗОК / МЗ / НЗИС (чрез Диагноза България)",
        "url": "https://diagnozabulgaria.com/about/open-data",
        "sha256": nhif_sha,
        "records": nhif["summary"]["nhifDrugRows2025"],
    }
    clean_prov = [
        p for p in (w3.get("provenance") or [])
        if p.get("key") != "nhif_hospitals_drugs" and p.get("pillar") != "nhif_hospitals_drugs"
    ]
    clean_prov.append(new_prov_8)
    w3["provenance"] = clean_prov

    # Normalize masterRegistryCatalog entries for Wave 3+ (52 total registers)
    nhif_reg_ids = {
        "nhif_drugs_2025", "nhif_pathways_2025", "mz_eeof_hospitals_2025",
        "mz_personnel_salaries_2026", "nhif_pediatric_2026", "nzis_outpatient_2026",
    }
    base_catalog = [r for r in (w3.get("masterRegistryCatalog") or []) if r.get("id") not in nhif_reg_ids]
    wave3_plus_regs = [
        {
            "id": "nhif_drugs_2025",
            "wave": "Вълна 3 (Симбиоза)",
            "agency": "НЗОК (чрез Диагноза България)",
            "title": "НЗОК — Реимбурсирани болнични онколекарства (Справка 5_ПЛС2, 12 мес. 2025)",
            "records": nhif["summary"]["nhifDrugRows2025"],
            "matchedZopEur": nhif["summary"]["nhifDrugSpendEur2025"],
            "url": "https://diagnozabulgaria.com/about/open-data",
            "sha256": nhif_sha,
            "targetHref": "simbioza.html#pillar-nhif_hospitals_drugs",
        },
        {
            "id": "nhif_pathways_2025",
            "wave": "Вълна 3 (Симбиоза)",
            "agency": "НЗОК (чрез Диагноза България)",
            "title": "НЗОК — Клинични пътеки, АПр и КПр по болници (12 мес. 2025)",
            "records": nhif["summary"]["nhifPathwayCases2025"],
            "matchedZopEur": 0,
            "url": "https://diagnozabulgaria.com/about/open-data",
            "sha256": nhif_sha,
            "targetHref": "simbioza.html#pillar-nhif_hospitals_drugs",
        },
        {
            "id": "mz_eeof_hospitals_2025",
            "wave": "Вълна 3 (Симбиоза)",
            "agency": "Министерство на здравеопазването (чрез Диагноза България)",
            "title": "МЗ ЕЕОФ — Тримесечни финансови отчети Q4 2025 на държавни и общински болници",
            "records": nhif["summary"]["eeofQ4HospitalsParsed"],
            "matchedZopEur": round(total_zop_eur, 2),
            "url": "https://diagnozabulgaria.com/about/open-data",
            "sha256": nhif_sha,
            "targetHref": "simbioza.html#pillar-nhif_hospitals_drugs",
        },
        {
            "id": "mz_personnel_salaries_2026",
            "wave": "Вълна 3 (Симбиоза)",
            "agency": "Министерство на здравеопазването (чрез Диагноза България)",
            "title": "МЗ — Персонал, щатни бройки и минимални заплати в болниците (2025–2026)",
            "records": nhif["summary"]["eeofQ4HospitalsParsed"],
            "matchedZopEur": 0,
            "url": "https://diagnozabulgaria.com/about/open-data",
            "sha256": nhif_sha,
            "targetHref": "simbioza.html#pillar-nhif_hospitals_drugs",
        },
        {
            "id": "nhif_pediatric_2026",
            "wave": "Вълна 3 (Симбиоза)",
            "agency": "НЗОК (чрез Диагноза България)",
            "title": "НЗОК — Болнични хоспитализации на деца (H1 2026, EUR)",
            "records": nhif["summary"]["nhifPediatricCases2026H1"],
            "matchedZopEur": nhif["summary"]["nhifPediatricEur2026H1"],
            "url": "https://diagnozabulgaria.com/about/open-data",
            "sha256": nhif_sha,
            "targetHref": "simbioza.html#pillar-nhif_hospitals_drugs",
        },
        {
            "id": "nzis_outpatient_2026",
            "wave": "Вълна 3 (Симбиоза)",
            "agency": "НЗИС / МЗ (чрез Диагноза България)",
            "title": "НЗИС — Амбулаторни прегледи по РЦЗ и финансиране (2025–2026)",
            "records": nhif["summary"]["nzisOutpatientExams2026"],
            "matchedZopEur": 0,
            "url": "https://diagnozabulgaria.com/about/open-data",
            "sha256": nhif_sha,
            "targetHref": "simbioza.html#pillar-nhif_hospitals_drugs",
        },
    ]
    w3["masterRegistryCatalog"] = base_catalog + wave3_plus_regs

    # Back-propagate "НЗОК Болница" / "МЗ ЕЕОФ" / "Фарма ЗОП" tags onto overlapping corporateSymbiosisLeaderboard EIKs
    eeof_eiks = {h["eik"] for h in verified_list if h.get("eeofQ4") and h.get("eik")}
    pharma_sup_kw = re.compile(
        r"(фарм|медик|хоспитал|диагност|реагент|ортомед|браун|агарта|соломед|медекс|дансон|рош|алта|фьоникс|софарма|аквахим|булмар|булмед|елта|рср|ремеди|инвекс|биол|лаб|хирур|клиник)",
        re.I,
    )
    utility_exclude_kw = re.compile(r"(електрохолд|топлофикация|пощи|телелинк|енерго|ви к|вик|чез|евн|а1 българия|виваком)", re.I)
    pharma_eik_set = {
        seik for seik, sd in all_suppliers_agg.items()
        if not utility_exclude_kw.search(sd["name"]) and (seik in sup_by_eik or pharma_sup_kw.search(sd["name"]))
    }
    backprop_hits = 0
    for corp in w3.get("corporateSymbiosisLeaderboard", []):
        ceik = is_valid_eik9(corp.get("eik"))
        if not ceik:
            continue
        radars = [r for r in (corp.get("radars") or []) if r != "Фарма ЗОП"]
        if len(radars) != len(corp.get("radars") or []):
            corp["radars"] = radars
            corp["radarsCount"] = len(radars)
        changed = False
        if ceik in hosp_by_eik and "НЗОК Болница" not in radars:
            radars.append("НЗОК Болница")
            changed = True
        if ceik in eeof_eiks and "МЗ ЕЕОФ" not in radars:
            radars.append("МЗ ЕЕОФ")
            changed = True
        if ceik in pharma_eik_set and "Фарма ЗОП" not in radars:
            radars.append("Фарма ЗОП")
            changed = True
        if changed:
            corp["radars"] = radars
            corp["radarsCount"] = len(radars)
            backprop_hits += 1

    w3.get("corporateSymbiosisLeaderboard", []).sort(
        key=lambda x: (int(x.get("radarsCount") or 0), float(x.get("zopEur") or 0.0) + float(x.get("isunEur") or 0.0)),
        reverse=True,
    )

    w3["summary"]["totalCatalogRegisters"] = len(w3["masterRegistryCatalog"])
    w3["summary"]["wave3NewPillars"] = len(w3["provenance"])
    w3["summary"]["nhifDrugSpendEur2025"] = nhif["summary"]["nhifDrugSpendEur2025"]
    w3["summary"]["nhifMatchedZopAuthorityEur"] = round(total_zop_eur, 2)
    w3["summary"]["nhifMatchedZopHospitals"] = len(matched_zop_eiks)
    w3["summary"]["nhifUnmatchedFacilitiesCount"] = len(unmatched_list)
    w3["summary"]["nhifEeofQ4HospitalsCount"] = nhif["summary"]["eeofQ4HospitalsParsed"]

    w3_str = json.dumps(w3, ensure_ascii=False, indent=2)
    verify_compliance(w3_str, "nasvetlo_wave3_symbiosis.json")
    W3_JSON.write_text(w3_str, encoding="utf-8")

    dt = time.time() - t0
    print(f"\n================ FINAL ENRICHED CROSS-MATCH ({dt:.1f}s) ================")
    print(f"  Catalog Registers: {w3['summary']['totalCatalogRegisters']} | Pillars: {w3['summary']['wave3NewPillars']}")
    print(f"  Verified Hospitals: {len(verified_list)} | Unmatched: {len(unmatched_list)} | EEOF Q4: {nhif['summary']['eeofQ4HospitalsParsed']}")
    print(f"  Matched ZOP Hospitals: {len(matched_zop_eiks)} | Hospital ZOP: €{total_zop_eur/1e9:.2f}B")
    print(f"  ADFI: {len(matched_adfi_eiks)} | EISS RED: {matched_eiss_count} | APPK: {matched_appk_count} | KPK: {matched_kpk_count} | CPC: {len(matched_cpc_eiks)}")
    print(f"  Unique Suppliers: {len(all_suppliers_agg)} | Top Chains: {len(healthcare_chains)} | Leaderboard back-prop: {backprop_hits}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
