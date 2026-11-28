#!/usr/bin/env python3
"""
NAsvetlo — МРЕЖАТА Automated 9:16 Vertical Reels Factory
Pipeline:
  1. edge-tts (bg-BG-BorislavNeural / bg-BG-KalinaNeural) -> 24kHz MP3 + exact timestamps
  2. ASS translucent dark-glass subtitle generator (safe-zone positioned for FB/IG/TikTok/Shorts)
  3. Playwright Chromium 1080x1920 choreographed capture of docs/mrezhata.html
  4. FFmpeg H.264/AAC composite with loudness normalization (-14 LUFS) & burned-in glass subtitles

Usage:
  python scripts/generate_mrezhata_reels.py --case 1
  python scripts/generate_mrezhata_reels.py --case 1 --voice bg-BG-KalinaNeural
  python scripts/generate_mrezhata_reels.py --all
"""
import argparse
import asyncio
import functools
import http.server
import os
import re
import shutil
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import edge_tts
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"
DEFAULT_OUT_DIR = Path(r"C:\Users\papic\Videos\NAsvetlo_Reels")
MOJO_ENGINE_SRC = ROOT / "scripts" / "mojo_reels_engine.mojo"
MOJO_ENGINE_BIN = ROOT / "scripts" / "mojo_reels_engine_linux"


def win_to_wsl_path(p: Path) -> str:
    s = p.resolve().as_posix()
    if len(s) >= 2 and s[1] == ":":
        return f"/mnt/{s[0].lower()}{s[2:]}"
    return s


def run_mojo_v3_media(bed_wav: Path, backdrop_rgb: Path, total_dur: float, impact_times=None, fps: int = 30) -> float:
    """Invoke native Mojo 1.1.0 engine via WSL to synthesize 24kHz WAV bed + 540x960 RGB24 motion backdrop."""
    imp_csv = ",".join(f"{t:.3f}" for t in (impact_times or [0.25]))
    t0 = time.monotonic()
    if MOJO_ENGINE_BIN.exists():
        cmd = [
            "wsl",
            "-e",
            win_to_wsl_path(MOJO_ENGINE_BIN),
            "both",
            win_to_wsl_path(bed_wav),
            win_to_wsl_path(backdrop_rgb),
            f"{total_dur:.2f}",
            imp_csv,
            str(fps),
        ]
    else:
        cmd = [
            "wsl",
            "-e",
            "/home/user/.pixi/bin/mojo",
            win_to_wsl_path(MOJO_ENGINE_SRC),
            "both",
            win_to_wsl_path(bed_wav),
            win_to_wsl_path(backdrop_rgb),
            f"{total_dur:.2f}",
            imp_csv,
            str(fps),
        ]
    subprocess.run(cmd, check=True)
    return time.monotonic() - t0


def render_v3_overlays_png(base_url: str, case_meta: dict, tmp_dir: Path) -> dict:
    """Capture 6 crisp 1080x1920 transparent Broadcast v4.1 PNG overlays (incl. separate stamp layer for synchronized slam)."""
    origin = base_url.rsplit("/", 1)[0] + "/"
    out_paths = {
        "hud": tmp_dir / "v3_hud.png",
        "hook": tmp_dir / "v3_hook.png",
        "chain": tmp_dir / "v3_chain.png",
        "dossier": tmp_dir / "v3_dossier.png",
        "stamp": tmp_dir / "v3_stamp.png",
        "outro": tmp_dir / "v3_outro.png",
    }
    css = """
      * { box-sizing: border-box; margin: 0; padding: 0; }
      html, body { width: 1080px; height: 1920px; overflow: hidden; background: transparent !important; font-family: 'Segoe UI', sans-serif; }
      .v3-hud-bar { position:fixed; top:56px; left:32px; right:32px; display:flex; align-items:center; gap:16px; padding:14px 20px; border-radius:16px; background:rgba(3,13,22,0.88); border:1px solid rgba(255,217,56,0.34); box-shadow:0 12px 34px rgba(0,0,0,0.62); }
      .v3-hud-emblem { width:62px; height:62px; border-radius:50%; object-fit:cover; flex-shrink:0; border:1.5px solid rgba(255,217,56,0.55); box-shadow:0 0 18px rgba(239,68,68,0.4); }
      .v3-hud-mid { flex:1 1 auto; min-width:0; }
      .v3-hud-kicker { display:flex; align-items:center; gap:9px; font-family:Consolas,monospace; font-size:19px; font-weight:800; color:#fca5a5; letter-spacing:0.06em; text-transform:uppercase; }
      .v3-live-dot { width:10px; height:10px; border-radius:50%; background:#ef4444; box-shadow:0 0 12px 3px rgba(239,68,68,0.65); flex-shrink:0; }
      .v3-hud-title { margin-top:4px; font-size:27px; font-weight:900; color:#ffffff; letter-spacing:-0.01em; line-height:1.15; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .v3-eq { display:flex; align-items:flex-end; gap:5px; height:36px; flex-shrink:0; padding-left:6px; }
      .v3-eq span { width:6px; border-radius:3px; background:linear-gradient(180deg, #ffd938 0%, #ef4444 100%); }
      .v3-bottom-strip { position:fixed; bottom:108px; left:64px; right:64px; text-align:center; padding:8px 18px; border-radius:999px; background:rgba(3,13,22,0.86); border:1px solid rgba(148,163,184,0.28); font-family:Consolas,monospace; font-size:21px; font-weight:700; color:#e2e8f0; letter-spacing:0.05em; }
      .v3-hook-card { position:fixed; top:385px; left:46px; right:46px; overflow:hidden; background:linear-gradient(160deg, rgba(10,16,30,0.95) 0%, rgba(3,13,22,0.97) 100%); border:2px solid rgba(239,68,68,0.88); border-radius:20px; padding:34px 30px; text-align:center; box-shadow:0 24px 64px rgba(0,0,0,0.75), 0 0 46px rgba(239,68,68,0.34); }
      .v3-hook-badge { display:inline-block; padding:8px 20px; border-radius:999px; background:rgba(220,38,38,0.22); border:1.5px solid #ef4444; color:#fecaca; font-family:Consolas,monospace; font-size:21px; font-weight:800; letter-spacing:0.06em; text-transform:uppercase; margin-bottom:18px; }
      .v3-hook-stat { font-size:74px; font-weight:900; line-height:1.03; letter-spacing:-0.02em; background:linear-gradient(180deg, #fff7cc 0%, #ffd938 52%, #f59e0b 100%); -webkit-background-clip:text; -webkit-text-fill-color:transparent; filter:drop-shadow(0 4px 16px rgba(245,158,11,0.42)); }
      .v3-hook-sub { margin-top:16px; font-size:27px; font-weight:700; color:#f8fafc; line-height:1.3; }
      .v3-chain-wrap { position:fixed; top:220px; left:42px; right:42px; padding:18px 20px; border-radius:18px; background:rgba(3,13,22,0.84); border:1px solid rgba(148,163,184,0.26); box-shadow:0 20px 56px rgba(0,0,0,0.72); }
      .v3-chain-hdr { font-family:Consolas,monospace; font-size:19px; font-weight:800; color:#ffd938; letter-spacing:0.08em; text-transform:uppercase; text-align:center; margin-bottom:14px; }
      .v3-node { background:rgba(15,23,42,0.94); border:1.5px solid rgba(148,163,184,0.3); border-left:6px solid var(--nc, #f59e0b); border-radius:12px; padding:13px 18px; }
      .v3-node-role { font-family:Consolas,monospace; font-size:17px; font-weight:800; color:#94a3b8; letter-spacing:0.06em; text-transform:uppercase; }
      .v3-node-title { margin-top:3px; font-size:26px; font-weight:900; color:#ffffff; line-height:1.15; }
      .v3-node-detail { margin-top:3px; font-size:20px; font-weight:600; color:#cbd5e1; }
      .v3-conn { display:flex; align-items:center; justify-content:center; padding:7px 0; }
      .v3-conn-pill { padding:5px 16px; border-radius:999px; background:rgba(30,41,59,0.96); border:1px solid rgba(245,158,11,0.55); font-family:Consolas,monospace; font-size:18px; font-weight:800; color:#fde68a; letter-spacing:0.04em; text-transform:uppercase; }
      .v3-conn-pill.is-alert { background:linear-gradient(90deg, #b91c1c, #dc2626); border-color:#fca5a5; color:#ffffff; box-shadow:0 0 22px 4px rgba(239,68,68,0.55); }
      .v3-dossier { position:fixed; top:300px; left:42px; right:42px; background:rgba(6,11,22,0.94); border:1.5px solid rgba(255,217,56,0.68); border-radius:18px; padding:24px 26px; box-shadow:0 22px 60px rgba(0,0,0,0.78); }
      .v3-dossier-hdr { font-family:Consolas,monospace; font-size:20px; font-weight:800; color:#f87171; letter-spacing:0.08em; text-transform:uppercase; border-bottom:1px solid rgba(255,255,255,0.16); padding-bottom:10px; margin-bottom:10px; }
      .v3-dossier-row { display:flex; flex-direction:column; gap:2px; padding:10px 0; border-bottom:1px solid rgba(255,255,255,0.08); }
      .v3-dossier-row:last-child { border-bottom:none; }
      .v3-dossier-k { font-family:Consolas,monospace; font-size:19px; font-weight:700; color:#94a3b8; text-transform:uppercase; }
      .v3-dossier-v { font-size:25px; font-weight:800; color:#ffffff; line-height:1.25; }
      .v3-stamp { position:absolute; top:18px; right:22px; transform:rotate(-6deg); padding:8px 16px; border:3px solid #ef4444; border-radius:8px; background:rgba(127,29,29,0.92); color:#fef2f2; font-family:Consolas,monospace; font-size:21px; font-weight:900; letter-spacing:0.08em; text-transform:uppercase; box-shadow:0 0 28px rgba(239,68,68,0.65); }
      .v3-outro { position:fixed; inset:0; background:#030d16; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:60px 48px 340px; text-align:center; }
      .v3-outro-logo { width:840px; max-width:92vw; height:auto; mix-blend-mode:lighten; -webkit-mask-image:radial-gradient(ellipse 74% 76% at 50% 50%, #000 54%, transparent 94%); mask-image:radial-gradient(ellipse 74% 76% at 50% 50%, #000 54%, transparent 94%); }
      .v3-outro-cta { margin-top:26px; padding:16px 38px; border-radius:999px; background:linear-gradient(90deg, #dc2626 0%, #d97706 100%); color:#ffffff; font-size:34px; font-weight:900; letter-spacing:0.02em; box-shadow:0 12px 38px rgba(220,38,38,0.5); }
      .v3-outro-tag { margin-top:16px; font-family:Consolas,monospace; font-size:22px; font-weight:700; color:#cbd5e1; letter-spacing:0.06em; }
    """
    emblem_url = case_meta.get("hud_emblem", "sigma3/emblem-mrezhata-sm.webp")
    outro_logo = case_meta.get("outro_logo", "sigma3/mrezhata-logo.webp")

    def build_doc(body_html: str) -> str:
        return f'<!doctype html><html lang="bg"><head><meta charset="utf-8"><base href="{origin}"><style>{css}</style></head><body>{body_html}</body></html>'

    hud_html = (
        f'<div class="v3-hud-bar">'
        f'<img class="v3-hud-emblem" src="{emblem_url}" alt="">'
        f'<div class="v3-hud-mid">'
        f'<div class="v3-hud-kicker"><span class="v3-live-dot"></span><span>{case_meta["kicker"]}</span></div>'
        f'<div class="v3-hud-title">{case_meta["title"]}</div>'
        f'</div>'
        f'<div class="v3-eq">'
        f'<span style="height:18px"></span><span style="height:30px"></span><span style="height:22px"></span><span style="height:34px"></span><span style="height:16px"></span>'
        f'</div></div>'
        f'<div class="v3-bottom-strip">NAsvetlo.website/mrezhata.html · SHA-256 ВЕРИФИЦИРАНО</div>'
    )
    badge = case_meta.get("hook_badge", "")
    hook_html = (
        f'<div class="v3-hook-card">'
        + (f'<div class="v3-hook-badge">{badge}</div>' if badge else "")
        + f'<div class="v3-hook-stat">{case_meta["hook_stat"]}</div>'
        + f'<div class="v3-hook-sub">{case_meta.get("hook_sub", "")}</div>'
        + '</div>'
    )
    chain_parts = ['<div class="v3-chain-wrap"><div class="v3-chain-hdr">ДОКУМЕНТАЛНА ВЕРИГА · ПУБЛИЧНИ РЕГИСТРИ</div>']
    nodes = case_meta.get("chain_nodes") or []
    for idx, n in enumerate(nodes):
        chain_parts.append(
            f'<div class="v3-node" style="--nc:{n.get("accent", "#f59e0b")}">'
            f'<div class="v3-node-role">{n["role"]}</div>'
            f'<div class="v3-node-title">{n["title"]}</div>'
            f'<div class="v3-node-detail">{n["detail"]}</div>'
            f'</div>'
        )
        if idx < len(nodes) - 1 and n.get("link_label"):
            cls = "v3-conn-pill is-alert" if n.get("alert") else "v3-conn-pill"
            chain_parts.append(f'<div class="v3-conn"><span class="{cls}">▼ {n["link_label"]} ▼</span></div>')
    chain_parts.append("</div>")
    chain_html = "".join(chain_parts)

    rows = case_meta.get("evidence_rows") or []
    rows_html = "".join(
        f'<div class="v3-dossier-row"><div class="v3-dossier-k">{k}</div><div class="v3-dossier-v">{v}</div></div>'
        for k, v in rows
    )
    dossier_html = (
        f'<div class="v3-dossier">'
        f'<div class="v3-dossier-hdr">ПРОВЕРЕНИ ДОКУМЕНТАЛНИ ФАКТИ</div>'
        f'{rows_html}'
        f'</div>'
    )
    stamp_html = (
        f'<div class="v3-dossier" style="background:transparent;border-color:transparent;box-shadow:none;">'
        f'<div class="v3-stamp">{case_meta.get("stamp_text", "ПОТВЪРДЕНО В РЕГИСТРИТЕ")}</div>'
        f'</div>'
    )
    outro_html = (
        f'<div class="v3-outro">'
        f'<img class="v3-outro-logo" src="{outro_logo}" alt="МРЕЖАТА">'
        f'<div class="v3-outro-cta">nasvetlo.website/mrezhata.html</div>'
        f'<div class="v3-outro-tag">100% ПУБЛИЧНИ РЕГИСТРИ · SHA-256 ВЕРИФИЦИРАНО</div>'
        f'</div>'
    )

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
        page = context.new_page()
        for key, html_body, transparent in [
            ("hud", hud_html, True),
            ("hook", hook_html, True),
            ("chain", chain_html, True),
            ("dossier", dossier_html, True),
            ("stamp", stamp_html, True),
            ("outro", outro_html, False),
        ]:
            page.set_content(build_doc(html_body), wait_until="networkidle")
            page.screenshot(path=str(out_paths[key]), omit_background=transparent)
        context.close()
        browser.close()
    return out_paths

# 10 Most Striking Verified Cases from nasvetlo_network_graph.json
# Each entry separates spoken Bulgarian text (for natural stress) from crisp subtitle display text
REEL_CASES = [
    {
        "id": 1,
        "slug": "01_toplofikacia_sofia",
        "kicker": "СЛУЧАЙ #01 · ТОП МОСТ ПО BRANDES",
        "title": "ТОПЛОФИКАЦИЯ СОФИЯ ЕАД",
        "search": "ТОПЛОФИКАЦИЯ СОФИЯ",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Кой е най-големият възел в българската институционална мрежа?",
                "Кой е №1 възел в институционалната мрежа?",
            ),
            (
                "Топлофикация София! Според математическия модел за централност, дружеството е на първо място със сто от сто.",
                "ТОПЛОФИКАЦИЯ СОФИЯ · Централност 100/100",
            ),
            (
                "Свързано с четиристотин осемдесет и един милиона евро по обществени поръчки и четиридесет и три дела в Софийския районен съд.",
                "€481,1 млн. по ЗОП · 43 дела в СРС (q < 0,01)",
            ),
            (
                "Провери цялата мрежа на живо в „На светло“ точка уебсайт.",
                "Провери на живо: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 2,
        "slug": "02_verigata_belovo",
        "kicker": "СЛУЧАЙ #02 · ВЕРИГА В 3 ПРЕХОДА",
        "title": "ОБЩИНА БЕЛОВО → ЕКО-ХИДРО-90 → СЪД",
        "preset_idx": 0,
        "mode": "preset_path",
        "voice_lines": [
            (
                "Как едно публично лице, една община и съдебно дело се свързват в три стъпки?",
                "Публично лице → Община → Съд (3 прехода)",
            ),
            (
                "В Белово крос-регистровият граф свързва декларации по закона за корупцията с Община Белово.",
                "Община Белово · Декларации по чл. 49 ЗПК",
            ),
            (
                "Оттам веригата води към Еко-Хидро деветдесет с четиридесет и пет милиона евро и търговско дело деветдесет и едно.",
                "Еко-Хидро-90 (€45,4 млн.) → ТД № 91/2026",
            ),
            (
                "Всяка връзка е с реален номер на дело. Виж я на „На светло“ точка уебсайт.",
                "Виж веригата: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 3,
        "slug": "03_obshtina_haskovo",
        "kicker": "СЛУЧАЙ #03 · МЕСТНА ВЛАСТ · ЗПК",
        "title": "ОБЩИНА ХАСКОВО · €87,6 МЛН.",
        "search": "ДАНИЕЛ РУМЕНОВ ГАРГОВ",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Осемдесет и седем цяло и шест милиона евро обществени поръчки в един общински клъстер.",
                "€87,6 млн. по ЗОП в един общински клъстер",
            ),
            (
                "В Община Хасково графът осветява шест свързани дружества по Търговския регистър.",
                "Община Хасково · 6 свързани дружества по ТР",
            ),
            (
                "Декларациите пред комисията и договорите по обществени поръчки вече са на една карта.",
                "КПК Таблица 9 × ЦАИС ЕОП на една карта",
            ),
            (
                "Отвори паспорта на обекта на „На светло“ точка уебсайт.",
                "Отвори паспорта: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 4,
        "slug": "04_aec_kozloduy_j3",
        "kicker": "СЛУЧАЙ #04 · ЕНЕРГЕТИКА & МОДУЛ J3",
        "title": "АЕЦ КОЗЛОДУЙ ↔ КАНТОРИ J3 ↔ ТЕЦ МАРИЦА 3",
        "preset_idx": 2,
        "mode": "preset_path",
        "voice_lines": [
            (
                "Един цяло и тридесет и седем милиарда евро обществени поръчки в АЕЦ Козлодуй.",
                "АЕЦ Козлодуй ЕАД · €1,37 млрд. по ЗОП",
            ),
            (
                "Графът свързва договорите за правни услуги без състезание с търговските спорове за двадесет и пет милиона евро.",
                "Правни договори J3 ↔ Искове с ТЕЦ Марица 3",
            ),
            (
                "Всеки договор е с точен уникален номер и дата от портала за обществени поръчки.",
                "Точни УНП от ЦАИС ЕОП и дела от ЕИСС",
            ),
            (
                "Провери енергийния сектор на „На светло“ точка уебсайт.",
                "Провери на живо: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 5,
        "slug": "05_obshtina_blagoevgrad",
        "kicker": "СЛУЧАЙ #05 · ЧЛ. 49 ЗПК",
        "title": "ОБЩИНА БЛАГОЕВГРАД · €39,9 МЛН.",
        "search": "РАСТЕР-ЮГ",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Близо четиридесет милиона евро и деветдесет и осем договора за една свързана фирма.",
                "€39,9 млн. · 98 договора за една фирма",
            ),
            (
                "В Благоевград публичните регистри свързват дружеството Растер-Юг директно с общински съветник.",
                "РАСТЕР-ЮГ ООД ↔ Община Благоевград (чл. 49 ЗПК)",
            ),
            (
                "Нищо не е скрито — данните идват директно от Търговския регистър и Сметната палата.",
                "100% официални данни: ТРРЮЛНЦ × КПК × ЦАИС ЕОП",
            ),
            (
                "Изследвай графа безплатно на „На светло“ точка уебсайт.",
                "Изследвай сам: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 6,
        "slug": "06_patinzheneringstroy_api",
        "kicker": "СЛУЧАЙ #06 · ИНФРАСТРУКТУРА & АПИ",
        "title": "ПЪТИНЖЕНЕРИНГСТРОЙ-Т ↔ АПИ",
        "search": "ПЪТИНЖЕНЕРИНГСТРОЙ-Т",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Сто петдесет и три милиона евро пътни договори — и след това съдебни дела срещу държавата.",
                "€153,3 млн. по ЗОП + дела срещу АПИ и общини",
            ),
            (
                "Пътинженерингстрой-Т води едновременно търговски дела срещу пътната агенция и Община Омуртаг при един и същи съдия.",
                "ТД № 59/2026 & ТД № 46/2026 · ОС Търговище",
            ),
            (
                "Всички номера на дела и съдебни актове са достъпни с един клик в паспорта на възела.",
                "Директни връзки към ЕПЕП / ЕИСС и ЦАИС ЕОП",
            ),
            (
                "Виж инфраструктурния клъстер на „На светло“ точка уебсайт.",
                "Виж на живо: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 7,
        "slug": "07_verigata_plovdiv",
        "kicker": "СЛУЧАЙ #07 · ВЕРИГА В 3 ПРЕХОДА",
        "title": "ОБЩИНА ПЛОВДИВ → ВТД 574/2026 → САС",
        "preset_idx": 1,
        "mode": "preset_path",
        "voice_lines": [
            (
                "Как се проследява връзка от общински съветник до Апелативния съд в София за пет секунди?",
                "От Община Пловдив до Апелативен съд София",
            ),
            (
                "Търсачката Път А до Б намира автоматично най-кратката документална верига между регистрите.",
                "Търсачка „Път A ↔ B“ · Точен BFS алгоритъм",
            ),
            (
                "Декларация по закона, Община Пловдив, въззивно търговско дело петстотин седемдесет и четири и решаващият състав.",
                "ЗПК → Община Пловдив → ВТД № 574/2026 → САС",
            ),
            (
                "Тествай търсачката сам на „На светло“ точка уебсайт.",
                "Тествай сам: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 8,
        "slug": "08_stolichna_obshtina",
        "kicker": "СЛУЧАЙ #08 · МУЛТИ-КЛЪСТЕРЕН МОСТ",
        "title": "СТОЛИЧНА ОБЩИНА · €1,21 МЛРД.",
        "search": "СТОЛИЧНА ОБЩИНА",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Един цяло и двадесет и един милиарда евро обществени поръчки в един-единствен възел.",
                "СТОЛИЧНА ОБЩИНА · €1,21 млрд. по ЗОП",
            ),
            (
                "Столична община е вторият най-силен мост в графа — свързва пътни спорове, декларации и съдебни дела в Софийския градски съд.",
                "Мост между 3 клъстера · Централност 77/100",
            ),
            (
                "Само с един клик можеш да изолираш преките връзки и да изтеглиш данните.",
                "Изолация 1-хоп · 4-слоен паспорт · JSON експорт",
            ),
            (
                "Отвори картата на „На светло“ точка уебсайт.",
                "Отвори картата: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 9,
        "slug": "09_telk_kardzhali_silistra",
        "kicker": "СЛУЧАЙ #09 · ЗДРАВЕОПАЗВАНЕ & ТЕЛК",
        "title": "МБАЛ КЪРДЖАЛИ & МБАЛ СИЛИСТРА",
        "search": "ДАФОВСКИ",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Четиридесет и един процента от пенсионерите в Силистра и тридесет и осем процента ръст в Кърджали.",
                "Силистра 41% ТЕЛК · Кърджали +38% ръст",
            ),
            (
                "Областните болници управляват над шестдесет милиона евро обществени поръчки и са входната врата към комисиите.",
                "МБАЛ Кърджали (€50,5 млн.) & МБАЛ Силистра",
            ),
            (
                "Здравният клъстер обединява болници, доставчици на апаратура и търговски дела в един граф.",
                "Здравен сектор · НЗОК / НОИ / ЦАИС ЕОП",
            ),
            (
                "Разгледай фактите на „На светло“ точка уебсайт.",
                "Разгледай фактите: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 10,
        "slug": "10_ivss_eiss_concentration",
        "kicker": "СЛУЧАЙ #10 · СЪДЕБНА КОНЦЕНТРАЦИЯ",
        "title": "ЕИСС ОДИТ · FDR q < 0,01",
        "search": "ИНСПЕКТОРАТ КЪМ ВИСШИЯ",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Два цяло и двадесет и три милиона съдебни дела, проверени с точен математически тест.",
                "2 234 509 дела в ЕИСС · Тест Benjamini–Hochberg",
            ),
            (
                "Графът показва петдесет и четири реални производства и шестдесет и седем съдии с висока статистическа концентрация.",
                "54 дела · 67 съдии · 18 адвокатски кантори (J3)",
            ),
            (
                "Всяка цифра е криптографски подписана с локална проверка директно в браузъра.",
                "100% публични регистри · SHA-256 Rust/Wasm",
            ),
            (
                "Провери системата сам на „На светло“ точка уебсайт.",
                "Провери сам: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 11,
        "slug": "11_karierite_me_api",
        "kicker": "СЛУЧАЙ #11 · ВЕРТИКАЛЕН МОНОПОЛ",
        "title": "КАРИЕРИТЕ (МЕ) + ПЪТНИТЕ ПОРЪЧКИ (АПИ)",
        "search": "МИНИСТЕРСТВО НА ЕНЕРГЕТИКАТА",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Кой държи едновременно и държавните кариери за камък, и милиардите за магистрали?",
                "Кой държи и кариерите, и милиардите от АПИ?",
            ),
            (
                "Кръстосахме концесиите на Министерството на енергетиката с най-големите пътни строители в България.",
                "МЕ Концесии × ЦАИС ЕОП · 12 мега-строители",
            ),
            (
                "Дванадесет компании като Главболгарстрой, Грома Холд и Европейски пътища държат кариери за десетилетия и печелят близо пет милиарда евро.",
                "€1,20 млрд. директно + €3,64 млрд. в ДЗЗД",
            ),
            (
                "Виж пълната карта на кариерите на „На светло“ точка уебсайт.",
                "Виж картата: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 12,
        "slug": "12_ivss_red_flag_sadii",
        "kicker": "СЛУЧАЙ #12 · ЕИСС × ИВСС",
        "title": "СЪДИИ С RED ФЛАГ × САНКЦИИ В ИВСС",
        "search": "ИНСПЕКТОРАТ КЪМ ВСС",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Какво открихме, когато кръстосахме съдиите с червен флаг от съдебния одит със списъците на Инспектората?",
                "ЕИСС RED флагове × Списъци на ИВСС",
            ),
            (
                "Двама съдии с тежка статистическа концентрация на дела излязоха директно в регистрите на Инспектората за неподадени в срок декларации.",
                "2 точни 3-именни съвпадения (чл. 175а ЗСВ)",
            ),
            (
                "А междувременно основният сървър на Инспектората за имуществени декларации на магистрати изобщо не работи.",
                "Сървърът за декларации на ИВСС е паднал!",
            ),
            (
                "Провери фактите и подай сигнал от „На светло“ точка уебсайт.",
                "Провери фактите: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 13,
        "slug": "13_feniks_kms_mini_maritsa",
        "kicker": "СЛУЧАЙ #13 · ФЕНИКС-ВЕРИГИ & BLACK BOX",
        "title": "КМС (26 ДНИ ДО €52M) & МИНИ МАРИЦА-ИЗТОК",
        "search": "КМС (В несъстоятелност)",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Стара фирма влиза в несъстоятелност — а ново дружество със същото име печели петдесет и два милиона евро за двадесет и шест дни!",
                "КМС в несъстоятелност → Ново КМС: 26 дни → €52,35M",
            ),
            (
                "Това е класическа Феникс-верига към Топлофикация София, документирана директно по Търговския регистър.",
                "Феникс-верига (ТРРЮЛНЦ Module 5) → Топлофикация",
            ),
            (
                "В графа добавихме и Мини Марица-изток с четиристотин седемдесет и седем милиона евро и нула отворени данни.",
                "Мини Марица-изток (€477M) · №5 Black Box + ПИМК",
            ),
            (
                "Разгледай всички връзки на „На светло“ точка уебсайт.",
                "Разгледай графа: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 14,
        "slug": "14_otneti_licenzi_mvr_dnsk",
        "kicker": "СЛУЧАЙ #14 · ОТНЕТИ И ИЗТЕКЛИ ЛИЦЕНЗИ",
        "title": "МВР ОТНЕТ ЛИЦЕНЗ & ДНСК ИЗТЕКЪЛ НАДЗОР",
        "search": "ДНСК (СТРОИТЕЛЕН НАДЗОР",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Може ли фирма с отнет лиценз от МВР да спечели обществена поръчка за въоръжена охрана на държавна институция?",
                "Отнет лиценз от МВР → Въоръжена охрана по ЗОП?",
            ),
            (
                "Официалните регистри показват фирми с отнет лиценз, спечелили охраната на Българското национално радио и Министерството на туризма.",
                "БАТ Секюрити → БНР · Селена 52 → Мин. туризма",
            ),
            (
                "А деветдесет и два консултанта с изтекло удостоверение от ДНСК продължават да печелят милиони за строителен надзор.",
                "92 изтекли консултанти ДНСК · €14,12M №1 случай",
            ),
            (
                "Отпечатай готово PDF досие на „На светло“ точка уебсайт.",
                "Отпечатай досие: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 15,
        "slug": "15_v2_aneks_avtomagistrali_1bn",
        "v2": True,
        "voice": "bg-BG-KalinaNeural",
        "rate": "+5%",
        "pitch": "+0Hz",
        "kicker": "СЛУЧАЙ #15 · АНЕКС ЧЛ. 116 ЗОП (+50%)",
        "title": "АВТОМАГИСТРАЛИ ЕАД · €1,02 МЛРД.",
        "hook_stat": "+€64,4 МЛН. АНЕКС (+50%)",
        "hook_sub": "След подписване на договора с АПИ · ЕИК 831646048",
        "evidence_rows": [
            ("Общ обем ЗОП", "€1 017 969 271 (13 договора АПИ)"),
            ("Анекс чл. 116", "+€64,37 млн. (+50%) · УНП 00044-2023-0018"),
            ("Регистър ЗМИП", "Липсващ запис за действителен собственик"),
        ],
        "search": "АВТОМАГИСТРАЛИ ЕАД",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Един милиард и осемнадесет милиона евро обществени поръчки — и шестдесет и четири милиона отгоре само с един анекс!",
                "€1,02 МЛРД. ЗОП + €64,4 МЛН. АНЕКС (+50%)!",
            ),
            (
                "Автомагистрали ЕАД получава петдесет процента оскъпяване след подписването на договора с пътната агенция.",
                "АВТОМАГИСТРАЛИ ЕАД · УНП 00044-2023-0018",
            ),
            (
                "Осем от тринадесетте договора са спечелени с една единствена оферта, без никаква конкуренция.",
                "8 от 13 договора с 1 оферта · ЦАИС ЕОП",
            ),
            (
                "Виж точния договор и отпечатай PDF досие в На светло точка уебсайт.",
                "Провери договора: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 16,
        "slug": "16_v2_oblast_burgas",
        "v2": True,
        "voice": "bg-BG-KalinaNeural",
        "rate": "+5%",
        "pitch": "+0Hz",
        "kicker": "СЕРИЯ 28 ОБЛАСТИ · БУРГАС (BG341)",
        "title": "ОБЛАСТ БУРГАС НА СВЕТЛО",
        "hook_stat": "БУРГАС · €1,80 МЛРД.",
        "hook_sub": "9 001 договора · 36 свързани лица · 705 незаконни строежа",
        "evidence_rows": [
            ("Обществени поръчки", "€1,80 млрд. (9 001 договора по ЦАИС ЕОП)"),
            ("Местна власт (ЗПК)", "36 свързани лица · 3 със самовъзлагане"),
            ("ДНСК & Кариери", "705 заповеди ДНСК (110 неизпълнени) · 34 кариери"),
        ],
        "search": "ТРП БУРГАС 2023",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Един милиард и осемстотин милиона евро обществени поръчки в област Бургас — къде отиват парите?",
                "БУРГАС · €1,80 МЛРД. по обществени поръчки!",
            ),
            (
                "Кръстосаният одит засича тридесет и шест свързани длъжностни лица, три случая на самовъзлагане и сто двадесет и четири милиона в консорциума ТРП Бургас.",
                "36 лица по ЗПК · ДЗЗД ТРП Бургас (€124 млн.)",
            ),
            (
                "Към това добавяме седемстотин и пет заповеди на ДНСК за незаконни строежи, сто и десет от които още стоят неизпълнени.",
                "705 незаконни строежа ДНСК · 110 неизпълнени",
            ),
            (
                "Провери Бургас и своята община на живо в На светло точка уебсайт.",
                "Виж област Бургас: nasvetlo.website",
            ),
        ],
    },
    {
        "id": 17,
        "slug": "17_v2_oblast_varna",
        "v2": True,
        "voice": "bg-BG-KalinaNeural",
        "rate": "+5%",
        "pitch": "+0Hz",
        "kicker": "СЕРИЯ 28 ОБЛАСТИ · ВАРНА (BG331)",
        "title": "ОБЛАСТ ВАРНА НА СВЕТЛО",
        "hook_stat": "ВАРНА · €2,10 МЛРД.",
        "hook_sub": "10 678 договора · €189,6M скрити ДЗЗД · 38 кариери",
        "evidence_rows": [
            ("Обществени поръчки", "€2,10 млрд. (10 678 договора по ЦАИС ЕОП)"),
            ("Скрити консорциуми", "€189,6 млн. скрити ДЗЗД · 24 свързани лица"),
            ("ДНСК & Кариери МЕ", "461 незаконни строежа · 38 кариерни концесии"),
        ],
        "search": "ПЪТИЩА И МОСТОВЕ ЕООД",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Два цяло и един милиарда евро обществени поръчки във Варна — и близо сто и деветдесет милиона скрити в консорциуми!",
                "ВАРНА · €2,10 МЛРД. ЗОП + €189,6M скрити ДЗЗД!",
            ),
            (
                "Във Варненска област засякохме двадесет и четири свързани длъжностни лица, тридесет и осем кариерни концесии и четиристотин шестдесет и един незаконни строежа.",
                "24 лица по ЗПК · 38 кариери · 461 ДНСК заповеди",
            ),
            (
                "Компании като Пътища и мостове съчетават държавни кариери с десетки милиони по обществени поръчки.",
                "Кариера Суворово-2 (35 г.) + €65,1M ЗОП и ДЗЗД",
            ),
            (
                "Разгледай пълния рентген на Варна в На светло точка уебсайт.",
                "Виж област Варна: nasvetlo.website",
            ),
        ],
    },
    {
        "id": 18,
        "slug": "18_v2_oblast_stara_zagora",
        "v2": True,
        "voice": "bg-BG-KalinaNeural",
        "rate": "+5%",
        "pitch": "+0Hz",
        "kicker": "СЕРИЯ 28 ОБЛАСТИ · СТАРА ЗАГОРА (BG344)",
        "title": "СТАРА ЗАГОРА · €2,58 МЛРД.",
        "hook_stat": "СТАРА ЗАГОРА · €2,58 МЛРД.",
        "hook_sub": "9 941 договора · 4 самовъзлагания · Мини Марица-изток €477M",
        "evidence_rows": [
            ("Обществени поръчки", "€2,58 млрд. (9 941 договора · 23 ЗПК лица)"),
            ("Самовъзлагане", "4 случая на самовъзлагане · Индекс риск 54/100"),
            ("Black Box №5", "Мини Марица-изток (€477M) · 0 масива в egov.bg"),
        ],
        "search": "МИНИ МАРИЦА - ИЗТОК ЕАД",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Два милиарда и петстотин осемдесет милиона евро обществени поръчки в област Стара Загора!",
                "СТАРА ЗАГОРА · €2,58 МЛРД. по ЗОП!",
            ),
            (
                "В центъра на областта стои Мини Марица-изток с четиристотин седемдесет и седем милиона евро и абсолютна нула отворени данни.",
                "Мини Марица-изток (€477M) · №5 Черна кутия",
            ),
            (
                "Областният радар отчита и четири случая на самовъзлагане, плюс договори за милиони с една единствена оферта.",
                "4 самовъзлагания · 23 лица по ЗПК · ЦАИС ЕОП",
            ),
            (
                "Отвори Стара Загора и отпечатай PDF досие в На светло точка уебсайт.",
                "Виж Стара Загора: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 19,
        "slug": "19_v2_dariteli_erik_zop",
        "v2": True,
        "voice": "bg-BG-KalinaNeural",
        "rate": "+5%",
        "pitch": "+0Hz",
        "kicker": "СЛУЧАЙ #19 · СМЕТНА ПАЛАТА ЕРИК × КПК × ЗОП",
        "title": "ПАРТИЙНИ ДАРИТЕЛИ & ОБЩЕСТВЕНИ ПОРЪЧКИ",
        "hook_stat": "98,5% БЕЗ ПРЕЗИМЕ В ЕРИК",
        "hook_sub": "3 716 партийни дарители (4,63 млн. лв.) · 2023–2026",
        "evidence_rows": [
            ("Регистър ЕРИК", "3 716 дарители · 98,5% публикувани без презиме"),
            ("Дарение vs Заплата", "51 129 лв. дарение при 60 560 лв. год. доход (КПК)"),
            ("Големи дарители", "150 000 лв. дарение · директни връзки към ЗОП"),
        ],
        "search": "Радослав Сабинов Ревански",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Знаете ли защо никой досега не можеше автоматично да провери кой дарява на партиите и после печели обществени поръчки?",
                "Защо партийните дарители оставаха скрити?",
            ),
            (
                "Защото в регистъра ЕРИК на Сметната палата деветдесет и осем и половина процента от дарителите са записани само с две имена, без презиме!",
                "98,5% от 3 716 дарители в ЕРИК са БЕЗ презиме!",
            ),
            (
                "Разбихме тази пречка и засякохме директни мостове — включително дарение от петдесет и една хиляди лева при шейсет хиляди годишна заплата.",
                "51 129 лв. дарение при 60 560 лв. заплата (КПК)",
            ),
            (
                "Виж всички верифицирани дарители на На светло точка уебсайт.",
                "Провери ЕРИК × ЗОП: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 20,
        "slug": "20_v3_haskovo_eppo_vrazkata",
        "v2": True,
        "v3": True,
        "voice": "bg-BG-KalinaNeural",
        "rate": "+5%",
        "pitch": "+0Hz",
        "kicker": "ИЗВЪНРЕДНО #20 · ХАСКОВО · EPPO × КПК × ЗОП",
        "title": "ХАСКОВО: ВРЪЗКАТА, КОЯТО „НЕ ВИЖДАТ“",
        "hook_stat": "€22,53 МЛН. ЕС",
        "hook_badge": "3-МА АРЕСТУВАНИ ОБЩИНСКИ СЪВЕТНИЦИ",
        "hook_sub": "Строител ↔ Надзор на едни и същи обекти в 6 общини",
        "stamp_text": "ПОТВЪРДЕНО В 4 РЕГИСТЪРА",
        "chain_nodes": [
            {
                "role": "ОБС ХАСКОВО · АРЕСТ EPPO",
                "title": "ДАНИЕЛ РУМЕНОВ ГАРГОВ",
                "detail": "КПК Г8815/2026 · €87,58M ЗОП + €17,79M ДЗЗД",
                "accent": "#f59e0b",
                "link_label": "КОНТРОЛИРА СТРОИТЕЛЯ",
            },
            {
                "role": "СТРОИТЕЛ · ЕИК 126729838",
                "title": "ЕКО ТРАДЕКС ГРУП АД",
                "detail": "30 ЕС договора (€22,53M) · 9 с 1 оферта (€9,09M)",
                "accent": "#ef4444",
                "link_label": "СТРОИТЕЛ ↔ НАДЗОР · КЛЕТКА 1 (6 ОБЩИНИ)",
                "alert": True,
            },
            {
                "role": "СТРОИТЕЛЕН НАДЗОР · ЕИК 126182689",
                "title": "ГАРАНТ - 2000 ООД",
                "detail": "65 договора / 23 ЕС · УНП 00211-2022-0005",
                "accent": "#38bdf8",
                "link_label": "СЪСОБСТВЕНИЦИ + ОБЩ БОРД „ЯНТРА-ТРАНСПОРТ“",
            },
            {
                "role": "ОБС ХАСКОВО · АРЕСТ EPPO",
                "title": "Г. ГЕОРГИЕВ & П. НИКОЛОВ",
                "detail": "КПК Г7354 & Г8121 · Недеклариран борд в ЕИК 814255710",
                "accent": "#f59e0b",
                "link_label": "",
            },
        ],
        "evidence_rows": [
            ("Строител (Гаргов)", "ЕКО ТРАДЕКС ГРУП · 30 ЕС (€22,53M) · 9 с 1 оферта"),
            ("Надзор (Георгиев/Николов)", "ГАРАНТ - 2000 ООД · 23 ЕС · същият обект Клетка 1"),
            ("УНП (Клетка 1 & Дом)", "00211-2021-0058 ↔ 00211-2022-0005 · 00211-2024-0068"),
            ("Общ борд & КПК 2026", "ЯНТРА - ТРАНСПОРТ АД · Г8815 / Г7354 / Г8121"),
        ],
        "search": "ГАРАНТ - 2000 ООД",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Нямало достатъчно доказателства за връзката в Хасково? Отворихме четири публични регистъра и я извадихме за секунди!",
                "Уж нямало доказателства за връзката в Хасково?",
            ),
            (
                "Трима от задържаните по делото на Европейската прокуратура — Даниел Гаргов, Георги Георгиев и Петър Николов — са действащи общински съветници в Община Хасково.",
                "3-ма арестувани по EPPO = общински съветници в Хасково",
            ),
            (
                "Фирмата на Гаргов Еко Традекс Груп строи за двадесет и два и половина милиона евро по европрограми, а Гарант две хиляди на Георгиев и Николов е строителен надзор на същите обекти в шест общини — плюс общ съвет на директорите в Янтра Транспорт!",
                "ЕКО ТРАДЕКС (€22,53M) ↔ ГАРАНТ-2000 (Надзор) + общ борд",
            ),
            (
                "Всички номера на договори, декларации пред КПК и връзката на живо са в Мрежата на На светло точка уебсайт.",
                "Виж цялата верига: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 21,
        "slug": "21_v3_varna_obs_hristo_dimitrov_eqs",
        "v2": True,
        "v3": True,
        "voice": "bg-BG-KalinaNeural",
        "rate": "+5%",
        "pitch": "+0Hz",
        "kicker": "ИЗВЪНРЕДНО #21 · ОБС ВАРНА · КПК × ТРРЮЛНЦ × ЗОП",
        "title": "ПРЕДСЕДАТЕЛЯТ НА ОБС ВАРНА · КПК 2026",
        "hook_stat": "EQS 580 ЗА 18 019 ЛВ.",
        "hook_badge": "ОФИЦИАЛНА ДЕКЛАРАЦИЯ КПК · Г3455/2026",
        "hook_sub": "€74,25 млн. поръчки и скрити ДЗЗД около група „ПЛАНЕКС“",
        "stamp_text": "ПОТВЪРДЕНО: КПК × ТР × ЗОП",
        "chain_nodes": [
            {
                "role": "ПРЕДСЕДАТЕЛ НА ОБС ВАРНА",
                "title": "ХРИСТО АТАНАСОВ ДИМИТРОВ",
                "detail": "КПК Г3455 (28.04.2026) · EQS 580 (2025) за 18 019 лв.",
                "accent": "#f59e0b",
                "link_label": "0 ФИРМИ В ТАБЛ. 9 ↔ СЕМЕЙНО УПРАВЛЕНИЕ",
            },
            {
                "role": "ТРРЮЛНЦ · ЕИК 813087785 & 202694924",
                "title": "ПЛАНЕКС ЕООД & ПЛАНЕКС ИНФРАСТРУКТУРА",
                "detail": "Управител: Полина Николова · СИГМА: недекларирана",
                "accent": "#ef4444",
                "link_label": "12 СКРИТИ ДЗЗД (€61,54M) + 21 ДИРЕКТНИ (€12,72M)",
                "alert": True,
            },
            {
                "role": "ЦАИС ЕОП · УНП 00797-2023-0006",
                "title": "ДЕТСКА БОЛНИЦА „СВ. АНАСТАСИЯ“ БУРГАС",
                "detail": "€36,01 млн. · 4 анекса за +€1,25 млн. (до 07.01.2026)",
                "accent": "#38bdf8",
                "link_label": "ОБЩ ПУБЛИЧЕН РЕСУРС ПО РЕГИСТРИ",
            },
            {
                "role": "СПЕСТЯВАНИЯ (КПК ТАБЛ. 5)",
                "title": "284 294 ЛВ. ВЛОГ (+139 088 ЛВ. ЗА 2 Г.)",
                "detail": "2024: 145 206 лв. → 2025: 244 626 лв. → 2026: 284 294 лв.",
                "accent": "#10b981",
                "link_label": "",
            },
        ],
        "evidence_rows": [
            ("КПК Г3455 (28.04.2026)", "Mercedes-Benz EQS 580 (2025) · 18 019 лв."),
            ("Спестявания (Табл. 5)", "284 294 лв. (+139 088 лв. за 2 г.) · 0 фирми в Табл. 9"),
            ("Скрити ДЗЗД (ПЛАНЕКС)", "€61,54 млн. (12 ДЗЗД) + €12,72 млн. директни"),
            ("УНП 00797-2023-0006", "Детска болница Бургас €36,01 млн. · 4 анекса"),
        ],
        "search": "Христо Атанасов Димитров",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Как се купува чисто нов Мерцедес И Кю Ес петстотин и осемдесет за осемнадесет хиляди лева?",
                "Мерцедес EQS 580 за 18 019 лв.?",
            ),
            (
                "Това пише лично председателят на Общинския съвет във Варна Христо Атанасов Димитров в декларацията си пред Комисията за противодействие на корупцията от април две хиляди двадесет и шеста.",
                "Христо Атанасов Димитров · КПК Г3455 / 28.04.2026",
            ),
            (
                "Докато спестяванията му скачат до двеста осемдесет и четири хиляди лева, а фирмите Планекс държат седемдесет и четири милиона евро поръчки — включително тридесет и шест милиона за детската болница в Бургас с четири анекса до януари.",
                "€74,25 млн. ЗОП и скрити ДЗЗД · УНП 00797-2023-0006",
            ),
            (
                "Провери цялата декларация и всички договори в Мрежата на На светло точка уебсайт.",
                "Провери в МРЕЖАТА: nasvetlo.website/mrezhata.html",
            ),
        ],
    },
    {
        "id": 22,
        "slug": "22_v3_53bn_300_dushi_piramidata",
        "v2": True,
        "v3": True,
        "voice": "bg-BG-KalinaNeural",
        "rate": "+5%",
        "pitch": "+0Hz",
        "kicker": "ИЗВЪНРЕДНО #22 · ПИРАМИДАТА · ЦАИС ЕОП × ТРРЮЛНЦ × ЗМИП",
        "title": "€53,22 МЛРД. В РЪЦЕТЕ НА ~300 ДУШИ",
        "hook_stat": "300 ДУШИ × 6 000 000+",
        "hook_badge": "МАТЕМАТИКА НА РЕГИСТРИТЕ · GINI 0.906",
        "hook_sub": "Къде отиват €53,225 млрд. от обществените поръчки в България?",
        "stamp_text": "ДОКАЗАНО: GINI 0.906 · SHA-256",
        "chain_nodes": [
            {
                "role": "ЦАИС ЕОП · 17 419 ИЗПЪЛНИТЕЛИ",
                "title": "€53,225 МЛРД. ПУБЛИЧЕН РЕСУРС",
                "detail": "Коефициент на Джини: 0.9060 (екстремна концентрация)",
                "accent": "#f59e0b",
                "link_label": "ТОП 1% (192 ФИРМИ) = 50% ОТ ВСИЧКИ ПАРИ (€26,65 МЛРД.)",
            },
            {
                "role": "КОНСОЛИДАЦИЯ ПО ЧЛ. 63 ЗМИП",
                "title": "5,97 ФИРМИ/ДЗЗД НА 1 СОБСТВЕНИК",
                "detail": "50% при ~35–50 ядра · 80% (€42,58 млрд.) при ~280–300 души",
                "accent": "#ef4444",
                "link_label": "ПРИМЕР: 4-ЕТАЖНА МАТРЕШКА В ТРРЮЛНЦ",
                "alert": True,
            },
            {
                "role": "ПИРАМИДАТА · €154,9 МЛН. + КАРИЕРА",
                "title": "ПЪТНО ПОДДЪРЖАНЕ-СЛИВЕН → 3 ФИРМИ → ВРЪХ",
                "detail": "Инмат Козарево → Път Строй Инвест → Риал Тех (ул. Владайска 43)",
                "accent": "#38bdf8",
                "link_label": "СЛОЙ 6: КАРИЕРИ (МЕ) + ДАРЕНИЯ (ЕРИК) + ЕИСС",
            },
            {
                "role": "СМЕТКАТА ЗА ОБЩЕСТВОТО",
                "title": "~300 КРАЙНИ БЕНЕФИЦИЕНТИ × 6 000 000+",
                "detail": "Останалите 16 300+ малки фирми делят последните 20%",
                "accent": "#10b981",
                "link_label": "",
            },
        ],
        "evidence_rows": [
            ("Общ масив (ЦАИС ЕОП)", "€53,225 млрд. · 17 419 фирми · Gini 0.9060"),
            ("Половината държава (50%)", "€26,65 млрд. в 192 фирми (~35–50 крайни ядра)"),
            ("80% от капитала", "€42,58 млрд. в 1 097 фирми (~280–300 души)"),
            ("ПИРАМИДАТА (4 етажа)", "Сливен → 3 фирми → ул. Владайска 43 · SHA-256"),
        ],
        "search": "ВЕСЕЛИН РАЙЧЕВ ГЕОРГИЕВ",
        "mode": "node_ego",
        "voice_lines": [
            (
                "Знаете ли при колко души отиват петдесет и три милиарда евро от обществените поръчки в България?",
                "€53,22 млрд. — при колко души отиват?",
            ),
            (
                "Изчислихме всички седемнадесет хиляди четиристотин и деветнадесет фирми в ЦАИС ЕОП. Половината пари — двадесет и шест милиарда и шестстотин милиона евро — отиват само в един процент от фирмите, свити до около петдесет крайни ядра.",
                "50% (€26,65 млрд.) → само 1% от фирмите (~35–50 ядра)",
            ),
            (
                "Зад провинциални имена стоят четириетажни пирамиди от фирми с общ адрес в София и тридесет и пет годишни концесии за кариери. Осемдесет процента от капитала се концентрират при около триста души, докато шест милиона българи плащат сметката.",
                "80% (€42,58 млрд.) при ~300 души × 6 000 000+ българи",
            ),
            (
                "Вижте цялата Пирамида и проверете всяко име с официален ЕИК на На светло точка уебсайт.",
                "Виж ПИРАМИДАТА: nasvetlo.website/mrezhata.html#piramidata",
            ),
        ],
    },
]


def fmt_ass_time(sec: float) -> str:
    sec = max(0.0, sec)
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = int(sec % 60)
    cs = int(round((sec - int(sec)) * 100))
    if cs >= 100:
        cs = 99
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


async def synth_voice_segments(voice_lines, voice: str, rate: str, pitch: str, tmp_dir: Path, is_v3: bool = False):
    """Synthesize each line separately for 100% exact subtitle alignment & clean pauses."""
    seg_files = []
    timings = []
    cursor = 0.25  # 250ms clean lead-in
    pause_between = 0.22

    # Generate 250ms silence lead-in
    lead_wav = tmp_dir / "lead.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", str(cursor), str(lead_wav)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )
    seg_files.append(lead_wav)

    pause_wav = tmp_dir / "pause.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", str(pause_between), str(pause_wav)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )

    for idx, (spoken, display) in enumerate(voice_lines):
        mp3_path = tmp_dir / f"seg_{idx}.mp3"
        wav_path = tmp_dir / f"seg_{idx}.wav"
        comm = edge_tts.Communicate(spoken, voice=voice, rate=rate, pitch=pitch)
        await comm.save(str(mp3_path))

        # Convert to 24kHz mono WAV and trim trailing silence slightly for snappy Reels pacing
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(mp3_path),
                "-af",
                "silenceremove=start_periods=1:start_threshold=-45dB:detection=peak,areverse,silenceremove=start_periods=1:start_threshold=-45dB:detection=peak,areverse",
                "-ar",
                "24000",
                "-ac",
                "1",
                str(wav_path),
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=True,
        )
        dur = ffprobe_duration(wav_path)
        timings.append((cursor, cursor + dur + 0.12, display))
        seg_files.append(wav_path)
        cursor += dur
        if idx < len(voice_lines) - 1:
            seg_files.append(pause_wav)
            cursor += pause_between

    # Clean outro tail (longer in v3.0 for full-screen brand outro lockup)
    tail_sec = "2.2" if is_v3 else "1.0"
    tail_wav = tmp_dir / "tail.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", tail_sec, str(tail_wav)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )
    seg_files.append(tail_wav)
    total_dur = cursor + float(tail_sec)

    # Concatenate WAVs
    concat_list = tmp_dir / "audio_concat.txt"
    concat_list.write_text(
        "\n".join(f"file '{p.as_posix()}'" for p in seg_files),
        encoding="utf-8",
    )
    merged_wav = tmp_dir / "voice_full.wav"
    voice_af = (
        "highpass=f=85,equalizer=f=180:t=q:w=1.0:g=1.8,equalizer=f=3200:t=q:w=1.2:g=3.2,"
        "acompressor=threshold=-18dB:ratio=3:attack=5:release=60,loudnorm=I=-14:TP=-1.5:LRA=7"
        if is_v3
        else "loudnorm=I=-14:TP=-1.5:LRA=9"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-af",
            voice_af,
            str(merged_wav),
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )
    return merged_wav, timings, total_dur


def wrap_subtitle(text: str, max_chars: int = 30) -> str:
    words = text.split()
    lines = []
    cur = []
    cur_len = 0
    for w in words:
        if cur and cur_len + 1 + len(w) > max_chars:
            lines.append(" ".join(cur))
            cur = [w]
            cur_len = len(w)
        else:
            cur.append(w)
            cur_len = cur_len + (1 if cur_len else 0) + len(w)
    if cur:
        lines.append(" ".join(cur))
    return r"\N".join(lines)


def build_karaoke_subtitle(text: str, dur_sec: float, max_chars: int = 26) -> str:
    """Wrap subtitle text and inject per-word ASS karaoke highlight tags {\\kf<cs>}."""
    words = text.split()
    if not words:
        return text
    total_cs = max(20, int(round(dur_sec * 100)))
    weights = [max(2, len(re.sub(r"[^а-яА-Яa-zA-Z0-9€%]", "", w))) for w in words]
    w_sum = sum(weights) or 1

    lines = []
    cur = []
    cur_len = 0
    for w in words:
        if cur and cur_len + 1 + len(w) > max_chars:
            lines.append(cur)
            cur = [w]
            cur_len = len(w)
        else:
            cur.append(w)
            cur_len = cur_len + (1 if cur_len else 0) + len(w)
    if cur:
        lines.append(cur)

    idx = 0
    rendered_lines = []
    for ln in lines:
        parts = []
        for w in ln:
            cs = max(8, int(round(total_cs * (weights[idx] / w_sum))))
            idx += 1
            parts.append(f"{{\\kf{cs}}}{w}")
        rendered_lines.append(" ".join(parts))
    return r"\N".join(rendered_lines)


def synthesize_ambient_bed(bed_wav: Path, total_dur: float):
    """Generate a subtle, 100% copyright-free dark investigative ambient pulse via FFmpeg."""
    fade_out = max(0.5, total_dur - 1.2)
    # Warm 55Hz + 82.4Hz (A1+E2 fifth) sub-bass drone + gentle 1.5Hz documentary tension pulse, low-passed
    expr = (
        "0.22*sin(2*PI*55*t)*(0.75+0.25*sin(2*PI*0.35*t))"
        "+0.14*sin(2*PI*82.41*t)*(0.7+0.3*cos(2*PI*0.5*t))"
        "+0.08*sin(2*PI*110*t)*(0.5+0.5*sin(2*PI*1.25*t))"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"aevalsrc={expr}:s=24000:d={total_dur:.2f}",
            "-af",
            f"lowpass=f=240,volume=0.14,afade=t=in:st=0:d=0.8,afade=t=out:st={fade_out:.2f}:d=1.1",
            "-ar",
            "24000",
            "-ac",
            "1",
            str(bed_wav),
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )


def synthesize_broadcast_bed_v3(bed_wav: Path, total_dur: float, impact_times=None):
    """Generate a v3.0 dark documentary tension score with rhythmic pulse & synchronized sub-bass impacts."""
    fade_out = max(0.5, total_dur - 1.4)
    impacts = []
    for ti in (impact_times or [0.25]):
        impacts.append(
            f"0.42*gte(t,{ti:.3f})*exp(-7.5*max(0,t-{ti:.3f}))*sin(2*PI*56*max(0,t-{ti:.3f}))"
        )
    impact_expr = ("+" + "+".join(impacts)) if impacts else ""
    expr = (
        "0.18*sin(2*PI*55*t)*(0.72+0.28*sin(2*PI*0.32*t))"
        "+0.11*sin(2*PI*82.41*t)*(0.68+0.32*cos(2*PI*0.48*t))"
        "+0.06*sin(2*PI*130.81*t)*(0.55+0.45*sin(2*PI*0.22*t))"
        "+0.16*exp(-16*mod(t,0.5))*sin(2*PI*92*mod(t,0.5))"
        + impact_expr
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"aevalsrc='{expr}':s=24000:d={total_dur:.2f}",
            "-af",
            f"lowpass=f=420,volume=0.22,afade=t=in:st=0:d=0.35,afade=t=out:st={fade_out:.2f}:d=1.25",
            "-ar",
            "24000",
            "-ac",
            "1",
            str(bed_wav),
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )


def write_translucent_ass(ass_path: Path, timings, case_meta: dict, total_dur: float):
    """Create broadcast-grade ASS subtitles (v3 uses outlined Hormozi gold karaoke without plain HUD bars)."""
    is_v3 = bool(case_meta.get("v3"))
    is_v2 = bool(case_meta.get("v2")) or is_v3
    if is_v3:
        # Clean, crisp Hormozi/Vox outlined gold karaoke inside center safe zone above brand footer
        sub_style = (
            "Style: GlassSub,Segoe UI,58,&H0038D9FF,&H00FFFFFF,&H00060911,&H88060911,-1,0,0,0,100,100,0.4,0,1,4.5,3,2,54,54,285,1"
        )
    elif is_v2:
        sub_style = (
            "Style: GlassSub,Segoe UI,54,&H0038D9FF,&H00FFFFFF,&H98060911,&H98060911,-1,0,0,0,100,100,0.4,0,3,20,0,2,60,60,265,1"
        )
    else:
        sub_style = (
            "Style: GlassSub,Segoe UI,52,&H00FFFFFF,&H00FFFFFF,&H8C060911,&H8C060911,-1,0,0,0,100,100,0.4,0,3,18,0,2,64,64,280,1"
        )

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
{sub_style}
Style: TopKicker,Consolas,28,&H005858EF,&H00FFFFFF,&HB0060911,&HB0060911,-1,0,0,0,100,100,1.2,0,3,12,0,8,50,50,115,1
Style: TopTitle,Segoe UI,44,&H00FFFFFF,&H00FFFFFF,&H99060911,&H99060911,-1,0,0,0,100,100,0.2,0,3,14,0,8,50,50,172,1
Style: BrandFoot,Consolas,26,&H00E2E8F0,&H00FFFFFF,&HA0060911,&HA0060911,-1,0,0,0,100,100,0.8,0,3,10,0,2,40,40,112,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    events = []
    if not is_v3:
        events = [
            f"Dialogue: 1,{fmt_ass_time(0.0)},{fmt_ass_time(total_dur)},TopKicker,,0,0,0,,{case_meta['kicker']}",
            f"Dialogue: 1,{fmt_ass_time(0.0)},{fmt_ass_time(total_dur)},TopTitle,,0,0,0,,{case_meta['title']}",
            f"Dialogue: 1,{fmt_ass_time(0.0)},{fmt_ass_time(total_dur)},BrandFoot,,0,0,0,,NAsvetlo.website/mrezhata.html  ·  SHA-256 ВЕРИФИЦИРАНО",
        ]
    for start_s, end_s, txt in timings:
        if is_v3:
            body = build_karaoke_subtitle(txt, max(0.5, end_s - start_s - 0.10), max_chars=24)
        elif is_v2:
            body = build_karaoke_subtitle(txt, max(0.5, end_s - start_s - 0.10), max_chars=26)
        else:
            body = wrap_subtitle(txt, max_chars=29)
        events.append(
            f"Dialogue: 2,{fmt_ass_time(start_s)},{fmt_ass_time(end_s)},GlassSub,,0,0,0,,{{\\fad(90,90)}}{body}"
        )

    ass_path.write_text(header + "\n".join(events) + "\n", encoding="utf-8")


def start_local_server(directory: Path):
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(directory))

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(directory), **kwargs)

        def log_message(self, format, *args):
            pass

    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def record_vertical_graph(url: str, case_meta: dict, total_dur: float, tmp_dir: Path):
    """Record 1080x1920 vertical choreographed animation of mrezhata.html via Playwright."""
    video_dir = tmp_dir / "pw_video"
    video_dir.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1080, "height": 1920},
            record_video_dir=str(video_dir),
            record_video_size={"width": 1080, "height": 1920},
            device_scale_factor=1,
        )
        rec_start = time.monotonic()
        page = context.new_page()
        page.goto(url, wait_until="networkidle")
        page.wait_for_selector("#mrezhaCanvas", timeout=15000)

        # Enter Fullscreen Graph Workspace and give generous breathing room for vertical 9:16 composition
        page.click("#toggleFullscreenBtn")
        page.add_style_tag(
            content="""
            .mrezha-command-bar { display: none !important; }
            .mrezha-graph-section.is-fullscreen { padding: 0 !important; background: #060911 !important; }
            .mrezha-canvas-container { border: none !important; border-radius: 0 !important; }
            .mrezha-canvas-legend, .mrezha-minimap-wrap, .mrezha-canvas-controls, .mrezha-telemetry-bar { display: none !important; }
            .mrezha-inspector {
              top: auto !important;
              left: 36px !important;
              right: 36px !important;
              bottom: 430px !important;
              width: auto !important;
              max-height: 440px !important;
              border: 1px solid rgba(225, 29, 72, 0.55) !important;
              border-radius: 8px !important;
              background: rgba(9, 13, 22, 0.90) !important;
              backdrop-filter: blur(10px) !important;
              color: #f8fafc !important;
              --surface: #0b1120;
              --surface-alt: #131c31;
              --ink: #f8fafc;
              --ink-secondary: #cbd5e1;
              --ink-muted: #94a3b8;
              --border: #1e293b;
              --border-strong: #475569;
            }
            .mrezha-inspector-connections, .mrezha-signal-btn, .insp-ego-bar { display: none !important; }
            """
        )
        page.wait_for_timeout(450)
        trim_start = time.monotonic() - rec_start
        t0 = time.monotonic()

        if case_meta.get("v3"):
            outro_at = max(18.0, total_dur - 3.4)
            dossier_at = max(12.2, outro_at - 8.2)
            stamp_delay_ms = 1250

            # Inject Studio Broadcast v3.0 Keyframes & Visual Hierarchy CSS
            page.evaluate(
                """([totalDur]) => {
                  const st = document.createElement('style');
                  st.textContent = `
                    @keyframes v3Progress { from { width: 0%; } to { width: 100%; } }
                    @keyframes v3Eq { 0%, 100% { transform: scaleY(0.28); opacity: 0.65; } 50% { transform: scaleY(1); opacity: 1; } }
                    @keyframes v3PulseDot { 0%, 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(239,68,68,0.75); } 50% { transform: scale(1.22); box-shadow: 0 0 14px 4px rgba(239,68,68,0.4); } }
                    @keyframes v3ScanSweep { 0% { transform: translateX(-120%) skewX(-18deg); } 100% { transform: translateX(240%) skewX(-18deg); } }
                    @keyframes v3StampSlam { 0% { opacity: 0; transform: scale(2.8) rotate(-18deg); } 65% { opacity: 1; transform: scale(0.92) rotate(-5deg); } 100% { opacity: 1; transform: scale(1) rotate(-6deg); } }
                    @keyframes v3AlertPulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(239,68,68,0.55); } 50% { box-shadow: 0 0 22px 4px rgba(239,68,68,0.55); } }
                    @keyframes v3OutroZoom { 0% { transform: scale(0.92); opacity: 0.2; } 100% { transform: scale(1.03); opacity: 1; } }
                    #mrezhaInspector { display: none !important; }
                    .v3-vignette { position:fixed; inset:0; pointer-events:none; z-index:99980; background:radial-gradient(ellipse at 50% 48%, rgba(3,13,22,0.12) 22%, rgba(3,13,22,0.88) 100%); }
                    .v3-spotlight { position:fixed; inset:0; pointer-events:none; z-index:99981; background:linear-gradient(128deg, rgba(255,255,255,0.08) 0%, rgba(255,217,56,0.03) 18%, transparent 42%); }
                    .v3-progress { position:fixed; top:0; left:0; height:7px; z-index:999999; background:linear-gradient(90deg, #ef4444 0%, #f59e0b 55%, #ffd938 100%); box-shadow:0 0 14px rgba(245,158,11,0.75); animation: v3Progress ${totalDur}s linear forwards; }
                    .v3-hud-bar { position:fixed; top:56px; left:32px; right:32px; z-index:99995; display:flex; align-items:center; gap:16px; padding:14px 20px; border-radius:16px; background:rgba(3,13,22,0.88); border:1px solid rgba(255,217,56,0.34); box-shadow:0 12px 34px rgba(0,0,0,0.62); backdrop-filter:blur(14px); transition:opacity 0.45s ease; }
                    .v3-hud-emblem { width:62px; height:62px; border-radius:50%; object-fit:cover; flex-shrink:0; border:1.5px solid rgba(255,217,56,0.55); box-shadow:0 0 18px rgba(239,68,68,0.4); }
                    .v3-hud-mid { flex:1 1 auto; min-width:0; }
                    .v3-hud-kicker { display:flex; align-items:center; gap:9px; font-family:Consolas,monospace; font-size:19px; font-weight:800; color:#fca5a5; letter-spacing:0.06em; text-transform:uppercase; }
                    .v3-live-dot { width:10px; height:10px; border-radius:50%; background:#ef4444; animation:v3PulseDot 1.3s ease-in-out infinite; flex-shrink:0; }
                    .v3-hud-title { margin-top:4px; font-family:Segoe UI,sans-serif; font-size:27px; font-weight:900; color:#ffffff; letter-spacing:-0.01em; line-height:1.15; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
                    .v3-eq { display:flex; align-items:flex-end; gap:5px; height:36px; flex-shrink:0; padding-left:6px; }
                    .v3-eq span { width:6px; height:32px; border-radius:3px; background:linear-gradient(180deg, #ffd938 0%, #ef4444 100%); transform-origin:bottom; animation:v3Eq 0.55s ease-in-out infinite; }
                    .v3-eq span:nth-child(2) { animation-duration:0.42s; animation-delay:0.1s; }
                    .v3-eq span:nth-child(3) { animation-duration:0.65s; animation-delay:0.2s; }
                    .v3-eq span:nth-child(4) { animation-duration:0.48s; animation-delay:0.05s; }
                    .v3-eq span:nth-child(5) { animation-duration:0.58s; animation-delay:0.15s; }
                    .v3-bottom-strip { position:fixed; bottom:108px; left:64px; right:64px; z-index:99995; text-align:center; padding:8px 18px; border-radius:999px; background:rgba(3,13,22,0.84); border:1px solid rgba(148,163,184,0.28); font-family:Consolas,monospace; font-size:21px; font-weight:700; color:#e2e8f0; letter-spacing:0.05em; backdrop-filter:blur(8px); transition:opacity 0.4s ease; }
                    .v3-hook-card { position:fixed; top:385px; left:46px; right:46px; z-index:99998; overflow:hidden; background:linear-gradient(160deg, rgba(10,16,30,0.94) 0%, rgba(3,13,22,0.96) 100%); border:2px solid rgba(239,68,68,0.85); border-radius:20px; padding:34px 30px; text-align:center; box-shadow:0 24px 64px rgba(0,0,0,0.75), 0 0 46px rgba(239,68,68,0.34); backdrop-filter:blur(14px); transition:opacity 0.45s ease, transform 0.45s ease; }
                    .v3-hook-card::before { content:''; position:absolute; top:0; bottom:0; width:38%; background:linear-gradient(90deg, transparent, rgba(255,217,56,0.16), transparent); animation:v3ScanSweep 2.1s ease-in-out infinite; pointer-events:none; }
                    .v3-hook-badge { display:inline-block; padding:8px 20px; border-radius:999px; background:rgba(220,38,38,0.22); border:1.5px solid #ef4444; color:#fecaca; font-family:Consolas,monospace; font-size:21px; font-weight:800; letter-spacing:0.06em; text-transform:uppercase; margin-bottom:18px; }
                    .v3-hook-stat { font-family:Segoe UI,sans-serif; font-size:74px; font-weight:900; line-height:1.03; letter-spacing:-0.02em; background:linear-gradient(180deg, #fff7cc 0%, #ffd938 52%, #f59e0b 100%); -webkit-background-clip:text; -webkit-text-fill-color:transparent; filter:drop-shadow(0 4px 16px rgba(245,158,11,0.42)); }
                    .v3-hook-sub { margin-top:16px; font-family:Segoe UI,sans-serif; font-size:27px; font-weight:700; color:#f8fafc; line-height:1.3; }
                    .v3-chain-wrap { position:fixed; top:220px; left:42px; right:42px; z-index:99996; padding:18px 20px; border-radius:18px; background:rgba(3,13,22,0.82); border:1px solid rgba(148,163,184,0.26); backdrop-filter:blur(10px); box-shadow:0 20px 56px rgba(0,0,0,0.72); transition:opacity 0.4s ease, transform 0.4s ease; }
                    .v3-chain-hdr { font-family:Consolas,monospace; font-size:19px; font-weight:800; color:#ffd938; letter-spacing:0.08em; text-transform:uppercase; text-align:center; margin-bottom:14px; }
                    .v3-node { opacity:0; transform:translateY(22px) scale(0.96); transition:opacity 0.42s ease, transform 0.42s cubic-bezier(0.22,1,0.36,1); background:rgba(15,23,42,0.92); border:1.5px solid rgba(148,163,184,0.3); border-left:6px solid var(--nc, #f59e0b); border-radius:12px; padding:13px 18px; }
                    .v3-node.is-in { opacity:1; transform:none; }
                    .v3-node-role { font-family:Consolas,monospace; font-size:17px; font-weight:800; color:#94a3b8; letter-spacing:0.06em; text-transform:uppercase; }
                    .v3-node-title { margin-top:3px; font-family:Segoe UI,sans-serif; font-size:26px; font-weight:900; color:#ffffff; line-height:1.15; }
                    .v3-node-detail { margin-top:3px; font-family:Segoe UI,sans-serif; font-size:20px; font-weight:600; color:#cbd5e1; }
                    .v3-conn { opacity:0; transform:scaleY(0.5); transition:opacity 0.35s ease, transform 0.35s ease; display:flex; align-items:center; justify-content:center; padding:7px 0; position:relative; }
                    .v3-conn.is-in { opacity:1; transform:scaleY(1); }
                    .v3-conn-pill { padding:5px 16px; border-radius:999px; background:rgba(30,41,59,0.96); border:1px solid rgba(245,158,11,0.55); font-family:Consolas,monospace; font-size:18px; font-weight:800; color:#fde68a; letter-spacing:0.04em; text-transform:uppercase; }
                    .v3-conn-pill.is-alert { background:linear-gradient(90deg, #b91c1c, #dc2626); border-color:#fca5a5; color:#ffffff; animation:v3AlertPulse 1.3s infinite; }
                    .v3-dossier { position:fixed; top:300px; left:42px; right:42px; z-index:99997; background:rgba(6,11,22,0.93); border:1.5px solid rgba(255,217,56,0.68); border-radius:18px; padding:24px 26px; backdrop-filter:blur(14px); box-shadow:0 22px 60px rgba(0,0,0,0.78); transition:opacity 0.4s ease, transform 0.4s ease; }
                    .v3-dossier-hdr { font-family:Consolas,monospace; font-size:20px; font-weight:800; color:#f87171; letter-spacing:0.08em; text-transform:uppercase; border-bottom:1px solid rgba(255,255,255,0.16); padding-bottom:10px; margin-bottom:10px; }
                    .v3-dossier-row { opacity:0; transform:translateX(-16px); transition:opacity 0.32s ease, transform 0.32s ease; display:flex; flex-direction:column; gap:2px; padding:10px 0; border-bottom:1px solid rgba(255,255,255,0.08); }
                    .v3-dossier-row.is-in { opacity:1; transform:none; }
                    .v3-dossier-row:last-child { border-bottom:none; }
                    .v3-dossier-k { font-family:Consolas,monospace; font-size:19px; font-weight:700; color:#94a3b8; text-transform:uppercase; }
                    .v3-dossier-v { font-family:Segoe UI,sans-serif; font-size:25px; font-weight:800; color:#ffffff; line-height:1.25; }
                    .v3-stamp { display:none; position:absolute; top:18px; right:22px; padding:8px 16px; border:3px solid #ef4444; border-radius:8px; background:rgba(127,29,29,0.88); color:#fef2f2; font-family:Consolas,monospace; font-size:21px; font-weight:900; letter-spacing:0.08em; text-transform:uppercase; box-shadow:0 0 28px rgba(239,68,68,0.65); }
                    .v3-stamp.is-slammed { display:block; animation:v3StampSlam 0.45s cubic-bezier(0.22,1,0.36,1) forwards; }
                    .v3-outro { opacity:0; pointer-events:none; position:fixed; inset:0; z-index:999998; background:#030d16; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:60px 48px 340px; text-align:center; transition:opacity 0.5s ease; }
                    .v3-outro.is-on { opacity:1; }
                    .v3-outro-logo { width:840px; max-width:92vw; height:auto; mix-blend-mode:lighten; -webkit-mask-image:radial-gradient(ellipse 74% 76% at 50% 50%, #000 54%, transparent 94%); mask-image:radial-gradient(ellipse 74% 76% at 50% 50%, #000 54%, transparent 94%); }
                    .v3-outro.is-on .v3-outro-logo { animation:v3OutroZoom 3.4s ease-out forwards; }
                    .v3-outro-cta { margin-top:26px; padding:16px 38px; border-radius:999px; background:linear-gradient(90deg, #dc2626 0%, #d97706 100%); color:#ffffff; font-family:Segoe UI,sans-serif; font-size:34px; font-weight:900; letter-spacing:0.02em; box-shadow:0 12px 38px rgba(220,38,38,0.5); }
                    .v3-outro-tag { margin-top:16px; font-family:Consolas,monospace; font-size:22px; font-weight:700; color:#cbd5e1; letter-spacing:0.06em; }
                  `;
                  document.head.appendChild(st);
                }""",
                [round(total_dur, 2)],
            )

            # Mount Persistent HUD, Vignette, Spotlight, Progress Bar, and Brand Strip
            page.evaluate(
                """([kicker, title, emblemUrl]) => {
                  const mk = (cls, id) => { const d = document.createElement('div'); if (id) d.id = id; if (cls) d.className = cls; document.body.appendChild(d); return d; };
                  mk('v3-vignette');
                  mk('v3-spotlight');
                  mk('v3-progress', 'v3ProgressBar');
                  const hud = mk('v3-hud-bar', 'v3HudBar');
                  hud.innerHTML =
                    '<img class="v3-hud-emblem" src="' + emblemUrl + '" alt="">'
                    + '<div class="v3-hud-mid">'
                    +   '<div class="v3-hud-kicker"><span class="v3-live-dot"></span><span>' + kicker + '</span></div>'
                    +   '<div class="v3-hud-title">' + title + '</div>'
                    + '</div>'
                    + '<div class="v3-eq"><span></span><span></span><span></span><span></span><span></span></div>';
                  const bot = mk('v3-bottom-strip', 'v3BottomStrip');
                  bot.textContent = 'NAsvetlo.website/mrezhata.html · SHA-256 ВЕРИФИЦИРАНО';
                }""",
                [case_meta["kicker"], case_meta["title"], case_meta.get("hud_emblem", "sigma3/emblem-mrezhata-sm.webp")],
            )

            # ACT I: Scroll-Stopper 3D Kinetic Hook (0s -> 4.0s)
            page.evaluate(
                """([stat, badge, sub]) => {
                  const hk = document.createElement('div');
                  hk.id = 'v3HookCard';
                  hk.className = 'v3-hook-card';
                  hk.innerHTML =
                    (badge ? '<div class="v3-hook-badge">' + badge + '</div>' : '')
                    + '<div class="v3-hook-stat">' + stat + '</div>'
                    + '<div class="v3-hook-sub">' + sub + '</div>';
                  document.body.appendChild(hk);
                }""",
                [case_meta["hook_stat"], case_meta.get("hook_badge", ""), case_meta.get("hook_sub", "")],
            )
            page.wait_for_timeout(2100)
            page.evaluate("document.querySelector('[data-layout=\"radial\"]')?.click()")
            page.wait_for_timeout(1900)
            page.evaluate(
                """() => {
                  const hk = document.getElementById('v3HookCard');
                  if (hk) { hk.style.opacity = '0'; hk.style.transform = 'translateY(-30px) scale(0.95)'; }
                }"""
            )

            # Focus Live Graph on Target Entity & Isolate 1-Hop Ego Star in backdrop
            q = case_meta["search"]
            page.evaluate(
                """(query) => {
                  const inp = document.getElementById('mrezhaSearchInput');
                  if (!inp) return;
                  inp.value = query;
                  inp.dispatchEvent(new Event('input', { bubbles: true }));
                }""",
                q,
            )
            page.wait_for_timeout(450)
            page.evaluate(
                """() => {
                  const item = document.querySelector('#mrezhaSearchDropdown .ac-item');
                  if (item) item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
                }"""
            )
            page.wait_for_timeout(1900)
            page.evaluate("document.querySelector('[data-ego=\"1\"]')?.click()")
            page.wait_for_timeout(600)
            page.evaluate("const i=document.getElementById('mrezhaInspector'); if(i) i.style.display='none';")

            # ACT II: Animated 4-Node Red-String Connection Chain
            chain_nodes = case_meta.get("chain_nodes") or []
            if chain_nodes:
                page.evaluate(
                    """(nodes) => {
                      const wrap = document.createElement('div');
                      wrap.id = 'v3ChainWrap';
                      wrap.className = 'v3-chain-wrap';
                      let html = '<div class="v3-chain-hdr">ДОКУМЕНТАЛНА ВЕРИГА · ПУБЛИЧНИ РЕГИСТРИ</div>';
                      nodes.forEach((n, idx) => {
                        html += '<div class="v3-node" id="v3Node' + idx + '" style="--nc:' + (n.accent || '#f59e0b') + '">'
                          + '<div class="v3-node-role">' + n.role + '</div>'
                          + '<div class="v3-node-title">' + n.title + '</div>'
                          + '<div class="v3-node-detail">' + n.detail + '</div>'
                          + '</div>';
                        if (idx < nodes.length - 1 && n.link_label) {
                          const cls = n.alert ? 'v3-conn-pill is-alert' : 'v3-conn-pill';
                          html += '<div class="v3-conn" id="v3Conn' + idx + '"><span class="' + cls + '">▼ ' + n.link_label + ' ▼</span></div>';
                        }
                      });
                      wrap.innerHTML = html;
                      document.body.appendChild(wrap);
                    }""",
                    chain_nodes,
                )
                for i in range(len(chain_nodes)):
                    page.evaluate(f"document.getElementById('v3Node{i}')?.classList.add('is-in');")
                    if i > 0:
                        page.evaluate(f"document.getElementById('v3Conn{i-1}')?.classList.add('is-in');")
                    step_wait = 1850 if i < len(chain_nodes) - 1 else 600
                    page.wait_for_timeout(step_wait)

            # Wait smoothly until dossier_at
            elapsed = time.monotonic() - t0
            if dossier_at > elapsed:
                page.wait_for_timeout(int((dossier_at - elapsed) * 1000))

            # ACT III: Forensic Dossier Card + Synchronized Confirmation Stamp Slam
            page.evaluate(
                """() => {
                  const cw = document.getElementById('v3ChainWrap');
                  if (cw) { cw.style.opacity = '0'; cw.style.transform = 'translateY(-20px) scale(0.96)'; }
                }"""
            )
            page.wait_for_timeout(320)
            rows = case_meta.get("evidence_rows") or []
            page.evaluate(
                """([rows, stampTxt]) => {
                  const card = document.createElement('div');
                  card.id = 'v3DossierCard';
                  card.className = 'v3-dossier';
                  const hdr = '<div class="v3-dossier-hdr">ПРОВЕРЕНИ ДОКУМЕНТАЛНИ ФАКТИ</div>';
                  const body = rows.map(([k, v], idx) =>
                    '<div class="v3-dossier-row" id="v3DRow' + idx + '">'
                    + '<div class="v3-dossier-k">' + k + '</div>'
                    + '<div class="v3-dossier-v">' + v + '</div>'
                    + '</div>'
                  ).join('');
                  const stamp = '<div class="v3-stamp" id="v3Stamp">' + stampTxt + '</div>';
                  card.innerHTML = hdr + body + stamp;
                  document.body.appendChild(card);
                }""",
                [rows, case_meta.get("stamp_text", "ПОТВЪРДЕНО В РЕГИСТРИТЕ")],
            )
            for idx in range(len(rows)):
                page.wait_for_timeout(280)
                page.evaluate(f"document.getElementById('v3DRow{idx}')?.classList.add('is-in');")

            # Slam verification stamp in lockstep with sub-bass SFX impact
            elapsed = time.monotonic() - t0
            stamp_target = dossier_at + (stamp_delay_ms / 1000.0)
            if stamp_target > elapsed:
                page.wait_for_timeout(int((stamp_target - elapsed) * 1000))
            page.evaluate("document.getElementById('v3Stamp')?.classList.add('is-slammed');")

            # Wait until outro_at
            elapsed = time.monotonic() - t0
            if outro_at > elapsed:
                page.wait_for_timeout(int((outro_at - elapsed) * 1000))

            # ACT IV: Full-Screen Brand Outro
            page.evaluate(
                """([logoUrl]) => {
                  const dos = document.getElementById('v3DossierCard');
                  const hud = document.getElementById('v3HudBar');
                  const bot = document.getElementById('v3BottomStrip');
                  if (dos) dos.style.opacity = '0';
                  if (hud) hud.style.opacity = '0';
                  if (bot) bot.style.opacity = '0';
                  const out = document.createElement('div');
                  out.id = 'v3Outro';
                  out.className = 'v3-outro';
                  out.innerHTML =
                    '<img class="v3-outro-logo" src="' + logoUrl + '" alt="МРЕЖАТА">'
                    + '<div class="v3-outro-cta">nasvetlo.website/mrezhata.html</div>'
                    + '<div class="v3-outro-tag">100% ПУБЛИЧНИ РЕГИСТРИ · SHA-256 ВЕРИФИЦИРАНО</div>';
                  document.body.appendChild(out);
                  requestAnimationFrame(() => out.classList.add('is-on'));
                }""",
                [case_meta.get("outro_logo", "sigma3/mrezhata-logo.webp")],
            )

            elapsed = time.monotonic() - t0
            remaining_ms = max(1500, int((total_dur + 1.5 - elapsed) * 1000))
            page.wait_for_timeout(remaining_ms)

            video_path = Path(page.video.path())
            context.close()
            browser.close()
            return video_path, trim_start

        # v2.0 Big-Number Hook Overlay (Frame 0 -> 4.0s) for instant scroll-stop impact!
        if case_meta.get("v2") and case_meta.get("hook_stat"):
            page.evaluate(
                """([stat, sub]) => {
                  const el = document.createElement('div');
                  el.id = 'v2HookBanner';
                  el.style.cssText = 'position:fixed;top:290px;left:48px;right:48px;z-index:99999;background:rgba(12,16,28,0.92);border:2px solid #ef4444;border-radius:14px;padding:24px 28px;text-align:center;box-shadow:0 0 42px rgba(239,68,68,0.42);backdrop-filter:blur(12px);transition:opacity 0.55s ease,transform 0.55s ease;';
                  el.innerHTML = '<div style="font-family:Segoe UI,sans-serif;font-size:66px;font-weight:900;color:#ffd938;letter-spacing:-0.01em;line-height:1.05;text-shadow:0 4px 18px rgba(0,0,0,0.6);">' + stat + '</div>'
                    + '<div style="margin-top:10px;font-family:Consolas,monospace;font-size:25px;font-weight:700;color:#f8fafc;letter-spacing:0.03em;">' + sub + '</div>';
                  document.body.appendChild(el);
                }""",
                [case_meta["hook_stat"], case_meta.get("hook_sub", "")],
            )

        # Phase 1: Force-Clustered view settling (2.4s)
        page.wait_for_timeout(2400)

        # Fade out v2.0 Hook Banner cleanly as camera morphs
        if case_meta.get("v2"):
            page.evaluate(
                """() => {
                  const el = document.getElementById('v2HookBanner');
                  if (el) { el.style.opacity = '0'; el.style.transform = 'translateY(-24px)'; }
                }"""
            )

        # Phase 2: Morph into Concentric Radial Hierarchy (3.2s)
        page.evaluate("document.querySelector('[data-layout=\"radial\"]')?.click()")
        page.wait_for_timeout(3200)

        # Phase 3: Focus specific case (either Node + 1-Hop Ego Isolation OR Verified Preset Path!)
        if case_meta["mode"] == "preset_path":
            p_idx = case_meta.get("preset_idx", 0)
            page.evaluate(f"document.querySelectorAll('.mrezha-preset-path-btn')[{p_idx}]?.click()")
            page.wait_for_timeout(4800)
            page.evaluate("document.querySelector('[data-layout=\"stratified\"]')?.click()")
            page.wait_for_timeout(4200)
        else:
            q = case_meta["search"]
            page.evaluate(
                """(query) => {
                  const inp = document.getElementById('mrezhaSearchInput');
                  if (!inp) return;
                  inp.value = query;
                  inp.dispatchEvent(new Event('input', { bubbles: true }));
                }""",
                q,
            )
            page.wait_for_timeout(450)
            page.evaluate(
                """() => {
                  const item = document.querySelector('#mrezhaSearchDropdown .ac-item');
                  if (item) item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
                }"""
            )
            page.wait_for_timeout(3400)
            page.evaluate("document.querySelector('[data-ego=\"1\"]')?.click()")
            page.wait_for_timeout(1600)

            # v2.0 Floating Forensic Evidence Card (readable on mobile screens!)
            if case_meta.get("v2") and case_meta.get("evidence_rows"):
                page.evaluate(
                    """(rows) => {
                      const insp = document.getElementById('mrezhaInspector');
                      if (insp) insp.style.display = 'none';
                      const card = document.createElement('div');
                      card.id = 'v2EvidenceCard';
                      card.style.cssText = 'position:fixed;bottom:450px;left:42px;right:42px;z-index:99998;background:rgba(8,12,22,0.92);border:1.5px solid rgba(255,217,56,0.65);border-radius:14px;padding:20px 26px;backdrop-filter:blur(12px);box-shadow:0 12px 36px rgba(0,0,0,0.65);';
                      const hdr = '<div style="font-family:Consolas,monospace;font-size:21px;font-weight:700;color:#ef4444;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:12px;border-bottom:1px solid rgba(255,255,255,0.14);padding-bottom:8px;">ДОКУМЕНТАЛНИ ФАКТИ · ПУБЛИЧНИ РЕГИСТРИ</div>';
                      const body = rows.map(([k, v]) =>
                        '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:14px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.08);">'
                        + '<span style="font-family:Segoe UI,sans-serif;font-size:23px;color:#94a3b8;font-weight:600;white-space:nowrap;">' + k + '</span>'
                        + '<span style="font-family:Segoe UI,sans-serif;font-size:24px;color:#ffffff;font-weight:800;text-align:right;">' + v + '</span>'
                        + '</div>'
                      ).join('');
                      card.innerHTML = hdr + body;
                      document.body.appendChild(card);
                    }""",
                    case_meta["evidence_rows"],
                )
                page.wait_for_timeout(4200)
            else:
                page.wait_for_timeout(1600)
                page.evaluate(
                    """() => {
                      const dr = document.getElementById('mrezhaInspector');
                      if (dr) dr.scrollTo({ top: 220, behavior: 'smooth' });
                    }"""
                )
                page.wait_for_timeout(2800)

        # Hold until we cover full voiceover duration + 1.5s safety margin
        elapsed = time.monotonic() - t0
        remaining_ms = max(1200, int((total_dur + 1.5 - elapsed) * 1000))
        page.wait_for_timeout(remaining_ms)

        video_path = Path(page.video.path())
        context.close()
        browser.close()
        return video_path, trim_start


def render_reel(case_meta: dict, voice: str, rate: str, pitch: str, out_dir: Path, base_url: str, engine: str = "mojo") -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    out_mp4 = out_dir / f"reel_{case_meta['slug']}.mp4"
    eff_voice = case_meta.get("voice") or voice
    eff_rate = case_meta.get("rate") or rate
    eff_pitch = case_meta.get("pitch") or pitch
    is_v3 = bool(case_meta.get("v3"))
    use_mojo = is_v3 and engine == "mojo" and (MOJO_ENGINE_BIN.exists() or MOJO_ENGINE_SRC.exists())

    with tempfile.TemporaryDirectory(prefix="nasvetlo_reel_") as tmp:
        tmp_dir = Path(tmp)
        print(f"[1/3] Synthesizing Bulgarian voiceover ({eff_voice}) for Case #{case_meta['id']}: {case_meta['title']}...")
        audio_wav, timings, total_dur = asyncio.run(
            synth_voice_segments(case_meta["voice_lines"], voice=eff_voice, rate=eff_rate, pitch=eff_pitch, tmp_dir=tmp_dir, is_v3=is_v3)
        )
        print(f"      Audio ready: {total_dur:.2f}s ({len(timings)} synced subtitle cues)")

        # Documentary Audio Bed + Synchronized Sub-Bass Impacts
        final_audio = audio_wav
        backdrop_rgb = tmp_dir / "mojo_backdrop.rgb"
        if is_v3:
            outro_at = max(18.0, total_dur - 3.4)
            dossier_at = max(12.2, outro_at - 8.2)
            stamp_at = dossier_at + 1.25
            bed_wav = tmp_dir / "broadcast_bed_v3.wav"
            mixed_wav = tmp_dir / "voice_with_bed_v3.wav"
            impact_times = [0.25, dossier_at, stamp_at, outro_at]
            if use_mojo:
                print(f"[2/3] Native Mojo 1.1.0 Engine: synthesizing 24kHz audio bed + 270x480 30fps radar backdrop...")
                mojo_s = run_mojo_v3_media(bed_wav, backdrop_rgb, total_dur, impact_times=impact_times, fps=30)
                print(f"      Mojo 1.1.0 audio + {int(total_dur * 30)} backdrop frames ready in {mojo_s:.2f}s!")
            else:
                synthesize_broadcast_bed_v3(bed_wav, total_dur, impact_times=impact_times)
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-i",
                    str(audio_wav),
                    "-i",
                    str(bed_wav),
                    "-filter_complex",
                    "[0:a][1:a]amix=inputs=2:duration=first:dropout_transition=1,loudnorm=I=-14:TP=-1.5:LRA=8[aout]",
                    "-map",
                    "[aout]",
                    str(mixed_wav),
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=True,
            )
            final_audio = mixed_wav
        elif case_meta.get("v2"):
            bed_wav = tmp_dir / "ambient_bed.wav"
            mixed_wav = tmp_dir / "voice_with_bed.wav"
            synthesize_ambient_bed(bed_wav, total_dur)
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-i",
                    str(audio_wav),
                    "-i",
                    str(bed_wav),
                    "-filter_complex",
                    "[0:a][1:a]amix=inputs=2:duration=first:dropout_transition=1,loudnorm=I=-14:TP=-1.5:LRA=9[aout]",
                    "-map",
                    "[aout]",
                    str(mixed_wav),
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=True,
            )
            final_audio = mixed_wav

        ass_path = tmp_dir / "subs.ass"
        write_translucent_ass(ass_path, timings, case_meta, total_dur)
        ass_escaped = ass_path.as_posix().replace(":", r"\:")

        if use_mojo:
            t_ov = time.monotonic()
            overlays = render_v3_overlays_png(base_url, case_meta, tmp_dir)
            print(f"      6 Broadcast v4.1 PNG overlays captured in {time.monotonic() - t_ov:.2f}s")
            hook_end = 4.0
            print(f"[3/3] Compositing Mojo RGB24 + 6 animated overlays (fade/slide + stamp slam) + Karaoke ASS...")
            dur_s = f"{total_dur:.2f}"
            fc = (
                f"[0:v]scale=1080:1920:flags=lanczos[bg];"
                f"[1:v]format=rgba,fade=t=in:st=0:d=0.25:alpha=1,fade=t=out:st={max(0.5, outro_at - 0.30):.2f}:d=0.30:alpha=1[hud];"
                f"[2:v]format=rgba,fade=t=in:st=0:d=0.25:alpha=1,fade=t=out:st={hook_end - 0.28:.2f}:d=0.28:alpha=1[hook];"
                f"[3:v]format=rgba,fade=t=in:st={hook_end:.2f}:d=0.32:alpha=1,fade=t=out:st={max(hook_end + 0.5, dossier_at - 0.28):.2f}:d=0.28:alpha=1[chain];"
                f"[4:v]format=rgba,fade=t=in:st={dossier_at:.2f}:d=0.32:alpha=1,fade=t=out:st={max(dossier_at + 0.5, outro_at - 0.28):.2f}:d=0.28:alpha=1[dos];"
                f"[5:v]format=rgba,fade=t=in:st={stamp_at:.2f}:d=0.14:alpha=1,fade=t=out:st={max(stamp_at + 0.4, outro_at - 0.28):.2f}:d=0.28:alpha=1[stmp];"
                f"[6:v]format=rgba,fade=t=in:st={outro_at:.2f}:d=0.38:alpha=1[outro];"
                f"[bg][hud]overlay=0:0:enable='lt(t,{outro_at + 0.05:.2f})'[v1];"
                f"[v1][hook]overlay=0:'max(0,(1-t/0.30)*44)':enable='between(t,0,{hook_end + 0.05:.2f})'[v2];"
                f"[v2][chain]overlay=0:'max(0,(1-(t-{hook_end:.2f})/0.32)*52)':enable='between(t,{hook_end:.2f},{dossier_at + 0.05:.2f})'[v3];"
                f"[v3][dos]overlay=0:'max(0,(1-(t-{dossier_at:.2f})/0.32)*52)':enable='between(t,{dossier_at:.2f},{outro_at + 0.05:.2f})'[v4];"
                f"[v4][stmp]overlay=0:'min(0,-1*(1-(t-{stamp_at:.2f})/0.16)*64)':enable='between(t,{stamp_at:.2f},{outro_at + 0.05:.2f})'[v5];"
                f"[v5][outro]overlay=0:0:enable='gte(t,{outro_at:.2f})'[v6];"
                f"[v6]ass='{ass_escaped}'[vout]"
            )
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-f",
                    "rawvideo",
                    "-pix_fmt",
                    "rgb24",
                    "-s",
                    "270x480",
                    "-r",
                    "30",
                    "-i",
                    str(backdrop_rgb),
                    "-loop",
                    "1",
                    "-t",
                    dur_s,
                    "-i",
                    str(overlays["hud"]),
                    "-loop",
                    "1",
                    "-t",
                    dur_s,
                    "-i",
                    str(overlays["hook"]),
                    "-loop",
                    "1",
                    "-t",
                    dur_s,
                    "-i",
                    str(overlays["chain"]),
                    "-loop",
                    "1",
                    "-t",
                    dur_s,
                    "-i",
                    str(overlays["dossier"]),
                    "-loop",
                    "1",
                    "-t",
                    dur_s,
                    "-i",
                    str(overlays["stamp"]),
                    "-loop",
                    "1",
                    "-t",
                    dur_s,
                    "-i",
                    str(overlays["outro"]),
                    "-i",
                    str(final_audio),
                    "-t",
                    dur_s,
                    "-filter_complex",
                    fc,
                    "-map",
                    "[vout]",
                    "-map",
                    "7:a:0",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "fast",
                    "-crf",
                    "18",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "192k",
                    "-movflags",
                    "+faststart",
                    "-shortest",
                    str(out_mp4),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )
        else:
            print(f"[2/3] Recording 1080x1920 vertical animation via Playwright...")
            raw_webm, trim_start = record_vertical_graph(base_url, case_meta, total_dur, tmp_dir)

            print(f"[3/3] Compositing H.264/AAC MP4 + translucent glass subtitles via FFmpeg (trim_start={trim_start:.2f}s)...")
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-i",
                    str(raw_webm),
                    "-i",
                    str(final_audio),
                    "-t",
                    f"{total_dur:.2f}",
                    "-vf",
                    f"trim=start={trim_start:.2f},setpts=PTS-STARTPTS,scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=#060911,fps=30,ass='{ass_escaped}'",
                    "-map",
                    "0:v:0",
                    "-map",
                    "1:a:0",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "medium",
                    "-crf",
                    "18",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "192k",
                    "-movflags",
                    "+faststart",
                    "-shortest",
                    str(out_mp4),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )

    final_dur = ffprobe_duration(out_mp4)
    size_mb = out_mp4.stat().st_size / (1024 * 1024)
    print(f"[OK] Rendered {out_mp4} ({final_dur:.2f}s, {size_mb:.2f} MB)")
    return out_mp4


def main():
    parser = argparse.ArgumentParser(description="NAsvetlo МРЕЖАТА 9:16 Reels Factory")
    parser.add_argument("--case", type=int, default=1, help="Case ID (1..21)")
    parser.add_argument("--all", action="store_true", help="Render all Reels")
    parser.add_argument("--voice", default="bg-BG-KalinaNeural", help="edge-tts Bulgarian voice")
    parser.add_argument("--rate", default="+5%", help="Speech rate (e.g. +5%%)")
    parser.add_argument("--pitch", default="+0Hz", help="Voice pitch (e.g. +0Hz)")
    parser.add_argument("--engine", choices=["mojo", "playwright"], default="mojo", help="Render engine (mojo SIMD fast path or playwright)")
    parser.add_argument("--out-dir", default=str(DEFAULT_OUT_DIR), help="Output directory")
    args = parser.parse_args()

    httpd, port = start_local_server(DOCS_DIR)
    base_url = f"http://127.0.0.1:{port}/mrezhata.html"
    out_dir = Path(args.out_dir)

    try:
        targets = REEL_CASES if args.all else [c for c in REEL_CASES if c["id"] == args.case]
        if not targets:
            print(f"Invalid --case {args.case}.", file=sys.stderr)
            sys.exit(2)
        for case_meta in targets:
            render_reel(case_meta, args.voice, args.rate, args.pitch, out_dir, base_url, engine=args.engine)
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    main()
