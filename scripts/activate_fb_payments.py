import os
import sys
import requests

ENV_PATH = r'C:\Users\papic\Desktop\AETERNA-MILLENNIUM-SINGULARITY\.env'
PAGE_ID = '1243583902180165'

def load_env(path):
    env = {}
    with open(path, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if '=' in line and not line.startswith('#'):
                k, v = line.split('=', 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    return env

def create_or_reuse_link(auth, existing, name, desc, sku, mode, unit_amount=None):
    for pl in existing:
        if (pl.get('metadata') or {}).get('nasvetlo_sku') == sku:
            return pl['url'], pl['id']

    base = 'https://api.stripe.com/v1'
    rp = requests.post(base + '/products', auth=auth, data={
        'name': name,
        'description': desc,
        'metadata[nasvetlo_sku]': sku,
    }).json()
    prod_id = rp['id']

    price_data = {'currency': 'eur', 'product': prod_id}
    if mode == 'recurring':
        price_data['unit_amount'] = str(unit_amount)
        price_data['recurring[interval]'] = 'month'
    else:
        price_data['custom_unit_amount[enabled]'] = 'true'
        price_data['custom_unit_amount[preset]'] = '1000'
        price_data['custom_unit_amount[minimum]'] = '200'
    rpr = requests.post(base + '/prices', auth=auth, data=price_data).json()
    price_id = rpr['id']

    pl_data = {
        'line_items[0][price]': price_id,
        'line_items[0][quantity]': '1',
        'after_completion[type]': 'redirect',
        'after_completion[redirect][url]': 'https://nasvetlo.website/mrezhata.html#podkrepa',
        'metadata[nasvetlo_sku]': sku,
        'submit_type': 'donate' if mode == 'custom' else 'subscribe',
    }
    rpl = requests.post(base + '/payment_links', auth=auth, data=pl_data).json()
    return rpl['url'], rpl['id']

def main():
    user_token = sys.argv[1] if len(sys.argv) > 1 else ''
    env = load_env(ENV_PATH)
    sk = env.get('STRIPE_SECRET_KEY') or env.get('STRIPE_RESTRICTED_KEY')
    auth = (sk, '')

    existing = requests.get('https://api.stripe.com/v1/payment_links?limit=50&active=true', auth=auth).json().get('data', [])

    u5, id5 = create_or_reuse_link(
        auth, existing,
        'НА СВЕТЛО — Месечна подкрепа (€5/мес.)',
        'Месечна гражданска подкрепа за независимите сървъри и разследванията на НА СВЕТЛО.',
        'nasvetlo_supporter_5eur', 'recurring', 500
    )
    u15, id15 = create_or_reuse_link(
        auth, existing,
        'НА СВЕТЛО — Фонд за разследвания (€15/мес.)',
        'Граждански патрон на независимите разследвания, сигналите до EPPO и ЗДОИ на НА СВЕТЛО.',
        'nasvetlo_patron_15eur', 'recurring', 1500
    )
    uc, idc = create_or_reuse_link(
        auth, existing,
        'НА СВЕТЛО — Директно дарение за разследванията',
        'Еднократна гражданска подкрепа по избор за продължаване на независимите разследвания на НА СВЕТЛО.',
        'nasvetlo_donation_custom', 'custom'
    )

    print('LINK_5EUR=' + u5)
    print('LINK_15EUR=' + u15)
    print('LINK_CUSTOM=' + uc)

    if user_token:
        r_acc = requests.get('https://graph.facebook.com/v21.0/me/accounts?access_token=' + user_token).json()
        pt = [a['access_token'] for a in r_acc.get('data', []) if a['id'] == PAGE_ID][0]

        r_about = requests.post(f'https://graph.facebook.com/v21.0/{PAGE_ID}', data={
            'about': f'НА СВЕТЛО — Независими разследвания върху официални държавни регистри (€53,22 млрд. ЗОП · ЗМИП · ЕИСС). Подкрепи разследванията: {uc}',
            'description': (
                'НА СВЕТЛО е независима гражданска аналитична платформа за разкриване на капитални връзки, '
                'институционална свързаност и конфликт на интереси в България. 100% официални регистри с SHA-256 верификация.\n\n'
                'ПОДКРЕПЕТЕ ПРОДЪЛЖАВАНЕТО НА РАЗСЛЕДВАНИЯТА (карта / Apple Pay / Google Pay):\n'
                f'• Еднократно дарение (свободна сума): {uc}\n'
                f'• Месечна подкрепа (€5/мес.): {u5}\n'
                f'• Фонд за разследвания (€15/мес.): {u15}\n\n'
                'Интерактивна карта МРЕЖАТА & ПИРАМИДАТА: https://nasvetlo.website/mrezhata.html#piramidata'
            ),
            'access_token': pt,
        })
        print('FB_ABOUT_UPDATE:', r_about.status_code, r_about.text[:160])

        post_msg = (
            'ПОДКРЕПЕТЕ НЕЗАВИСИМИТЕ РАЗСЛЕДВАНИЯ НА НА СВЕТЛО\n\n'
            'Не приемаме държавни субсидии, партийни пари или финансиране от олигархични структури.\n'
            'Разследваме 22 официални държавни регистъра (€53,22 млрд. ЗОП, 2,23 млн. дела в ЕИСС, 35 крайни собственици по ЗМИП, '
            'кариерите на МЕ и партийните дарители в ЕРИК) — 100% проверими с SHA-256 печат.\n\n'
            'Можете да подкрепите продължаването на разследванията сигурно с карта, Apple Pay или Google Pay:\n\n'
            f'1. Еднократно дарение (свободна сума): {uc}\n'
            f'2. Месечна подкрепа за сървърите (€5/месец): {u5}\n'
            f'3. Фонд за разследвания и сигнали до EPPO (€15/месец): {u15}\n\n'
            'Разгледайте МРЕЖАТА и новата секция ПИРАМИДАТА: https://nasvetlo.website/mrezhata.html#piramidata\n\n'
            '#НаСветло #Мрежата #Пирамидата #България #Прозрачност'
        )
        r_post = requests.post(f'https://graph.facebook.com/v21.0/{PAGE_ID}/feed', data={
            'message': post_msg,
            'link': uc,
            'access_token': pt,
        })
        print('FB_SUPPORT_POST:', r_post.status_code, r_post.text[:200])

if __name__ == '__main__':
    main()
