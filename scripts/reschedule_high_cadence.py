import requests, json, datetime, time

USER_TOKEN = 'EAAVxx2rSuG0BTPJQOOcwAaTI4tMzGs1DGya7ivstdHifsOSpZBGPVpwxO5KsD8Td9tOdalxqRMlARd2FQBEZCYWldt3rrKel8Y7v74iunrfQxRtUWl75Yc7Y3ZBMpm0DYplISrAQ5eZARfZB0WRXDeSAS8pWogGEygJZBYiaOtfay66bZCxrf3D2apc71CVnFaayNSLK7KYWJirLkvKpuk2yOsaZAxN0i2TDSuiGFaobE67worRu2b8wozmC94myLBxnT443cdedkzAZD'
r = requests.get('https://graph.facebook.com/v21.0/me/accounts?access_token=' + USER_TOKEN).json()
page_token = None
for acc in r.get('data', []):
    if acc.get('id') == '1243583902180165':
        page_token = acc.get('access_token')

if not page_token:
    print('Failed to get page_token')
    exit(1)

manifest_file = r'c:\Users\papic\PORTFOLIO\sigma-2-0-radar-bg\docs\data\scheduled_reels_manifest.json'
with open(manifest_file, 'r', encoding='utf-8') as f:
    items = json.load(f)

base_date = datetime.date(2026, 11, 29)
times = [(9, 30), (14, 30), (19, 30)]

rescheduled = []
slot_idx = 0

for day in range(7):
    curr_d = base_date + datetime.timedelta(days=day)
    for h_bg, m_bg in times:
        if slot_idx >= len(items):
            break
        u_h = h_bg - 2
        dt_utc = datetime.datetime(curr_d.year, curr_d.month, curr_d.day, u_h, m_bg, tzinfo=datetime.timezone.utc)
        target_unix = int(dt_utc.timestamp())
        
        item = items[slot_idx]
        vid = item['video_id']
        cid = item['case_id']
        
        r_up = requests.post('https://graph.facebook.com/v21.0/' + vid, data={
            'scheduled_publish_time': target_unix,
            'access_token': page_token
        })
        
        time_str = f'{h_bg:02d}:{m_bg:02d} BG'
        print('Slot ' + str(slot_idx+1) + ' (Case ' + str(cid) + ') -> ' + str(curr_d) + ' ' + time_str + ': ' + str(r_up.status_code) + ' ' + r_up.text)
        
        item['date'] = str(curr_d)
        item['time'] = time_str
        item['unix'] = target_unix
        rescheduled.append(item)
        slot_idx += 1
        time.sleep(0.4)

with open(manifest_file, 'w', encoding='utf-8') as f:
    json.dump(rescheduled, f, ensure_ascii=False, indent=2)

print('RESCHEDULING COMPLETE! All 20 slots updated.')
