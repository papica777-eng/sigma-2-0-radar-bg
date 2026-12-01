#!/usr/bin/env python3
"""
Build NAsvetlo 265 Bulgarian Municipalities + 28 Oblasts interactive SVG map dataset.
Source geometry: yurukov/Bulgaria-geocoding (NSI EKATTE / LAU 265 municipalities + 28 oblasts).
Outputs: docs/data/bg_municipalities_265_map.json
"""
import csv
import json
import math
import re
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MUNI_GEO = ROOT / "scripts" / "geo_cache" / "yurukov_municipalities.geojson"
PROV_GEO = ROOT / "scripts" / "geo_cache" / "yurukov_provinces.geojson"
MUNI_CSV = ROOT / "scripts" / "geo_cache" / "yurukov_municipalities.csv"
INDEX_PATH = ROOT / "docs" / "data" / "nasvetlo_obshtini_index.json"
OUT_PATH = ROOT / "docs" / "data" / "bg_municipalities_265_map.json"

VW = 1000.0
VH = 640.0
PAD = 18.0
COS_LAT = math.cos(math.radians(42.73))

NUTS3_TO_BG = {
    "BLG": "Благоевград",
    "BGS": "Бургас",
    "VAR": "Варна",
    "VTR": "Велико Търново",
    "VID": "Видин",
    "VRC": "Враца",
    "GAB": "Габрово",
    "DOB": "Добрич",
    "KRZ": "Кърджали",
    "KNL": "Кюстендил",
    "LOV": "Ловеч",
    "MON": "Монтана",
    "PAZ": "Пазарджик",
    "PER": "Перник",
    "PVN": "Плевен",
    "PDV": "Пловдив",
    "RAZ": "Разград",
    "RSE": "Русе",
    "SLS": "Силистра",
    "SLV": "Сливен",
    "SML": "Смолян",
    "SFO": "София",
    "SOF": "София (столица)",
    "SZR": "Стара Загора",
    "TGV": "Търговище",
    "HKV": "Хасково",
    "SHU": "Шумен",
    "JAM": "Ямбол",
}


def norm_bg(s: str) -> str:
    s = (s or "").strip().lower()
    s = re.sub(r"^община\s+", "", s)
    s = re.sub(r"^град\s+", "", s)
    s = re.sub(r"^столична(\s+община)?$", "столична", s)
    s = s.replace("добрич-селска", "добричка")
    s = s.replace("-", " ")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def iter_rings(geom):
    gtype = geom["type"]
    coords = geom["coordinates"]
    if gtype == "Polygon":
        yield coords
    elif gtype == "MultiPolygon":
        for poly in coords:
            yield poly


def ring_area_centroid(ring):
    n = len(ring)
    if n < 3:
        return 0.0, ring[0][0], ring[0][1]
    a2 = 0.0
    cx = 0.0
    cy = 0.0
    for i in range(n - 1):
        x0, y0 = ring[i][0], ring[i][1]
        x1, y1 = ring[i + 1][0], ring[i + 1][1]
        cross = x0 * y1 - x1 * y0
        a2 += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    if abs(a2) < 1e-12:
        xs = [p[0] for p in ring]
        ys = [p[1] for p in ring]
        return 0.0, sum(xs) / n, sum(ys) / n
    return a2 * 0.5, cx / (3.0 * a2), cy / (3.0 * a2)


def main():
    muni_geo = json.loads(MUNI_GEO.read_text(encoding="utf-8"))
    prov_geo = json.loads(PROV_GEO.read_text(encoding="utf-8"))
    obs_index = json.loads(INDEX_PATH.read_text(encoding="utf-8"))
    munis_meta = obs_index["municipalities"]

    # Build CSV lookup: nuts4 -> (bg_name, ekatte)
    csv_lookup = {}
    with MUNI_CSV.open("r", encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            code = (row.get("code") or "").strip().upper()
            name = (row.get("name") or "").strip()
            ekatte = (row.get("ekatte") or "").strip()
            if code:
                csv_lookup[code] = (name, ekatte)

    # Build NAsvetlo lookup by (region, normalized_bg_name) -> meta
    by_region_name = {}
    for m in munis_meta:
        reg = m["region"]
        key = (reg, norm_bg(m["name"]))
        by_region_name[key] = m

    # Compute global WGS84 bounds across municipalities
    min_x = min_y = float("inf")
    max_x = max_y = float("-inf")
    for feat in muni_geo["features"]:
        for poly in iter_rings(feat["geometry"]):
            for ring in poly:
                for lon, lat in ring:
                    x = lon * COS_LAT
                    y = -lat
                    if x < min_x: min_x = x
                    if x > max_x: max_x = x
                    if y < min_y: min_y = y
                    if y > max_y: max_y = y

    span_x = max_x - min_x
    span_y = max_y - min_y
    scale = min((VW - 2 * PAD) / span_x, (VH - 2 * PAD) / span_y)
    off_x = (VW - span_x * scale) * 0.5
    off_y = (VH - span_y * scale) * 0.5

    def proj(lon, lat):
        x = (lon * COS_LAT - min_x) * scale + off_x
        y = (-lat - min_y) * scale + off_y
        return round(x, 1), round(y, 1)

    def fmt_num(v: float) -> str:
        s = f"{v:.1f}"
        return s[:-2] if s.endswith(".0") else s

    def geom_to_svg_and_metrics(geom):
        parts = []
        total_area = 0.0
        best_area = -1.0
        best_c = (0.0, 0.0)
        b_min_x = b_min_y = float("inf")
        b_max_x = b_max_y = float("-inf")
        for poly in iter_rings(geom):
            for r_idx, ring in enumerate(poly):
                pts = [proj(p[0], p[1]) for p in ring]
                dedup = [pts[0]]
                for p in pts[1:]:
                    if p != dedup[-1]:
                        dedup.append(p)
                if len(dedup) < 3:
                    continue
                if dedup[-1] == dedup[0]:
                    dedup.pop()
                if len(dedup) < 3:
                    continue
                for px, py in dedup:
                    if px < b_min_x: b_min_x = px
                    if px > b_max_x: b_max_x = px
                    if py < b_min_y: b_min_y = py
                    if py > b_max_y: b_max_y = py
                x0, y0 = dedup[0]
                cmds = [f"M{fmt_num(x0)},{fmt_num(y0)}"]
                cx_prev, cy_prev = x0, y0
                for px, py in dedup[1:]:
                    dx = round(px - cx_prev, 1)
                    dy = round(py - cy_prev, 1)
                    cmds.append(f"l{fmt_num(dx)},{fmt_num(dy)}")
                    cx_prev, cy_prev = px, py
                cmds.append("Z")
                parts.append("".join(cmds))

                if r_idx == 0:
                    area, rcx, rcy = ring_area_centroid(dedup + [dedup[0]])
                    abs_a = abs(area)
                    total_area += abs_a
                    if abs_a > best_area:
                        best_area = abs_a
                        best_c = (rcx, rcy)
        return (
            "".join(parts),
            round(best_c[0], 1),
            round(best_c[1], 1),
            [round(b_min_x, 1), round(b_min_y, 1), round(b_max_x - b_min_x, 1), round(b_max_y - b_min_y, 1)],
            round(total_area, 1),
        )

    # Project 28 oblast overlay borders (identical coordinate space & topology)
    oblasts_out = []
    for feat in prov_geo["features"]:
        n3 = (feat["properties"].get("nuts3") or "").strip().upper()
        bg_reg = NUTS3_TO_BG.get(n3)
        assert bg_reg, f"Unknown nuts3 in provinces.geojson: {n3}"
        d, cx, cy, bbox, _ = geom_to_svg_and_metrics(feat["geometry"])
        oblasts_out.append({
            "code": n3,
            "name": bg_reg,
            "d": d,
            "cx": cx,
            "cy": cy,
            "b": bbox,
        })
    oblasts_out.sort(key=lambda o: o["name"])

    # Project & match all 265 municipalities
    matched = []
    unmatched = []
    used_slugs = set()

    for feat in muni_geo["features"]:
        props = feat["properties"]
        n4 = (props.get("nuts4") or "").strip().upper()
        n3 = (props.get("nuts3") or "").strip().upper()
        reg = NUTS3_TO_BG.get(n3, "")
        csv_name, ekatte = csv_lookup.get(n4, ("", ""))

        # Explicit known official codes whose name differs slightly
        meta = None
        if n4 == "SOF46":
            meta = next((m for m in munis_meta if m["slug"] == "sofiya-stolichna"), None)
        elif n4 == "DOB15":
            meta = next((m for m in munis_meta if m["slug"] == "dobrichka"), None)
        elif n4 == "DOB28":
            meta = next((m for m in munis_meta if m["slug"] == "dobrich"), None)
        elif n4 == "PAZ39":
            meta = next((m for m in munis_meta if m["slug"] == "sarnitsa"), None)
        else:
            meta = by_region_name.get((reg, norm_bg(csv_name)))
            if not meta and csv_name:
                # Fallback match across all regions if unique
                cands = [m for m in munis_meta if norm_bg(m["name"]) == norm_bg(csv_name)]
                if len(cands) == 1:
                    meta = cands[0]

        if not meta:
            unmatched.append((n4, n3, reg, csv_name))
            continue

        slug = meta["slug"]
        if slug in used_slugs:
            unmatched.append((f"DUP:{n4}", n3, reg, csv_name, slug))
            continue

        d, cx, cy, bbox, area = geom_to_svg_and_metrics(feat["geometry"])
        used_slugs.add(slug)
        matched.append({
            "slug": slug,
            "code": n4,
            "r": meta["region"],
            "d": d,
            "cx": cx,
            "cy": cy,
            "b": bbox,
            "area": area,
        })

    missing = sorted(set(m["slug"] for m in munis_meta) - used_slugs)
    print(f"Matched: {len(matched)} / {len(munis_meta)} (oblasts={len(oblasts_out)})")
    if unmatched:
        print("UNMATCHED:", unmatched)
    if missing:
        print("MISSING:", missing)

    assert len(matched) == 265 and len(oblasts_out) == 28 and not unmatched and not missing, (
        f"Bijection failed: matched={len(matched)}, unmatched={unmatched}, missing={missing}"
    )

    # Paint descending by area so smaller urban enclaves (Dobrich, Yambol, Plovdiv, Sofia) sit ON TOP!
    matched.sort(key=lambda m: -m["area"])

    payload = {
        "schemaVersion": "1.0.0",
        "generatedAtUtc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "NSI EKATTE / LAU 265 Municipalities + 28 Oblasts (yurukov/Bulgaria-geocoding)",
        "viewBox": f"0 0 {int(VW)} {int(VH)}",
        "width": int(VW),
        "height": int(VH),
        "oblasts": oblasts_out,
        "municipalities": [
            {
                "slug": m["slug"],
                "code": m["code"],
                "r": m["r"],
                "d": m["d"],
                "cx": m["cx"],
                "cy": m["cy"],
                "b": m["b"],
            }
            for m in matched
        ],
    }

    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size_kb = OUT_PATH.stat().st_size / 1024.0
    print(f"SUCCESS: Wrote {OUT_PATH} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
