#!/usr/bin/env python3
"""NAsvetlo — Top 500 Public Procurement Companies + Political/UBO/DZZD Dossiers (Zero AI Tokens).

Streams all 206,907 contracts from contracts.csv, cross-references:
  - Art. 63 AMLA Beneficial Owners (UBO) & Party Donors from nasvetlo_network_graph.json
  - 571 Politically Connected Officials (KPK declarations) from officials_all.json
  - Hidden DZZD Consortium Shadow Multipliers from sigma3_macro.json
  - 265 Municipality slugs from nasvetlo_obshtini_index.json (bidirectional links!)
  - Verified ADFI Prosecutor dossiers from nasvetlo_adfi_prosecutor.json

Outputs:
  1. docs/data/nasvetlo_firmi_index.json  (client search index for /firmi.html)
  2. src/data/firmi_500_full.json         (full SSG build payload for 500 /firma/<eik>.html pages)
  3. Updates docs/sitemap.xml with /firmi.html + all 500 /firma/<eik>.html URLs.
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

CONTRACTS_CSV = Path(
    r"C:\Users\papic\Desktop\LEGAL_AND_CIVIL_DOSSIERS\SIGMA_2_0_CORRUPTION_AUDIT\raw_api\contracts.csv"
)
MACRO_JSON = DOCS_DATA / "sigma3_macro.json"
GRAPH_JSON = DOCS_DATA / "nasvetlo_network_graph.json"
OFFICIALS_JSON = DOCS_DATA / "officials_all.json"
OBSHTINI_INDEX_JSON = DOCS_DATA / "nasvetlo_obshtini_index.json"
ADFI_JSON = DOCS_DATA / "nasvetlo_adfi_prosecutor.json"

OUT_INDEX_JSON = DOCS_DATA / "nasvetlo_firmi_index.json"
OUT_FULL_JSON = SRC_DATA / "firmi_500_full.json"

# Always include verified forensic spotlight EIKs regardless of raw direct-spend rank
PINNED_EIKS = {
    "131147421",  # ЕСКО ИНЖЕНЕРИНГ АД (АЕЦ Козлодуй АДФИ)
    "206247340",  # ДЖИ СИ АР АД (АЕЦ Козлодуй АДФИ / Богомил Манчев)
}

TARGET_COUNT = 500


def _load_json(path: Path) -> Any:
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def _truncate_words(text: str, max_len: int = 185) -> str:
    s = re.sub(r"\s+", " ", (text or "").strip())
    if len(s) <= max_len:
        return s
    cut = s[:max_len].rsplit(" ", 1)[0].rstrip(" ,;:-–—„“\"'")
    return (cut or s[:max_len].rstrip()) + "…"


def _clean_name(raw: str, fallback: str) -> str:
    s = re.sub(r"\s+", " ", (raw or "").strip())
    s = re.sub(r"\b(ДЗЗД)(\s+\1)+\b", r"\1", s, flags=re.I)
    return s or fallback


def main() -> int:
    if not CONTRACTS_CSV.exists():
        print(f"[ERR] Missing {CONTRACTS_CSV}", file=sys.stderr)
        return 1

    # 1. Load municipality EIK -> slug map for bidirectional linking
    obs_idx = _load_json(OBSHTINI_INDEX_JSON)
    muni_slug_by_eik: dict[str, str] = {
        str(m["eik"]): str(m["slug"])
        for m in obs_idx.get("municipalities", [])
        if m.get("eik") and m.get("slug")
    }

    # 2. Load DZZD consortium hubs from sigma3_macro.json
    macro = _load_json(MACRO_JSON)
    dzzd_hub_by_eik: dict[str, dict[str, Any]] = {}
    for h in macro.get("cartelEngine", {}).get("consortiumHubs", []):
        eik = str(h.get("eik") or "").strip()
        if eik:
            dzzd_hub_by_eik[eik] = {
                "consortiumCount": int(h.get("consortiumCount") or 0),
                "consortiumEur": round(float(h.get("consortiumEur") or 0.0), 2),
                "shadowMultiplier": round(float(h.get("shadowMultiplier") or 0.0), 2),
            }

    # 3. Load Art. 63 AMLA UBOs & network graph links by EIK
    graph = _load_json(GRAPH_JSON)
    nodes_by_id = {n["id"]: n for n in graph.get("nodes", []) if "id" in n}
    ubos_by_eik: dict[str, list[str]] = defaultdict(list)
    donors_by_eik: dict[str, list[str]] = defaultdict(list)
    graph_flags_by_eik: dict[str, list[str]] = defaultdict(list)

    for edge in graph.get("edges", []):
        s_id = str(edge.get("source") or "")
        t_id = str(edge.get("target") or "")
        rel = str(edge.get("relation") or edge.get("label") or "")
        for a, b in ((s_id, t_id), (t_id, s_id)):
            if a.startswith("eik:"):
                eik = a[4:].strip()
                other = nodes_by_id.get(b, {})
                otype = other.get("type", "")
                olabel = str(other.get("label") or "").strip()
                if otype == "ubo" and olabel and olabel not in ubos_by_eik[eik]:
                    ubos_by_eik[eik].append(olabel)
                elif otype == "donor" and olabel and olabel not in donors_by_eik[eik]:
                    donors_by_eik[eik].append(olabel)
                elif otype in ("case", "judicial") and olabel:
                    tag = f"{olabel} ({rel})" if rel else olabel
                    if tag not in graph_flags_by_eik[eik]:
                        graph_flags_by_eik[eik].append(tag[:110])

    # 4. Load 571 Politically Connected Officials (KPK declarations) by company EIK
    off_data = _load_json(OFFICIALS_JSON)
    officials_by_eik: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for o in off_data.get("officials", []):
        oname = str(o.get("name") or "").strip()
        ocircle = str(o.get("circle") or "").strip()
        oprim = str(o.get("primaryInstitution") or "").strip()
        orisk = int(o.get("riskScore") or 0)
        own_inst = bool(o.get("ownInstitution"))
        decls = o.get("declarations") or []
        latest_decl_url = decls[0].get("url", "") if decls else ""
        for comp in o.get("companies", []):
            ceik = str(comp.get("eik") or "").strip()
            if not ceik:
                continue
            officials_by_eik[ceik].append({
                "name": oname,
                "circle": ocircle,
                "institution": oprim,
                "roles": list(comp.get("roles") or []),
                "ownInstitution": own_inst,
                "riskScore": orisk,
                "kpkUrl": latest_decl_url,
            })

    # 5. Load verified ADFI spotlight entities (e.g. AEC Kozloduy)
    adfi_data = _load_json(ADFI_JSON)
    adfi_notes_by_eik: dict[str, dict[str, Any]] = {}
    for rep in adfi_data.get("reports", []):
        dos = rep.get("dossier")
        if not dos:
            continue
        for ent in dos.get("verifiedEntities", []):
            eeik = str(ent.get("eik") or "").strip()
            if eeik:
                adfi_notes_by_eik[eeik] = {
                    "adfiCode": rep.get("code", ""),
                    "adfiPdf": rep.get("pdfUrl", ""),
                    "prosecutorCase": dos.get("prosecutorCase", ""),
                    "uboText": ent.get("ubo", ""),
                    "note": ent.get("note", ""),
                    "dzzdEurOverride": float(ent.get("dzzdEur") or 0.0),
                }
                if ent.get("ubo") and ent["ubo"] not in ubos_by_eik[eeik]:
                    ubos_by_eik[eeik].insert(0, ent["ubo"])

    # 6. Stream contracts.csv -> aggregate ALL 9-digit company EIKs
    companies: dict[str, dict[str, Any]] = {}
    comp_auths: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    comp_top_single: dict[str, list[dict[str, Any]]] = defaultdict(list)
    comp_top_all: dict[str, list[dict[str, Any]]] = defaultdict(list)
    comp_years: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))

    total_streamed = 0
    with CONTRACTS_CSV.open("r", encoding="utf-8", errors="replace", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            ceik = (row.get("contractor_eik") or "").strip()
            if len(ceik) != 9 or not ceik.isdigit():
                continue
            total_streamed += 1

            cname = _clean_name(row.get("contractor") or "", f"Фирма ЕИК {ceik}")
            try:
                val = float(row.get("value_eur") or 0.0)
            except ValueError:
                val = 0.0
            if val < 0:
                val = 0.0

            bids_raw = (row.get("bids_received") or "").strip()
            bids = int(bids_raw) if bids_raw.isdigit() else None
            eu = (row.get("eu_funded") or "").strip() == "1"
            signed_at = (row.get("signed_at") or "").strip()[:10]
            year = signed_at[:4] if len(signed_at) >= 4 and signed_at[:4].isdigit() else ""
            aeik = (row.get("authority_eik") or "").strip()
            aname = (row.get("authority") or "").strip() or "Публичен възложител"

            if ceik not in companies:
                companies[ceik] = {
                    "eik": ceik,
                    "name": cname,
                    "directEur": 0.0,
                    "contracts": 0,
                    "singleOfferEur": 0.0,
                    "singleOfferCount": 0,
                    "knownBidsCount": 0,
                    "euFundedEur": 0.0,
                    "euFundedCount": 0,
                }
            rec = companies[ceik]
            # Prefer cleaner/longer canonical name when shorter alias appears first
            if len(cname) > len(rec["name"]) and len(cname) <= 100:
                rec["name"] = cname
            rec["directEur"] += val
            rec["contracts"] += 1
            if bids is not None and bids >= 1:
                rec["knownBidsCount"] += 1
                if bids == 1:
                    rec["singleOfferEur"] += val
                    rec["singleOfferCount"] += 1
            if eu:
                rec["euFundedEur"] += val
                rec["euFundedCount"] += 1
            if year and "2019" <= year <= "2026":
                comp_years[ceik][year] += val

            # Authority breakdown
            akey = aeik if aeik else aname.upper()[:64]
            adict = comp_auths[ceik]
            if akey not in adict:
                adict[akey] = {
                    "eik": aeik,
                    "name": aname,
                    "muniSlug": muni_slug_by_eik.get(aeik, ""),
                    "eur": 0.0,
                    "contracts": 0,
                    "singleOfferCount": 0,
                }
            arec = adict[akey]
            arec["eur"] += val
            arec["contracts"] += 1
            if bids == 1:
                arec["singleOfferCount"] += 1

            c_item = {
                "unp": (row.get("unp") or "").strip(),
                "subject": _truncate_words(row.get("subject") or "", 185),
                "authority": _truncate_words(aname, 110),
                "authorityEik": aeik,
                "muniSlug": muni_slug_by_eik.get(aeik, ""),
                "eur": round(val, 2),
                "date": signed_at,
                "bids": bids,
                "euFunded": eu,
                "procedure": _truncate_words(row.get("procedure") or "", 80),
            }
            if bids == 1:
                lst = comp_top_single[ceik]
                lst.append(c_item)
                if len(lst) > 20:
                    lst.sort(key=lambda x: x["eur"], reverse=True)
                    del lst[8:]
            lst_all = comp_top_all[ceik]
            lst_all.append(c_item)
            if len(lst_all) > 20:
                lst_all.sort(key=lambda x: x["eur"], reverse=True)
                del lst_all[8:]

    # 7. Rank companies by total combined footprint (Direct + DZZD), pinning forensic/political elites
    scored: list[tuple[float, str]] = []
    for eik, c in companies.items():
        hub = dzzd_hub_by_eik.get(eik)
        dzzd_eur = hub["consortiumEur"] if hub else 0.0
        if eik in adfi_notes_by_eik and adfi_notes_by_eik[eik]["dzzdEurOverride"] > dzzd_eur:
            dzzd_eur = adfi_notes_by_eik[eik]["dzzdEurOverride"]
        total_footprint = c["directEur"] + dzzd_eur
        c["_dzzdEur"] = round(dzzd_eur, 2)
        c["_totalFootprint"] = round(total_footprint, 2)
        scored.append((total_footprint, eik))

    scored.sort(key=lambda x: x[0], reverse=True)

    selected_eiks: list[str] = []
    seen: set[str] = set()
    # First add pinned verified forensic companies
    for peik in PINNED_EIKS:
        if peik in companies and peik not in seen:
            selected_eiks.append(peik)
            seen.add(peik)
    # Then fill up to TARGET_COUNT by combined ZOP + DZZD footprint
    for _, eik in scored:
        if len(selected_eiks) >= TARGET_COUNT:
            break
        if eik not in seen:
            selected_eiks.append(eik)
            seen.add(eik)

    # Build final 500 dossiers sorted by combined footprint desc
    selected_eiks.sort(key=lambda e: companies[e]["_totalFootprint"], reverse=True)

    full_records: list[dict[str, Any]] = []
    for rank, eik in enumerate(selected_eiks, start=1):
        c = companies[eik]
        direct_eur = round(c["directEur"], 2)
        dzzd_eur = c["_dzzdEur"]
        total_eur = c["_totalFootprint"]
        hub = dzzd_hub_by_eik.get(eik)
        dzzd_count = hub["consortiumCount"] if hub else 0
        shadow_mult = hub["shadowMultiplier"] if hub else (round(dzzd_eur / direct_eur, 2) if direct_eur > 0 and dzzd_eur > 0 else 0.0)

        single_eur = round(c["singleOfferEur"], 2)
        single_pct = round((single_eur / direct_eur * 100.0), 1) if (direct_eur > 0 and c["knownBidsCount"] > 0) else None
        eu_eur = round(c["euFundedEur"], 2)
        eu_pct = round((eu_eur / direct_eur * 100.0), 1) if direct_eur > 0 else 0.0

        auths_sorted = sorted(comp_auths[eik].values(), key=lambda x: x["eur"], reverse=True)
        top_auths = [
            {
                "eik": a["eik"],
                "name": a["name"],
                "muniSlug": a["muniSlug"],
                "eur": round(a["eur"], 2),
                "sharePct": round((a["eur"] / direct_eur * 100.0), 1) if direct_eur > 0 else 0.0,
                "contracts": a["contracts"],
                "singleOfferCount": a["singleOfferCount"],
            }
            for a in auths_sorted[:8]
        ]
        top1_dep_pct = top_auths[0]["sharePct"] if top_auths else 0.0

        top_single = sorted(comp_top_single[eik], key=lambda x: x["eur"], reverse=True)[:6]
        top_all = sorted(comp_top_all[eik], key=lambda x: x["eur"], reverse=True)[:6]
        featured_contracts = top_single if len(top_single) >= 3 else top_all

        years_list = [
            {"year": y, "eur": round(comp_years[eik].get(y, 0.0), 2)}
            for y in ("2020", "2021", "2022", "2023", "2024", "2025", "2026")
            if comp_years[eik].get(y, 0.0) > 0
        ]

        ubos = ubos_by_eik.get(eik, [])[:5]
        donors = donors_by_eik.get(eik, [])[:4]
        officials = officials_by_eik.get(eik, [])[:5]
        adfi_spotlight = adfi_notes_by_eik.get(eik)
        graph_flags = graph_flags_by_eik.get(eik, [])[:4]

        # Deterministic composite company risk index (0-100)
        risk_score = min(
            100,
            int(
                round(
                    min(35, (single_pct or 0.0) * 0.45)
                    + min(20, top1_dep_pct * 0.25)
                    + (15 if dzzd_eur > 5_000_000 else (8 if dzzd_eur > 0 else 0))
                    + (20 if officials else 0)
                    + (15 if adfi_spotlight else 0)
                    + (10 if donors else 0)
                )
            ),
        )

        full_records.append({
            "rank": rank,
            "eik": eik,
            "name": c["name"],
            "directEur": direct_eur,
            "dzzdEur": dzzd_eur,
            "totalFootprintEur": total_eur,
            "dzzdCount": dzzd_count,
            "shadowMultiplier": shadow_mult,
            "contracts": c["contracts"],
            "authoritiesCount": len(auths_sorted),
            "singleOfferEur": single_eur,
            "singleOfferCount": c["singleOfferCount"],
            "knownBidsCount": c["knownBidsCount"],
            "singleOfferPct": single_pct,
            "euFundedEur": eu_eur,
            "euFundedPct": eu_pct,
            "top1AuthoritySharePct": top1_dep_pct,
            "ubos": ubos,
            "donors": donors,
            "officials": officials,
            "hasPoliticalLink": bool(officials or donors),
            "adfiSpotlight": adfi_spotlight,
            "graphFlags": graph_flags,
            "riskScore": risk_score,
            "topAuthorities": top_auths,
            "featuredContracts": featured_contracts,
            "yearlySpend": years_list,
        })

    # Summary metrics across Top 500
    sum_direct = round(sum(r["directEur"] for r in full_records), 2)
    sum_dzzd = round(sum(r["dzzdEur"] for r in full_records), 2)
    sum_single = round(sum(r["singleOfferEur"] for r in full_records), 2)
    sum_eu = round(sum(r["euFundedEur"] for r in full_records), 2)
    with_ubo = sum(1 for r in full_records if r["ubos"])
    with_pol = sum(1 for r in full_records if r["hasPoliticalLink"])
    with_dzzd = sum(1 for r in full_records if r["dzzdEur"] > 0)

    summary = {
        "totalCompanies": len(full_records),
        "totalDirectEur": sum_direct,
        "totalDzzdEur": sum_dzzd,
        "totalSingleOfferEur": sum_single,
        "singleOfferSharePct": round((sum_single / sum_direct * 100.0), 1) if sum_direct > 0 else 0.0,
        "totalEuFundedEur": sum_eu,
        "withVerifiedUboCount": with_ubo,
        "withPoliticalOrDonorLinkCount": with_pol,
        "withDzzdMultiplierCount": with_dzzd,
        "streamedCompanyContracts": total_streamed,
    }

    now_utc = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    today_iso = dt.date.today().isoformat()

    index_items = [
        {
            "rank": r["rank"],
            "eik": r["eik"],
            "name": r["name"],
            "directEur": r["directEur"],
            "dzzdEur": r["dzzdEur"],
            "totalFootprintEur": r["totalFootprintEur"],
            "shadowMultiplier": r["shadowMultiplier"],
            "contracts": r["contracts"],
            "singleOfferEur": r["singleOfferEur"],
            "knownBidsCount": r["knownBidsCount"],
            "singleOfferPct": r["singleOfferPct"],
            "ubos": r["ubos"],
            "hasPoliticalLink": r["hasPoliticalLink"],
            "politicalLabel": r["officials"][0]["name"] if r["officials"] else (r["donors"][0] if r["donors"] else ""),
            "hasAdfi": bool(r["adfiSpotlight"]),
            "riskScore": r["riskScore"],
            "topAuthority": r["topAuthorities"][0]["name"] if r["topAuthorities"] else "",
        }
        for r in full_records
    ]

    canonical = json.dumps(
        {"summary": summary, "companies": index_items},
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    digest = hashlib.sha256(canonical).hexdigest()

    index_payload = {
        "schemaVersion": "1.0.0",
        "generatedAtUtc": now_utc,
        "asOfDate": today_iso,
        "sha256": digest,
        "summary": summary,
        "companies": index_items,
    }
    full_payload = {
        "schemaVersion": "1.0.0",
        "generatedAtUtc": now_utc,
        "asOfDate": today_iso,
        "sha256": digest,
        "summary": summary,
        "companies": full_records,
    }

    SRC_DATA.mkdir(parents=True, exist_ok=True)
    OUT_INDEX_JSON.write_text(json.dumps(index_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    OUT_FULL_JSON.write_text(json.dumps(full_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Sync /firmi.html + all 500 /firma/<eik>.html into docs/sitemap.xml
    sitemap_path = ROOT / "docs" / "sitemap.xml"
    if sitemap_path.exists():
        sm_text = sitemap_path.read_text(encoding="utf-8")
        sm_text = re.sub(
            r"\s*<!-- FIRMI_500_START -->.*?<!-- FIRMI_500_END -->\s*",
            "\n",
            sm_text,
            flags=re.S,
        )
        urls = [
            f"  <url><loc>https://nasvetlo.website/firmi.html</loc><lastmod>{today_iso}</lastmod><changefreq>weekly</changefreq><priority>0.95</priority></url>"
        ]
        for r in full_records:
            prio = "0.85" if r["rank"] <= 50 or r["hasPoliticalLink"] or r["adfiSpotlight"] else "0.70"
            urls.append(
                f"  <url><loc>https://nasvetlo.website/firma/{r['eik']}.html</loc><lastmod>{today_iso}</lastmod><changefreq>weekly</changefreq><priority>{prio}</priority></url>"
            )
        block = "\n  <!-- FIRMI_500_START -->\n" + "\n".join(urls) + "\n  <!-- FIRMI_500_END -->\n</urlset>"
        sm_text = sm_text.replace("</urlset>", block, 1)
        sitemap_path.write_text(sm_text, encoding="utf-8")

    print(
        f"[OK] Built Top {len(full_records)} Bulgarian Procurement Companies!\n"
        f"     Direct ZOP: €{sum_direct:,.2f} | Hidden DZZD: €{sum_dzzd:,.2f}\n"
        f"     Single-offer (1 bid): €{sum_single:,.2f} ({summary['singleOfferSharePct']}%)\n"
        f"     With Political/KPK/Donor links: {with_pol} | Verified UBOs: {with_ubo} | DZZD Hubs: {with_dzzd}\n"
        f"     Index JSON: {OUT_INDEX_JSON} ({OUT_INDEX_JSON.stat().st_size:,} bytes)\n"
        f"     Full SSG JSON: {OUT_FULL_JSON} ({OUT_FULL_JSON.stat().st_size:,} bytes)\n"
        f"     SHA-256: {digest}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
