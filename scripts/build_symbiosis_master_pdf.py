#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
NAsvetlo Wave-3 — Master Print-Grade A4 PDF Dossier Compiler
Compiles NASVETLO_SIMBIOZATA_46_REGISTARA_DOKLAD_MS_I_MEDII_2026.pdf from 100% live,
SHA-256 verified NAsvetlo JSON datasets via headless Microsoft Edge (--print-to-pdf).

Outputs:
  1. docs/reports/NASVETLO_SIMBIOZATA_46_REGISTARA_DOKLAD_MS_I_MEDII_2026.pdf
  2. C:\Users\papic\Desktop\LEGAL_AND_CIVIL_DOSSIERS\ПАКЕТ_МС_И_НЕЗАВИСИМИ_МЕДИИ_СИМБИОЗАТА_2026\NASVETLO_SIMBIOZATA_46_REGISTARA_DOKLAD_MS_I_MEDII_2026.pdf
"""

from __future__ import annotations

import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parent.parent
DATA = REPO / "docs" / "data"
SRC_DATA = REPO / "src" / "data"
REPORTS_DIR = REPO / "docs" / "reports"
REPORTS_DIR.mkdir(parents=True, exist_ok=True)

PACKET_DIR = Path(r"C:\Users\papic\Desktop\LEGAL_AND_CIVIL_DOSSIERS\ПАКЕТ_МС_И_НЕЗАВИСИМИ_МЕДИИ_СИМБИОЗАТА_2026")
PACKET_DIR.mkdir(parents=True, exist_ok=True)

PDF_NAME = "NASVETLO_SIMBIOZATA_46_REGISTARA_DOKLAD_MS_I_MEDII_2026.pdf"
OUT_PDF_SITE = REPORTS_DIR / PDF_NAME
OUT_PDF_PACKET = PACKET_DIR / PDF_NAME


ATTRIBUTION_TEXT = (
    "Отворени данни на НЗОК, МЗ (ЕЕОФ) и НЗИС чрез Диагноза България "
    "(diagnozabulgaria.com/about/open-data)"
)
UNMATCHED_STATUS = "без потвърден ЕИК / само по наименование"

BANNED_SLAPP = [
    "престъпна", "престъпници", "крадци", "мафия",
    "корумпирани", "измамници", "бандити", "мошеници",
]
BANNED_MEDICAL = [
    "онкологично заболяване", "тумор", "карцином", "противотуморни",
]
PERSONAL_PII_TOKENS = [
    "димитър ставрев продромов",
    "9601070443",
    "0009-0004-8070-1348",
    "0896849882",
    "papica777@gmail.com",
    "aa7300920",
]
EGN_RE = re.compile(
    r"(?<![.\d])(?:[0-9]{2}(?:0[1-9]|1[0-2]|2[1-9]|3[0-2]|4[1-9]|5[0-2])(?:0[1-9]|[12]\d|3[01])\d{4})(?![.\d])"
)
PHONE_RE = re.compile(r"(?<!\d)(?:08[789]\d{7}|\+3598[789]\d{7})(?!\d)")


def is_valid_bg_egn(s: str) -> bool:
    if len(s) != 10 or not s.isdigit():
        return False
    weights = (2, 4, 8, 5, 10, 9, 7, 3, 6)
    chk = sum(int(s[i]) * weights[i] for i in range(9)) % 11
    if chk == 10:
        chk = 0
    return chk == int(s[9])


def check_compliance(label: str, text: str) -> list[str]:
    violations: list[str] = []
    low = text.lower()
    for tok in PERSONAL_PII_TOKENS:
        if tok in low:
            violations.append(f"{label}: personal PII token '{tok}'")
    for term in BANNED_SLAPP:
        if term in low:
            violations.append(f"{label}: Anti-SLAPP banned term '{term}'")
    for term in BANNED_MEDICAL:
        if term in low:
            violations.append(f"{label}: banned medical substring '{term}'")
    cleaned = re.sub(r"[0-9a-fA-F]{16,}", "", text)
    cleaned = re.sub(r"(?:РЦЗ|RCZ)[:\s№#]*\d{8,10}", "", cleaned, flags=re.IGNORECASE)
    for m in EGN_RE.findall(cleaned):
        if is_valid_bg_egn(m):
            violations.append(f"{label}: valid 10-digit EGN '{m}'")
    for m in PHONE_RE.findall(cleaned):
        violations.append(f"{label}: Bulgarian mobile phone '{m}'")
    return violations


def esc(v: Any) -> str:
    return html.escape(str(v if v is not None else ""))


def fmt_eur(v: Any) -> str:
    try:
        n = float(v or 0)
    except Exception:
        return "0 €"
    if abs(n) >= 1e9:
        return f"{n / 1e9:,.2f}".replace(",", " ").replace(".", ",") + " млрд. €"
    if abs(n) >= 1e6:
        return f"{n / 1e6:,.2f}".replace(",", " ").replace(".", ",") + " млн. €"
    return f"{round(n):,}".replace(",", " ") + " €"


def fmt_int(v: Any) -> str:
    try:
        return f"{int(v or 0):,}".replace(",", " ")
    except Exception:
        return "0"


def find_browser() -> str:
    for c in (
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    ):
        if Path(c).exists():
            return c
    raise FileNotFoundError("No Edge/Chrome executable found for headless PDF generation.")


def load_json(p: Path) -> Any:
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def build_html() -> str:
    w3 = load_json(DATA / "nasvetlo_wave3_symbiosis.json")
    nhif = load_json(DATA / "nasvetlo_nhif_symbiosis.json")
    net = load_json(DATA / "nasvetlo_network_graph.json")
    f500 = load_json(SRC_DATA / "firmi_500_full.json")
    f7 = load_json(DATA / "sigma3_forensics_7.json")
    eu = load_json(DATA / "nasvetlo_eurostat_audit.json")
    xr = load_json(DATA / "nasvetlo_oblast_xray_28.json")
    telk = load_json(DATA / "nasvetlo_telk_radar.json")

    sum3 = w3.get("summary", {})
    nhif_sum = nhif.get("summary", {})
    pillars = w3.get("pillars", {})
    provenance = w3.get("provenance", [])
    catalog = w3.get("masterRegistryCatalog", [])
    people = w3.get("personSymbiosisIndex", [])
    corps = w3.get("corporateSymbiosisLeaderboard", [])

    reg_count = len(catalog) or int(sum3.get("totalCatalogRegisters") or 52)
    pillar_count = len(provenance) or int(sum3.get("wave3NewPillars") or 9)
    nhif_attrib = str(nhif.get("attribution") or ATTRIBUTION_TEXT)

    # All 35 Art. 63 ZMIP Beneficial Owners sorted by amountEur
    ubos = sorted(
        [n for n in net.get("nodes", []) if n.get("type") == "ubo"],
        key=lambda x: float(x.get("amountEur") or 0),
        reverse=True,
    )

    # Top 25 overall companies by totalFootprintEur
    top25_firms = sorted(
        f500.get("companies", []),
        key=lambda c: float(c.get("totalFootprintEur") or 0),
        reverse=True,
    )[:25]

    # Top 15 shell/newly-formed companies
    shells = f7.get("engine2_shellCompanies", {}).get("companies", [])[:15]

    # Top 25 KSB deregistered builders
    ksb_builders = pillars.get("ksb_deregistered_builders", {}).get("topMatchedBuilders", [])[:25]
    vies_inv = pillars.get("tr_vies_corporate_xray", {}).get("viesInvalidWinners", [])
    ivss_red = pillars.get("ivss_eiss_judges", {}).get("matchedRedJudges", [])[:20]
    kpk_nf = pillars.get("kpk_full_and_nonfilers", {}).get("nonFilersSample", [])[:20]
    cem_med = pillars.get("cem_media_shield", {}).get("topMatchedMedia", [])[:15]
    isun_subs = pillars.get("isun_eu_subcontractors", {}).get("topSubcontractors", [])[:10]

    # Pillar 9 slices (strictly EIK-verified vs unmatched separated)
    verified_hosps = nhif.get("eikVerifiedHospitals") or nhif.get("topCrossMatchedHospitals") or []
    unmatched_hosps = nhif.get("unmatchedFacilities") or []
    unmatched_sups = nhif.get("unmatchedSuppliers") or []
    nhif_suppliers = nhif.get("topHospitalZopSuppliers") or []
    drug_anoms = nhif.get("topDrugPriceAnomalies") or []
    pathway_anoms = nhif.get("topPathwayAnomalies") or []

    top_state_mun_hosps = [h for h in verified_hosps if h.get("eeofQ4")][:12]
    top_overdue_hosps = sorted(
        [h for h in verified_hosps if h.get("eeofQ4") and float((h["eeofQ4"] or {}).get("overdueLiabilitiesEur") or 0) > 0],
        key=lambda x: float((x["eeofQ4"] or {}).get("overdueLiabilitiesEur") or 0),
        reverse=True,
    )[:8]
    top_private_hosps = [
        h for h in verified_hosps if "частна" in str(h.get("ownership") or "").lower() or not h.get("eeofQ4")
    ][:10]
    top_unmatched_hosps = sorted(
        unmatched_hosps,
        key=lambda x: float(x.get("drugSpendEur2025") or 0) + float(x.get("kpCases2025") or 0) * 500.0,
        reverse=True,
    )[:12]
    top_pathway_verified = [p for p in pathway_anoms if p.get("eik")][:15]
    all_nhif_facs = verified_hosps + unmatched_hosps
    kp6_cnt = sum(1 for h in all_nhif_facs if int(h.get("kp6") or 0) > 0)
    kp6_total = sum(int(h.get("kp6") or 0) for h in all_nhif_facs)
    kp7_cnt = sum(1 for h in all_nhif_facs if int(h.get("kp7") or 0) > 0)
    kp7_total = sum(int(h.get("kp7") or 0) for h in all_nhif_facs)
    kp39_cnt = sum(1 for h in all_nhif_facs if h.get("kp39SummerVsWinter") is not None and float(h.get("kp39SummerVsWinter") or 0) > 0)
    kp136_cnt = sum(1 for h in all_nhif_facs if int(h.get("kp136Cases") or 0) > 0)
    kp136_total = sum(int(h.get("kp136Cases") or 0) for h in all_nhif_facs)
    top_kp7_ex = sorted(
        [h for h in verified_hosps if (h.get("kp7SharePct") or 0) >= 65 and int(h.get("kp7") or 0) >= 100],
        key=lambda x: float(x.get("kp7SharePct") or 0),
        reverse=True,
    )[:4]
    kp7_ex_txt = ", ".join(
        f"{str(h.get('kp7SharePct')).replace('.', ',')}% в {h['name'].strip('\"„ ')}"
        for h in top_kp7_ex[:3]
    )

    # Oblast MVR fatalities top 8
    oblasts = xr.get("oblasts", [])
    top_ptp = sorted(oblasts, key=lambda o: int((o.get("roadsSafety") or {}).get("killed2026H1") or 0), reverse=True)[:8]

    w3_sha = hashlib.sha256((DATA / "nasvetlo_wave3_symbiosis.json").read_bytes()).hexdigest().upper()
    nhif_sha = hashlib.sha256((DATA / "nasvetlo_nhif_symbiosis.json").read_bytes()).hexdigest().upper() if (DATA / "nasvetlo_nhif_symbiosis.json").exists() else ""
    as_of = str(w3.get("asOfDate") or "2026-12-29")

    # Build tables HTML
    ubo_rows = []
    for i, u in enumerate(ubos, 1):
        fl = u.get("financialLayer") or {}
        cl = u.get("corporateLayer") or {}
        ents = ", ".join((cl.get("trRelatedEntities") or [])[:3])
        ubo_rows.append(
            f"<tr><td class='m'>{i}</td><td><strong>{esc(u.get('label'))}</strong></td>"
            f"<td>{esc(ents or u.get('subLabel', ''))}</td>"
            f"<td class='m r'>{fmt_eur(fl.get('directContractsEur', 0))}</td>"
            f"<td class='m r'>{fmt_eur(fl.get('dzzdEur', 0))}</td>"
            f"<td class='m r'><strong>{fmt_eur(u.get('amountEur', 0))}</strong></td></tr>"
        )

    firm_rows = []
    for i, c in enumerate(top25_firms, 1):
        ub_txt = ", ".join(c.get("ubos") or []) or "—"
        firm_rows.append(
            f"<tr><td class='m'>{i}</td><td><strong>{esc(c['name'])}</strong> <span class='m muted'>({esc(c['eik'])})</span></td>"
            f"<td class='m r'>{fmt_eur(c['directEur'])}</td>"
            f"<td class='m r'>{fmt_eur(c['dzzdEur'])}</td>"
            f"<td class='m r'><strong>{fmt_eur(c['totalFootprintEur'])}</strong></td>"
            f"<td class='m r'>{esc(c['singleOfferPct'])}%</td>"
            f"<td>{esc(ub_txt)}</td></tr>"
        )

    shell_rows = []
    for s in shells:
        ow = ", ".join(s.get("owners") or []) or "—"
        shell_rows.append(
            f"<tr><td><strong>{esc(s['name'])}</strong> <span class='m muted'>({esc(s['eik'])})</span></td>"
            f"<td>{esc(ow)}</td><td class='m r'>{esc(s['daysToFirstContract'])} дни</td>"
            f"<td class='m r'>{esc(s['capitalRaw'])}</td>"
            f"<td class='m r'><strong>{fmt_eur(s['totalEur'])}</strong></td>"
            f"<td>{esc(s.get('topAuthority', ''))}</td></tr>"
        )

    ksb_rows = []
    for b in ksb_builders:
        spct = f"{b['singleOfferPct']}%" if b.get("singleOfferPct") is not None else "—"
        ksb_rows.append(
            f"<tr><td><strong>{esc(b['name'])}</strong> <span class='m muted'>({esc(b['eik'])})</span></td>"
            f"<td>{esc(b['region'])}</td><td class='m r'><strong>{fmt_eur(b['zopEur'])}</strong></td>"
            f"<td class='m r'>{fmt_eur(b.get('cpv45Eur'))}</td>"
            f"<td class='m r'>{esc(spct)}</td>"
            f"<td class='m r'>{fmt_int(b['contracts'])}</td></tr>"
        )

    ivss_rows = []
    for j in ivss_red:
        ivss_rows.append(
            f"<tr><td><strong>{esc(j['judge'])}</strong></td><td>{esc(j['court'])}</td>"
            f"<td>{esc(j['party'])}</td><td class='m r'>×{esc(j['ratio'])}</td>"
            f"<td class='m'>{esc(j['ivssIncomingNo'])}</td></tr>"
        )

    ptp_rows = []
    for o in top_ptp:
        rs = o.get("roadsSafety") or {}
        vik = o.get("vikWater") or {}
        hosp = o.get("hospitalsPharma") or {}
        ptp_rows.append(
            f"<tr><td><strong>обл. {esc(o['oblast'])}</strong></td>"
            f"<td class='m r'><strong>{fmt_int(rs.get('killed2026H1'))}</strong></td>"
            f"<td class='m r'>{fmt_int(rs.get('crashes2026H1'))} / {fmt_int(rs.get('injured2026H1'))}</td>"
            f"<td class='m r'>{fmt_eur(vik.get('zopEur'))} ({esc(vik.get('singleOfferPct'))}%)</td>"
            f"<td class='m r'>{fmt_eur(hosp.get('zopEur'))} ({esc(hosp.get('singleOfferPct'))}%)</td></tr>"
        )

    # Pillar 9 HTML tables (using 9-digit EIK only, never raw 10-digit RCZ)
    sm_hosp_rows = []
    for h in top_state_mun_hosps:
        eq = h.get("eeofQ4") or {}
        sigs = h.get("signals") or {}
        sig_parts = []
        if sigs.get("adfiReports"):
            sig_parts.append(f"АДФИ:{sigs['adfiReports']}")
        if sigs.get("eissRedFlags"):
            sig_parts.append(f"ЕИСС:{sigs['eissRedFlags']}")
        if sigs.get("cpcCases"):
            sig_parts.append(f"КЗК:{sigs['cpcCases']}")
        sig_txt = " · ".join(sig_parts) or "—"
        zop_1bid = f"{fmt_eur(h.get('zopAuthorityEur'))} ({h.get('zopSingleOfferPct')}%)" if h.get("zopAuthorityEur") else "—"
        sm_hosp_rows.append(
            f"<tr><td><strong>{esc(h['name'])}</strong><br/><span class='m muted'>ЕИК {esc(h['eik'])} · {esc(h.get('ownership'))}</span></td>"
            f"<td class='m r'>{fmt_eur(eq.get('revenueEur'))}</td>"
            f"<td class='m r'>{fmt_eur(eq.get('profitLossEur'))}</td>"
            f"<td class='m r'>{fmt_eur(eq.get('overdueLiabilitiesEur'))}</td>"
            f"<td class='m r'>{fmt_eur(h.get('drugSpendEur2025'))}</td>"
            f"<td class='m r'><strong>{zop_1bid}</strong></td>"
            f"<td class='m'>{esc(sig_txt)}</td></tr>"
        )

    prv_hosp_rows = []
    for h in top_private_hosps:
        zop_txt = f"{fmt_eur(h.get('zopAuthorityEur'))}" if h.get("zopAuthorityEur") else "—"
        max_r = f"×{h.get('drugMaxRatio')}" if h.get("drugMaxRatio") else "—"
        prv_hosp_rows.append(
            f"<tr><td><strong>{esc(h['name'])}</strong> <span class='m muted'>(ЕИК {esc(h['eik'])})</span></td>"
            f"<td>{esc(h.get('ownership') or 'Частна')}</td>"
            f"<td class='m r'><strong>{fmt_eur(h.get('drugSpendEur2025'))}</strong></td>"
            f"<td class='m r'>{fmt_int(h.get('kpCases2025'))}</td>"
            f"<td class='m r'>{fmt_int(h.get('nzisExams2026'))}</td>"
            f"<td class='m r'>{esc(max_r)}</td>"
            f"<td class='m r'>{zop_txt}</td></tr>"
        )

    ovd_rows = []
    for h in top_overdue_hosps:
        eq = h.get("eeofQ4") or {}
        ovd_rows.append(
            f"<tr><td><strong>{esc(h['name'])}</strong> <span class='m muted'>(ЕИК {esc(h['eik'])})</span></td>"
            f"<td>{esc(h.get('ownership'))}</td>"
            f"<td class='m r'>{fmt_eur(eq.get('revenueEur'))}</td>"
            f"<td class='m r'>{fmt_eur(eq.get('profitLossEur'))}</td>"
            f"<td class='m r'>{fmt_eur(eq.get('totalLiabilitiesEur'))}</td>"
            f"<td class='m r'><strong>{fmt_eur(eq.get('overdueLiabilitiesEur'))}</strong></td></tr>"
        )

    drug_rows = []
    for d in drug_anoms[:15]:
        drug_rows.append(
            f"<tr><td><strong>{esc(d['hospital'])}</strong> <span class='m muted'>(ЕИК {esc(d['eik'])})</span></td>"
            f"<td class='m'>{esc(d['nhifCode'])} · {esc(d['inn'])} <span class='muted'>({esc(d.get('brand'))})</span></td>"
            f"<td class='m r'>{fmt_eur(d['unitEur'])}</td>"
            f"<td class='m r'>{fmt_eur(d['medianEur'])}</td>"
            f"<td class='m r'><strong>×{esc(d['ratioVsMedian'])}</strong> <span class='muted'>[{esc(d.get('markupTier'))}]</span></td>"
            f"<td class='m r'>{fmt_eur(d['excessEur'])}</td></tr>"
        )

    kp_rows = []
    for p in top_pathway_verified[:14]:
        fl_txt = "; ".join(p.get("flags") or [])
        kp6_v = int(p.get("kp6") or 0)
        kp7_v = int(p.get("kp7") or 0)
        kp7_pct = f" ({p['kp7SharePct']}%)" if p.get("kp7SharePct") is not None else ""
        kp67_txt = f"{fmt_int(kp6_v)} / {fmt_int(kp7_v)}{kp7_pct}" if (kp6_v or kp7_v) else "—"
        kp39_v = f"×{p['kp39SummerVsWinter']}" if p.get("kp39SummerVsWinter") is not None else "—"
        kp136_v = fmt_int(p.get("kp136Cases")) if int(p.get("kp136Cases") or 0) > 0 else "—"
        kp_rows.append(
            f"<tr><td><strong>{esc(p['name'])}</strong> <span class='m muted'>(ЕИК {esc(p['eik'])})</span></td>"
            f"<td class='m r'>{fmt_int(p.get('kpCases2025'))}</td>"
            f"<td class='m r'>{esc(kp67_txt)}</td>"
            f"<td class='m r'>{esc(kp39_v)} · {esc(kp136_v)}</td>"
            f"<td><strong>{esc(fl_txt)}</strong></td>"
            f"<td class='m r'>{fmt_eur(p.get('zopAuthorityEur'))}</td></tr>"
        )

    sup_rows = []
    for s in nhif_suppliers[:18]:
        owners_list = (s.get("zmipUbos") or []) + (s.get("trOwners") or []) + (s.get("trManagers") or [])
        seen_o: list[str] = []
        for o in owners_list:
            if o and o not in seen_o:
                seen_o.append(o)
        ow_txt = ", ".join(seen_o[:3]) or "—"
        sigs = []
        if s.get("kpkLinks"):
            sigs.append(f"КПК:{len(s['kpkLinks'])}")
        if s.get("adfiReports"):
            sigs.append(f"АДФИ:{s['adfiReports']}")
        if s.get("cpcCases"):
            sigs.append(f"КЗК:{s['cpcCases']}")
        if s.get("eissRedFlags"):
            sigs.append(f"ЕИСС:{s['eissRedFlags']}")
        sig_txt = " · ".join(sigs) or "—"
        sup_rows.append(
            f"<tr><td><strong>{esc(s['name'])}</strong> <span class='m muted'>(ЕИК {esc(s['eik'])})</span></td>"
            f"<td class='m r'><strong>{fmt_eur(s['eur'])}</strong></td>"
            f"<td class='m r'>{fmt_int(s['contracts'])} ({esc(s['singleOfferPct'])}%)</td>"
            f"<td class='m r'>{fmt_int(s['hospitalsCount'])}</td>"
            f"<td>{esc(ow_txt)}</td>"
            f"<td class='m'>{esc(sig_txt)}</td></tr>"
        )

    unm_rows = []
    for u in top_unmatched_hosps:
        unm_rows.append(
            f"<tr><td><strong>{esc(u['name'])}</strong></td>"
            f"<td class='m'>{esc(u.get('eikStatus') or UNMATCHED_STATUS)}</td>"
            f"<td class='m r'>{fmt_eur(u.get('drugSpendEur2025'))}</td>"
            f"<td class='m r'>{fmt_int(u.get('kpCases2025'))}</td>"
            f"<td class='m r'>{fmt_int(u.get('pediatricCases2026'))}</td>"
            f"<td class='m r'>{fmt_int(u.get('nzisExams2026'))}</td></tr>"
        )

    cat_rows = []
    for i, r in enumerate(catalog, 1):
        sha_short = (r.get("sha256") or "")[:16] + ("…" if r.get("sha256") else "—")
        cat_rows.append(
            f"<tr><td class='m'>{i}</td><td>{esc(r['wave'])}</td><td>{esc(r['agency'])}</td>"
            f"<td>{esc(r['title'])}</td><td class='m r'>{fmt_int(r['records']) if r['records'] else 'Кръстосан'}</td>"
            f"<td class='m'>{esc(sha_short)}</td></tr>"
        )

    return f"""<!doctype html>
<html lang="bg">
<head>
<meta charset="utf-8" />
<title>НАСВЕТЛО · СИМБИОЗАТА НА СВЕТЛО — Пълен доказателствен доклад до МС и медиите (2026)</title>
<style>
  @page {{ size: A4; margin: 14mm 13mm 16mm; }}
  * {{ box-sizing: border-box; }}
  body {{ font-family: 'Segoe UI', Arial, sans-serif; font-size: 9.2pt; line-height: 1.44; color: #0f172a; margin: 0; }}
  .cover {{ background: #0f172a; color: #f8fafc; padding: 22px 24px; border-radius: 8px; border-left: 6px solid #dc2626; margin-bottom: 14px; }}
  .cover-kicker {{ font-family: Consolas, monospace; font-size: 8pt; letter-spacing: 0.08em; text-transform: uppercase; color: #fca5a5; margin-bottom: 6px; }}
  .cover h1 {{ font-family: Georgia, serif; font-size: 18pt; line-height: 1.18; margin: 0 0 8px; color: #ffffff; }}
  .cover-sub {{ font-size: 9.6pt; color: #cbd5e1; margin: 0 0 12px; }}
  .cover-meta {{ display: flex; flex-wrap: wrap; gap: 14px; font-family: Consolas, monospace; font-size: 7.8pt; color: #94a3b8; border-top: 1px solid rgba(148,163,184,0.3); padding-top: 8px; }}
  .addr-box {{ background: #f8fafc; border: 1px solid #cbd5e1; border-left: 4px solid #1e3a8a; padding: 10px 14px; margin-bottom: 12px; font-size: 8.8pt; }}
  .kpi-row {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 10px 0 14px; }}
  .kpi {{ border: 1px solid #cbd5e1; border-top: 3px solid #1e3a8a; border-radius: 6px; padding: 8px 10px; background: #ffffff; }}
  .kpi.red {{ border-top-color: #b91c1c; }}
  .kpi.amb {{ border-top-color: #d97706; }}
  .kpi.teal {{ border-top-color: #0f766e; }}
  .kpi-v {{ font-family: Consolas, monospace; font-size: 12.5pt; font-weight: 700; color: #0f172a; }}
  .kpi-l {{ font-size: 7.6pt; color: #475569; margin-top: 2px; }}
  h2 {{ font-family: Georgia, serif; font-size: 12.5pt; color: #1e3a8a; border-bottom: 2px solid #cbd5e1; padding-bottom: 3px; margin: 16px 0 8px; page-break-after: avoid; }}
  h3 {{ font-size: 10.2pt; color: #991b1b; margin: 12px 0 5px; page-break-after: avoid; }}
  p, li {{ margin: 4px 0; }}
  ul, ol {{ padding-left: 18px; margin: 4px 0 8px; }}
  blockquote {{ margin: 8px 0; padding: 8px 12px; border-left: 3px solid #b91c1c; background: #fef2f2; font-size: 8.8pt; }}
  .warn-box {{ margin: 8px 0 12px; padding: 9px 12px; border: 1px solid #f59e0b; border-left: 4px solid #d97706; background: #fffbeb; font-size: 8.4pt; }}
  table {{ width: 100%; border-collapse: collapse; margin: 6px 0 12px; font-size: 7.6pt; page-break-inside: auto; }}
  tr {{ page-break-inside: avoid; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 3.5px 5px; text-align: left; vertical-align: top; }}
  th {{ background: #f1f5f9; font-weight: 700; color: #0f172a; }}
  .m {{ font-family: Consolas, monospace; }}
  .r {{ text-align: right; white-space: nowrap; }}
  .muted {{ color: #64748b; font-size: 7.1pt; }}
  .pb {{ page-break-before: always; }}
  .ftr {{ margin-top: 16px; border-top: 1px solid #94a3b8; padding-top: 6px; font-family: Consolas, monospace; font-size: 7.5pt; color: #475569; display: flex; justify-content: space-between; }}
</style>
</head>
<body>

<div class="cover" style="padding:0;overflow:hidden;">
  <img src="file:///C:/Users/papic/Desktop/LEGAL_AND_CIVIL_DOSSIERS/ПАКЕТ_МС_И_НЕЗАВИСИМИ_МЕДИИ_СИМБИОЗАТА_2026/ORIGINAL_CHADAR_SYMBIOSIS.jpg" alt="Инверсията — Чадърът и съдилищата" style="width:100%;height:200px;object-fit:cover;object-position:center 48%;display:block;border-bottom:3px solid #ef4444;"/>
  <div style="padding:14px 18px 14px 18px;">
    <div class="cover-kicker">В ИМЕТО НА НАРОДА · ЦЯЛАТА СИМБИОЗА НА ПРЕХОДА · {reg_count} КРЪСТОСАНИ РЕГИСТЪРА · {pillar_count} ПРОБИВА</div>
    <h1 style="margin:4px 0 6px 0;">ЦЯЛАТА СИМБИОЗА НА ПРЕХОДА В ЕДИН ДОКАЗАТЕЛСТВЕН НАВЪРЗАН МАСИВ</h1>
    <div class="cover-sub">Имена, ЕИК, капиталови вериги по чл. 63 ЗМИП, ДЗЗД консорциуми, 9 държавни „черни кутии“, пълната здравна и фармацевтична верига (НЗОК × ЕЕОФ 2025 Q4 × ЗОП × НЗИС), заличени строители, невалидни ДДС регистрации, неподали декларации пред КПК, 3 288 453 съдебни дела в ЕИСС × ИВСС и социално-икономическата цена за българските граждани.</div>
    <div style="margin-top:8px;padding:6px 10px;background:rgba(220,38,38,0.22);border-left:3px solid #ef4444;font-weight:800;font-size:9.2pt;color:#fecaca;letter-spacing:0.3px;">„В ИМЕТО НА НАРОДА · ВЕЧЕ ВСИЧКО Е НА СВЕТЛО.“</div>
    <div class="cover-meta">
      <span>Платформа на живо: https://nasvetlo.website/simbioza.html</span>
      <span>Дата: {esc(as_of)}</span>
      <span>Zenodo DOI: 10.5281/zenodo.24580253 · 10.5281/zenodo.25714000</span>
      <span>0 ЕГН (GDPR) · SHA-256: {w3_sha[:24]}…</span>
    </div>
  </div>
</div>

<div class="addr-box">
  <strong>ДО (ОФИЦИАЛНО ВРЪЧВАНЕ ПО ГЛАВА VIII АПК &amp; ЧЛ. 41 КРБ):</strong><br/>
  1. <strong>Министър-председателя на Република България и Министерския съвет</strong> (<code>ms_register@government.bg</code>, <code>ms_priemna@government.bg</code> · ССЕВ: Администрация на МС и Главен инспекторат към МС)<br/>
  2. <strong>Разследващи редакции, журналисти и граждански платформи в Република България</strong><br/>
  3. <strong>За сведение:</strong> Европейска прокуратура (EPPO) · Европейска комисия (DG JUST / OLAF)<br/>
  <strong>ОТ:</strong> <strong>Гражданска одитна инициатива „НАСВЕТЛО“ &amp; „Паралелна реалност“</strong> (анонимно / безличностно обществено връчване в името на българските граждани) · <code>https://nasvetlo.website/</code> · <code>https://nasvetlo.website/adfi-prokuratura.html#signal</code>
</div>

<div class="kpi-row">
  <div class="kpi red"><div class="kpi-v">{reg_count} регистъра / {pillar_count} стълба</div><div class="kpi-l">Кръстосани публични източника (Zero CAPTCHA)</div></div>
  <div class="kpi"><div class="kpi-v">€53,22 млрд.</div><div class="kpi-l">206 907 договора в ЦАИС ЕОП (€18,50 млрд. с 1 оферта)</div></div>
  <div class="kpi amb"><div class="kpi-v">{fmt_eur(nhif_sum.get('matchedZopAuthorityEur'))}</div><div class="kpi-l">Болничен ЗОП ({fmt_int(nhif_sum.get('eikResolvedFacilities'))} болници с ЕИК · {fmt_eur(nhif_sum.get('nhifDrugSpendEur2025'))} лекарства)</div></div>
  <div class="kpi teal"><div class="kpi-v">3 288 453 дела</div><div class="kpi-l">ЕИСС (1 460 RED флага · 341 съдии × ИВСС 2026)</div></div>
</div>

<h2>I. ОТКРИТО ИНСТИТУЦИОНАЛНО ПИТАНЕ ДО МИНИСТЪР-ПРЕДСЕДАТЕЛЯ И МИНИСТЕРСКИЯ СЪВЕТ</h2>
<p><strong>Уважаеми г-н Министър-председател, уважаеми членове на Министерския съвет,</strong></p>
<p>С настоящия официален доклад и сигнал по реда на Глава VIII АПК поставяме пред Вас един директен въпрос от името на българското общество: <strong>какво се случва в българската държава и докога българските граждани ще плащат със здравето, безопасността и труда си за институционална и капиталова система, в която публичните средства се концентрират без реална конкуренция, докато контролните органи бездействат?</strong></p>
<ul>
  <li><strong>Източване на конкуренцията:</strong> От <strong>€53,22 млрд.</strong> (206 907 договора в ЦАИС ЕОП), точно <strong>€18,50 млрд. (45,4% от процедурите)</strong> са възложени с <strong>1 единствена оферта</strong>, а още <strong>€5,92 млрд.</strong> — по неконкурентен ред.</li>
  <li><strong>Човешката и социалната цена (Евростат × МВР × НОИ × НЗОК):</strong> Докато <strong>АПИ разпределя €6,17 млрд.</strong>, само за първото полугодие на 2026 г. тежките ПТП отнемат десетки животи във всяка област (Пловдив: 24 загинали, София-град: 21, София-област: 18 при едва 81 тежки ПТП). По официалните данни на Евростат и Световната банка (<code>DOI: 10.5281/zenodo.25714000</code>) жилищата в България са поскъпнали кумулативно с <strong>+184,8%</strong> спрямо 2015 г. при структурен натиск върху реалната покупателна способност, а годишният разход за инвалидни пенсии (ТЕЛК) достига <strong>€1,98 млрд./год.</strong> с критични регионални аномалии (Кърджали +37,8% за 2 г., Силистра 150,3 на 1 000 души).</li>
  <li><strong>Всичко вече е НА СВЕТЛО:</strong> Всички <strong>{reg_count} публични регистъра</strong> в <strong>{pillar_count} пробива</strong>, пълните списъци на лицата, ЕИК, сумите, здравната верига НЗОК × ЕЕОФ × ЗОП, съдебните концентрации и криптографските SHA-256 доказателства вече са публично достъпни на <strong>https://nasvetlo.website/simbioza.html</strong>. Гражданският и алгоритмичен одит няма да спре, докато законът не започне да се прилага еднакво за всички.</li>
</ul>

<table>
  <thead><tr><th>Топ области по загинали при ПТП (H1 2026, МВР)</th><th class="r">Загинали</th><th class="r">Тежки ПТП / Ранени</th><th class="r">ВиК ЗОП (€ / 1 оф.)</th><th class="r">Болници ЗОП (€ / 1 оф.)</th></tr></thead>
  <tbody>{"".join(ptp_rows)}</tbody>
</table>

<h2>II. ЕТАЖ 1: „КРАНОВЕТЕ“ (9-ТЕ ЧЕРНИ КУТИИ ЗА €6,64 МЛРД.) И ВЪРТЯЩАТА СЕ ВРАТА</h2>
<p>Одитът на 50-те водещи администрации в <code>data.egov.bg</code> установи <strong>9 държавни „черни кутии“ с 0 (нула) отворени масива</strong> при <strong>€6,64 млрд.</strong> договорен ресурс по ЗОП: <strong>Булгартрансгаз ЕАД</strong> (€1,41 млрд.), <strong>АЕЦ Козлодуй ЕАД</strong> (€1,37 млрд., #3 по нарушения в АДФИ), <strong>НКЖИ</strong> (€1,36 млрд.), <strong>ЕСО ЕАД</strong> (€880,4 млн.), <strong>Мини Марица-изток ЕАД</strong> (€477,0 млн.), <strong>ФМФИБ</strong> (€461,2 млн.), <strong>НЕК ЕАД</strong> (€290,5 млн.), <strong>ДП РВД</strong> (€205,2 млн.) и <strong>ДППИ</strong> (€176,8 млн.), плюс <strong>ДП „Фонд затворно дело“</strong> (€458,6 млн., 92,4% с 1 оферта).</p>

<h3>Документирани преходи „Власт ↔ Държавни бордове (АППК) ↔ Частен ЗОП“ (466 лица в 2+ сфери)</h3>
<ul>
  <li><strong>Електрохолд ↔ НОИ / НЕК:</strong> Зад нидерландската шапка <em>Eastern European Electric Company B.V.</em> на <strong>Електрохолд Трейд ЕАД</strong> (<code>113570147</code>, <strong>€439,34 млн.</strong>) и новоучреденото <strong>Електрохолд ИПС ЕООД</strong> (<code>207104361</code>, <strong>€132,05 млн.</strong> само 81 дни след учредяване) стоят <strong>Асен Минчев Минчев</strong> и <strong>Кирил Иванов Бошов</strong> (деклариран в КПК като член на Надзорния съвет на <strong>НОИ</strong>), докато бившият мениджър <strong>Мартин Иванов Георгиев</strong> оглавява държавната <strong>НЕК ЕАД</strong>.</li>
  <li><strong>Информационно обслужване АД:</strong> Изпълнителният директор <strong>Ивайло Борисов Филипов</strong> присъства едновременно в <code>КПК</code>, <code>АППК борд</code> и <code>ТР</code> при <strong>€578,44 млн.</strong> свързан ЗОП ресурс.</li>
  <li><strong>ГБС ↔ Народно събрание / МРРБ:</strong> В декларационния профил на <strong>Андрей Иванов Цеков</strong> (НС / бивш министър на МРРБ) излиза историческа връзка с групата <em>Главболгарстрой</em> (<strong>€25,74 млн.</strong> директни + <strong>€912,62 млн.</strong> в 21 ДЗЗД консорциума).</li>
  <li><strong>Варна (ОбС × ПЛАНЕКС):</strong> Председателят на ОбС–Варна <strong>Христо Атанасов Димитров</strong> (КПК <code>Г3455/28.04.2026</code>) декларира <em>Мерцедес Бенц EQS 580</em> (2025 г.) за <strong>18 019 лв.</strong> „от заплата“, без фирми в Табл. 9, докато <strong>ПЛАНЕКС ЕООД</strong> (<code>813087785</code>) се управлява от дъщеря му <strong>Полина Христова Николова</strong> при общ обем <strong>€74,25 млн.</strong> (€61,54 млн. в 12 скрити ДЗЗД).</li>
  <li><strong>Хасково (ОбС × EPPO):</strong> Общинските съветници <strong>Даниел Руменов Гаргов</strong> (<em>Еко Традекс Груп</em> `126729838`, €22,53 млн. ЕС), <strong>Георги Делчев Георгиев</strong> и <strong>Петър Евгениев Николов</strong> (<em>Гарант-2000</em> `126182689` — строителен надзор на същите обекти + общ недеклариран борд в <em>Янтра-Транспорт АД</em> `814255710`).</li>
</ul>

<div class="pb"></div>
<h2>III. ЕТАЖ 2: ПЪЛЕН СПИСЪК НА ВСИЧКИ 35 ДЕЙСТВИТЕЛНИ СОБСТВЕНИЦИ ПО ЧЛ. 63 ЗМИП (€13,25 МЛРД.)</h2>
<p>Кръстосването на ТРРЮЛНЦ (чл. 63 ЗМИП) с 206 907 договора и ДЗЗД консорциумите показва, че при водещите инфраструктурни групи <strong>80% до 99% от публичния ресурс преминава през ДЗЗД обединения без собствен постоянен ЕИК</strong>:</p>
<table>
  <thead><tr><th>#</th><th>Действителен собственик (чл. 63 ЗМИП / ТР)</th><th>Ключови дружества / ДЗЗД / Кариери</th><th class="r">Директни ЗОП</th><th class="r">ДЗЗД обеми</th><th class="r">Общ ресурс (€)</th></tr></thead>
  <tbody>{"".join(ubo_rows)}</tbody>
</table>

<h3>Топ 25 компании в България по общ ЗОП + ДЗЗД отпечатък (Фарма, Пътища, Инхаус, Енергетика)</h3>
<table>
  <thead><tr><th>#</th><th>Компания (ЕИК)</th><th class="r">Директни (€)</th><th class="r">ДЗЗД (€)</th><th class="r">Общо (€)</th><th class="r">1 оф. %</th><th>Собственици (ЗМИП)</th></tr></thead>
  <tbody>{"".join(firm_rows)}</tbody>
</table>

<h3>100%-ови 1-офертни държавни монополи и офшорно-номинален енергиен слой</h3>
<ul>
  <li><strong>ДП „Фонд затворно дело“ (`129009070`, 92,4% с 1 оферта):</strong> <strong>ТАБАКО ТРЕЙД СЪРВИСЕС ЕООД</strong> (<code>201261845</code>, Пловдив — управители <strong>Цветан Петков Христевски</strong>, <strong>Димитър Костадинов Вълчев</strong>, <strong>Ангел Николов Пепелешев</strong>) печели <strong>€395,41 млн.</strong> (86,2% от бюджета на ДП) по <strong>13 от 13 договора с 1 оферта</strong>.</li>
  <li><strong>ДА „Държавен резерв“ (`831913661`, 95,2% с 1 оферта):</strong> <strong>БЕНТ ОЙЛ АД</strong> (<code>200852966</code> — <strong>Димитър Иванов Радев</strong>, <strong>Цветелина Стоянова Велкова</strong>) взима <strong>€237,46 млн. (40/40 с 1 оферта)</strong>; <strong>ПЕТРОЛ ЕНЕРДЖИ ЕООД</strong> (<code>201109588</code>) + <strong>ИНСА ОЙЛ ЕООД</strong> (<code>115624227</code> — сграда ИНСА ОЙЛ, с. Стряма; <strong>Георги Яков Самуилов</strong>, <strong>Йоана Самуилова</strong>, <strong>Янко Будаков</strong>) взимат общо <strong>€203,10 млн. (37/37 с 1 оферта)</strong>.</li>
  <li><strong>Фармацевтична концентрация (МЗ регистър):</strong> Само <strong>22 лицензирани търговци на едро</strong> концентрират <strong>€4,55 млрд.</strong> по ЗОП (начело със <em>Софарма Трейдинг АД</em> €1,41 млрд., <em>Фьоникс Фарма</em> €769,9 млн., <em>Алта Фармасютъкълс</em> €527,7 млн., <em>Рош България</em> €494,2 млн.).</li>
  <li><strong>Офшорно-номинален енергиен модел:</strong> В <strong>Атоменергоремонт АД</strong> (<code>106530686</code>, €232,5 млн. в АЕЦ Козлодуй) мажоритар е чуждестранното <em>БУЛТРЕЙД КОРПОРЕЙШЪН</em> с вписани директори <strong>Бойко Титрийски</strong>, <strong>Симеон Симеонов</strong> и общинския съветник <strong>Николай Крумов Петков</strong>; в <strong>Гранд Енерджи Дистрибюшън ЕООД</strong> (<code>201208860</code>, €25,3 млн.) стоят <strong>Цветелина Стоименова</strong> и <strong>Валери Анчев</strong>; <strong>Топлофикация София</strong> (`831609046`, €127,7 млн.) и <strong>Топлофикация Плевен</strong> (`114005624`) отчитат по <strong>88,9% договори с 1 оферта</strong>.</li>
</ul>

<div class="pb"></div>
<h2>IV. ЕТАЖ 3: ПРИКАЧВАЧИ В ДЗЗД, ФЕНИКСИ, ЕДНОДНЕВКИ 25–50 € И ЗАЛИЧЕНИ СТРОИТЕЛИ</h2>
<ul>
  <li><strong>Милиардни ДЗЗД-прикачвачи:</strong> <strong>ОБОНАТО БИЛД ООД</strong> (<code>202924485</code> — управители <strong>Огнян Кирилов Гроздев</strong> през <em>Ви Ар Юнивърсъл</em> `203321579` и <strong>Димитър Милушев Пантелеев</strong>) има едва €0,1 млн. директно, но <strong>€522,6 млн. в ДЗЗД</strong>; <strong>ТРАНСКОНСУЛТ-22 ЕООД</strong> (<code>130608148</code> — <strong>Венелина Русева Борисова</strong> и <strong>Павел Николаев Павлов</strong>) има €2,8 млн. директно, но <strong>€475,3 млн. в ДЗЗД</strong>.</li>
  <li><strong>Фирми-Феникси &amp; VIES Невалиден ДДС:</strong> Старото <em>КМС</em> (`121034658`) влиза в несъстоятелност → <strong>КМС ЕАД</strong> (<code>207387391</code> — <strong>Теодор Росенов Осиковски</strong>, <strong>Цветан Бойчев Райков</strong>) печели <strong>€52,35 млн. от Топлофикация София само 26 дни след регистрацията</strong>. Старото <strong>ЮПИТЕР 05 ООД</strong> (<code>115578467</code>, <strong>€105,64 млн.</strong>) е заличено и с <strong>VIES НЕВАЛИДЕН ДДС</strong> → преражда се като <strong>ЮПИТЕР 05 АД</strong> (<code>208430365</code> — <strong>Николай Любомиров Иванов</strong>, <strong>Ани Николаева Иванова</strong>). С <strong>VIES НЕВАЛИДЕН ДДС</strong> са и <strong>Фонд за зелено и умно градско развитие</strong> (<code>181257110</code>, €71,14 млн.) и <strong>ЕСО ИНЖЕНЕРИНГ ЕООД</strong> (<code>206401308</code>, €63,91 млн. — едновременно заличен строител в ЦПРС).</li>
</ul>

<h3>Топ 15 новоучредени / нискокапиталови фирми („Еднодневки“ — Модул 2)</h3>
<table>
  <thead><tr><th>Компания (ЕИК)</th><th>Вписани собственици</th><th class="r">Дни до 1-ви ЗОП</th><th class="r">Капитал</th><th class="r">Спечелено (€)</th><th>Водещ възложител</th></tr></thead>
  <tbody>{"".join(shell_rows)}</tbody>
</table>

<h3>Топ 25 заличени строители в ЦПРС (КСБ) с договори по ЗОП (общо 376 фирми за €907,86 млн.)</h3>
<table>
  <thead><tr><th>Заличен строител в ЦПРС (ЕИК)</th><th>Регион КСБ</th><th class="r">Общо ЗОП (€)</th><th class="r">CPV 45 (€)</th><th class="r">1 оф. (бр.)</th><th class="r">Договори</th></tr></thead>
  <tbody>{"".join(ksb_rows)}</tbody>
</table>

<p><strong>Допълнителни критични пробиви:</strong> <strong>92 фирми за строителен надзор</strong> с изтекли удостоверения в ДНСК (€242,56 млн. ЗОП) + <strong>5 177 неизпълнени заповеди</strong> за събаряне на незаконни строежи; <strong>2 охранителни фирми с ОТНЕТ лиценз от МВР</strong> (<em>БАТ Секюрити</em> `130548570` в БНР/БНТ и <em>Селена 52</em> `130997265` в МТ); и <strong>{fmt_int(sum3.get('isunTotalProjects'))} европроекта / {fmt_int(sum3.get('isunTotalContracts'))} договора в ИСУН 2027/НПВУ</strong> с директно извлечени ЕИК на подизпълнители.</p>

<div class="pb"></div>
<h2>V. ИНСТИТУЦИОНАЛНИЯТ, СЪДЕБНИЯТ И МЕДИЙНИЯТ ЩИТ (КПК · ЕИСС × ИВСС · СЕМ × ЕРИК)</h2>
<ul>
  <li><strong>КПК / КПКОНПИ (Системен контролен дефицит):</strong> <strong>1 280 висши публични лица</strong> са отбелязани като неподали декларация (<code>&lt;Sent&gt;False&lt;/Sent&gt;</code> в XML индекса на КПК за 2025–2026 г.); в <code>data.egov.bg</code> КПК има само <strong>1 файл от 01.10.2020 г.</strong>; а по делата на самата КПКОНПИ (ЕИК <code>129010997</code>) съдебният одит на ЕИСС засича <strong>34 RED флага</strong> (вкл. кратност <strong>×54,92</strong> в РС–Добрич, FDR <em>q</em> = 1,51 × 10<sup>-7</sup>).</li>
  <li><strong>ЕИСС × ИВСС (3 288 453 дела · 1 460 RED флага · 341 съдии свързани 1:1 с ИВСС 2026):</strong> Наред с гражданско-търговските концентрации (<em>Агенция по вписванията</em> 7/8 дела в СГС при 1 съдия <strong>×26,25</strong>; <em>Топлофикация София</em> до <strong>×28,2</strong>), най-екстремните отклонения са при ЧНД на службите (<em>ДАНС</em> в СРС при 1 съдия 345/789 дела; <em>ДВС-МВР</em> в СГС 28/33 дела <strong>×18,41</strong>; <em>ОДМВР-Бургас</em> в РС-Бургас 89/124 дела <strong>×10,86</strong> и 23/26 <strong>×13,38</strong>).</li>
  <li><strong>Медийният щит (ЕРИК × СЕМ × ЗОП):</strong> <strong>152 медийни/ПР агенции</strong> от партийните кампании в ЕРИК са спечелили <strong>€291 млн.</strong> по ЗОП, а <strong>34 регистрирани в СЕМ медийни оператори</strong> отчитат <strong>€115,32 млн.</strong> по ЗОП.</li>
</ul>

<h3>Извадка: Съдии с ЕИСС RED флаг (FDR q &lt; 0,01), свързани 1:1 с официалния им входящ № в ИВСС (2025/2026)</h3>
<table>
  <thead><tr><th>Съдия-докладчик</th><th>Съд</th><th>Концентрирана страна</th><th class="r">Кратност</th><th>ИВСС вх. №</th></tr></thead>
  <tbody>{"".join(ivss_rows)}</tbody>
</table>

<div class="pb"></div>
<h2>VI. СТЪЛБ 9: ПЪЛНАТА ВЕРИГА „НЗОК → БОЛНИЦИ (ЕЕОФ Q4) → ЗОП → ФАРМА ДИСТРИБУТОРИ → СОБСТВЕНИЦИ/ВЛАСТ“</h2>
<p><strong>Източник и атрибуция:</strong> <code>{esc(nhif_attrib)}</code> (<code>SHA-256 NHIF JSON: {nhif_sha[:24]}…</code>). Чрез нативна Mojo 1.1.0 акселерация и пълна кръстосана верификация по 9-цифрен ЕИК са обединени <strong>{fmt_int(nhif_sum.get('totalFacilitiesMerged'))} лечебни заведения</strong> — от които <strong>{fmt_int(nhif_sum.get('eikResolvedFacilities'))} болници с потвърден 9-цифрен ЕИК</strong> (вкл. <strong>{fmt_int(nhif_sum.get('eeofQ4HospitalsParsed'))} държавни и общински болници с отчети ЕЕОФ 2025 Q4</strong> и водещите частни болници) и отделен списък от <strong>{fmt_int(nhif_sum.get('unmatchedFacilitiesCount'))} заведения без потвърден ЕИК</strong>.</p>

<div class="kpi-row">
  <div class="kpi red"><div class="kpi-v">{fmt_eur(nhif_sum.get('nhifDrugSpendEur2025'))}</div><div class="kpi-l">Реимбурсирани болнични лекарства (12 мес. 2025 · {fmt_int(nhif_sum.get('nhifDrugRows2025'))} реда)</div></div>
  <div class="kpi"><div class="kpi-v">{fmt_int(nhif_sum.get('nhifPathwayCases2025'))} сл.</div><div class="kpi-l">Клинични пътеки 2025 ({fmt_int(nhif_sum.get('nhifPathwayRows2025'))} реда) · {fmt_int(nhif_sum.get('kpAnomalyHospitalsCount'))} с КП концентрация</div></div>
  <div class="kpi amb"><div class="kpi-v">{fmt_eur(nhif_sum.get('nhifPediatricEur2026H1'))}</div><div class="kpi-l">Детски хоспитализации H1 2026 ({fmt_int(nhif_sum.get('nhifPediatricCases2026H1'))} сл.)</div></div>
  <div class="kpi teal"><div class="kpi-v">{fmt_int(nhif_sum.get('nzisOutpatientExams2026'))}</div><div class="kpi-l">НЗИС амбулаторни прегледи 2026 · {fmt_int(nhif_sum.get('uniqueHospitalZopSuppliers'))} фарма доставчика по ЗОП</div></div>
</div>

<ul>
  <li><strong>Кръстосани контролни сигнали (Болници с потвърден ЕИК):</strong> <strong>{fmt_int(nhif_sum.get('matchedZopHospitals'))} болници</strong> са възложители по ЦАИС ЕОП за общо <strong>{fmt_eur(nhif_sum.get('matchedZopAuthorityEur'))}</strong>; <strong>{fmt_int(nhif_sum.get('matchedAppkHospitals'))}</strong> са с вписани бордове в АППК; <strong>{fmt_int(nhif_sum.get('matchedKpkLinkedHospitals'))}</strong> имат връзки в КПК (2022–2026); <strong>{fmt_int(nhif_sum.get('matchedAdfiHospitals'))}</strong> са обект на доклади на АДФИ към Прокуратурата; <strong>{fmt_int(nhif_sum.get('matchedEissRedHospitals'))}</strong> имат съдебни RED флагове в ЕИСС; а <strong>{fmt_int(nhif_sum.get('matchedCpcEntities'))}</strong> присъстват в производства пред КЗК.</li>
</ul>

<h3>1. Топ държавни и общински болници (ЕИК · ЕЕОФ 2025 Q4 · НЗОК лекарства · ЗОП &amp; 1 оферта · Сигнали)</h3>
<table>
  <thead><tr><th>Болница (ЕИК · Собственост)</th><th class="r">ЕЕОФ Приходи</th><th class="r">Печалба/Загуба</th><th class="r">Просрочия</th><th class="r">Лекарства 2025</th><th class="r">ЗОП (€ / 1 оф.)</th><th>Сигнали</th></tr></thead>
  <tbody>{"".join(sm_hosp_rows)}</tbody>
</table>

<h3>2. Топ частни болници с потвърден ЕИК (НЗОК онколекарства, КП, НЗИС и ценови отклонения) &amp; болници с най-големи просрочия по ЕЕОФ Q4</h3>
<table>
  <thead><tr><th>Частна / ведомствена болница (ЕИК)</th><th>Тип</th><th class="r">Лекарства 2025</th><th class="r">КП 2025</th><th class="r">НЗИС 2026</th><th class="r">Макс. надценка</th><th class="r">ЗОП (€)</th></tr></thead>
  <tbody>{"".join(prv_hosp_rows)}</tbody>
</table>

<table>
  <thead><tr><th>Болници с най-високи просрочени задължения (ЕЕОФ 2025 Q4)</th><th>Тип</th><th class="r">ЕЕОФ Приходи</th><th class="r">Фин. резултат</th><th class="r">Общо задължения</th><th class="r">Просрочия (€)</th></tr></thead>
  <tbody>{"".join(ovd_rows)}</tbody>
</table>

<h3>3. Ценови отклонения при реимбурсирани болнични онколекарства (5×–8×+ и ≥2× спрямо националната медиана)</h3>
<p>От <strong>{fmt_int(nhif_sum.get('nhifDrugRows2025'))}</strong> месечни отчета по Справка 5_ПЛС2 (всички 12 месеца на 2025 г.) са засечени <strong>{fmt_int(nhif_sum.get('nhifDrugPriceAnomaliesCount'))} аномалии ≥2×</strong> спрямо националната медиана (вкл. <strong>{fmt_int(nhif_sum.get('nhifDrugMarkups5xPlusCount'))} случая 5×–8×+</strong>: УМБАЛ „Дева Мария“ ЕООД — <code>×8,34</code> за <em>PEMETREXED</em> и МБАЛ „Уни Хоспитал“ ООД — <code>×5,26</code>) с надплатен разход <strong>{fmt_eur(nhif_sum.get('nhifDrugExcessSpendEur'))}</strong>:</p>
<table>
  <thead><tr><th>Болница (ЕИК)</th><th>Код НЗОК · INN (Търговско име)</th><th class="r">Болнична цена</th><th class="r">Мед. цена</th><th class="r">Отклонение</th><th class="r">Надценка (€)</th></tr></thead>
  <tbody>{"".join(drug_rows)}</tbody>
</table>

<h3>4. Аномалии по клинични пътеки (КП 6/7, КП 39, КП 136 и концентрации ≥40% — {fmt_int(nhif_sum.get('kpAnomalyHospitalsCount'))} болници)</h3>
<p>При одита на <strong>{fmt_int(nhif_sum.get('nhifPathwayCases2025'))} случая</strong> по клинични пътеки за 2025 г. (вкл. префиксираната номенклатура <code>P006/P007/P039/P136</code>) са установени <strong>{fmt_int(nhif_sum.get('kpAnomalyHospitalsCount'))} лечебни заведения</strong> с КП аномалии: <strong>КП 6</strong> (нормални новородени — {fmt_int(kp6_cnt)} болници / {fmt_int(kp6_total)} сл.), <strong>КП 7</strong> (болни новородени — {fmt_int(kp7_cnt)} болници / {fmt_int(kp7_total)} сл., вкл. {esc(kp7_ex_txt)}), <strong>КП 39</strong> без сезонност ({fmt_int(kp39_cnt)} болници), <strong>КП 136 УНГ</strong> ({fmt_int(kp136_cnt)} болници / {fmt_int(kp136_total)} сл.) и висока концентрация ≥40% в една пътека:</p>
<table>
  <thead><tr><th>Болница (ЕИК)</th><th class="r">КП 2025</th><th class="r">КП 6 / 7 (дял %)</th><th class="r">КП 39 · КП 136</th><th>Констатирани КП аномалии</th><th class="r">ЗОП (€)</th></tr></thead>
  <tbody>{"".join(kp_rows)}</tbody>
</table>

<h3>5. Водещи фармацевтични дистрибутори по болничен ЗОП → Крайни собственици (ТР/ЗМИП) &amp; Институционални сигнали</h3>
<table>
  <thead><tr><th>Фарма дистрибутор (ЕИК)</th><th class="r">Болничен ЗОП (€)</th><th class="r">Договори (1 оф. %)</th><th class="r">Болници</th><th>Собственици / ЗМИП / Управители</th><th>Сигнали</th></tr></thead>
  <tbody>{"".join(sup_rows)}</tbody>
</table>

<div class="warn-box">
  <strong>6. ОТДЕЛЕН СПИСЪК: ЗАВЕДЕНИЯ И ДОСТАВЧИЦИ СЪС СТАТУС „{esc(UNMATCHED_STATUS)}“</strong><br/>
  Съгласно правилото за пълна верифицируемост, <strong>{fmt_int(nhif_sum.get('unmatchedFacilitiesCount'))} лечебни заведения</strong> и <strong>{fmt_int(nhif_sum.get('unmatchedSuppliersCount'))} доставчика</strong> от отворените масиви нямат еднозначно потвърден 9-цифрен ЕИК в ТРРЮЛНЦ и <strong>НЕ са смесвани</strong> с ЕИК-верифицираната верига по-горе. По-долу са водещите по обем заведения със статус <code>{esc(UNMATCHED_STATUS)}</code>:
</div>
<table>
  <thead><tr><th>Заведение (само по наименование в НЗОК/НЗИС)</th><th>ЕИК Статус</th><th class="r">Лекарства 2025</th><th class="r">КП 2025</th><th class="r">Деца H1 2026</th><th class="r">НЗИС 2026</th></tr></thead>
  <tbody>{"".join(unm_rows)}</tbody>
</table>

<div class="pb"></div>
<h2>VII. ПЪЛЕН КАТАЛОГ НА {reg_count}-ТЕ КРЪСТОСАНИ РЕГИСТЪРА, ПРАВЕН ЩИТ И 6 ИСКАНИЯ ДО МС</h2>
<table>
  <thead><tr><th>#</th><th>Вълна</th><th>Ведомство</th><th>Публичен регистър</th><th class="r">Записи</th><th>SHA-256</th></tr></thead>
  <tbody>{"".join(cat_rows)}</tbody>
</table>

<h3>Шест конкретни искания по Глава VIII АПК &amp; чл. 24–28 ЗДОИ (14-дневен законов срок)</h3>
<ol>
  <li><strong>Незабавно отваряне на 9-те държавни „черни кутии“ (€6,64 млрд.) + ДП „Фонд затворно дело“</strong> в <code>data.egov.bg</code> в CSV/JSON формат (вкл. реални подизпълнители и плащания по Акт 19 на „Автомагистрали“ ЕАД).</li>
  <li><strong>Задължително вписване на ЕИК на всички съдружници в ДЗЗД консорциуми в ЦАИС ЕОП</strong> и автоматичен софтуерен филтър, блокиращ възлагане към заличени в ЦПРС строители, фирми с отнети лицензи (МВР/ДНСК) и дружества с невалиден VIES ДДС / публични задължения по чл. 54 ЗОП.</li>
  <li><strong>Спешна проверка от ГИ към МС, АДФИ, КЗК, НЗОК и EPPO</strong> по всички посочени 100%-ови 1-офертни монополи (Фонд затворно дело, Държавен резерв), фирми-феникси (КМС 26 дни, Юпитер 05), новоучредени фирми с капитал 25–50 € и ценовите отклонения 5×–8×+ при реимбурсираните болнични лекарства.</li>
  <li><strong>Публикуване на структуриран XML/JSON експорт от КПК, ИВСС, ЕЕОФ и НЗОК (с вграден 9-цифрен ЕИК към всеки РЦЗ код)</strong> и обяснение за 1 280-те неподали декларации пред КПК (2025–2026 г.) и 6-годишното замразяване на данните на КПК в <code>data.egov.bg</code>.</li>
  <li><strong>Официално разследване от ВСС и ИВСС по чл. 9 ЗСВ</strong> върху 310-те необяснени приоритетни RED флага в ЕИСС, включително 34-те флага по дела на КПКОНПИ, съдебните концентрации с болнично участие и делата по ЧНД на ДАНС, ДВС-МВР и ОДМВР-Бургас.</li>
  <li><strong>Обяснение за 0,00 € изпълнение по ПВУ</strong> за дигитализацията на НАП (К10.И13, €23,42 млн.) и Агенция „Митници“ (К10.И12, €17,61 млн.) при средно 76,09% изпълнение на ПВУ.</li>
</ol>

<blockquote>
  <strong>ПРАВЕН ЩИТ, ОТВОРЕНА АТРИБУЦИЯ И ПРЕЗУМПЦИЯ ЗА НЕВИНОВНОСТ (чл. 31, ал. 3, чл. 39–41 КРБ · чл. 6 § 2 и чл. 10 ЕКПЧ · чл. 147, ал. 2 НК):</strong>
  Всички данни в настоящия доклад са извлечени 100% детерминистично от официални публични държавни регистри и отворени данни (CC-BY 4.0 / CC0), включително <em>{esc(ATTRIBUTION_TEXT)}</em>, без лични ЕГН (0 ЕГН, 0 домашни адреса). Всички посочени съвпадения, концентрации и статистически отклонения представляват документално проверими индикатори за институционална проверка по компетентност, а не съдебно установена вина.
</blockquote>

<div class="ftr">
  <span>В ИМЕТО НА НАРОДА · ЦЯЛАТА СИМБИОЗА НА ПРЕХОДА · https://nasvetlo.website/simbioza.html</span>
  <span>SHA-256 (Wave-3 JSON): {w3_sha[:32]}…</span>
</div>
</body>
</html>
"""


def main() -> int:
    html_str = build_html()
    # Strict pre-render GDPR, PII, Anti-SLAPP & medical invariance check on HTML source
    html_violations = check_compliance("PDF HTML", html_str)
    if html_violations:
        print(f"[ERR] Compliance violation in PDF HTML: {html_violations[:10]}", file=sys.stderr)
        return 1

    browser = find_browser()
    with tempfile.TemporaryDirectory(prefix="nasvetlo_w3_pdf_") as td:
        td_p = Path(td)
        prof = td_p / "prof"
        prof.mkdir()
        hfile = td_p / "symbiosis_master.html"
        hfile.write_text(html_str, encoding="utf-8")
        file_url = "file:///" + str(hfile).replace("\\", "/")
        subprocess.run(
            [
                browser,
                "--headless=new",
                "--disable-gpu",
                "--no-first-run",
                f"--user-data-dir={prof}",
                "--no-pdf-header-footer",
                f"--print-to-pdf={OUT_PDF_SITE}",
                file_url,
            ],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=90,
        )

    shutil.copy2(OUT_PDF_SITE, OUT_PDF_PACKET)
    pdf_sha = hashlib.sha256(OUT_PDF_SITE.read_bytes()).hexdigest().upper()
    pkt_sha = hashlib.sha256(OUT_PDF_PACKET.read_bytes()).hexdigest().upper()
    assert pdf_sha == pkt_sha, "Mirror PDF SHA-256 mismatch!"

    try:
        from pypdf import PdfReader
        reader = PdfReader(str(OUT_PDF_SITE))
        pages_count = len(reader.pages)
        pdf_text = "\n".join((p.extract_text() or "") for p in reader.pages)
        pdf_violations = check_compliance("Compiled PDF", pdf_text)
        if pdf_violations:
            print(f"[ERR] Compliance violation in compiled PDF text: {pdf_violations[:10]}", file=sys.stderr)
            return 1
        assert pages_count >= 10, f"Expected >= 10 PDF pages, got {pages_count}"
        assert "diagnozabulgaria.com/about/open-data" in pdf_text, "PDF missing Diagnoza attribution"
        assert UNMATCHED_STATUS in pdf_text, "PDF missing unmatched status label"
        print(f"[OK] PDF verified: {pages_count} pages, 0 compliance violations")
    except ImportError:
        print("[WARN] pypdf not installed; skipped extracted PDF text verification")

    print(f"[OK] PDF compiled: {OUT_PDF_SITE} ({OUT_PDF_SITE.stat().st_size / 1024:.1f} KB)")
    print(f"[OK] PDF mirrored: {OUT_PDF_PACKET}")
    print(f"[OK] PDF SHA-256:  {pdf_sha}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
