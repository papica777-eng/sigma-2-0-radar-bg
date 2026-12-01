#!/usr/bin/env python3
"""NAsvetlo — Politically Connected Officials (KPK) & Party Donors (ERIK) × ZOP Engine.

Cross-references:
  - 571 politically connected public officials (docs/data/officials_all.json)
  - Verified Party Donor (ERIK) & UBO links (docs/data/nasvetlo_network_graph.json)
  - 265 Municipalities (docs/data/nasvetlo_obshtini_index.json)
  - Top 500 Procurement Companies (docs/data/nasvetlo_firmi_index.json)

Outputs:
  - docs/data/nasvetlo_dariteli_vlast.json (compact client + SSR dataset with SHA-256 seal)
  - Updates docs/sitemap.xml with /dariteli-vlast.html
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DOCS_DATA = ROOT / "docs" / "data"

OFFICIALS_JSON = DOCS_DATA / "officials_all.json"
GRAPH_JSON = DOCS_DATA / "nasvetlo_network_graph.json"
OBS_IDX_JSON = DOCS_DATA / "nasvetlo_obshtini_index.json"
FIRMI_IDX_JSON = DOCS_DATA / "nasvetlo_firmi_index.json"
OUT_JSON = DOCS_DATA / "nasvetlo_dariteli_vlast.json"


def _load(path: Path) -> Any:
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> int:
    off_raw = _load(OFFICIALS_JSON)
    graph = _load(GRAPH_JSON)
    obs_raw = _load(OBS_IDX_JSON)
    firmi_raw = _load(FIRMI_IDX_JSON)

    muni_slug_by_eik = {
        str(m["eik"]): str(m["slug"])
        for m in obs_raw.get("municipalities", [])
        if m.get("eik") and m.get("slug")
    }
    top500_eiks = {
        str(c["eik"]) for c in firmi_raw.get("companies", []) if c.get("eik")
    }

    # Extract ERIK Party Donor nodes & edges from nasvetlo_network_graph.json
    nodes_by_id = {n["id"]: n for n in graph.get("nodes", []) if "id" in n}
    donor_cases: list[dict[str, Any]] = []
    seen_donor: set[str] = set()
    for n in graph.get("nodes", []):
        nid = str(n.get("id") or "")
        ntype = str(n.get("type") or "")
        lbl = str(n.get("label") or "").strip()
        meta_txt = json.dumps(n, ensure_ascii=False)
        if ntype == "donor" or ("ЕРИК" in meta_txt and ntype in ("ubo", "official", "company")):
            if nid in seen_donor:
                continue
            seen_donor.add(nid)
            linked = []
            for e in graph.get("edges", []):
                s, t = str(e.get("source") or ""), str(e.get("target") or "")
                rel = str(e.get("label") or e.get("relation") or "").strip()
                other_id = t if s == nid else (s if t == nid else "")
                if not other_id:
                    continue
                o = nodes_by_id.get(other_id, {})
                olbl = str(o.get("label") or "").strip()
                if not olbl:
                    continue
                oeik = other_id[4:] if other_id.startswith("eik:") else ""
                linked.append({
                    "label": olbl,
                    "type": o.get("type", ""),
                    "relation": rel,
                    "eik": oeik,
                    "firmaLink": f"firma/{oeik}.html" if oeik in top500_eiks else "",
                    "muniLink": f"obshtina/{muni_slug_by_eik[oeik]}.html" if oeik in muni_slug_by_eik else "",
                })
            donor_cases.append({
                "id": nid,
                "label": lbl,
                "type": ntype,
                "amountEur": round(float(n.get("amountEur") or 0.0), 2),
                "note": str(n.get("subtitle") or n.get("description") or n.get("role") or "").strip()[:220],
                "links": linked[:8],
            })
    donor_cases.sort(key=lambda x: x["amountEur"], reverse=True)

    # Also capture featured ERIK/conflict paths from graph summary
    featured_paths = [
        p for p in graph.get("summary", {}).get("featuredPaths", [])
        if any(k in str(p.get("title") or "").upper() for k in ("ЕРИК", "EPPO", "ХАСКОВО", "БЕЛИЦА", "ДАРИТЕЛ"))
    ]

    # Process all 571 KPK politically connected officials
    officials_out: list[dict[str, Any]] = []
    for o in off_raw.get("officials", []):
        comps = []
        for c in o.get("companies", [])[:5]:
            ceik = str(c.get("eik") or "").strip()
            comps.append({
                "eik": ceik,
                "name": str(c.get("name") or "").strip(),
                "roles": list(c.get("roles") or []),
                "inTop500": ceik in top500_eiks,
            })

        top_auths = []
        for a in o.get("byAuthority", [])[:4]:
            aeik = str(a.get("id") or "").strip()
            top_auths.append({
                "eik": aeik,
                "name": str(a.get("name") or "").strip(),
                "eur": round(float(a.get("valueEur") or 0.0), 2),
                "contracts": int(a.get("contracts") or 0),
                "muniSlug": muni_slug_by_eik.get(aeik, ""),
            })

        decls = o.get("declarations") or []
        latest_decl = decls[0] if decls else {}
        insts = o.get("institutions") or []
        positions = []
        for ins in insts[:2]:
            for pos in ins.get("positions", [])[:2]:
                if pos and pos not in positions:
                    positions.append(pos)

        officials_out.append({
            "rank": int(o.get("rank") or 0),
            "name": str(o.get("name") or "").strip(),
            "circle": str(o.get("circle") or "").strip(),
            "institution": str(o.get("primaryInstitution") or "").strip(),
            "positions": positions[:2],
            "companies": comps,
            "topAuthorities": top_auths,
            "contractCount": int(o.get("contractCount") or 0),
            "periodEur": round(float(o.get("periodEur") or 0.0), 2),
            "totalEur": round(float(o.get("totalEur") or 0.0), 2),
            "ownInstitution": bool(o.get("ownInstitution")),
            "hasRegistryRole": bool(o.get("hasRegistryRole")),
            "hasFamilyStake": bool(o.get("hasFamilyStake")),
            "omissionsCount": int(o.get("omissionsCount") or 0),
            "riskScore": int(o.get("riskScore") or 0),
            "kpkYear": str(latest_decl.get("year") or ""),
            "kpkUrl": str(latest_decl.get("url") or ""),
        })

    officials_out.sort(key=lambda x: (x["periodEur"], x["totalEur"]), reverse=True)

    meta = off_raw.get("meta", {})
    circles = meta.get("circleSummary", [])

    summary = {
        "totalOfficials": len(officials_out),
        "ownInstitutionHits": sum(1 for x in officials_out if x["ownInstitution"]),
        "mpCount": sum(1 for x in officials_out if "Народно събрание" in x["circle"]),
        "municipalCount": sum(1 for x in officials_out if "Общини" in x["circle"]),
        "registryRoleHits": sum(1 for x in officials_out if x["hasRegistryRole"]),
        "familyStakeHits": sum(1 for x in officials_out if x["hasFamilyStake"]),
        "omissionsOfficialsCount": sum(1 for x in officials_out if x["omissionsCount"] > 0),
        "totalPeriodEur": round(sum(x["periodEur"] for x in officials_out), 2),
        "totalAllContractsEur": round(sum(x["totalEur"] for x in officials_out), 2),
        "erikDonorNodesCount": len(donor_cases),
    }

    now_utc = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    today_iso = dt.date.today().isoformat()

    canonical = json.dumps(
        {"summary": summary, "officials": officials_out},
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    digest = hashlib.sha256(canonical).hexdigest()

    payload = {
        "schemaVersion": "1.0.0",
        "generatedAtUtc": now_utc,
        "asOfDate": today_iso,
        "sha256": digest,
        "summary": summary,
        "circles": circles,
        "donorCases": donor_cases[:30],
        "featuredPaths": featured_paths,
        "officials": officials_out,
    }

    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Ensure /dariteli-vlast.html is in docs/sitemap.xml
    sm_path = ROOT / "docs" / "sitemap.xml"
    if sm_path.exists():
        sm_txt = sm_path.read_text(encoding="utf-8")
        target = "https://nasvetlo.website/dariteli-vlast.html"
        if target not in sm_txt:
            entry = (
                f"  <url>\n"
                f"    <loc>{target}</loc>\n"
                f"    <lastmod>{today_iso}</lastmod>\n"
                f"    <changefreq>weekly</changefreq>\n"
                f"    <priority>0.95</priority>\n"
                f"  </url>\n"
                f"</urlset>"
            )
            sm_txt = sm_txt.replace("</urlset>", entry, 1)
            sm_path.write_text(sm_txt, encoding="utf-8")

    print(
        f"[OK] Built KPK & Party Donors dataset -> {OUT_JSON} ({OUT_JSON.stat().st_size:,} bytes)\n"
        f"     Officials: {summary['totalOfficials']} | Own-institution: {summary['ownInstitutionHits']} | "
        f"MPs: {summary['mpCount']} | Undeclared TR: {summary['registryRoleHits']}\n"
        f"     Period ZOP: €{summary['totalPeriodEur']:,.2f} | Total ZOP: €{summary['totalAllContractsEur']:,.2f}\n"
        f"     ERIK Donor nodes: {summary['erikDonorNodesCount']} | SHA-256: {digest}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
