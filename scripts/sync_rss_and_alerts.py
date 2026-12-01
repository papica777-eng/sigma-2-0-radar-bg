#!/usr/bin/env python3
"""NAsvetlo — RSS 2.0 Feed & Optional Telegram Alert Engine (Zero AI Tokens).

Regenerates docs/feed.xml with:
  - Latest NAsvetlo civic infrastructure modules
  - Newest 15 ADFI -> Prosecutor reports (чл. 5, ал. 1, т. 5 ЗДФИ)
  - Newest 10 high-value (>= €500,000) single-offer contracts from Top 500 companies

Optional CLI flag `--telegram` dispatches ONLY unseen new items to Telegram using
TG_BOT_TOKEN and TG_CHAT_ID environment variables (deduplicated via .cache_nasvetlo_50/sent_alerts.json).
"""
from __future__ import annotations

import argparse
import datetime as dt
import email.utils
import json
import os
import sys
import urllib.request
import xml.sax.saxutils as sax
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DOCS_DATA = ROOT / "docs" / "data"
SRC_DATA = ROOT / "src" / "data"
FEED_XML = ROOT / "docs" / "feed.xml"
CACHE_DIR = ROOT / ".cache_nasvetlo_50"
SENT_LOG = CACHE_DIR / "sent_rss_alerts.json"


def _fmt_rfc2822(iso_date: str) -> str:
    try:
        d = dt.datetime.strptime(iso_date[:10], "%Y-%m-%d").replace(hour=9, minute=0, tzinfo=dt.timezone(dt.timedelta(hours=2)))
    except Exception:
        d = dt.datetime.now(dt.timezone(dt.timedelta(hours=2)))
    return email.utils.format_datetime(d)


def _fmt_eur(val: float) -> str:
    if val >= 1e9:
        return f"€{val / 1e9:.2f}".replace(".", ",") + " млрд."
    if val >= 1e6:
        return f"€{val / 1e6:.2f}".replace(".", ",") + " млн."
    return f"€{round(val):,}".replace(",", " ")


def _esc(text: str) -> str:
    return sax.escape(str(text or ""))


def build_feed() -> list[dict[str, str]]:
    adfi_path = DOCS_DATA / "nasvetlo_adfi_prosecutor.json"
    firmi_path = SRC_DATA / "firmi_500_full.json"
    obs_path = DOCS_DATA / "nasvetlo_obshtini_index.json"

    adfi = json.loads(adfi_path.read_text(encoding="utf-8")) if adfi_path.exists() else {}
    firmi = json.loads(firmi_path.read_text(encoding="utf-8")) if firmi_path.exists() else {}
    obs = json.loads(obs_path.read_text(encoding="utf-8")) if obs_path.exists() else {}

    obs_by_eik = {m["eik"]: m["slug"] for m in obs.get("municipalities", []) if m.get("eik")}
    today_iso = dt.date.today().isoformat()

    items: list[dict[str, str]] = [
        {
            "title": "NAsvetlo · Топ 500 фирми по ЗОП + Политическа свързаност (КПК / ЗМИП / ДЗЗД)",
            "link": "https://nasvetlo.website/firmi.html",
            "guid": "https://nasvetlo.website/firmi.html#2026-12-01",
            "dateIso": today_iso,
            "category": "Регистър ЕИК",
            "description": (
                f"500 самостоятелни криминалистични досиета на водещите изпълнители по ЗОП в България: "
                f"{_fmt_eur(firmi.get('summary', {}).get('totalDirectEur', 0))} директни договори + "
                f"{_fmt_eur(firmi.get('summary', {}).get('totalDzzdEur', 0))} скрити ДЗЗД, кръстосани с "
                f"571 свързани длъжностни лица (КПК), действителни собственици (ЗМИП) и 1-клик ЗДОИ/EPPO генератор."
            ),
        },
        {
            "title": "NAsvetlo · Касичката на Моята Община — 265 общински досиета в 28 области",
            "link": "https://nasvetlo.website/obshtini.html",
            "guid": "https://nasvetlo.website/obshtini.html#2026-12-01",
            "dateIso": today_iso,
            "category": "265 Общини",
            "description": (
                f"Пълен граждански одит на всички 265 български общини (60 470 договора за "
                f"{_fmt_eur(obs.get('summary', {}).get('totalSpentEur', 0))}, от които "
                f"{obs.get('summary', {}).get('singleOfferSharePct', 31.8)}% с 1 оферта). "
                f"Топ 8 изпълнители по обем средства, граждански еквивалент и 1-клик ЗДОИ/EPPO сигнали."
            ),
        },
        {
            "title": "NAsvetlo · Радар „АДФИ → Прокуратура“ + Анонимна кутия за сигнали (Zero-IP)",
            "link": "https://nasvetlo.website/adfi-prokuratura.html",
            "guid": "https://nasvetlo.website/adfi-prokuratura.html#2026-12-01",
            "dateIso": today_iso,
            "category": "АДФИ Прокуратура",
            "description": (
                f"Жив радар на {adfi.get('summary', {}).get('prosecutorReportsTotal', 290)} доклада на АДФИ по чл. 5, ал. 1, т. 5 ЗДФИ "
                f"({_fmt_eur(adfi.get('summary', {}).get('prosecutorZopVolumeEur', 0))} ЗОП ресурс), таймер на прокурорското мълчание "
                f"и защитена Zero-IP кутия за вътрешни сигнали с SHA-256 разписка."
            ),
        },
    ]

    # Add newest 15 Prosecutor-referred ADFI reports
    pros_reports = [r for r in adfi.get("reports", []) if r.get("isProsecutor")][:15]
    for r in pros_reports:
        eik = r.get("eik", "")
        target_link = (
            f"https://nasvetlo.website/obshtina/{obs_by_eik[eik]}.html"
            if eik in obs_by_eik
            else "https://nasvetlo.website/adfi-prokuratura.html"
        )
        zop_part = f" · ЗОП бюджет: {_fmt_eur(r.get('zopSpentEur', 0))}" if r.get("zopSpentEur") else ""
        items.append({
            "title": f"[АДФИ → Прокуратура] {r.get('entity')} ({r.get('code')})",
            "link": target_link,
            "guid": f"adfi:{r.get('code')}",
            "dateIso": r.get("dateIso") or today_iso,
            "category": "АДФИ → Прокуратура",
            "description": (
                f"Официален доклад на АДФИ {r.get('code')} от {r.get('dateBg')} по {r.get('basis')}{zop_part}. "
                f"Официален PDF: {r.get('pdfUrl')}"
            ),
        })

    # Add newest 10 single-offer contracts >= €500,000 in 2025-2026
    big_single: list[dict[str, Any]] = []
    seen_unp: set[str] = set()
    for comp in firmi.get("companies", []):
        for ct in comp.get("featuredContracts", []):
            unp = ct.get("unp") or ""
            if (
                ct.get("bids") == 1
                and float(ct.get("eur") or 0) >= 500_000
                and str(ct.get("date") or "") >= "2025-06-01"
                and unp
                and unp not in seen_unp
            ):
                seen_unp.add(unp)
                big_single.append({
                    "unp": unp,
                    "date": ct.get("date", ""),
                    "eur": float(ct.get("eur") or 0),
                    "contractor": comp["name"],
                    "contractorEik": comp["eik"],
                    "authority": ct.get("authority", ""),
                    "subject": ct.get("subject", ""),
                    "euFunded": bool(ct.get("euFunded")),
                })
    big_single.sort(key=lambda x: (x["date"], x["eur"]), reverse=True)

    for ct in big_single[:10]:
        eu_tag = " [ЕС/EPPO]" if ct["euFunded"] else ""
        items.append({
            "title": f"[1 ОФЕРТА · {_fmt_eur(ct['eur'])}]{eu_tag} {ct['contractor']} ← {ct['authority']}",
            "link": f"https://nasvetlo.website/firma/{ct['contractorEik']}.html",
            "guid": f"zop-1bid:{ct['unp']}:{ct['contractorEik']}",
            "dateIso": ct["date"] or today_iso,
            "category": "1 Оферта > €500K",
            "description": (
                f"УИН {ct['unp']} ({ct['date']}): {ct['subject']}. "
                f"Изпълнител: {ct['contractor']} (ЕИК {ct['contractorEik']}). "
                f"Възложител: {ct['authority']}. Стойност: {_fmt_eur(ct['eur'])} с 1 единствена оферта."
            ),
        })

    now_rfc = email.utils.format_datetime(dt.datetime.now(dt.timezone(dt.timedelta(hours=2))))
    xml_items = []
    for it in items:
        xml_items.append(
            "    <item>\n"
            f"      <title>{_esc(it['title'])}</title>\n"
            f"      <link>{_esc(it['link'])}</link>\n"
            f"      <guid isPermaLink=\"false\">{_esc(it['guid'])}</guid>\n"
            f"      <category>{_esc(it['category'])}</category>\n"
            f"      <pubDate>{_fmt_rfc2822(it['dateIso'])}</pubDate>\n"
            f"      <description>{_esc(it['description'])}</description>\n"
            "    </item>"
        )

    rss_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n'
        "  <channel>\n"
        "    <title>NAsvetlo · Алерти: АДФИ → Прокуратура, 265 Общини &amp; 1-Оферта ЗОП</title>\n"
        "    <link>https://nasvetlo.website/</link>\n"
        "    <description>Автоматизиран граждански алерт фийд на NAsvetlo: доклади на АДФИ към Прокуратурата (чл. 5, ал. 1, т. 5 ЗДФИ), договори с 1 оферта над €500K, 265 общини и Топ 500 фирми по ЗОП.</description>\n"
        "    <language>bg-BG</language>\n"
        f"    <lastBuildDate>{now_rfc}</lastBuildDate>\n"
        '    <atom:link href="https://nasvetlo.website/feed.xml" rel="self" type="application/rss+xml" />\n'
        + "\n".join(xml_items)
        + "\n  </channel>\n</rss>\n"
    )
    FEED_XML.write_text(rss_xml, encoding="utf-8")
    return items


def push_telegram(items: list[dict[str, str]], max_send: int = 5) -> int:
    token = os.environ.get("TG_BOT_TOKEN", "").strip()
    chat_id = os.environ.get("TG_CHAT_ID", "").strip()
    if not token or not chat_id:
        print("[SKIP] TG_BOT_TOKEN / TG_CHAT_ID not set; RSS updated without Telegram push.")
        return 0
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    sent: set[str] = set()
    if SENT_LOG.exists():
        sent = set(json.loads(SENT_LOG.read_text(encoding="utf-8")))

    sent_now = 0
    for it in items:
        if it["guid"] in sent:
            continue
        if sent_now >= max_send:
            break
        msg = f"🚨 {it['title']}\n\n{it['description']}\n\n🔗 {it['link']}"[:4000]
        req = urllib.request.Request(
            f"https://api.telegram.org/bot{token}/sendMessage",
            data=json.dumps({"chat_id": chat_id, "text": msg, "disable_web_page_preview": False}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            if resp.status == 200:
                sent.add(it["guid"])
                sent_now += 1
    SENT_LOG.write_text(json.dumps(sorted(sent), ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] Sent {sent_now} new alerts to Telegram.")
    return sent_now


def main() -> int:
    ap = argparse.ArgumentParser(description="NAsvetlo RSS 2.0 & Telegram Alert Engine")
    ap.add_argument("--telegram", action="store_true", help="Also push unseen alerts to Telegram")
    args = ap.parse_args()

    items = build_feed()
    print(f"[OK] Generated RSS feed -> {FEED_XML} ({len(items)} items)")
    if args.telegram:
        push_telegram(items)
    return 0


if __name__ == "__main__":
    sys.exit(main())
