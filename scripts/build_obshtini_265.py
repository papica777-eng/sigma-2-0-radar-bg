#!/usr/bin/env python3
"""NAsvetlo — 265 Bulgarian Municipalities Forensic Aggregator (Zero AI Tokens).

Streams the full 206,907-contract CAIS EOP dataset (contracts.csv), joins with
authorities_index.json and live ADFI Prosecutor reports (nasvetlo_adfi_prosecutor.json),
and generates:
  1. docs/data/nasvetlo_obshtini_index.json  (lightweight client index for /obshtini.html)
  2. src/data/obshtini_265_full.json         (full SSG build data for 265 /obshtina/<slug>.html pages)
"""
from __future__ import annotations

import csv
import datetime as dt
import hashlib
import json
import re
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DOCS_DATA = ROOT / "docs" / "data"
SRC_DATA = ROOT / "src" / "data"

AUTH_INDEX_PATH = DOCS_DATA / "authorities_index.json"
ADFI_JSON_PATH = DOCS_DATA / "nasvetlo_adfi_prosecutor.json"
CONTRACTS_CSV = Path(
    r"C:\Users\papic\Desktop\LEGAL_AND_CIVIL_DOSSIERS\SIGMA_2_0_CORRUPTION_AUDIT\raw_api\contracts.csv"
)

OUT_INDEX_JSON = DOCS_DATA / "nasvetlo_obshtini_index.json"
OUT_FULL_JSON = SRC_DATA / "obshtini_265_full.json"

BG_TO_LAT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ж": "zh",
    "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n",
    "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f",
    "х": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sht", "ъ": "a", "ь": "y",
    "ю": "yu", "я": "ya",
}


def translit_slug(text: str) -> str:
    s = (text or "").lower().strip()
    # Strip "община", "град", "гр.", "с." prefixes for clean URL slugs
    s = re.sub(r"^столична\s+община$", "sofiya-stolichna", s)
    s = re.sub(r"^община[\s\-–—]+", "", s)
    s = re.sub(r"^(гр\.|град|с\.)\s*", "", s)
    out = []
    for ch in s:
        if ch in BG_TO_LAT:
            out.append(BG_TO_LAT[ch])
        elif ch.isalnum():
            out.append(ch)
        else:
            out.append("-")
    slug = re.sub(r"-+", "-", "".join(out)).strip("-")
    return slug or "obshtina"


def pretty_muni_name(raw_name: str) -> str:
    s = re.sub(r"\s+", " ", (raw_name or "").strip())
    s = re.sub(r"^ОБЩИНА\s*[-–—]\s*", "ОБЩИНА ", s, flags=re.I)
    if s.upper() == "СТОЛИЧНА ОБЩИНА":
        return "Столична община"
    # Title-case Bulgarian municipality name cleanly
    words = s.split(" ")
    titled = []
    for i, w in enumerate(words):
        lw = w.lower()
        if i == 0 and lw == "община":
            titled.append("Община")
        elif lw in ("на", "и", "при", "под", "край", "град", "гр.", "с."):
            titled.append(lw)
        elif "-" in w:
            titled.append("-".join(p.capitalize() for p in w.split("-")))
        else:
            titled.append(w.capitalize())
    return " ".join(titled)


def _clean_settlement(raw: str) -> str:
    s = re.sub(r"\s+", " ", (raw or "").strip())
    s = re.sub(r"\b(гр|с)\.\s*", r"\1. ", s, flags=re.I)
    return s.strip()


def _truncate_words(text: str, max_len: int = 185) -> str:
    s = re.sub(r"\s+", " ", (text or "").strip())
    if len(s) <= max_len:
        return s
    cut = s[:max_len].rsplit(" ", 1)[0].rstrip(" ,;:-–—„“\"'")
    return (cut or s[:max_len].rstrip()) + "…"


def _clean_contractor_name(raw: str) -> str:
    s = re.sub(r"\s+", " ", (raw or "").strip())
    # Deduplicate repeated legal forms like "ДЗЗД ДЗЗД"
    s = re.sub(r"\b(ДЗЗД)(\s+\1)+\b", r"\1", s, flags=re.I)
    return s or "Неизвестен изпълнител"


BANK_RE = re.compile(
    r"БАНК|УНИКРЕДИТ|ДСК\b|\bОББ\b|\bПИБ\b|\bЦКБ\b|\bБАКБ\b|\bББР\b|ЮРОБАНК|ПРОКРЕДИТ|ИНВЕСТБАНК|АЛИАНЦ|ФОНД\s+ФЛАГ|ФОНД\s+ЗА\s+ОРГАНИТЕ\s+НА\s+МЕСТНОТО",
    re.I,
)


def _is_bank_or_credit(name: str) -> bool:
    return bool(BANK_RE.search(name or ""))


def main() -> int:
    if not AUTH_INDEX_PATH.exists():
        print(f"[ERR] Missing {AUTH_INDEX_PATH}", file=sys.stderr)
        return 1
    if not CONTRACTS_CSV.exists():
        print(f"[ERR] Missing {CONTRACTS_CSV}", file=sys.stderr)
        return 1

    auth_raw = json.loads(AUTH_INDEX_PATH.read_text(encoding="utf-8"))
    fields = auth_raw["fields"]
    idx = {f: i for i, f in enumerate(fields)}

    munis: dict[str, dict[str, Any]] = {}
    for row in auth_raw["rows"]:
        t = str(row[idx["type"]] or "").strip().lower()
        name = str(row[idx["name"]] or "").strip()
        eik = str(row[idx["eik"]] or "").strip()
        if t != "община":
            continue
        # Exclude sub-units with 13-digit branch EIKs (e.g. municipal kindergartens/districts)
        # Keep true 9-digit municipalities (all 265 BG municipalities have 9-digit EIKs)
        if len(eik) != 9:
            continue
        munis[eik] = {
            "eik": eik,
            "rawName": name,
            "name": pretty_muni_name(name),
            "settlement": _clean_settlement(str(row[idx["settlement"]] or "")),
            "region": str(row[idx["region"]] or "").strip(),
            "indexSpentEur": round(float(row[idx["spentEur"]] or 0.0), 2),
            "indexContracts": int(row[idx["contracts"]] or 0),
            "indexSuppliers": int(row[idx["suppliers"]] or 0),
            "linkedOfficials": int(row[idx["linkedCount"]] or 0),
            "ownHits": int(row[idx["ownHits"]] or 0),
            "riskScore": int(row[idx["riskScore"]] or 0),
        }

    # Build deterministic unique slugs (append region slug on duplicate municipality names like Бяла)
    slug_counts: dict[str, int] = defaultdict(int)
    for m in munis.values():
        m["_baseSlug"] = translit_slug(m["name"])
        slug_counts[m["_baseSlug"]] += 1

    used_slugs: set[str] = set()
    for m in sorted(munis.values(), key=lambda x: (-x["indexSpentEur"], x["eik"])):
        base = m["_baseSlug"]
        if slug_counts[base] > 1 and m["region"]:
            cand = f"{base}-{translit_slug(m['region'])}"
        else:
            cand = base
        if cand in used_slugs:
            cand = f"{cand}-{m['eik'][-4:]}"
        used_slugs.add(cand)
        m["slug"] = cand
        del m["_baseSlug"]

    # Stream full contracts.csv to compute exact single-offer, EU funds, DZZD, Top contractors, Top contracts, Yearly totals
    per_muni_stats: dict[str, dict[str, Any]] = {}
    per_muni_contractors: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    per_muni_top_single: dict[str, list[dict[str, Any]]] = defaultdict(list)
    per_muni_top_all: dict[str, list[dict[str, Any]]] = defaultdict(list)
    per_muni_years: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))

    for eik in munis:
        per_muni_stats[eik] = {
            "spentEur": 0.0,
            "contracts": 0,
            "singleOfferEur": 0.0,
            "singleOfferCount": 0,
            "knownBidsCount": 0,
            "euFundedEur": 0.0,
            "euFundedCount": 0,
            "dzzdEur": 0.0,
            "dzzdCount": 0,
            "directNegotiationEur": 0.0,
            "directNegotiationCount": 0,
        }

    total_muni_rows = 0
    with CONTRACTS_CSV.open("r", encoding="utf-8", errors="replace", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            aeik = (row.get("authority_eik") or "").strip()
            if aeik not in munis:
                continue
            total_muni_rows += 1
            st = per_muni_stats[aeik]

            try:
                val = float(row.get("value_eur") or 0.0)
            except ValueError:
                val = 0.0
            if val < 0:
                val = 0.0

            bids_raw = (row.get("bids_received") or "").strip()
            bids = int(bids_raw) if bids_raw.isdigit() else None
            eu = (row.get("eu_funded") or "").strip() == "1"
            kind = (row.get("kind") or "").strip().lower()
            is_dzzd = kind == "consortium" or "ДЗЗД" in (row.get("contractor") or "").upper()
            proc = (row.get("procedure") or "").strip()
            is_direct = "пряко" in proc.lower() or "без предварително" in proc.lower()
            signed_at = (row.get("signed_at") or "").strip()[:10]
            year = signed_at[:4] if len(signed_at) >= 4 and signed_at[:4].isdigit() else ""

            st["spentEur"] += val
            st["contracts"] += 1
            if bids is not None and bids >= 1:
                st["knownBidsCount"] += 1
                if bids == 1:
                    st["singleOfferEur"] += val
                    st["singleOfferCount"] += 1
            if eu:
                st["euFundedEur"] += val
                st["euFundedCount"] += 1
            if is_dzzd:
                st["dzzdEur"] += val
                st["dzzdCount"] += 1
            if is_direct:
                st["directNegotiationEur"] += val
                st["directNegotiationCount"] += 1
            if year and "2019" <= year <= "2026":
                per_muni_years[aeik][year] += val

            # Contractor aggregation
            ceik = (row.get("contractor_eik") or "").strip()
            cname = _clean_contractor_name(row.get("contractor") or "")
            ckey = ceik if ceik else cname.upper()[:64]
            cdict = per_muni_contractors[aeik]
            if ckey not in cdict:
                cdict[ckey] = {
                    "eik": ceik,
                    "name": cname,
                    "isDzzd": is_dzzd,
                    "isBank": _is_bank_or_credit(cname),
                    "eur": 0.0,
                    "contracts": 0,
                    "singleOfferCount": 0,
                    "singleOfferEur": 0.0,
                }
            crec = cdict[ckey]
            crec["eur"] += val
            crec["contracts"] += 1
            if is_dzzd:
                crec["isDzzd"] = True
            if bids == 1:
                crec["singleOfferCount"] += 1
                crec["singleOfferEur"] += val

            # Keep candidate top contracts (trim periodically to stay memory-lean)
            c_item = {
                "unp": (row.get("unp") or "").strip(),
                "subject": _truncate_words(row.get("subject") or "", 185),
                "contractor": _truncate_words(cname, 110),
                "contractorEik": ceik,
                "eur": round(val, 2),
                "date": signed_at,
                "bids": bids,
                "euFunded": eu,
                "isDzzd": is_dzzd,
                "procedure": _truncate_words(proc, 80),
            }
            if bids == 1:
                lst = per_muni_top_single[aeik]
                lst.append(c_item)
                if len(lst) > 24:
                    lst.sort(key=lambda x: x["eur"], reverse=True)
                    del lst[8:]
            lst_all = per_muni_top_all[aeik]
            lst_all.append(c_item)
            if len(lst_all) > 24:
                lst_all.sort(key=lambda x: x["eur"], reverse=True)
                del lst_all[8:]

    # Cross-link live ADFI Prosecutor reports by municipality EIK
    adfi_by_eik: dict[str, list[dict[str, Any]]] = defaultdict(list)
    if ADFI_JSON_PATH.exists():
        adfi_data = json.loads(ADFI_JSON_PATH.read_text(encoding="utf-8"))
        for r in adfi_data.get("reports", []):
            eik = (r.get("eik") or "").strip()
            if eik in munis:
                adfi_by_eik[eik].append({
                    "code": r.get("code", ""),
                    "dateBg": r.get("dateBg", ""),
                    "dateIso": r.get("dateIso", ""),
                    "daysSince": r.get("daysSince", 0),
                    "basis": r.get("basis", ""),
                    "isProsecutor": bool(r.get("isProsecutor")),
                    "pdfUrl": r.get("pdfUrl", ""),
                })

    # Assemble final records sorted by total ZOP spend desc
    full_records: list[dict[str, Any]] = []
    for eik, m in munis.items():
        st = per_muni_stats[eik]
        spent = round(st["spentEur"], 2) if st["contracts"] > 0 else m["indexSpentEur"]
        contracts = st["contracts"] if st["contracts"] > 0 else m["indexContracts"]
        single_eur = round(st["singleOfferEur"], 2)
        single_cnt = st["singleOfferCount"]
        single_pct_val = round((single_eur / spent * 100.0), 1) if spent > 0 else 0.0
        single_pct_cnt = round((single_cnt / st["knownBidsCount"] * 100.0), 1) if st["knownBidsCount"] > 0 else 0.0
        eu_eur = round(st["euFundedEur"], 2)
        eu_pct = round((eu_eur / spent * 100.0), 1) if spent > 0 else 0.0
        dzzd_eur = round(st["dzzdEur"], 2)

        contractors_sorted = sorted(
            per_muni_contractors[eik].values(), key=lambda x: x["eur"], reverse=True
        )
        unique_suppliers = len(contractors_sorted) or m["indexSuppliers"]
        top3_eur = sum(c["eur"] for c in contractors_sorted[:3])
        top3_share_pct = round((top3_eur / spent * 100.0), 1) if spent > 0 else 0.0

        top_contractors = [
            {
                "eik": c["eik"],
                "name": c["name"],
                "isDzzd": c["isDzzd"],
                "isBank": bool(c.get("isBank")),
                "eur": round(c["eur"], 2),
                "sharePct": round((c["eur"] / spent * 100.0), 1) if spent > 0 else 0.0,
                "contracts": c["contracts"],
                "singleOfferCount": c["singleOfferCount"],
                "singleOfferEur": round(c["singleOfferEur"], 2),
            }
            for c in contractors_sorted[:8]
        ]

        top_single = sorted(per_muni_top_single[eik], key=lambda x: x["eur"], reverse=True)[:6]
        top_all = sorted(per_muni_top_all[eik], key=lambda x: x["eur"], reverse=True)[:6]
        featured_contracts = top_single if len(top_single) >= 3 else top_all

        years_list = [
            {"year": y, "eur": round(per_muni_years[eik].get(y, 0.0), 2)}
            for y in ("2020", "2021", "2022", "2023", "2024", "2025", "2026")
            if per_muni_years[eik].get(y, 0.0) > 0
        ]

        adfi_list = sorted(adfi_by_eik.get(eik, []), key=lambda x: x["dateIso"] or "", reverse=True)
        adfi_pros_count = sum(1 for a in adfi_list if a["isProsecutor"])

        # Civic OECD/EC 15% single-bid price premium benchmark (transparent methodology)
        est_premium_eur = round(single_eur * 0.15, 2)
        civic_equiv = {
            "estPremiumEur": est_premium_eur,
            "ambulances": int(est_premium_eur // 120000),
            "kindergartens": round(est_premium_eur / 1500000.0, 1),
            "roadKm": round(est_premium_eur / 350000.0, 1),
        }

        # Composite municipal transparency/concentration risk (0-100, deterministic)
        comp_risk = min(
            100,
            int(
                round(
                    min(40, single_pct_val * 0.55)
                    + min(25, top3_share_pct * 0.35)
                    + min(15, m["linkedOfficials"] * 2.5)
                    + min(20, adfi_pros_count * 10)
                )
            ),
        )

        full_records.append({
            "slug": m["slug"],
            "eik": eik,
            "name": m["name"],
            "rawName": m["rawName"],
            "settlement": m["settlement"],
            "region": m["region"],
            "spentEur": spent,
            "contracts": contracts,
            "suppliers": unique_suppliers,
            "singleOfferEur": single_eur,
            "singleOfferCount": single_cnt,
            "singleOfferValuePct": single_pct_val,
            "singleOfferCountPct": single_pct_cnt,
            "euFundedEur": eu_eur,
            "euFundedPct": eu_pct,
            "dzzdEur": dzzd_eur,
            "dzzdCount": st["dzzdCount"],
            "directNegotiationEur": round(st["directNegotiationEur"], 2),
            "top3SharePct": top3_share_pct,
            "linkedOfficials": m["linkedOfficials"],
            "ownHits": m["ownHits"],
            "adfiTotalCount": len(adfi_list),
            "adfiProsecutorCount": adfi_pros_count,
            "municipalRiskScore": comp_risk,
            "civicEquiv": civic_equiv,
            "topContractors": top_contractors,
            "featuredContracts": featured_contracts,
            "yearlySpend": years_list,
            "adfiReports": adfi_list[:10],
        })

    full_records.sort(key=lambda x: x["spentEur"], reverse=True)
    for rank, rec in enumerate(full_records, start=1):
        rec["rankBySpend"] = rank

    # Also compute rank by single-offer value share (for municipalities >= 1M EUR)
    by_single = sorted(full_records, key=lambda x: x["singleOfferValuePct"], reverse=True)
    for r_idx, rec in enumerate(by_single, start=1):
        rec["rankBySingleOfferPct"] = r_idx

    total_spent = round(sum(r["spentEur"] for r in full_records), 2)
    total_single = round(sum(r["singleOfferEur"] for r in full_records), 2)
    total_single_cnt = sum(r["singleOfferCount"] for r in full_records)
    total_contracts = sum(r["contracts"] for r in full_records)
    total_eu = round(sum(r["euFundedEur"] for r in full_records), 2)
    total_dzzd = round(sum(r["dzzdEur"] for r in full_records), 2)
    munis_with_adfi_pros = sum(1 for r in full_records if r["adfiProsecutorCount"] > 0)
    regions = sorted({r["region"] for r in full_records if r["region"]})

    summary = {
        "totalMunicipalities": len(full_records),
        "totalRegions": len(regions),
        "totalSpentEur": total_spent,
        "totalContracts": total_contracts,
        "totalSingleOfferEur": total_single,
        "totalSingleOfferCount": total_single_cnt,
        "singleOfferSharePct": round((total_single / total_spent * 100.0), 1) if total_spent > 0 else 0.0,
        "totalEuFundedEur": total_eu,
        "totalDzzdEur": total_dzzd,
        "municipalitiesWithAdfiProsecutor": munis_with_adfi_pros,
        "estNationalSingleBidPremiumEur": round(total_single * 0.15, 2),
        "streamedContractRows": total_muni_rows,
    }

    now_utc = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    today_iso = dt.date.today().isoformat()

    index_items = [
        {
            "slug": r["slug"],
            "eik": r["eik"],
            "name": r["name"],
            "region": r["region"],
            "rankBySpend": r["rankBySpend"],
            "spentEur": r["spentEur"],
            "contracts": r["contracts"],
            "suppliers": r["suppliers"],
            "singleOfferEur": r["singleOfferEur"],
            "singleOfferValuePct": r["singleOfferValuePct"],
            "euFundedEur": r["euFundedEur"],
            "top3SharePct": r["top3SharePct"],
            "linkedOfficials": r["linkedOfficials"],
            "adfiProsecutorCount": r["adfiProsecutorCount"],
            "municipalRiskScore": r["municipalRiskScore"],
            "topContractor": r["topContractors"][0]["name"] if r["topContractors"] else "",
            "topContractorEur": r["topContractors"][0]["eur"] if r["topContractors"] else 0.0,
        }
        for r in full_records
    ]

    canonical_bytes = json.dumps(
        {"summary": summary, "municipalities": index_items},
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    digest = hashlib.sha256(canonical_bytes).hexdigest()

    index_payload = {
        "schemaVersion": "1.0.0",
        "generatedAtUtc": now_utc,
        "asOfDate": today_iso,
        "sha256": digest,
        "summary": summary,
        "regions": regions,
        "municipalities": index_items,
    }

    full_payload = {
        "schemaVersion": "1.0.0",
        "generatedAtUtc": now_utc,
        "asOfDate": today_iso,
        "sha256": digest,
        "summary": summary,
        "regions": regions,
        "municipalities": full_records,
    }

    SRC_DATA.mkdir(parents=True, exist_ok=True)
    OUT_INDEX_JSON.write_text(json.dumps(index_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    OUT_FULL_JSON.write_text(json.dumps(full_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Sync /obshtini.html + all 265 /obshtina/<slug>.html URLs into docs/sitemap.xml cleanly
    sitemap_path = ROOT / "docs" / "sitemap.xml"
    if sitemap_path.exists():
        sm_text = sitemap_path.read_text(encoding="utf-8")
        # Remove previous auto-generated obshtini block if present
        sm_text = re.sub(
            r"\s*<!-- OBSHTINI_265_START -->.*?<!-- OBSHTINI_265_END -->\s*",
            "\n",
            sm_text,
            flags=re.S,
        )
        muni_urls = [
            f"  <url><loc>https://nasvetlo.website/obshtini.html</loc><lastmod>{today_iso}</lastmod><changefreq>weekly</changefreq><priority>0.95</priority></url>"
        ]
        for r in full_records:
            prio = "0.85" if r["rankBySpend"] <= 30 else "0.75"
            muni_urls.append(
                f"  <url><loc>https://nasvetlo.website/obshtina/{r['slug']}.html</loc><lastmod>{today_iso}</lastmod><changefreq>weekly</changefreq><priority>{prio}</priority></url>"
            )
        block = "\n  <!-- OBSHTINI_265_START -->\n" + "\n".join(muni_urls) + "\n  <!-- OBSHTINI_265_END -->\n</urlset>"
        sm_text = sm_text.replace("</urlset>", block, 1)
        sitemap_path.write_text(sm_text, encoding="utf-8")

    print(
        f"[OK] Built {len(full_records)} Bulgarian municipalities across {len(regions)} regions!\n"
        f"     Streamed municipal contracts: {total_muni_rows:,} | Total ZOP: €{total_spent:,.2f}\n"
        f"     Single-offer (1 bid): €{total_single:,.2f} ({summary['singleOfferSharePct']}%, {total_single_cnt:,} contracts)\n"
        f"     EU-funded: €{total_eu:,.2f} | DZZD consortia: €{total_dzzd:,.2f}\n"
        f"     Municipalities with ADFI->Prosecutor reports: {munis_with_adfi_pros}\n"
        f"     Index JSON: {OUT_INDEX_JSON} ({OUT_INDEX_JSON.stat().st_size:,} bytes)\n"
        f"     Full SSG JSON: {OUT_FULL_JSON} ({OUT_FULL_JSON.stat().st_size:,} bytes)\n"
        f"     SHA-256: {digest}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
