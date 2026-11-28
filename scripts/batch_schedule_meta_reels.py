import os, sys, glob, datetime, requests, time, json

PAGE_ID = '1243583902180165'
PAGE_TOKEN = 'EAAVxx2rSuG0BTHpc1ZAm2ZAoIrKcVeQhWFyicFaP8Bml3fQ7ZBoIEtCWIPXjEuBRFypS3FUHCwG73y8GcV6xzA0YfZCigmPpAalZAbTL2bqWAmoa1dmL6CYNKOOOBGUab4w8vHqW6gYNwPv40gHBFQ3XGtSABeMZAIcZBMZAAYPvComuQ6n4KPxAFwjRnxyZBl2ymsfTjZAtI7IZB1KfsvUx4oLJVc5YVgJq9AdDJxCtKzZAUE8ZD'

VIDEOS_DIR = r'C:\Users\papic\Videos\NAsvetlo_Reels'

PLAN = [
    (2, 2, 'reel_02_*.mp4', '2026-11-29', '19:30 BG', 17, 30, 'СЛУЧАЙ #02 · ВЕРИГА В 3 ПРЕХОДА', 'ОБЩИНА БЕЛОВО -> ЕКО-ХИДРО-90 -> СЪД', '#Белово #ОбществениПоръчки'),
    (3, 3, 'reel_03_*.mp4', '2026-11-30', '09:30 BG', 7, 30, 'СЛУЧАЙ #03 · МЕСТНА ВЛАСТ · ЗПК', 'ОБЩИНА ХАСКОВО · 87.6 МЛН.', '#Хасково #ЗПК #КПК'),
    (4, 4, 'reel_04_*.mp4', '2026-11-30', '19:30 BG', 17, 30, 'СЛУЧАЙ #04 · ЕНЕРГЕТИКА & J3', 'АЕЦ КОЗЛОДУЙ <-> КАНТОРИ J3 <-> ТЕЦ МАРИЦА 3', '#Енергетика #АЕЦКозлодуй #J3'),
    (5, 5, 'reel_05_*.mp4', '2026-12-01', '09:30 BG', 7, 30, 'СЛУЧАЙ #05 · ЧЛ. 49 ЗПК', 'ОБЩИНА БЛАГОЕВГРАД · 39.9 МЛН.', '#Благоевград #ЗПК #Декларации'),
    (6, 6, 'reel_06_*.mp4', '2026-12-01', '19:30 BG', 17, 30, 'СЛУЧАЙ #06 · ИНФРАСТРУКТУРА & АПИ', 'ПЪТИНЖЕНЕРИНГСТРОЙ-Т <-> АПИ', '#АПИ #Пътища #Инфраструктура'),
    (7, 7, 'reel_07_*.mp4', '2026-12-02', '09:30 BG', 7, 30, 'СЛУЧАЙ #07 · ВЕРИГА В 3 ПРЕХОДА', 'ОБЩИНА ПЛОВДИВ -> ВТД 574/2026 -> САС', '#Пловдив #Съд #ТърговскиДела'),
    (8, 8, 'reel_08_*.mp4', '2026-12-02', '19:30 BG', 17, 30, 'СЛУЧАЙ #08 · МУЛТИ-КЛЪСТЕРЕН МОСТ', 'СТОЛИЧНА ОБЩИНА · 1.21 МЛРД.', '#София #СтоличнаОбщина #ЗОП'),
    (9, 9, 'reel_09_*.mp4', '2026-12-03', '09:30 BG', 7, 30, 'СЛУЧАЙ #09 · ЗДРАВЕОПАЗВАНЕ & ТЕЛК', 'МБАЛ КЪРДЖАЛИ & МБАЛ СИЛИСТРА', '#ТЕЛК #Здравеопазване #Болници'),
    (10, 10, 'reel_10_*.mp4', '2026-12-03', '19:30 BG', 17, 30, 'СЛУЧАЙ #10 · СЪДЕБНА КОНЦЕНТРАЦИЯ', 'ЕИСС ОДИТ · FDR q < 0.01', '#ЕИСС #СъдебенОдит #Правосъдие'),
    (11, 11, 'reel_11_*.mp4', '2026-12-04', '09:30 BG', 7, 30, 'СЛУЧАЙ #11 · ВЕРТИКАЛЕН МОНОПОЛ', 'КАРИЕРИТЕ (МЕ) + ПЪТНИТЕ ПОРЪЧКИ (АПИ)', '#Кариери #Концесии #Монопол'),
    (12, 12, 'reel_12_*.mp4', '2026-12-04', '19:30 BG', 17, 30, 'СЛУЧАЙ #12 · ЕИСС x ИВСС', 'СЪДИИ С RED ФЛАГ x САНКЦИИ В ИВСС', '#ИВСС #СъдебнаВласт #КонфликтНаИнтереси'),
    (13, 13, 'reel_13_*.mp4', '2026-12-05', '09:30 BG', 7, 30, 'СЛУЧАЙ #13 · ФЕНИКС-ВЕРИГИ', 'КМС (26 ДНИ ДО 52M) & МИНИ МАРИЦА-ИЗТОК', '#МиниМарицаИзток #ФениксВериги #Енергетика'),
    (14, 14, 'reel_14_*.mp4', '2026-12-05', '19:30 BG', 17, 30, 'СЛУЧАЙ #14 · ОТНЕТИ И ИЗТЕКЛИ ЛИЦЕНЗИ', 'МВР ОТНЕТ ЛИЦЕНЗ & ДНСК ИЗТЕКЪЛ НАДЗОР', '#МВР #ДНСК #Лицензи #Надзор'),
    (15, 15, 'reel_15_*.mp4', '2026-12-06', '09:30 BG', 7, 30, 'СЛУЧАЙ #15 · АНЕКС ЧЛ. 116 ЗОП (+50%)', 'АВТОМАГИСТРАЛИ ЕАД · 1.02 МЛРД.', '#Автомагистрали #Анекси #ПътнаИнфраструктура'),
    (16, 16, 'reel_16_*.mp4', '2026-12-06', '19:30 BG', 17, 30, 'СЕРИЯ 28 ОБЛАСТИ · БУРГАС (BG341)', 'ОБЛАСТ БУРГАС НА СВЕТЛО · 1.80 МЛРД.', '#Бургас #ЧерноМорие #ОбществениПоръчки'),
    (17, 17, 'reel_17_*.mp4', '2026-12-07', '09:30 BG', 7, 30, 'СЕРИЯ 28 ОБЛАСТИ · ВАРНА (BG331)', 'ОБЛАСТ ВАРНА НА СВЕТЛО · 2.10 МЛРД.', '#Варна #Североизток #ДЗЗД'),
    (18, 18, 'reel_18_*.mp4', '2026-12-07', '19:30 BG', 17, 30, 'СЕРИЯ 28 ОБЛАСТИ · СТАРА ЗАГОРА (BG344)', 'СТАРА ЗАГОРА · 2.58 МЛРД.', '#СтараЗагора #МарицаИзток #ЗОП'),
    (19, 19, 'reel_19_*.mp4', '2026-12-08', '09:30 BG', 7, 30, 'СЛУЧАЙ #19 · СМЕТНА ПАЛАТА ЕРИК x КПК', 'ПАРТИЙНИ ДАРИТЕЛИ & ОБЩЕСТВЕНИ ПОРЪЧКИ', '#СметнаПалата #ЕРИК #Дарители #Партии'),
    (20, 20, 'reel_20_v3_*.mp4', '2026-12-08', '19:30 BG', 17, 30, 'ИЗВЪНРЕДНО #20 · ХАСКОВО · EPPO x КПК', 'ХАСКОВО: ВРЪЗКАТА, КОЯТО НЕ ВИЖДАТ', '#Хасково #EPPO #Кьовеши #ЕвропейскаПрокуратура')
]

results_file = r'c:\Users\papic\PORTFOLIO\sigma-2-0-radar-bg\docs\data\scheduled_reels_manifest.json'
results = []
if os.path.exists(results_file):
    try:
        with open(results_file, 'r', encoding='utf-8') as f:
            results = json.load(f)
    except:
        results = []

for item in PLAN:
    slot_idx, case_id, pat, d_str, t_bg, u_h, u_m, kicker, title, tags = item
    
    # Check if already scheduled
    if any(r.get('slot') == slot_idx for r in results):
        print(f'Slot {slot_idx:02d} already scheduled, skipping.')
        continue
        
    matches = glob.glob(os.path.join(VIDEOS_DIR, pat))
    if not matches:
        print(f'ERROR: File pattern {pat} not found!')
        continue
    video_path = matches[0]
    file_size = os.path.getsize(video_path)
    
    y, m, d = map(int, d_str.split('-'))
    dt_target = datetime.datetime(y, m, d, u_h, u_m, tzinfo=datetime.timezone.utc)
    target_unix = int(dt_target.timestamp())
    
    desc = f'{kicker}\n{title}\n\nПълна аналитична верига на институционалната свързаност, официални регистри (ЦАИС ЕОП, ЕПЕП, чл. 63 ЗМИП, КПК).\nРазгледайте интерактивно в платформата: https://nasvetlo.website/mrezhata.html\n\n#НаСветло #Мрежата {tags}'
    
    print(f'Uploading Slot {slot_idx:02d} (Case {case_id:02d}) -> {d_str} {t_bg} (unix {target_unix})...')
    
    r1 = requests.post(f'https://graph.facebook.com/v21.0/{PAGE_ID}/video_reels', data={
        'upload_phase': 'start',
        'access_token': PAGE_TOKEN
    }).json()
    
    video_id = r1.get('video_id')
    upload_url = r1.get('upload_url')
    if not video_id or not upload_url:
        print('  Failed to start upload:', r1)
        continue
        
    with open(video_path, 'rb') as f:
        headers = {
            'Authorization': f'OAuth {PAGE_TOKEN}',
            'offset': '0',
            'file_size': str(file_size)
        }
        r2 = requests.post(upload_url, headers=headers, data=f)
        
    if r2.status_code != 200:
        print('  Binary upload failed:', r2.status_code, r2.text)
        continue
        
    finish_data = {
        'upload_phase': 'finish',
        'access_token': PAGE_TOKEN,
        'video_id': video_id,
        'video_state': 'SCHEDULED',
        'scheduled_publish_time': target_unix,
        'description': desc
    }
    r3 = requests.post(f'https://graph.facebook.com/v21.0/{PAGE_ID}/video_reels', data=finish_data).json()
    post_id = r3.get('post_id')
    print(f'  [OK] Scheduled Video ID: {video_id} | Post ID: {post_id}')
    
    results.append({
        'slot': slot_idx,
        'case_id': case_id,
        'date': d_str,
        'time': t_bg,
        'unix': target_unix,
        'video_id': video_id,
        'post_id': post_id,
        'title': title
    })
    
    with open(results_file, 'w', encoding='utf-8') as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
        
    time.sleep(2)

print('EXECUTION COMPLETED. Manifest updated at:', results_file)
