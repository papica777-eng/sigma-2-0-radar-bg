import datetime
import json
import os
import sys
import time
from pathlib import Path

import requests
from playwright.sync_api import sync_playwright

PAGE_ID = "1243583902180165"
OUT_DIR = Path(r"C:\Users\papic\Videos\NAsvetlo_Reels\infographics_10days")
OUT_DIR.mkdir(parents=True, exist_ok=True)
MANIFEST_PATH = Path(r"c:\Users\papic\PORTFOLIO\sigma-2-0-radar-bg\docs\data\scheduled_infographics_manifest.json")

CARDS = [
    {
        "day": 1, "date": "2026-11-29",
        "kicker": "МАТЕМАТИКА НА РЕГИСТРИТЕ · ЦАИС ЕОП (17 419 ФИРМИ)",
        "headline": "€53,225 МЛРД. → ~300 ДУШИ",
        "sub": "80% от публичния капитал на България се концентрира при ~280–300 крайни бенефициенти, докато 6 000 000+ граждани плащат сметката.",
        "rows": [
            ("КОЕФИЦИЕНТ НА ДЖИНИ", "0.9060 (екстремен олигопол)"),
            ("50% ОТ ДЪРЖАВАТА (€26,65 МЛРД.)", "Само 1% от фирмите (~35–50 ядра)"),
            ("80% ОТ ПАРИТЕ (€42,58 МЛРД.)", "1 097 фирми (~280–300 души)"),
            ("ПОСЛЕДНИТЕ 20% (€10,64 МЛРД.)", "Останалите 16 300+ малки фирми"),
        ],
        "cta_question": "Изненадани ли сте от числото 300? Споделете картата, за да го видят повече хора!",
        "tags": "#НаСветло #Пирамидата #Мрежата #България",
    },
    {
        "day": 2, "date": "2026-11-30",
        "kicker": "ПИРАМИДАТА · ТРРЮЛНЦ НА ЖИВО · 4 ФИРМЕНИ ЕТАЖА",
        "headline": "€154,9 МЛН. ЗАД 4 ЕТАЖА ФИРМИ",
        "sub": "Как провинциална фирма с 35-годишна кариера „Бинкос“ се изкачва през 3 междинни дружества до общ адрес в София.",
        "rows": [
            ("ЕТАЖ 1 (ОСНОВА · ЕИК 119524605)", "Пътно поддържане-Сливен (ул. Владайска 43)"),
            ("ЕТАЖ 2 (100% · ЕИК 838168533)", "Инмат Козарево ООД"),
            ("ЕТАЖ 3 (80% · ЕИК 128053084)", "СК „Път Строй Инвест“ ЕООД"),
            ("ЕТАЖ 4 → ВРЪХ (ЕИК 200080596)", "Риал Тех ООД (ул. Владайска 43) → В. Георгиев"),
        ],
        "cta_question": "Коя друга областна фирма да разплетем етаж по етаж? Напишете име или община в коментар!",
        "tags": "#Пирамидата #Сливен #НаСветло #ТРРЮЛНЦ",
    },
    {
        "day": 3, "date": "2026-12-01",
        "kicker": "СЛОЙ 6Б · ВЕРТИКАЛЕН МОНОПОЛ · МЕ × АПИ",
        "headline": "КАРИЕРА + МАГИСТРАЛА = ВЕЧЕН МОНОПОЛ",
        "sub": "Едни и същи 30 мега-строители държат и 25–35 годишните кариери (МЕ), и милиардите за пътища (АПИ).",
        "rows": [
            ("ДИРЕКТНИ ПОРЪЧКИ ПО ЗОП", "€1,20 МЛРД. в 30 концесионери"),
            ("СКРИТИ КОНСОРЦИУМИ (ДЗЗД)", "+ €3,64 МЛРД. през мега-ДЗЗД"),
            ("ГЛАВБОЛГАРСТРОЙ / ГРОМА / ЕВР. ПЪТИЩА", "Кариери Бов (50г.), Лучище, Белащица"),
            ("ПЪТИНЖЕНЕРИНГСТРОЙ-Т / АМ ЧЕРНО МОРЕ", "Кариери Боаза (25г.) и Кралево-2 (35г.)"),
        ],
        "cta_question": "Нормално ли е строителят на пътя сам да си продава камъка от държавна кариера за 35 години?",
        "tags": "#Кариери #АПИ #Пътища #НаСветло",
    },
    {
        "day": 4, "date": "2026-12-02",
        "kicker": "ОТ МРАК КЪМ СВЕТЛИНА · СЪДЕБЕН ОДИТ НА ЕИСС",
        "headline": "2 234 509 ДЕЛА · 364 RED ФЛАГА",
        "sub": "Алгоритмичен одит на „случайното“ разпределение на делата в 180 български съдилища и 2 714 съдии (BH-FDR q < 0.01).",
        "rows": [
            ("ПРОВЕРЕНИ ДЕЛА В ЕИСС", "2 234 509 дела · 180 съдилища"),
            ("СТАТИСТИЧЕСКИ НЕВЪЗМОЖНИ (RED)", "364 RED + 455 AMBER аномалии"),
            ("АДВОКАТСКИ КАНТОРИ (МОДУЛ J3)", "18 ключови кантори с постоянни състави"),
            ("СИГНАЛ ДО МС & ИВСС", "Заведен официално (Вх. № 20.Д-72)"),
        ],
        "cta_question": "Вярвате ли в „случайното“ разпределение на делата в българския съд? Коментирайте!",
        "tags": "#ЕИСС #СъдебенОдит #Правосъдие #НаСветло",
    },
    {
        "day": 5, "date": "2026-12-03",
        "kicker": "СЛОЙ 6А · СМЕТНА ПАЛАТА (РЕГИСТЪР ЕРИК) × ЗОП",
        "headline": "98,5% ОТ ДАРИТЕЛИТЕ СА БЕЗ ПРЕЗИМЕ",
        "sub": "От 3 716 партийни дарители в ЕРИК почти всички са публикувани без презиме — за да не могат да се кръстосват автоматично с ТР и КПК.",
        "rows": [
            ("САШО ДОНЧЕВ (ЕРИК 2026)", "150 000 лв. дарение ↔ Апсенчър (€6,34M)"),
            ("РАДОСЛАВ РЕВАНСКИ (КМЕТ БЕЛИЦА)", "51 129 лв. дарение при 60 560 лв. заплата"),
            ("ВЛАДИСЛАВ ПАНЕВ (ЕРИК + КПК)", "5 050 лв. ↔ акции в Атоменергоремонт (€232,5M)"),
            ("КАЛИН КАЛЧЕВ (ЕРИК 2023)", "4 857 лв. ↔ Алве Консулт (АМ Струма €89,9M)"),
        ],
        "cta_question": "Защо Сметната палата крие презимената на партийните дарители? Споделете мнението си!",
        "tags": "#ЕРИК #СметнаПалата #Дарители #НаСветло",
    },
    {
        "day": 6, "date": "2026-12-04",
        "kicker": "ТЕЛК СКЕНЕР · НОИ 2023–2025 × НСИ (28 ОБЛАСТИ)",
        "headline": "€1,98 МЛРД./ГОД. · СИЛИСТРА 41% ТЕЛК",
        "sub": "28-областен форензик радар на инвалидните пенсии и ТЕЛК решенията спрямо реалното население по НСИ.",
        "rows": [
            ("СИЛИСТРА (РЕКОРД В БЪЛГАРИЯ)", "41% дял ТЕЛК спрямо пенсионерите"),
            ("КЪРДЖАЛИ (АНОМАЛЕН СКОК)", "+38% ръст + МБАЛ Кърджали (€50,5M ЗОП)"),
            ("ВРАЦА & РАЗГРАД", "Трайни статистически аномалии по НОИ"),
            ("ГОДИШЕН БЮДЖЕТЕН РАЗХОД", "€1,98 млрд. годишно от данъкоплатците"),
        ],
        "cta_question": "Имате ли реален проблем с ТЕЛК докато фалшивите решения минават за дни? Пишете ни!",
        "tags": "#ТЕЛК #НОИ #Здравеопазване #НаСветло",
    },
    {
        "day": 7, "date": "2026-12-05",
        "kicker": "ИЗВЪНРЕДНО · ХАСКОВО · EPPO × КПК × ЗОП",
        "headline": "ХАСКОВО: СТРОИТЕЛ × НАДЗОР × ОБЩ БОРД",
        "sub": "Документалната връзка, която институциите твърдят, че „не виждат“ — проверена по ЕИК, УНП и декларации в КПК.",
        "rows": [
            ("АРЕСТУВАНИ ПО EPPO (СГС)", "3-ма общински съветници в Хасково"),
            ("КПК 2026 (Г8815/15.05.2026)", "€400 хил. + 780 хил. лв. кеш; $292,8 хил. в чужбина"),
            ("ОБЩИНСКИ КЛЪСТЕР ХАСКОВО", "€87,6 млн. по ЗОП в 6 свързани дружества"),
            ("ДОКАЗАТЕЛСТВЕН МОСТ", "Еко Традекс ↔ Гарант-2000 (Строител × Надзор)"),
        ],
        "cta_question": "Ще стигне ли Европейската прокуратура (EPPO) до върха на веригата в Хасково?",
        "tags": "#Хасково #EPPO #КПК #НаСветло",
    },
    {
        "day": 8, "date": "2026-12-06",
        "kicker": "АНЕКС ЧЛ. 116 ЗОП (+50%) · АВТОМАГИСТРАЛИ ЕАД",
        "headline": "€1,02 МЛРД. + €64,4 МЛН. АНЕКС",
        "sub": "8 от 13 договора на държавното предприятие „Автомагистрали“ ЕАД са сключени само с 1 единствена оферта.",
        "rows": [
            ("ОБЩ ОБЕМ (ЕИК 831646048)", "€1,02 МЛРД. по 16 договора (ЦАИС ЕОП)"),
            ("УНП 00044-2023-0018", "€64,4 млн. анекс (+50% по чл. 116 ЗОП)"),
            ("ЛИПСА НА КОНКУРЕНЦИЯ", "8 от 13 договора с 1 единствена оферта"),
            ("ИНХАУС ТРАНЗИТ", "Превъзлагане към частни строителни холдинги"),
        ],
        "cta_question": "Къде са магистралите, за които вече платихме милиарди с +50% анекси?",
        "tags": "#Автомагистрали #Хемус #АПИ #НаСветло",
    },
    {
        "day": 9, "date": "2026-12-07",
        "kicker": "ПИРАМИДАТА · 7 РАЗПЛЕТЕНИ МЕГА-КОНЦЕСИОНЕРА",
        "headline": "€1,27 МЛРД. — ИМЕ ПО ИМЕ ОТ ТР",
        "sub": "Истинските крайни собственици по чл. 63 ЗМИП зад най-големите пътни и кариерни концесионери в България.",
        "rows": [
            ("ПЪТИНЖЕНЕРИНГСТРОЙ-Т (€705,8M)", "Григор Цветков Иванов (ИГ Холдинг)"),
            ("ПЪТНО ПОДДЪРЖАНЕ-СЛИВЕН (€154,9M)", "Веселин Георгиев (4-етажна матрешка)"),
            ("ТРЕЙС БГ (€139,4M) & ИСА 2000 (€46,2M)", "Николай Михайлов & Юлиян Инджов"),
            ("КЪРДЖАЛИ / РАЗГРАД / ВАРНА (€225,6M)", "П. Пешев · В. Зеленченко · Р. Колелиев"),
        ],
        "cta_question": "Колко от тези имена бяхте чували преди днес? Споделете, за да ги знае България!",
        "tags": "#ЗМИП #Пирамидата #Мрежата #НаСветло",
    },
    {
        "day": 10, "date": "2026-12-08",
        "kicker": "НА СВЕТЛО · 100% ОТВОРЕНА И КРИПТОГРАФСКА ПЛАТФОРМА",
        "headline": "544 ВЪЗЕЛА · 35 ЗМИП · €39,14 МЛРД.",
        "sub": "Всеки факт в платформата носи официален ЕИК, УНП и номер на дело — проверим локално в браузъра с Rust/Wasm SHA-256.",
        "rows": [
            ("КАРТОГРАФИРАНА МРЕЖА", "544 възела · 603 връзки · 246 в 1 ядро"),
            ("КРАЙНИ СОБСТВЕНИЦИ (ЗМИП)", "35 физически лица = €13,25 млрд."),
            ("СЪДЕБЕН & ПОЛИТИЧЕСКИ СЛОЙ", "67 съдии · 63 ЗПК лица · 18 кантори J3"),
            ("НЕЗАВИСИМОСТ", "0 лв. държавни или партийни субсидии"),
        ],
        "cta_question": "Напишете „МРЕЖА“ в коментар и влезте в nasvetlo.website/mrezhata.html да проверите вашата община!",
        "tags": "#НаСветло #Мрежата #SHA256 #Прозрачност",
    },
]


def render_card_html(c: dict) -> str:
    rows_html = ""
    for k, v in c["rows"]:
        rows_html += f"""
        <div class="row">
          <div class="rk">{k}</div>
          <div class="rv">{v}</div>
        </div>"""
    return f"""<!DOCTYPE html>
<html lang="bg"><head><meta charset="utf-8" />
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{ width: 1080px; height: 1080px; overflow: hidden; background: radial-gradient(circle at 82% 16%, #2a0d16 0%, #070a12 62%); font-family: 'Segoe UI', Arial, sans-serif; color: #f8fafc; }}
  .grid-bg {{ position: fixed; inset: 0; background-image: linear-gradient(rgba(56,189,248,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.06) 1px, transparent 1px); background-size: 54px 54px; }}
  .wrap {{ position: relative; z-index: 2; width: 1080px; height: 1080px; padding: 54px 58px; display: flex; flex-direction: column; justify-content: space-between; }}
  .top {{ display: flex; justify-content: space-between; align-items: center; }}
  .badge {{ display: inline-flex; align-items: center; gap: 10px; background: rgba(239,68,68,0.16); border: 2px solid #ef4444; color: #fecaca; padding: 8px 18px; border-radius: 999px; font-family: Consolas, monospace; font-size: 19px; font-weight: 800; letter-spacing: 0.06em; }}
  .dot {{ width: 11px; height: 11px; border-radius: 50%; background: #ef4444; box-shadow: 0 0 12px #ef4444; }}
  .brand {{ font-family: Consolas, monospace; font-size: 20px; font-weight: 800; color: #fbbf24; letter-spacing: 0.1em; }}
  .kicker {{ font-family: Consolas, monospace; font-size: 21px; font-weight: 700; color: #f59e0b; letter-spacing: 0.08em; margin-top: 22px; }}
  h1 {{ font-size: 62px; font-weight: 900; line-height: 1.04; letter-spacing: -0.02em; margin-top: 12px; color: #ffffff; text-shadow: 0 0 32px rgba(239,68,68,0.4); }}
  .sub {{ font-size: 25px; line-height: 1.4; color: #cbd5e1; margin-top: 16px; max-width: 960px; }}
  .rows {{ display: flex; flex-direction: column; gap: 14px; margin-top: 26px; }}
  .row {{ background: rgba(15,23,42,0.84); border: 1.5px solid rgba(148,163,184,0.25); border-left: 5px solid #ef4444; border-radius: 12px; padding: 16px 22px; display: flex; justify-content: space-between; align-items: center; gap: 18px; }}
  .rk {{ font-family: Consolas, monospace; font-size: 19px; font-weight: 700; color: #94a3b8; flex-shrink: 0; }}
  .rv {{ font-size: 22px; font-weight: 800; color: #f8fafc; text-align: right; }}
  .foot {{ display: flex; justify-content: space-between; align-items: center; padding-top: 20px; border-top: 1.5px solid rgba(148,163,184,0.22); }}
  .url {{ font-family: Consolas, monospace; font-size: 22px; font-weight: 800; color: #fef08a; }}
  .sha {{ font-family: Consolas, monospace; font-size: 17px; color: #10b981; font-weight: 700; }}
</style></head>
<body>
<div class="grid-bg"></div>
<div class="wrap">
  <div>
    <div class="top">
      <div class="badge"><span class="dot"></span><span>НА СВЕТЛО · ИНФОГРАФИКА #{c["day"]:02d}</span></div>
      <div class="brand">NASVETLO.WEBSITE</div>
    </div>
    <div class="kicker">{c["kicker"]}</div>
    <h1>{c["headline"]}</h1>
    <p class="sub">{c["sub"]}</p>
    <div class="rows">{rows_html}</div>
  </div>
  <div class="foot">
    <div class="url">nasvetlo.website/mrezhata.html#piramidata</div>
    <div class="sha">100% ДЪРЖАВНИ РЕГИСТРИ · SHA-256</div>
  </div>
</div>
</body></html>"""


def main():
    user_token = sys.argv[1] if len(sys.argv) > 1 else ""
    print("[1/2] Rendering 10 shareable 1080x1080 infographics via Playwright...")
    png_paths = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1080, "height": 1080}, device_scale_factor=1)
        for c in CARDS:
            out_png = OUT_DIR / f"infographic_{c['day']:02d}_{c['date']}.png"
            page.set_content(render_card_html(c), wait_until="load")
            page.screenshot(path=str(out_png), type="png")
            png_paths.append(out_png)
            print(f"  Rendered {out_png.name}")
        browser.close()

    if not user_token:
        print("No token passed; skipping Meta scheduling.")
        return

    print("[2/2] Scheduling all 10 infographics daily at 12:00 BG (10:00 UTC) on NAsvetlo Page...")
    r_acc = requests.get("https://graph.facebook.com/v21.0/me/accounts?access_token=" + user_token).json()
    pt = [a["access_token"] for a in r_acc.get("data", []) if a["id"] == PAGE_ID][0]

    manifest = []
    for c, png in zip(CARDS, png_paths):
        y, m, d = map(int, c["date"].split("-"))
        dt_utc = datetime.datetime(y, m, d, 10, 0, tzinfo=datetime.timezone.utc)  # 12:00 BG
        sched_unix = int(dt_utc.timestamp())

        msg = (
            f"{c['kicker']}\n"
            f"{c['headline']}\n\n"
            f"{c['sub']}\n\n"
            f"{c['cta_question']}\n\n"
            f"Провери на живо в МРЕЖАТА & ПИРАМИДАТА: https://nasvetlo.website/mrezhata.html#piramidata\n"
            f"Подкрепи независимите разследвания: https://donate.stripe.com/14A8wJ9LK4I26wsgN9fAc0z\n\n"
            f"{c['tags']}"
        )

        with open(png, "rb") as f:
            r = requests.post(
                f"https://graph.facebook.com/v21.0/{PAGE_ID}/photos",
                data={
                    "message": msg,
                    "published": "false",
                    "scheduled_publish_time": str(sched_unix),
                    "access_token": pt,
                },
                files={"source": (png.name, f, "image/png")},
            )
        resp = r.json()
        print(f"  Day {c['day']:02d} ({c['date']} 12:00 BG) -> HTTP {r.status_code} | {resp}")
        manifest.append({
            "day": c["day"],
            "date": c["date"],
            "time": "12:00 BG",
            "unix": sched_unix,
            "headline": c["headline"],
            "file": png.name,
            "photo_id": resp.get("id"),
            "post_id": resp.get("post_id"),
            "status": "scheduled" if r.status_code == 200 else "error",
        })
        time.sleep(0.8)

    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    ok_cnt = sum(1 for x in manifest if x["status"] == "scheduled")
    print(f"[DONE] Scheduled {ok_cnt}/10 infographics! Manifest: {MANIFEST_PATH}")


if __name__ == "__main__":
    main()
