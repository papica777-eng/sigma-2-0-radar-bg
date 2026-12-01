#!/usr/bin/env python3
"""NAsvetlo — Live ADFI → Prosecutor Silence Radar Data Pipeline (Zero AI Tokens).

Fetches official financial inspection reports from https://adfi.minfin.bg/bg/34,
identifies reports referred to the Prosecutor's Office (чл. 5, ал. 1, т. 5 ЗДФИ),
deterministically cross-references inspected entities against NAsvetlo's CAIS EOP
authorities index (4,344 contracting authorities), and outputs a SHA-256 sealed
JSON dataset at docs/data/nasvetlo_adfi_prosecutor.json.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import html as html_lib
import json
import re
import sys
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "docs" / "data"
AUTH_INDEX_PATH = DATA_DIR / "authorities_index.json"
OUT_JSON_PATH = DATA_DIR / "nasvetlo_adfi_prosecutor.json"

ADFI_URL = "https://adfi.minfin.bg/bg/34"

# Verified deep-dive forensic dossiers backed by primary registries (ADFI PDF + TRRULNC + CAIS EOP)
FEATURED_DOSSIERS: dict[str, dict[str, Any]] = {
    "ДИД3-ВР-19-[1]": {
        "prosecutorCase": "Окръжна прокуратура – Враца, пр. пр. № 1408/2026 г.",
        "objectionsCount": 0,
        "summaryBg": (
            "Финансова инспекция на АЕЦ Козлодуй ЕАД по сигнал на ОП-Враца. "
            "Ръководството на централата не е подало нито едно възражение срещу констатациите. "
            "Първичната проверка на NAsvetlo в ТРРЮЛНЦ и ЦАИС ЕОП разкри скрит ДЗЗД пръстен между проверяваните фирми."
        ),
        "verifiedEntities": [
            {
                "name": "ЕСКО ИНЖЕНЕРИНГ АД",
                "eik": "131147421",
                "ubo": "Анета Богданова Прокопиева (>25%, чл. 63 ЗМИП) · Изп. дир. Лъчезар Софрониев",
                "directEur": 26725210,
                "dzzdEur": 106247850,
                "note": "УИН 00353-2025-0226 (VELAN S.A.S.) за €1,173,414.88 с 1 оферта на 28.01.2026; €7.85 млн. за 48 часа.",
            },
            {
                "name": "ДЖИ СИ АР АД",
                "eik": "206247340",
                "ubo": "Богомил Любомиров Манчев (60%), Петър Богомилов Манчев (30%)",
                "directEur": 11570000,
                "dzzdEur": 7270000,
                "note": "Реалният изпълнител по УИН 00353-2025-0070 / договор 207157 за €176,702.47; общи ДЗЗД партньори с ЕСКО: КМС ЕАД и ЕНПРО Консулт.",
            },
        ],
    },
}


def _strip_tags(raw: str) -> str:
    txt = re.sub(r"<[^>]+>", " ", raw or "")
    txt = html_lib.unescape(txt)
    return re.sub(r"\s+", " ", txt).strip()


def _norm_name(name: str) -> str:
    s = (name or "").upper()
    # Strip ADFI parenthetical annotations like "(актуализиран, съгласно чл. 17 от ЗДФИ)"
    s = re.sub(r"\([^)]*ЗДФИ[^)]*\)|\(АКТУАЛИЗИРАН[^)]*\)", " ", s)
    s = s.replace("„", '"').replace("“", '"').replace("”", '"').replace("'", '"')
    s = re.sub(r'["„“”\'`«»(),.;:–—\-/]', " ", s)
    # Normalize common legal suffixes & prefixes
    s = re.sub(r"\bГР\b|\bГРАД\b|\bС\b|\bСЕЛО\b", " ", s)
    s = re.sub(r"\bЕАД\b|\bЕООД\b|\bООД\b|\bАД\b|\bДП\b|\bЕТ\b|\bСД\b|\bКД\b", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def _parse_bg_date(raw: str) -> str:
    m = re.search(r"(\d{1,2})\.(\d{1,2})\.(\d{4})", raw or "")
    if not m:
        return ""
    d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
    try:
        return dt.date(y, mo, d).isoformat()
    except ValueError:
        return ""


def _classify_entity_fallback(name: str) -> str:
    u = (name or "").upper()
    if "ОБЩИНА" in u or "КМЕТСТВО" in u or "РАЙОН" in u:
        return "община"
    if any(k in u for k in ("БОЛНИЦ", "МБАЛ", "УМБАЛ", "СБАЛ", "КОЦ", "ДКЦ", "ЦСМП", "МЕДИЦИНСКИ ЦЕНТЪР")):
        return "болница"
    if "МИНИСТЕРСТВО" in u:
        return "министерство"
    if "АГЕНЦИЯ" in u or "КОМИСИЯ" in u or "ДИРЕКЦИЯ" in u or "ИНСПЕКЦИЯ" in u:
        return "агенция"
    if any(k in u for k in ("УНИВЕРСИТЕТ", "УЧИЛИЩЕ", "ДЕТСКА ГРАДИНА", "ОУ", "СУ", "ПГ", "АКАДЕМИЯ")):
        return "образование"
    if any(k in u for k in ("ЕАД", "ЕООД", "АД", "ООД", "ДП", "ВИК", "ТОПЛОФИКАЦИЯ", "АЕЦ", "ТЕЦ", "БДЖ", "НЕК")):
        return "държавна компания"
    return "друго"


def _load_authorities() -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    if not AUTH_INDEX_PATH.exists():
        return {}, []
    raw = json.loads(AUTH_INDEX_PATH.read_text(encoding="utf-8"))
    fields = raw.get("fields", [])
    rows = raw.get("rows", [])
    idx = {f: i for i, f in enumerate(fields)}

    by_norm: dict[str, dict[str, Any]] = {}
    all_auths: list[dict[str, Any]] = []

    for r in rows:
        rec = {
            "eik": str(r[idx["eik"]]),
            "name": str(r[idx["name"]]),
            "type": str(r[idx["type"]]),
            "settlement": str(r[idx["settlement"]]),
            "region": str(r[idx["region"]]),
            "spentEur": round(float(r[idx["spentEur"]] or 0.0), 2),
            "contracts": int(r[idx["contracts"]] or 0),
            "suppliers": int(r[idx["suppliers"]] or 0),
            "linkedCount": int(r[idx["linkedCount"]] or 0),
            "riskScore": int(r[idx["riskScore"]] or 0),
        }
        nn = _norm_name(rec["name"])
        rec["_norm"] = nn
        all_auths.append(rec)
        # Keep highest-budget authority on normalized collision
        if nn and (nn not in by_norm or rec["spentEur"] > by_norm[nn]["spentEur"]):
            by_norm[nn] = rec
    return by_norm, all_auths


def _match_authority(
    entity: str,
    by_norm: dict[str, dict[str, Any]],
    all_auths: list[dict[str, Any]],
) -> dict[str, Any] | None:
    nn = _norm_name(entity)
    if not nn:
        return None
    if nn in by_norm:
        return by_norm[nn]

    # Exact municipality match ("ОБЩИНА Х" -> "ОБЩИНА Х" ignoring quotes/hyphens)
    m_obs = re.search(r"ОБЩИНА\s+([А-ЯЁ\s]+)", nn)
    if m_obs:
        target = "ОБЩИНА " + m_obs.group(1).strip()
        if target in by_norm:
            return by_norm[target]

    # High-confidence token containment match (avoid short false positives)
    tokens = [t for t in nn.split() if len(t) >= 3]
    if len(tokens) < 2:
        return None

    best: dict[str, Any] | None = None
    best_score = 0.0
    tok_set = set(tokens)
    for rec in all_auths:
        rn = rec["_norm"]
        if not rn:
            continue
        r_tokens = set(t for t in rn.split() if len(t) >= 3)
        if not r_tokens:
            continue
        inter = tok_set & r_tokens
        if not inter:
            continue
        # Jaccard + coverage
        cov = len(inter) / max(1, min(len(tok_set), len(r_tokens)))
        jacc = len(inter) / max(1, len(tok_set | r_tokens))
        score = 0.6 * jacc + 0.4 * cov
        if jacc >= 0.65 and score > best_score:
            best_score = score
            best = rec
    return best


def fetch_and_build() -> dict[str, Any]:
    req = urllib.request.Request(
        ADFI_URL,
        headers={"User-Agent": "Mozilla/5.0 (NAsvetlo-ADFI-Radar/2.0; +https://nasvetlo.website)"},
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        body = resp.read().decode("utf-8", errors="replace")

    by_norm, all_auths = _load_authorities()
    today = dt.date.today()

    rows = re.findall(r"<tr[^>]*>(.*?)</tr>", body, flags=re.S | re.I)
    parsed: list[dict[str, Any]] = []

    for tr in rows:
        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, flags=re.S | re.I)
        if len(tds) < 4:
            continue
        href_m = re.search(r'href="([^"]+\.pdf)"', tds[0], flags=re.I)
        if not href_m:
            continue
        pdf_url = href_m.group(1).strip()
        if pdf_url.startswith("/"):
            pdf_url = "https://adfi.minfin.bg" + pdf_url
        code = re.sub(r"\.pdf$", "", _strip_tags(tds[0]), flags=re.I).strip()
        entity = _strip_tags(tds[1])
        basis = _strip_tags(tds[2])
        pub_date_bg = _strip_tags(tds[3])
        iso_date = _parse_bg_date(pub_date_bg)

        is_prosecutor = bool(re.search(r"т\.\s*5\b", basis))
        is_signal = bool(re.search(r"т\.\s*3\b", basis))
        is_aop = bool(re.search(r"т\.\s*2\b", basis))

        days_since = 0
        if iso_date:
            try:
                d_obj = dt.date.fromisoformat(iso_date)
                days_since = max(0, (today - d_obj).days)
            except ValueError:
                days_since = 0

        auth = _match_authority(entity, by_norm, all_auths)
        ent_type = auth["type"] if auth else _classify_entity_fallback(entity)

        entry: dict[str, Any] = {
            "code": code,
            "entity": entity,
            "basis": basis,
            "dateBg": pub_date_bg,
            "dateIso": iso_date,
            "daysSince": days_since,
            "pdfUrl": pdf_url,
            "isProsecutor": is_prosecutor,
            "basisTag": (
                "ПРОКУРАТУРА (чл. 5, ал. 1, т. 5 ЗДФИ)"
                if is_prosecutor
                else ("СИГНАЛ (чл. 5, ал. 1, т. 3 ЗДФИ)" if is_signal else ("АОП (чл. 5, ал. 1, т. 2 ЗДФИ)" if is_aop else "ЗДФИ"))
            ),
            "entityType": ent_type,
            "eik": auth["eik"] if auth else "",
            "region": auth["region"] if auth else "",
            "zopSpentEur": auth["spentEur"] if auth else 0.0,
            "zopContracts": auth["contracts"] if auth else 0,
            "zopSuppliers": auth["suppliers"] if auth else 0,
            "linkedOfficials": auth["linkedCount"] if auth else 0,
            "riskScore": auth["riskScore"] if auth else 0,
            "matchedCais": bool(auth),
        }
        if code in FEATURED_DOSSIERS:
            entry["dossier"] = FEATURED_DOSSIERS[code]
        parsed.append(entry)

    # Sort newest first by ISO date, preserving ADFI reverse table order for ties
    parsed.reverse()
    parsed.sort(key=lambda x: x["dateIso"] or "0000-00-00", reverse=True)

    prosecutor_reports = [r for r in parsed if r["isProsecutor"]]

    # Deduplicate matched authorities by EIK for aggregate ZOP spend under Prosecutor watch
    seen_eik_pros: set[str] = set()
    pros_zop_eur = 0.0
    pros_zop_contracts = 0
    for r in prosecutor_reports:
        if r["eik"] and r["eik"] not in seen_eik_pros:
            seen_eik_pros.add(r["eik"])
            pros_zop_eur += r["zopSpentEur"]
            pros_zop_contracts += r["zopContracts"]

    # Type breakdown (Prosecutor-referred)
    type_counts: dict[str, int] = {}
    region_counts: dict[str, int] = {}
    for r in prosecutor_reports:
        t = r["entityType"] or "друго"
        type_counts[t] = type_counts.get(t, 0) + 1
        if r["region"]:
            region_counts[r["region"]] = region_counts.get(r["region"], 0) + 1

    pros_days = [r["daysSince"] for r in prosecutor_reports if r["dateIso"]]
    max_silence = max(pros_days) if pros_days else 0
    avg_silence = round(sum(pros_days) / len(pros_days), 1) if pros_days else 0.0
    total_silence_days = sum(pros_days)

    recent_7d_pros = sum(1 for r in prosecutor_reports if r["dateIso"] and r["daysSince"] <= 7)
    recent_30d_pros = sum(1 for r in prosecutor_reports if r["dateIso"] and r["daysSince"] <= 30)

    top_regions = sorted(region_counts.items(), key=lambda kv: kv[1], reverse=True)[:10]
    type_breakdown = sorted(type_counts.items(), key=lambda kv: kv[1], reverse=True)

    # Keep all prosecutor reports + up to 200 newest total reports for fast client rendering
    # (Full prosecutor archive + latest general ADFI reports)
    general_recent = [r for r in parsed if not r["isProsecutor"]][:120]
    combined = prosecutor_reports + general_recent
    combined.sort(key=lambda x: (x["dateIso"] or "0000-00-00", 1 if x["isProsecutor"] else 0), reverse=True)

    payload: dict[str, Any] = {
        "schemaVersion": "1.0.0",
        "generatedAtUtc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "asOfDate": today.isoformat(),
        "sourceUrl": ADFI_URL,
        "summary": {
            "totalAdfiReportsScraped": len(parsed),
            "prosecutorReportsTotal": len(prosecutor_reports),
            "prosecutorSharePct": round((len(prosecutor_reports) / len(parsed) * 100.0), 1) if parsed else 0.0,
            "prosecutorRecent7d": recent_7d_pros,
            "prosecutorRecent30d": recent_30d_pros,
            "prosecutorMatchedCaisCount": len(seen_eik_pros),
            "prosecutorZopVolumeEur": round(pros_zop_eur, 2),
            "prosecutorZopContracts": pros_zop_contracts,
            "maxSilenceDays": max_silence,
            "avgSilenceDays": avg_silence,
            "cumulativeSilenceDays": total_silence_days,
            "latestProsecutorDate": prosecutor_reports[0]["dateIso"] if prosecutor_reports else "",
            "latestProsecutorEntity": prosecutor_reports[0]["entity"] if prosecutor_reports else "",
            "latestProsecutorCode": prosecutor_reports[0]["code"] if prosecutor_reports else "",
        },
        "breakdowns": {
            "byType": [{"type": k, "count": v} for k, v in type_breakdown],
            "topRegions": [{"region": k, "count": v} for k, v in top_regions],
        },
        "reports": combined,
    }

    # Deterministic SHA-256 integrity seal over reports + summary
    canonical = json.dumps(
        {"summary": payload["summary"], "reports": payload["reports"]},
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    payload["sha256"] = hashlib.sha256(canonical).hexdigest()

    OUT_JSON_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload


def main() -> int:
    data = fetch_and_build()
    s = data["summary"]
    print(
        f"[OK] ADFI Prosecutor Radar synced -> {OUT_JSON_PATH}\n"
        f"     Total scraped: {s['totalAdfiReportsScraped']} | "
        f"Prosecutor (чл. 5, ал. 1, т. 5): {s['prosecutorReportsTotal']} ({s['prosecutorSharePct']}%) | "
        f"7d: {s['prosecutorRecent7d']} | 30d: {s['prosecutorRecent30d']}\n"
        f"     Matched CAIS authorities: {s['prosecutorMatchedCaisCount']} | "
        f"ZOP volume under ADFI->Prosecutor watch: €{s['prosecutorZopVolumeEur']:,.2f}\n"
        f"     Latest Prosecutor report: {s['latestProsecutorDate']} | {s['latestProsecutorCode']} | {s['latestProsecutorEntity']}\n"
        f"     SHA-256: {data['sha256']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
