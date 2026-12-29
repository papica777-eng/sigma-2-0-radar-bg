(() => {
  'use strict';

  const fmtEur = (n) => {
    const v = Number(n || 0);
    if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(2).replace('.', ',') + ' млрд. €';
    if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(2).replace('.', ',') + ' млн. €';
    if (Math.abs(v) >= 1e3) return Math.round(v).toLocaleString('bg-BG') + ' €';
    return v.toFixed(0) + ' €';
  };

  const fmtInt = (n) => Number(n || 0).toLocaleString('bg-BG');

  // Exact-cent formatter for small itemised amounts so table rows sum exactly to the KPI total
  const fmtEurCents = (n) =>
    Number(n || 0).toLocaleString('bg-BG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const STATUS_META = {
    CLOSED_BLOCKED: { label: 'Черна кутия (0 масива)', cls: 'tag-crit' },
    OPENWASHING_COSMETIC: { label: 'Фасадна прозрачност', cls: 'tag-warn' },
    PARTIAL_FRAGMENTED: { label: 'Замръзнали / фрагментирани', cls: 'tag-warn' },
    OPEN_READY_FOR_LINK: { label: 'Готова за свързване', cls: 'tag-ok' },
    CONNECTED_IN_NASVETLO: { label: 'Свързана в NAsvetlo', cls: 'tag-ok' },
  };

  let invData = null;
  let admData = null;
  let activeInvTab = 'overview';
  let statusFilter = 'ALL';
  let clusterFilter = 'ALL';
  let searchFilter = '';
  let sortMode = 'priority';
  let expandedAdminId = null;

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('sigma3_theme', theme); } catch {}
    const btn = document.getElementById('themeToggleBtn');
    if (btn) {
      btn.textContent = theme === 'dark' ? 'Светъл режим' : 'Тъмен режим';
      btn.title = theme === 'dark' ? 'Превключи на Светъл режим' : 'Превключи на Тъмен режим';
    }
  }

  function initVisitCounter() {
    if (window.__nasvetloVisitsInit || window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') return;
    window.__nasvetloVisitsInit = true;
    const ENDPOINT = 'https://nasvetlo-visits.anchialo-v2.workers.dev';
    const wrap = document.getElementById('nasvetloVisitCounter');
    const sepEl = document.getElementById('nasvetloVisitSep');
    const footerWrap = document.getElementById('nasvetloFooterVisits');
    if (!wrap && !footerWrap) return;

    const SESSION_KEY = 'nasvetlo_visit_counted_v1';
    const FLOOR_KEY = 'nasvetlo_visit_floor_v1';
    const renderCount = (total) => {
      const n = Number(total);
      if (!Number.isFinite(n) || n < 0) return;
      let floor = 0;
      try { floor = parseInt(localStorage.getItem(FLOOR_KEY) || '0', 10) || 0; } catch {}
      const displayVal = Math.max(Math.floor(n), floor);
      try { if (displayVal > floor) localStorage.setItem(FLOOR_KEY, String(displayVal)); } catch {}
      const formatted = fmtInt(displayVal);
      if (wrap) {
        wrap.innerHTML = `<span class="visit-dot" aria-hidden="true"></span><span>Посещения:</span><strong id="nasvetloVisitCount">${formatted}</strong>`;
        wrap.hidden = false;
        wrap.style.display = '';
      }
      if (sepEl) {
        sepEl.textContent = '·';
        sepEl.hidden = false;
        sepEl.style.display = '';
      }
      if (footerWrap) {
        footerWrap.innerHTML = `Посещения: <strong id="nasvetloFooterVisitCount">${formatted}</strong>`;
        footerWrap.hidden = false;
        footerWrap.style.display = '';
      }
    };

    let alreadyCounted = false;
    try { alreadyCounted = sessionStorage.getItem(SESSION_KEY) === '1'; } catch {}
    const url = alreadyCounted ? `${ENDPOINT}/stats` : `${ENDPOINT}/hit`;
    const method = alreadyCounted ? 'GET' : 'POST';

    fetch(url, { method, mode: 'cors', credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.ok && typeof data.total === 'number') {
          if (data.counted || !alreadyCounted) {
            try { sessionStorage.setItem(SESSION_KEY, '1'); } catch {}
          }
          renderCount(data.total);
        } else {
          try {
            const cached = parseInt(localStorage.getItem(FLOOR_KEY) || '0', 10);
            if (cached > 0) renderCount(cached);
          } catch {}
        }
      })
      .catch(() => {
        try {
          const cached = parseInt(localStorage.getItem(FLOOR_KEY) || '0', 10);
          if (cached > 0) renderCount(cached);
        } catch {}
      });
  }

  function renderCrossTab() {
    const body = document.getElementById('invCrossBody');
    if (!body || !invData) return;
    const d = invData.investigations || {};

    if (activeInvTab === 'overview') {
      const mvr = d.mvrSecurity || {};
      const me = d.meConcessions || {};
      const dnsk = d.dnsk || {};
      const iaaa = d.iaaa || {};
      const resv = d.reserveAndEnergy || {};
      const pvu = d.mfPvu || {};
      const oth = d.otherRegistries || {};
      const bb = d.blackBoxContracts || {};
      const babhDfz = d.dfzBabhIncinerators || {};
      const bbRows = bb.blackBoxBreakdown || [];
      const secNoAct = mvr.noActiveSecurityHighlights || [];
      const top3 = bbRows.slice(0, 3).map((r) => `<strong>${esc(r.name)}</strong> — ${String(r.singleOfferSharePct).replace('.', ',')}% (${fmtInt(r.singleOfferCount)}/${fmtInt(r.contracts)})`).join(', ');

      body.innerHTML = `
        <div class="inv-highlight-grid">
          <article class="inv-finding-card">
            <span class="inv-tag tag-crit">МВР Охранителни лицензи × ЗОП</span>
            <h3>Отнети лицензи с реални охранителни договори</h3>
            <p>От <strong>${fmtInt(mvr.zopMatchedCompanies)}</strong> изпълнители по ЗОП с досие в регистъра за частна охранителна дейност (ЗЧОД) на МВР (${fmtEur(mvr.zopMatchedTotalEur)}), <strong>${fmtInt(mvr.noActiveLicenseZopCount)}</strong> нямат действащ лиценз (<strong>${fmtInt(mvr.explicitRevokedNoActiveCount)}</strong> изрично <strong>„Отнет“ / „Отказ“</strong>). Фирмите с отнет лиценз и без активен документ (${fmtInt(mvr.securityContractNoActiveCount)} бр. — <em>БАТ СЕКЮРИТИ ЕООД</em> и <em>СЕЛЕНА 52 ЕООД</em>) са спечелили <strong>преки охранителни поръчки</strong> за ${fmtEurCents(mvr.securityContractNoActiveEur)} (охрана на БНР/БНТ и Министерството на туризма).</p>
            <div style="margin-top:8px;"><button type="button" class="btn" style="padding:3px 9px;font-size:0.74rem;" data-signal-doc="sig_mvr">Генерирай сигнал (МВР / АДФИ) &rarr;</button></div>
          </article>

          <article class="inv-finding-card">
            <span class="inv-tag tag-ok">МЕ Кариери × Строители по ЗОП</span>
            <h3>${fmtInt(me.zopMatchedCompanies)} концесионери държат ${fmtEur(me.zopMatchedDirectEur)} + ${fmtEur(me.zopMatchedConsortiumEur)} ДЗЗД</h3>
            <p>Строителните компании с концесии за варовик, мрамор, баластра и диабази около пътните трасета (<em>Главболгарстрой АД</em>, <em>Европейски пътища АД</em>, <em>Пътинженерингстрой-Т ЕАД</em>, <em>Грома Холд ЕООД</em>, <em>Автомагистрали - Черно море АД</em>) концентрират мултимилиардни директни и консорциумни поръчки по ЗОП.</p>
            <div style="margin-top:8px;"><button type="button" class="btn" style="padding:3px 9px;font-size:0.74rem;" data-signal-doc="sig_concessions">Генерирай сигнал (КЗК / МЕ) &rarr;</button></div>
          </article>

          <article class="inv-finding-card">
            <span class="inv-tag tag-warn">ДНСК Надзор &amp; Незаконни строежи</span>
            <h3>${fmtInt(dnsk.illegalInProcedure)} висящи събаряния + ${fmtInt(dnsk.expiredConsultantsInZop)} надзорни фирми с изтекъл срок</h3>
            <p>От ${fmtInt(dnsk.illegalOrdersTotal)} влезли в сила заповеди за премахване на незаконни строежи, <strong>${fmtInt(dnsk.illegalInProcedure)}</strong> са висящи в процедура (някои от 2001–2002 г.). От ${fmtInt(dnsk.totalConsultantsRegistry)} консултанти по чл. 166 ЗУТ, <strong>${fmtInt(dnsk.zopMatchedConsultants)}</strong> печелят по ЗОП (${fmtEur(dnsk.zopConsultantsTotalEur)}), като при <strong>${fmtInt(dnsk.expiredConsultantsInZop)}</strong> срокът в масива на ДНСК е изтекъл.</p>
            <div style="margin-top:8px;"><button type="button" class="btn" style="padding:3px 9px;font-size:0.74rem;" data-signal-doc="sig_dnsk">Генерирай сигнал (ДНСК / МРРБ) &rarr;</button></div>
          </article>

          <article class="inv-finding-card">
            <span class="inv-tag tag-crit">Черни кутии (206 907 договора)</span>
            <h3>${fmtInt(bb.totalSingleOfferCount)} договора с 1 оферта за ${fmtEur(bb.totalSingleOfferEur)}</h3>
            <p>Одитът на реалния брой оферти сред ${bbRows.length} водещи затворени и инфраструктурни възложители (${fmtEur(bb.totalBlackBoxEur)}) показва: ${top3}.</p>
            <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="btn" style="padding:3px 9px;font-size:0.74rem;" data-signal-doc="sig_fzd">Сигнал: Фонд затворно дело (€395M) &rarr;</button><button type="button" class="btn" style="padding:3px 9px;font-size:0.74rem;" data-signal-doc="sig_aec">Сигнал: АЕЦ &amp; ЕСО (1 оферта) &rarr;</button></div>
          </article>

          <article class="inv-finding-card">
            <span class="inv-tag tag-ok">Държавен резерв, ИААА, БАБХ &amp; Хазарт</span>
            <h3>${fmtInt(iaaa.zopMatchedCompanies)} транспортни, ${fmtInt(resv.zopMatchedFuelCompanies)} горивни и ${fmtInt(oth.babhZopMatched)} хранителни фирми в ЗОП</h3>
            <p>Пресичането с ИААА (${fmtEur(iaaa.zopMatchedTotalEur)}), задължените лица по ЗЗНН и петролни бази (${fmtEur(resv.zopMatchedFuelEur)}), БАБХ (${fmtEur(oth.babhZopEur)}), енергийните помощи ОЗОБ (${fmtInt(resv.ozobZopMatched)} фирми) и хазартните лицензи на НАП (${fmtInt(oth.napGamblingZopMatched)} фирма в ЗОП: ${fmtEur(oth.napGamblingZopEur)}) разкрива пълния отпечатък на изпълнителите.</p>
            <div style="margin-top:8px;"><button type="button" class="btn" style="padding:3px 9px;font-size:0.74rem;" data-signal-doc="sig_reserve">Сигнал: Държавен резерв (95% 1 оферта) &rarr;</button></div>
          </article>

          <article class="inv-finding-card">
            <span class="inv-tag tag-warn">МФ ПВУ &amp; Бариера при ДФЗ 2025</span>
            <h3>${String(pvu.executionPct || 76.09).replace('.', ',')}% усвояване по ПВУ · ${fmtInt(pvu.zeroPaidBigProjectsCount)} мега-проекта на 0 €</h3>
            <p>Към 30.09.2026 г. от ${fmtEur(pvu.totalBudgetEur)} по ПВУ са изплатени ${fmtEur(pvu.totalPaidEur)}, но <em>Цифровизацията на НАП</em> (23,42 млн. €) и <em>Агенция „Митници“</em> (17,61 млн. €) стоят на <strong>0,00 €</strong>. Междувременно масивът за субсидии на ДФЗ за 2025 г. в <code>data.egov.bg</code> прекъсва с timeout (&gt;120s) при масов CSV експорт.</p>
            <div style="margin-top:8px;"><button type="button" class="btn" style="padding:3px 9px;font-size:0.74rem;" data-signal-doc="zdoi_pvu_dfz">Заявление по ЗДОИ (ПВУ 0 € &amp; ДФЗ) &rarr;</button></div>
          </article>

          <article class="inv-finding-card">
            <span class="inv-tag tag-crit">ДФЗ Протокол № 263 × БАБХ × АДФИ</span>
            <h3>${fmtEur(babhDfz.dfzProtocol263?.amountEur || 3617753)} след отхвърлен транш и доклад до Прокуратурата</h3>
            <p>В ЦАИС ЕОП <strong>100% от договорите</strong> на БАБХ за обезвреждане на умрели животни (<strong>${fmtEur(babhDfz.primaryContractor?.caisTotalEur || 24544551.42)}</strong>, 8/8) са в <em>„ИДДД Логистик“ ЕООД</em> (ЕИК <code>203540174</code>, заличена собственост в ТР). На <strong>20.04.2026 г.</strong> УС на ДФЗ отхвърля т. 24 за 2,34 млн. € (Протокол № 255), на <strong>16.06.2026 г.</strong> АДФИ изпраща 57-стр. доклад <code>ДИД1-СФ-24-[8]</code> по договори 45–48 до Прокуратурата (чл. 19 ЗДФИ), а на <strong>19.11.2026 г.</strong> Протокол № 263 (т. 7) утвърждава <strong>3 617 753 €</strong> за минал период.</p>
            <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="btn" style="padding:3px 9px;font-size:0.74rem;" data-signal-doc="sig_babh_dfz">Сигнал &amp; ЗДОИ (ДФЗ № 263 / АДФИ / EPPO) &rarr;</button><a href="firma/203540174.html" class="btn" style="padding:3px 9px;font-size:0.74rem;">Досие ЕИК 203540174 &rarr;</a></div>
          </article>
        </div>
        ${secNoAct.length ? `
          <h3 style="font-size:0.95rem;color:var(--crimson);margin:14px 0 8px;">Фокус: Фирми с отнет охранителен лиценз (МВР) и преки охранителни поръчки по ЗОП</h3>
          <div class="inv-table-wrap" style="margin-bottom:16px;">
            <table class="inv-table">
              <thead><tr><th>ЕИК</th><th>Фирма</th><th>Статус в МВР</th><th>Лиценз</th><th class="num">Охрана ЗОП (€)</th><th>Предмет на поръчката</th></tr></thead>
              <tbody>
                ${secNoAct.map((x) => `
                  <tr>
                    <td class="mono">${esc(x.eik)}</td>
                    <td><strong>${esc(x.name)}</strong></td>
                    <td><span class="inv-tag tag-crit">${esc(x.latestStatus)} (няма активен)</span></td>
                    <td class="mono">${esc(x.latestDoc)}</td>
                    <td class="num"><strong>${fmtEurCents(x.securityContractsEur)}</strong></td>
                    <td>${esc(x.securitySampleSubject)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}
        ${bbRows.length ? `
          <h3 style="font-size:0.95rem;margin:14px 0 8px;">Топ 5 затворени и инфраструктурни възложители по дял на договорите с 1 оферта</h3>
          <div class="inv-table-wrap">
            <table class="inv-table">
              <thead><tr><th>ЕИК</th><th>Възложител</th><th class="num">Общо ЗОП (записи)</th><th class="num">1 оферта (бр. / %)</th><th class="num">Сума с 1 оферта</th></tr></thead>
              <tbody>
                ${bbRows.slice(0, 5).map((a) => `
                  <tr>
                    <td class="mono">${esc(a.eik)}</td>
                    <td><strong>${esc(a.name)}</strong></td>
                    <td class="num">${fmtEur(a.totalEur)} (${fmtInt(a.contracts)})</td>
                    <td class="num"><span class="inv-tag ${a.singleOfferSharePct >= 40 ? 'tag-crit' : 'tag-warn'}">${fmtInt(a.singleOfferCount)} (${String(a.singleOfferSharePct).replace('.', ',')}%)</span></td>
                    <td class="num"><strong>${fmtEur(a.singleOfferEur)}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <p style="font-size:0.75rem;color:var(--ink-muted);margin:8px 0 0;">
            Методологична бележка: Броят записи в таблиците за 1 оферта включва всички договорни позиции и рамкови споразумения в пълния договорен масив (206 907 записа), докато Индексът на прозрачност по-долу използва агрегирания брой договори с обявена стойност от СИГМА 2.0. Общите суми в евро съвпадат.
          </p>
        ` : ''}
      `;
      return;
    }

    if (activeInvTab === 'mvr') {
      const mvr = d.mvrSecurity || {};
      const secNoAct = mvr.noActiveSecurityHighlights || [];
      const top = mvr.topFindings || [];
      body.innerHTML = `
        <p style="margin-top:0;font-size:0.84rem;color:var(--ink-secondary);">
          Регистър на МВР за частна охранителна дейност — ЗЧОД (<a href="${esc(mvr.datasetUrl)}" target="_blank" rel="noopener">data.egov.bg ↗</a>): <strong>${fmtInt(mvr.totalRegistryRecords)}</strong> записа (${fmtInt(mvr.uniqueEiksInRegistry)} уникални ЕИК). Общо <strong>${fmtInt(mvr.zopMatchedCompanies)}</strong> фирми присъстват в ЗОП (${fmtEur(mvr.zopMatchedTotalEur)}), от които <strong>${fmtInt(mvr.noActiveLicenseZopCount)}</strong> нямат нито един действащ лиценз (<strong>${fmtInt(mvr.explicitRevokedNoActiveCount)}</strong> изрично <strong>Отнет</strong>). Политически свързани фирми с лиценз: <strong>${fmtInt(mvr.politicianLinkedCount)}</strong>.
        </p>
        ${secNoAct.length ? `
          <h3 style="font-size:0.95rem;color:var(--crimson);margin:14px 0 8px;">1. Фирми БЕЗ действащ охранителен лиценз, спечелили преки охранителни поръчки по ЗОП</h3>
          <div class="inv-table-wrap" style="margin-bottom:18px;">
            <table class="inv-table">
              <thead><tr><th>ЕИК</th><th>Фирма</th><th>Статус в МВР</th><th>Лиценз (дата)</th><th class="num">Охрана ЗОП (€)</th><th>Предмет на охранителната поръчка</th></tr></thead>
              <tbody>
                ${secNoAct.map((x) => `
                  <tr>
                    <td class="mono">${esc(x.eik)}</td>
                    <td><strong>${esc(x.name)}</strong></td>
                    <td><span class="inv-tag tag-crit">${esc(x.latestStatus)} (няма активен)</span></td>
                    <td class="mono">${esc(x.latestDoc)}</td>
                    <td class="num"><strong>${fmtEurCents(x.securityContractsEur)}</strong></td>
                    <td>${esc(x.securitySampleSubject)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}
        <h3 style="font-size:0.95rem;margin:14px 0 8px;">2. Водещи контрагенти по ЗОП с охранително досие в МВР (разграничение по активен vs отнет лиценз)</h3>
        <div class="inv-table-wrap">
          <table class="inv-table">
            <thead><tr><th>ЕИК</th><th>Изпълнител</th><th>Актуален статус (МВР)</th><th class="num">Охрана (€ / бр.)</th><th class="num">Общо ЗОП (€)</th><th>Свързани лица</th></tr></thead>
            <tbody>
              ${top.map((x) => `
                <tr>
                  <td class="mono">${esc(x.eik)}</td>
                  <td><strong>${esc(x.name)}</strong></td>
                  <td><span class="inv-tag ${x.noActiveLicense ? 'tag-crit' : 'tag-ok'}">${x.noActiveLicense ? esc(x.latestStatus) + ' (няма действащ)' : 'Действащ'}</span></td>
                  <td class="num">${x.securityContracts > 0 ? `${fmtEur(x.securityContractsEur)} (${x.securityContracts})` : '—'}</td>
                  <td class="num">${fmtEur(x.wonEur)} (${x.contracts})</td>
                  <td>${(x.linkedOfficials && x.linkedOfficials.length) ? `<span class="inv-tag tag-crit">${esc(x.linkedOfficials.join(', '))}</span>` : '—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
      return;
    }

    if (activeInvTab === 'concessions') {
      const me = d.meConcessions || {};
      const rows = me.topFindings || [];
      body.innerHTML = `
        <p style="margin-top:0;font-size:0.84rem;color:var(--ink-secondary);">
          Регистър на Министерство на енергетиката (<a href="${esc(me.datasetUrl)}" target="_blank" rel="noopener">data.egov.bg ↗</a>): <strong>${fmtInt(me.totalConcessions)}</strong> концесии (от тях <strong>${fmtInt(me.mineralGroups?.['Строителни материали'] || 0)}</strong> за строителни и инертни материали). Точно <strong>${fmtInt(me.zopMatchedCompanies)}</strong> концесионери печелят директно <strong>${fmtEur(me.zopMatchedDirectEur)}</strong> по ЗОП + <strong>${fmtEur(me.zopMatchedConsortiumEur)}</strong> през ДЗЗД консорциуми.
        </p>
        <div class="inv-table-wrap">
          <table class="inv-table">
            <thead><tr><th>ЕИК</th><th>Концесионер</th><th>Находище &amp; Община</th><th>Полезно изкопаемо / Срок</th><th class="num">Директно ЗОП (€)</th><th class="num">През ДЗЗД (€)</th><th>Свързани политици</th></tr></thead>
            <tbody>
              ${rows.map((x) => `
                <tr>
                  <td class="mono">${esc(x.eik)}</td>
                  <td><strong>${esc(x.name)}</strong><div style="font-size:0.72rem;color:var(--ink-muted);">${esc(x.concessionaire)}</div></td>
                  <td><strong>${esc(x.deposit)}</strong><div style="font-size:0.72rem;color:var(--ink-muted);">общ. ${esc(x.municipality)}, обл. ${esc(x.region)}</div></td>
                  <td>${esc(x.mineralType)} <span class="inv-tag tag-muted">${esc(x.term)}</span></td>
                  <td class="num">${fmtEur(x.wonEur)} (${x.contracts})</td>
                  <td class="num"><strong>${fmtEur(x.consortiumEur)}</strong></td>
                  <td>${(x.linkedOfficials && x.linkedOfficials.length) ? `<span class="inv-tag tag-crit">${esc(x.linkedOfficials.join(', '))}</span>` : '—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
      return;
    }

    if (activeInvTab === 'dnsk') {
      const dnsk = d.dnsk || {};
      const cons = dnsk.topConsultants || [];
      const oldest = dnsk.oldestUnexecutedOrders || [];
      const cities = dnsk.topCitiesUnexecuted || [];
      body.innerHTML = `
        <p style="margin-top:0;font-size:0.84rem;color:var(--ink-secondary);">
          ДНСК (<a href="${esc(dnsk.datasetUrlConsultants)}" target="_blank" rel="noopener">Консултанти чл. 166 ЗУТ ↗</a> &amp; <a href="${esc(dnsk.datasetUrlIllegal)}" target="_blank" rel="noopener">Незаконни строежи ↗</a>): <strong>${fmtInt(dnsk.zopMatchedConsultants)}</strong> надзорни фирми печелят по ЗОП (${fmtEur(dnsk.zopConsultantsTotalEur)}), като <strong>${fmtInt(dnsk.expiredConsultantsInZop)}</strong> са с изтекъл срок на удостоверението. Общо <strong>${fmtInt(dnsk.illegalOrdersTotal)}</strong> влезли в сила заповеди за премахване (<strong>${fmtInt(dnsk.illegalInProcedure)}</strong> висящи в процедура).
        </p>
        <div class="inv-highlight-grid">
          <div class="inv-dossier-card">
            <h4>Топ градове по висящи заповеди за събаряне</h4>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${cities.map((c) => `<span class="inv-tag tag-warn">${esc(c.city)}: ${fmtInt(c.count)}</span>`).join('')}
            </div>
          </div>
          <div class="inv-dossier-card">
            <h4>Разбивка по статус на премахванията</h4>
            ${Object.entries(dnsk.illegalActions || {}).map(([k, v]) => `<div style="display:flex;justify-content:space-between;gap:8px;"><span>${esc(k)}</span><strong class="mono">${fmtInt(v)}</strong></div>`).join('')}
          </div>
        </div>
        <h3 style="font-size:0.95rem;margin:14px 0 8px;">1. Строителен надзор (чл. 166 ЗУТ) в ЗОП — изтекли удостоверения и свързани политици</h3>
        <div class="inv-table-wrap" style="margin-bottom:18px;">
          <table class="inv-table">
            <thead><tr><th>ЕИК</th><th>Консултант / Управител</th><th>Валиден до</th><th class="num">ЗОП (€ / бр.)</th><th>Свързани политици</th></tr></thead>
            <tbody>
              ${cons.map((x) => `
                <tr>
                  <td class="mono">${esc(x.eik)}</td>
                  <td><strong>${esc(x.name)}</strong><div style="font-size:0.72rem;color:var(--ink-muted);">${esc(x.manager)} · ${esc(x.city)}</div></td>
                  <td><span class="inv-tag ${x.isExpired ? 'tag-crit' : 'tag-ok'}">${esc(x.validUntil)} ${x.isExpired ? '(Изтекъл)' : '(Валиден)'}</span></td>
                  <td class="num">${fmtEur(x.wonEur)} (${x.contracts})</td>
                  <td>${(x.linkedOfficials && x.linkedOfficials.length) ? `<span class="inv-tag tag-crit">${esc(x.linkedOfficials.join(', '))}</span>` : '—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <h3 style="font-size:0.95rem;margin:14px 0 8px;">2. Най-старите висящи заповеди за премахване (2001–2002+ г.)</h3>
        <div class="inv-table-wrap">
          <table class="inv-table">
            <thead><tr><th>Заповед</th><th>Незаконен строеж</th><th>Местонахождение</th><th>Предприети действия</th></tr></thead>
            <tbody>
              ${oldest.map((o) => `<tr><td class="mono">${esc(o.orderNo)}</td><td>${esc(o.object)}</td><td>${esc(o.location)}</td><td>${esc(o.action)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      `;
      return;
    }

    if (activeInvTab === 'iaaa') {
      const iaaa = d.iaaa || {};
      const rows = iaaa.topFindings || [];
      body.innerHTML = `
        <p style="margin-top:0;font-size:0.84rem;color:var(--ink-secondary);">
          ИА „Автомобилна администрация“ (<a href="${esc(iaaa.datasetUrl)}" target="_blank" rel="noopener">data.egov.bg ↗</a>): <strong>${fmtInt(iaaa.busLicensesCount)}</strong> автобусни лиценза + <strong>${fmtInt(iaaa.cargoLicensesCount)}</strong> товарни. Засечени в ЗОП: <strong>${fmtInt(iaaa.zopMatchedCompanies)}</strong> компании с договори за <strong>${fmtEur(iaaa.zopMatchedTotalEur)}</strong>.
        </p>
        <div class="inv-table-wrap">
          <table class="inv-table">
            <thead><tr><th>ЕИК</th><th>Превозвач</th><th>Лиценз / Вид</th><th>МПС / Област</th><th class="num">ЗОП (€ / бр.)</th><th>Свързани политици</th></tr></thead>
            <tbody>
              ${rows.map((x) => `
                <tr>
                  <td class="mono">${esc(x.eik)}</td>
                  <td><strong>${esc(x.name)}</strong></td>
                  <td><span class="inv-tag tag-muted">№ ${esc(x.licenseNo)}</span> ${esc(x.kind)}</td>
                  <td>${esc(x.vehicles)} · ${esc(x.region)}</td>
                  <td class="num">${fmtEur(x.wonEur)} (${x.contracts})</td>
                  <td>${(x.linkedOfficials && x.linkedOfficials.length) ? `<span class="inv-tag tag-crit">${esc(x.linkedOfficials.join(', '))}</span>` : '—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
      return;
    }

    if (activeInvTab === 'reserve') {
      const resv = d.reserveAndEnergy || {};
      const pvu = d.mfPvu || {};
      const oth = d.otherRegistries || {};
      body.innerHTML = `
        <div class="inv-highlight-grid">
          <div class="inv-dossier-card">
            <h4>ДА „Държавен резерв“ (ЗЗНН горива &amp; складове)</h4>
            <div>Задължени лица: <strong>${fmtInt(resv.obligedCount)}</strong> · Петролни складове: <strong>${fmtInt(resv.warehousesCount)}</strong> · Съвпадения в ЗОП: <strong>${fmtInt(resv.zopMatchedFuelCompanies)}</strong> (${fmtEur(resv.zopMatchedFuelEur)}).</div>
          </div>
          <div class="inv-dossier-card">
            <h4>МЕ (Енергийни помощи) &amp; БАБХ &amp; НАП Хазарт</h4>
            <div>Енергийни помощи ОЗОБ в ЗОП: <strong>${fmtInt(resv.ozobZopMatched)}</strong> · БАБХ храни в ЗОП: <strong>${fmtInt(oth.babhZopMatched)}</strong> (${fmtEur(oth.babhZopEur)}) · НАП Хазарт в ЗОП: <strong>${fmtInt(oth.napGamblingZopMatched)}</strong> (${fmtInt(oth.napGamblingUniqueEiks)} хазартни ЕИК общо).</div>
          </div>
        </div>
        <h3 style="font-size:0.95rem;margin:14px 0 8px;">1. Топ задължени лица по ЗЗНН и петролни бази в обществените поръчки</h3>
        <div class="inv-table-wrap" style="margin-bottom:18px;">
          <table class="inv-table">
            <thead><tr><th>ЕИК</th><th>Компания</th><th>Роля в Държавен резерв</th><th class="num">ЗОП (€ / бр.)</th></tr></thead>
            <tbody>
              ${(resv.topFuelFindings || []).map((x) => `
                <tr>
                  <td class="mono">${esc(x.eik)}</td>
                  <td><strong>${esc(x.name)}</strong></td>
                  <td>${esc(x.source)} <div style="font-size:0.72rem;color:var(--ink-muted);">${esc(x.detail)}</div></td>
                  <td class="num">${fmtEur(x.wonEur)} (${x.contracts})</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <h3 style="font-size:0.95rem;margin:14px 0 8px;">2. МФ: Финансово изпълнение на ПВУ към 30.09.2026 г. (${fmtEur(pvu.totalPaidEur)} / ${fmtEur(pvu.totalBudgetEur)} — ${String(pvu.executionPct).replace('.', ',')}%)</h3>
        <div class="inv-table-wrap" style="margin-bottom:18px;">
          <table class="inv-table">
            <thead><tr><th>Код</th><th>Инвестиция по ПВУ</th><th>Ведомство</th><th class="num">Бюджет (€)</th><th class="num">Платено (€)</th><th class="num">Изпълнение</th></tr></thead>
            <tbody>
              ${(pvu.topBudgetProjects || []).map((p) => `
                <tr>
                  <td class="mono">${esc(p.code)}</td>
                  <td><strong>${esc(p.investment)}</strong></td>
                  <td>${esc(p.ministry)}</td>
                  <td class="num">${fmtEur(p.budgetTotal)}</td>
                  <td class="num">${fmtEur(p.paidTotal)}</td>
                  <td class="num"><span class="inv-tag ${p.executionPct < 35 ? 'tag-crit' : p.executionPct < 70 ? 'tag-warn' : 'tag-ok'}">${String(p.executionPct).replace('.', ',')}%</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        ${(oth.napGamblingTop && oth.napGamblingTop.length) ? `
          <h3 style="font-size:0.95rem;margin:14px 0 8px;">3. Пресичане НАП Хазартни лицензи × ЗОП</h3>
          <div class="inv-table-wrap">
            <table class="inv-table">
              <thead><tr><th>ЕИК</th><th>Компания</th><th>Град / Дейност</th><th class="num">ЗОП (€ / бр.)</th></tr></thead>
              <tbody>
                ${oth.napGamblingTop.map((g) => `
                  <tr><td class="mono">${esc(g.eik)}</td><td><strong>${esc(g.name)}</strong></td><td>${esc(g.city)} · ${esc(g.activity)}</td><td class="num">${fmtEur(g.wonEur)} (${g.contracts})</td></tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}
      `;
      return;
    }

    if (activeInvTab === 'babhdfz') {
      const s = d.dfzBabhIncinerators || {};
      const p255 = s.dfzProtocol255 || {};
      const p263 = s.dfzProtocol263 || {};
      const adfi = s.adfiInspection || {};
      const pc = s.primaryContractor || {};
      const lots = s.caisContracts || [];
      const rel = s.relatedContractors || [];
      body.innerHTML = `
        <p style="margin-top:0;font-size:0.84rem;color:var(--ink-secondary);">
          Пълна документална верига от <strong>ДФЗ</strong> (<a href="${esc(p263.url)}" target="_blank" rel="noopener">Протокол № 263/19.11.2026 ↗</a> &amp; <a href="${esc(p255.url)}" target="_blank" rel="noopener">Протокол № 255/20.04.2026 ↗</a>), <strong>АДФИ</strong> (<a href="${esc(adfi.url)}" target="_blank" rel="noopener">${esc(adfi.reportNo)} ↗</a>), <strong>ЦАИС ЕОП</strong> и <strong>ТРРЮЛНЦ</strong> по схемата за отстраняване и унищожаване на мъртви животни (лимит 2023–2029 г.: <strong>${fmtEur(s.dfzSchemeBudget2023_2029Eur)}</strong>).
        </p>
        <div class="inv-highlight-grid">
          <div class="inv-dossier-card">
            <h4>1. Протокол № 255 (20.04.2026, т. 24) — ОТХВЪРЛЕН</h4>
            <div><span class="inv-tag tag-warn">${esc(p255.decision)}</span> · <strong>${fmtEur(p255.amountEur)}</strong></div>
            <div style="margin-top:5px;font-size:0.8rem;">За дейности <code>${esc(p255.periodCovered)}</code> (1 месец след старта на ревизията на АДФИ по заповед ФК-10-363/17.03.2026).</div>
          </div>
          <div class="inv-dossier-card">
            <h4>2. АДФИ ${esc(adfi.reportNo)} (16.06.2026) — ПРОКУРАТУРА</h4>
            <div><span class="inv-tag tag-crit">${esc(adfi.prosecutorReferral)}</span></div>
            <div style="margin-top:5px;font-size:0.8rem;">${esc(adfi.scope)} · <strong>${esc(adfi.redactionStatus)}</strong>.</div>
          </div>
          <div class="inv-dossier-card">
            <h4>3. Протокол № 263 (19.11.2026, т. 7) — УТВЪРДЕН</h4>
            <div><span class="inv-tag tag-crit">${esc(p263.decision)}</span> · <strong>${fmtEur(p263.amountEur)}</strong></div>
            <div style="margin-top:5px;font-size:0.8rem;">Разширен минал период <code>${esc(p263.periodCovered)}</code> — указанията се утвърждават от министъра на МЗХ.</div>
          </div>
        </div>
        <h3 style="font-size:0.95rem;margin:14px 0 8px;">Единствен изпълнител на БАБХ по ЗОП: <a href="firma/${esc(pc.eik)}.html">${esc(pc.name)} (ЕИК ${esc(pc.eik)})</a> · бивша „Син кръст 2016“ ООД</h3>
        <div class="inv-dossier-card" style="margin-bottom:14px;">
          <div><strong>Общо ЦАИС ЕОП:</strong> ${fmtEurCents(pc.caisTotalEur)} (${pc.caisContracts} договора от 100% 1 възложител — БАБХ) · <strong>Управител (ТР):</strong> ${esc(pc.trManager)} · <strong>Собственост в ТРРЮЛНЦ:</strong> <span class="inv-tag tag-crit">${esc(pc.trPartners)}</span></div>
          <div style="font-size:0.78rem;color:var(--ink-muted);margin-top:4px;">Седалище: ${esc(pc.trSeat)}</div>
        </div>
        <div class="inv-table-wrap" style="margin-bottom:16px;">
          <table class="inv-table">
            <thead><tr><th>УНП (ЦАИС ЕОП)</th><th>Позиция / ID</th><th>Подписан</th><th class="num">Стойност (€)</th><th>ЕС съфин.</th></tr></thead>
            <tbody>
              ${lots.map((l) => `<tr><td class="mono">${esc(l.unp)}</td><td>${esc(l.lot)}</td><td class="mono">${esc(l.signedAt)}</td><td class="num"><strong>${fmtEurCents(l.eur)}</strong></td><td>${l.euFunded ? '<span class="inv-tag tag-crit">ДА (ЕС)</span>' : '<span class="inv-tag tag-muted">Не</span>'}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        <h3 style="font-size:0.95rem;margin:14px 0 8px;">Свързани сектори и други СЖП изпълнители в ТРРЮЛНЦ &amp; ЦАИС ЕОП</h3>
        <div class="inv-table-wrap" style="margin-bottom:12px;">
          <table class="inv-table">
            <thead><tr><th>ЕИК</th><th>Дружество (ТР vs ЦАИС)</th><th>Съдружници / Управители (ТР)</th><th class="num">Директно (€)</th><th class="num">ДЗЗД (€)</th><th>Бележка</th></tr></thead>
            <tbody>
              ${rel.map((r) => `<tr><td class="mono">${esc(r.eik)}</td><td><strong>${esc(r.currentName)}</strong><div style="font-size:0.72rem;color:var(--ink-muted);">ЦАИС: ${esc(r.caisName)}</div></td><td>${esc(r.trPartners)}</td><td class="num">${fmtEurCents(r.caisEur)}</td><td class="num">${r.dzzdEur > 0 ? fmtEurCents(r.dzzdEur) : '—'}</td><td style="font-size:0.76rem;">${esc(r.note)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        <p style="font-size:0.75rem;color:var(--ink-muted);margin:0;">${esc(s.presumptionNote)}</p>
      `;
      return;
    }

    if (activeInvTab === 'blackbox') {
      const bb = d.blackBoxContracts || {};
      const rows = bb.blackBoxBreakdown || [];
      body.innerHTML = `
        <p style="margin-top:0;font-size:0.84rem;color:var(--ink-secondary);">
          Реален разрез по брой оферти (<code>bids_received == 1</code>) и процедури без предварително обявление през пълния договорен масив от <strong>206 907 договора</strong>: обхванати <strong>${fmtInt(bb.totalBlackBoxContracts)}</strong> договора за <strong>${fmtEur(bb.totalBlackBoxEur)}</strong>, от които <strong>${fmtInt(bb.totalSingleOfferCount)} договора за ${fmtEur(bb.totalSingleOfferEur)} с 1 оферта</strong>.
        </p>
        <div class="inv-table-wrap">
          <table class="inv-table">
            <thead><tr><th>ЕИК</th><th>Възложител (Черна кутия)</th><th class="num">Записи / Сума</th><th class="num">1 оферта (бр. / %)</th><th class="num">Сума с 1 оферта</th><th>Топ 3 контрагенти (с 1 оферта)</th></tr></thead>
            <tbody>
              ${rows.map((a) => `
                <tr>
                  <td class="mono">${esc(a.eik)}</td>
                  <td><strong>${esc(a.name)}</strong></td>
                  <td class="num">${fmtInt(a.contracts)}<div style="font-size:0.72rem;color:var(--ink-muted);">${fmtEur(a.totalEur)}</div></td>
                  <td class="num"><span class="inv-tag ${a.singleOfferSharePct >= 40 ? 'tag-crit' : 'tag-warn'}">${fmtInt(a.singleOfferCount)} (${String(a.singleOfferSharePct).replace('.', ',')}%)</span></td>
                  <td class="num"><strong>${fmtEur(a.singleOfferEur)}</strong></td>
                  <td style="font-size:0.75rem;">
                    ${(a.topContractors || []).slice(0, 3).map((tc) => `<div>• <strong>${esc(tc.name)}</strong>: ${fmtEur(tc.eur)} (${tc.single}/${tc.contracts} с 1 оферта)</div>`).join('')}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <p style="font-size:0.75rem;color:var(--ink-muted);margin:8px 0 0;">
          Методологична бележка: Броят записи включва всички договорни позиции и рамкови споразумения в пълния договорен масив (206 907 записа), докато Индексът на прозрачност по-долу използва агрегирания брой договори с обявена стойност от СИГМА 2.0. Общите суми в евро съвпадат.
        </p>
      `;
    }
  }

  function renderAudit50() {
    const tbody = document.getElementById('audit50Tbody');
    const meta = document.getElementById('audit50CountMeta');
    if (!tbody || !admData) return;

    const allList = admData.administrations || [];
    const list = allList.filter((a) => {
      if (statusFilter !== 'ALL' && a.antiCorruption?.accessStatus !== statusFilter) return false;
      if (clusterFilter !== 'ALL' && a.cluster !== clusterFilter) return false;
      if (searchFilter) {
        const hay = [
          a.name, a.shortName, a.eik,
          ...(Array.isArray(a.extraEiks) ? a.extraEiks : []),
          a.cluster,
          a.antiCorruption?.keyRegistry, a.antiCorruption?.corruptionSchemes,
          a.antiCorruption?.knownBarrier, a.antiCorruption?.action48h,
          a.openData?.egovMatchedName,
        ].join(' ').toLowerCase();
        if (!hay.includes(searchFilter)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortMode === 'spent') return (b.procurement?.spentEur || 0) - (a.procurement?.spentEur || 0);
      if (sortMode === 'exposure') return (b.antiCorruption?.corruptionExposureScore || 0) - (a.antiCorruption?.corruptionExposureScore || 0);
      if (sortMode === 'open') return (b.antiCorruption?.openAccessScore || 0) - (a.antiCorruption?.openAccessScore || 0);
      return (b.antiCorruption?.blackBoxPriority || 0) - (a.antiCorruption?.blackBoxPriority || 0);
    });

    if (meta) {
      const sumEur = list.reduce((acc, x) => acc + Number(x.procurement?.spentEur || 0), 0);
      meta.innerHTML = `Показани <strong>${list.length}</strong> от <strong>${allList.length}</strong> институции · Общ договорен ресурс: <strong>${fmtEur(sumEur)}</strong> · Кликнете върху ред за пълно одитно досие и препоръчителни мерки.`;
    }

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--ink-muted);padding:18px;">Няма институции, отговарящи на филтъра.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((a, idx) => {
      const st = a.antiCorruption?.accessStatus || 'PARTIAL_FRAGMENTED';
      const stInfo = STATUS_META[st] || { label: st, cls: 'tag-muted' };
      const od = a.openData || {};
      const ac = a.antiCorruption || {};
      const pr = a.procurement || {};
      const isExp = expandedAdminId === a.id;
      const allEiks = [a.eik, ...(Array.isArray(a.extraEiks) ? a.extraEiks : [])].filter(Boolean);
      const eikLabel = allEiks.length > 1
        ? `Обединени ЕИК (${allEiks.length}): ${allEiks.join(', ')}`
        : `ЕИК: ${a.eik}`;

      const rowHtml = `
        <tr class="inv-admin-row" data-admin-id="${esc(a.id)}">
          <td class="mono">${idx + 1}</td>
          <td>
            <strong>${esc(a.name)}</strong>
            <div class="mono" style="font-size:0.72rem;color:var(--ink-muted);">${esc(eikLabel)} · ${fmtInt(pr.contracts)} договора</div>
          </td>
          <td>
            <span class="inv-tag ${stInfo.cls}">${esc(stInfo.label)}</span>
            <div style="font-size:0.72rem;color:var(--ink-muted);margin-top:3px;">${esc(a.cluster)}</div>
          </td>
          <td class="num"><strong>${fmtEur(pr.spentEur)}</strong></td>
          <td class="num">
            <strong>${fmtInt(od.totalDatasets || 0)}</strong>
            <div style="font-size:0.71rem;color:var(--ink-muted);">${od.latestUpdate ? esc(od.latestUpdate) : 'без данни'}</div>
          </td>
          <td class="num"><span class="inv-tag ${(ac.corruptionExposureScore || 0) >= 85 ? 'tag-crit' : 'tag-warn'}">${ac.corruptionExposureScore}/100</span></td>
          <td style="font-size:0.78rem;color:var(--ink-secondary);">${esc(ac.knownBarrier)}</td>
        </tr>
      `;

      if (!isExp) return rowHtml;

      const dsLinks = (od.topDatasets || []).slice(0, 4).map((ds) =>
        `<div>• <a href="https://data.egov.bg/organisation/dataset/${esc(ds.uri)}" target="_blank" rel="noopener">${esc(ds.name)}</a> <span class="mono" style="color:var(--ink-muted);">(${esc(ds.updated || 'без дата')})</span></div>`
      ).join('') || '<div style="color:var(--crimson);">Няма публикувани масиви в data.egov.bg.</div>';

      const detailHtml = `
        <tr class="inv-admin-detail">
          <td colspan="7">
            <div class="inv-dossier-grid">
              <div class="inv-dossier-card">
                <h4>Доказвана корупционна схема &amp; Ключов регистър</h4>
                <div><strong>Ключов регистър:</strong> ${esc(ac.keyRegistry)}</div>
                <div style="margin-top:4px;"><strong>Схема:</strong> ${esc(ac.corruptionSchemes)}</div>
                <div style="margin-top:4px;"><strong>Ключ за сечение:</strong> <code>${esc(ac.crossLinkKey)}</code></div>
              </div>
              <div class="inv-dossier-card">
                <h4>Налични масиви в data.egov.bg (${fmtInt(od.totalDatasets || 0)} · ${od.machineReadablePct || 0}% маш.)</h4>
                ${dsLinks}
                <div style="margin-top:6px;">
                  <strong>Портал:</strong> <a href="${esc(od.portalUrl)}" target="_blank" rel="noopener">${esc(od.portalUrl)}</a>
                  (HTTP ${od.portalProbe?.httpStatus || 0}${od.portalProbe?.hasWaf ? ' · WAF' : ''}${od.portalProbe?.hasCaptcha ? ' · CAPTCHA' : ''})
                </div>
              </div>
              <div class="inv-dossier-card">
                <h4>Незабавна мярка за отваряне на данните</h4>
                <div style="color:var(--teal);font-weight:600;">${esc(ac.action48h)}</div>
                <div class="mono" style="margin-top:8px;font-size:0.72rem;color:var(--ink-muted);">
                  Отворени данни: ${ac.openAccessScore}/100 · Свързани политици: ${fmtInt(pr.linkedOfficials)} · АДФИ/КЗК: ${fmtInt((a.judicialAndForensics?.adfiReports || 0) + (a.judicialAndForensics?.kzkCount || 0))}
                </div>
                <div style="margin-top:10px;"><button type="button" class="btn" style="padding:4px 10px;font-size:0.75rem;" data-gen-admin-zdoi="${esc(a.id)}">Генерирай ЗДОИ &amp; Одитен сигнал за ${esc(a.shortName || a.name)} &rarr;</button></div>
              </div>
            </div>
          </td>
        </tr>
      `;
      return rowHtml + detailHtml;
    }).join('');
  }

  let lastSignalText = '';
  let lastSignalFile = 'NASVETLO_SIGNAL.md';

  function getSignalTemplates() {
    const today = '2026-11-23';
    const sum50 = (admData && admData.summary) || {};
    const admins = (admData && admData.administrations) || [];
    const bbAdmins = admins.filter((a) => a.antiCorruption?.accessStatus === 'CLOSED_BLOCKED');
    const bbEur = bbAdmins.reduce((s, a) => s + Number(a.procurement?.spentEur || 0), 0);
    const inv = (invData && invData.investigations) || {};
    const mvr = inv.mvrSecurity || {};
    const me = inv.meConcessions || {};
    const dnsk = inv.dnsk || {};
    const pvu = inv.mfPvu || {};
    const bb = inv.blackBoxContracts || {};

    return {
      exec_brief: {
        title: 'Екзекутивен доклад & План за 48 часа (МС / МЕУ / МФ)',
        file: `NASVETLO_EXEC_BRIEF_48H_${today}.md`,
        text: [
          `ДО: Министерски съвет, Министерство на електронното управление (МЕУ), Министерство на финансите, Министерство на правосъдието и МИДТ`,
          `ОТ: Независима гражданска платформа NAsvetlo (https://nasvetlo.website/razsledvaniya.html)`,
          `ДАТА: ${today}`,
          `ОТНОСНО: Национален одит на прозрачността на ${sum50.totalAdministrations || 50} водещи администрации (${fmtEur(sum50.totalZopSpentEur || 23739873735)} / ${fmtInt(sum50.totalZopContracts || 28226)} договора по ЗОП) и План за незабавно отваряне в 48 часа`,
          ``,
          `1. СТРУКТУРА НА ПРОЗРАЧНОСТТА В DATA.EGOV.BG (11 843 МАСИВА / 547 ОРГАНИЗАЦИИ)`,
          `- 9 ЧЕРНИ КУТИИ (0 масива в data.egov.bg при ${fmtEur(bbEur || 6637337217)} по ЗОП): АЕЦ Козлодуй (106513772), Булгартрансгаз (175203478), ЕСО ЕАД (175201304), НКЖИ (130823243), Фонд на фондовете (203740812), Мини Марица-изток (833017552), НЕК ЕАД (000649348), ДП РВД (000697179), ДППИ (130316140).`,
          `- 6 ФАСАДНА ПРОЗРАЧНОСТ (Openwashing): АПИ (6,17 млрд. €, скрити подизпълнители на „Автомагистрали“ ЕАД и Акт 19), Топ 4 Общини (2,62 млрд. €), МП / ДП „Фонд затворно дело“ (458,56 млн. € без самостоятелен отворен масив) и др.`,
          `- 17 ГОТОВИ ЗА СВЪРЗВАНЕ (актуални CSV/JSON 2025-2026), 10 ЗАМРЪЗНАЛИ (2018-2024), 8 СВЪРЗАНИ В NASVETLO.`,
          ``,
          `2. ЧЕТИРИ МЕРКИ ЗА 48 ЧАСА БЕЗ ПРОМЯНА НА ЗАКОН`,
          `1) Задължителен структуриран CSV/JSON експорт в data.egov.bg по ЕИК на контрагентите и подизпълнителите за 9-те черни кутии + ДП ФЗД + Акт 19/Автомагистрали ЕАД в АПИ.`,
          `2) Задължително вписване на ЕИК/БУЛСТАТ на всички съдружници в ДЗЗД в ЦАИС ЕОП (затваряне на слепия петък: +1,92 млрд. € при политици и 3,64 млрд. € при кариерни концесионери).`,
          `3) Отстраняване на timeout (>120s) при ДФЗ агросубсидии за 2025 г. (f764215a-0a73-43b7-ae8a-d0acd7b0d7f4), премахване на CAPTCHA в legalacts.justice.bg и XML/JSON експорт на ИВСС.`,
          `4) Междуведомствена проверка защо при общо ${String(pvu.executionPct || 76.09).replace('.', ',')}% изпълнение на ПВУ, Цифровизацията на НАП (К10.И13 — 23,42 млн. €) и Агенция „Митници“ (К10.И12 — 17,61 млн. €) са на 0,00 €.`,
        ].join('\n'),
      },
      sig_fzd: {
        title: 'Сигнал № 1: ДП „Фонд затворно дело“ (92,4% с 1 оферта / €395M в 1 фирма)',
        file: `SIGNAL_FOND_ZATVORNO_DELO_${today}.md`,
        text: [
          `ДО: Агенция за държавна финансова инспекция (АДФИ), Комисия за защита на конкуренцията (КЗК), Министерство на правосъдието и Прокуратурата на РБ`,
          `ДАТА: ${today} · ИЗТОЧНИК: https://nasvetlo.website/razsledvaniya.html`,
          `ОТНОСНО: Сигнал за екстремна концентрация и липса на конкуренция в ДП „Фонд затворно дело“ (ЕИК 129009070)`,
          ``,
          `ФАКТИ ОТ ЦАИС ЕОП (206 907 договора) И DATA.EGOV.BG:`,
          `- Общо отчетени договори по ЗОП за ДП „Фонд затворно дело“ (ЕИК 129009070): 186 записа за 458 557 379,14 € (458,56 млн. €), при 0 самостоятелни отворени масива в data.egov.bg.`,
          `- Поръчки с 1 единствена оферта: 94 записа (50,5% от броя / 92,4% от стойността) = 423 912 184,00 €. Допълнително 34 неконкурентни процедури за 23 786 820,44 €.`,
          `- Единствен доминантен изпълнител: „ТАБАКО ТРЕЙД СЪРВИСЕС“ ЕООД (ЕИК 201261845) — 395 413 123,81 € (86,2% от целия договорен обем!) в 13 договора, всички 13 от 13 (100%) с 1 единствена оферта.`,
          ``,
          `ИСКАНЕ: Финансова инспекция по ЗДФИ/ЗОП, антитръстова проверка по ЗЗК относно ограничителните условия и пълно публикуване на договорите и подизпълнителите по ЕИК в data.egov.bg.`,
        ].join('\n'),
      },
      sig_reserve: {
        title: 'Сигнал № 2: ДА „Държавен резерв“ (95,2% с 1 оферта)',
        file: `SIGNAL_DARZHAVEN_REZERV_${today}.md`,
        text: [
          `ДО: АДФИ, КЗК, Сметна палата и Прокуратура на РБ`,
          `ДАТА: ${today} · ИЗТОЧНИК: https://nasvetlo.website/razsledvaniya.html`,
          `ОТНОСНО: Сигнал за 95,2% възлагане при 1 оферта и 84,4% неконкурентни процедури в ДА „Държавен резерв и военновременни запаси“ (ЕИК 831913661)`,
          ``,
          `ФАКТИ ОТ ЦАИС ЕОП И РЕГИСТРИТЕ ПО ЗЗНН:`,
          `- Общ договорен ресурс: 660 728 934,35 € (347 договорни записа).`,
          `- С 1 единствена оферта: 212 записа (61,1% от броя / 95,2% от стойността) = 629 138 719,33 €.`,
          `- Неконкурентни процедури: 115 броя за 557 314 444,12 € (84,4%).`,
          `- Всички Топ 5 изпълнители са със 100% дял с 1 оферта:`,
          `  1. БЕНТ ОЙЛ АД (ЕИК 200852966) — 237 458 451,54 € (40/40 с 1 оферта)`,
          `  2. ПЕТРОЛ ЕНЕРДЖИ ЕООД (ЕИК 201109588) — 175 153 340,60 € (31/31 с 1 оферта)`,
          `  3. ПЪРВИ МАЙ АД (ЕИК 118006467) — 36 658 686,85 € (5/5 с 1 оферта)`,
          `  4. Боду ЕООД (ЕИК 130068321) — 31 897 387,13 € (2/2 с 1 оферта)`,
          `  5. ИНСА ОЙЛ ЕООД (ЕИК 115624227) — 27 950 754,74 € (6/6 с 1 оферта)`,
          ``,
          `ИСКАНЕ: Проверка по ЗОП (особено прилагането на чл. 79 ЗОП и условията за складов достъп) и ценови анализ спрямо пазарните котировки.`,
        ].join('\n'),
      },
      sig_mvr: {
        title: 'Сигнал № 3: МВР ЗЧОД — Отнети лицензи в охранителни поръчки & НЕК',
        file: `SIGNAL_MVR_OHRANA_LICENZI_${today}.md`,
        text: [
          `ДО: Министъра на вътрешните работи (ГДНП — ЗЧОД), АДФИ и Прокуратурата на РБ`,
          `ДАТА: ${today} · ИЗТОЧНИК: https://nasvetlo.website/razsledvaniya.html`,
          `ОТНОСНО: Кръстосано засичане на регистъра по ЗЧОД (МВР) със ЗОП — 70 фирми без действащ лиценз (${mvr.explicitRevokedNoActiveCount || 7} изрично „Отнет“/„Отказ“), 2 преки охранителни поръчки при отнет лиценз и концентрация в НЕК ЕАД`,
          ``,
          `1. ПРЕКИ ОХРАНИТЕЛНИ ПОРЪЧКИ ПРИ СТАТУС „ОТНЕТ“ (БЕЗ АКТИВЕН ДОКУМЕНТ В МВР):`,
          `- „БАТ СЕКЮРИТИ“ ЕООД (ЕИК 130548570), лиценз № 361 (10.09.2004 г.) — статус „Отнет“: 67 490,53 € за въоръжена денонощна охрана на БНР и БНТ в Благоевград (УНП 00388-2020-0017).`,
          `- „СЕЛЕНА 52“ ЕООД (ЕИК 130997265), лиценз № 704 (14.11.2005 г.) — статус „Отнет“: 30 554,80 € за охрана на сградите и паркинга на Министерството на туризма (УНП 05024-2020-0006).`,
          ``,
          `2. КОНЦЕНТРАЦИЯ ЗА ЧАСТНА ОХРАНА В НЕК ЕАД (ЕИК 000649348 — ЧЕРНА КУТИЯ С 0 МАСИВА):`,
          `- Три частни охранителни фирми заемат 57,92 млн. € (19,9% от ЗОП разходите на НЕК): МУЛТИФОРС А.С. ЕООД (831637711 — 27,79 млн. €, 2/2 с 1 оферта), СИКЮРИТИ ГЛОБЪЛ ЕООД (825266290 — 15,38 млн. €) и ГРУП-7 ЕООД (831661979 — 14,76 млн. €, 2/3 с 1 оферта).`,
          ``,
          `ИСКАНЕ: Проверка за наличие на валидни лицензи към датите на възлагане и изпълнение по чл. 41/45 ЗЧОД, контрол върху БНР/БНТ и МТ и финансов одит на охранителните договори на НЕК ЕАД.`,
        ].join('\n'),
      },
      sig_dnsk: {
        title: 'Сигнал № 4: ДНСК — 92 надзорни фирми с изтекъл срок & 5 177 висящи събаряния',
        file: `SIGNAL_DNSK_NADZOR_I_NEZAKONNI_${today}.md`,
        text: [
          `ДО: Началника на ДНСК, Министъра на регионалното развитие и благоустройството и АДФИ`,
          `ДАТА: ${today} · ИЗТОЧНИК: https://nasvetlo.website/razsledvaniya.html`,
          `ОТНОСНО: ${dnsk.expiredConsultantsInZop || 92} консултантски фирми по чл. 166 ЗУТ в ЗОП с изтекъл срок в масива на ДНСК и ${dnsk.illegalInProcedure || 5177} неизпълнени заповеди за премахване (от общо ${dnsk.illegalOrdersTotal || 6250})`,
          ``,
          `ФАКТИ:`,
          `- От 265 консултанти по чл. 166 ЗУТ, печелещи по ЗОП (242,56 млн. €), 92 дружества (34,7%) фигурират с изтекъл срок на удостоверението в отворения регистър на ДНСК — вкл. „ЕВРОСТРОЙ РН“ ЕООД (ЕИК 114674768 — 14,12 млн. €, 37 договора, изтекло 22.05.2024 г.), „ЕН АР КОНСУЛТ“ ЕООД (126720807 — 3,07 млн. €, 62 договора), „РИСК ИНЖЕНЕРИНГ“ АД (040463255 — 2,45 млн. €, 09.05.2022 г.), „СЖС БЪЛГАРИЯ“ ЕООД (000653802 — 2,35 млн. €, 06.04.2022 г.).`,
          `- 5 177 от 6 250 влезли в сила заповеди за премахване на незаконни строежи (82,8%) остават неизпълнени, включително от 1998–2002 г. (напр. Заповед № 233/28.05.1998 г. за „Снек-бар Корсар“ в Морската градина – гр. Варна).`,
          ``,
          `ИСКАНЕ: Насрещна проверка по ЗУТ и ЗОП и незабавна актуализация/публикуване на графиците за принудително премахване и актуалната правоспособност по ЕИК в data.egov.bg.`,
        ].join('\n'),
      },
      sig_concessions: {
        title: 'Сигнал № 5: МЕ Кариери × Строителни ДЗЗД (€4,84 млрд.)',
        file: `SIGNAL_KZK_KARIERI_DZZD_${today}.md`,
        text: [
          `ДО: Комисия за защита на конкуренцията (КЗК), Министерство на енергетиката и Европейска прокуратура (EPPO)`,
          `ДАТА: ${today} · ИЗТОЧНИК: https://nasvetlo.website/razsledvaniya.html`,
          `ОТНОСНО: Искане за секторен анализ по ЗЗК на вертикалната концентрация между ${me.zopMatchedCompanies || 54} концесионери на подземни богатства и строителни мега-поръчки (${fmtEur(me.zopMatchedDirectEur || 1201427449)} директно + ${fmtEur(me.zopMatchedConsortiumEur || 3638988766)} ДЗЗД)`,
          ``,
          `ВОДЕЩИ ПРИМЕРИ ПРИ КРЪСТОСВАНЕТО НА МЕ И ЦАИС ЕОП:`,
          `1. ГЛАВБОЛГАРСТРОЙ АД (ЕИК 831652485, кариера „Бов“, Своге) — 22,15 млн. € директно + 742,03 млн. € през ДЗЗД.`,
          `2. ЕВРОПЕЙСКИ ПЪТИЩА АД (ЕИК 115004094, кариера „Белащица - юг“) — 221,91 млн. € директно + 509,78 млн. € през ДЗЗД.`,
          `3. ПЪТИНЖЕНЕРИНГСТРОЙ-Т ЕАД (ЕИК 835009611, кариера „Боаза“) — 153,35 млн. € директно + 552,49 млн. € през ДЗЗД.`,
          `4. Грома Холд ЕООД (ЕИК 101611650, кариера „Лучище“) — 43,08 млн. € директно + 632,30 млн. € през ДЗЗД.`,
          `5. АВТОМАГИСТРАЛИ - ЧЕРНО МОРЕ АД (ЕИК 127001597, кариера „Кралево-2“, 31.07.2025 г.) — 134,36 млн. € директно + 494,06 млн. € през ДЗЗД.`,
          ``,
          `ИСКАНЕ: Секторен анализ по ЗЗК за вертикален достъп до суровини и картелна ротация в ДЗЗД консорциуми, както и задължително разкриване на ЕИК на всички участници в ДЗЗД.`,
        ].join('\n'),
      },
      sig_aec: {
        title: 'Сигнал № 6: „АЕЦ Козлодуй“ ЕАД & ЕСО ЕАД (Черни кутии)',
        file: `SIGNAL_AEC_ESO_BLACKBOX_${today}.md`,
        text: [
          `ДО: АДФИ, КЗК, МЕУ и БЕХ ЕАД`,
          `ДАТА: ${today} · ИЗТОЧНИК: https://nasvetlo.website/razsledvaniya.html`,
          `ОТНОСНО: Липса на отворени данни (0 масива в data.egov.bg), ${fmtEur(bb.totalSingleOfferEur)} с 1 оферта при затворените възложители и неконкурентни договори в „АЕЦ Козлодуй“ ЕАД и ЕСО ЕАД`,
          ``,
          `ФАКТИ:`,
          `- „АЕЦ Козлодуй“ ЕАД (ЕИК 106513772, 0 масива в data.egov.bg): 1,37 млрд. € (2 154 записа), от които 722 неконкурентни процедури за 1 083 898 017,48 € (79,3%!) и 962 записа с 1 оферта за 843,16 млн. €. Водещ изпълнител: „АТОМЕНЕРГОРЕМОНТ“ АД (106530686 — 228,93 млн. €, 29/41 с 1 оферта).`,
          `- ЕСО ЕАД (ЕИК 175201304, 0 масива в data.egov.bg): 880,36 млн. € (1 382 записа), 490 с 1 оферта (35,5%); дъщерното „ЕСО ИНЖЕНЕРИНГ“ ЕООД (206401308) има 207 договора за 63,48 млн. €, от които 205/207 (99,0%) са с 1 единствена оферта.`,
          `- „Булгартрансгаз“ ЕАД (ЕИК 175203478, 0 масива): 46,0% от записите са с 1 оферта (210,47 млн. €), а Топ 5 мега-договорите за 623,20 млн. € са сключени с ДЗЗД консорциуми без ЕИК.`,
          ``,
          `ИСКАНЕ: Проверка на основанията за неконкурентни процедури и публикуване на структуриран CSV/JSON регистър на несекретните договори и ВЕИ опашката в data.egov.bg.`,
        ].join('\n'),
      },
      sig_babh_dfz: {
        title: 'Сигнал & ЗДОИ: ДФЗ Протокол № 263 (€3,62M) × БАБХ / ИДДД Логистик / АДФИ',
        file: `SIGNAL_DFZ_BABH_SJP_P263_${today}.md`,
        text: [
          `ДО: АДФИ, Върховна прокуратура, Европейска прокуратура (EPPO), КЗК и Държавен фонд „Земеделие“ / МЗХ`,
          `ДАТА: ${today} · ИЗТОЧНИК: https://nasvetlo.website/razsledvaniya.html`,
          `ОТНОСНО: Сигнал и ЗДОИ по Договори №№ 45–48/24.04.2024 г. на БАБХ с „ИДДД Логистик“ ЕООД (ЕИК 203540174 — 24 544 551,42 €), Доклад на АДФИ ДИД1-СФ-24-[8] (чл. 19 ЗДФИ -> Прокуратура) и Решение по т. 7 от Протокол № 263/19.11.2026 г. на УС на ДФЗ (3 617 753 €)`,
          ``,
          `УСТАНОВЕНИ ОФИЦИАЛНИ ФАКТИ:`,
          `1. ЦАИС ЕОП (БАБХ, ЕИК 176040023): Всички 8 договора за обезвреждане на умрели животни и СЖП (общо 24 544 551,42 € / ~48 млн. лв.) са сключени с 1 изпълнител — „ИДДД Логистик“ ЕООД (ЕИК 203540174, бивша „Син кръст 2016“ ООД), вкл. УНП 02378-2024-0001 (4 лота × 5 752 033,66 € от 24.04.2024 г. = 23 008 134,64 €, отбелязани с европейско съфинансиране).`,
          `2. ТРРЮЛНЦ: В актуалното състояние на „ИДДД Логистик“ ЕООД полето за собственост/представителство е „Заличено обстоятелство“ (управител: Светозар Савов Светозаров).`,
          `3. АДФИ (Доклад ДИД1-СФ-24-[8]/16.06.2026 г., закл. 13.07.2026 г., по заповед ФК-10-363/17.03.2026 г. и писмо № 04-19-163 на МФ): Изпратен на Прокуратурата на РБ на основание чл. 19 от ЗДФИ с единствен обхват договори №№ 45, 46, 47 и 48 от 24.04.2024 г. с „ИДДД Логистик“ ЕООД; целият текст е зачерен.`,
          `4. УС на ДФЗ: На 20.04.2026 г. (Протокол № 255, т. 24) траншът от 2 344 349 € за периода 01.12.2025–31.01.2026 г. НЕ СЕ ПРИЕМА. На 19.11.2026 г. (Протокол № 263, т. 7) за разширения минал период 01.12.2025–31.03.2026 г. се утвърждават 3 617 753 € по § 43-00 (схема в натура по Регламент (ЕС) 2022/2472).`,
          ``,
          `ИСКАНИЯ:`,
          `- От ДФЗ/МЗХ по ЗДОИ: Точен поименен списък по ЕИК на контрагентите по чл. 275 ЗВД, на които БАБХ ще преведе средствата от 3 617 753 € по Протокол № 263, и основанията на протокол № 255 за първоначалния отказ.`,
          `- От Прокуратурата и EPPO: Информация по чл. 19 ЗДФИ за хода на преписката/ДП по ДИД1-СФ-24-[8] и проверка на европейското съфинансиране по УНП 02378-2024-0001.`,
        ].join('\n'),
      },
      zdoi_pvu_dfz: {
        title: 'Заявление по ЗДОИ: ПВУ 0 € (НАП/Митници) & ДФЗ 2025 CSV',
        file: `ZDOI_PVU_NA_NULA_I_DFZ_2025_${today}.md`,
        text: [
          `ДО: Министъра на финансите, Изпълнителния директор на ДФЗ, Изпълнителния директор на НАП и Директора на Агенция „Митници“`,
          `ОТ: [Име / Организация] · [Контакт / Профил в ССЕВ]`,
          `ДАТА: ${today}`,
          ``,
          `ЗАЯВЛЕНИЕ ЗА ДОСТЪП ДО ОБЩЕСТВЕНА ИНФОРМАЦИЯ`,
          `на основание чл. 24 и чл. 15б–15г от ЗДОИ и Директива (ЕС) 2019/1024`,
          ``,
          `1. По отношение на Плана за възстановяване и устойчивост (отчет на МФ към 30.09.2026 г.):`,
          `   При общо 76,09% финансово изпълнение (4,97 млрд. € платени от 6,53 млрд. € бюджет), два ключови проекта за дигитализация на приходния и митническия контрол са с 0,00 € изплатени суми:`,
          `   - К10.И13 „Цифровизация на Националната агенция за приходите“ (бюджет 23 419 805 € — платено 0,00 €)`,
          `   - К10.И12 „Цифровизация на Агенция „Митници““ (бюджет 17 605 266 € — платено 0,00 €)`,
          `   Моля да предоставите справка за причините за 0% плащане, проведените/прекратените обществени поръчки по двата проекта и актуалния график до крайния срок на ПВУ.`,
          ``,
          `2. По отношение на Държавен фонд „Земеделие“ (ЕИК 121100421):`,
          `   Масивът „Данни за изплатени субсидии за финансова 2025 година“ в data.egov.bg (f764215a-0a73-43b7-ae8a-d0acd7b0d7f4 / ресурс 2b533076-23ae-4a6e-9864-87277d3b45b9) прекъсва със сървърен timeout (>120s) при стандартно изтегляне на CSV файла.`,
          `   Моля, на основание чл. 15г ЗДОИ, да осигурите статичен компресиран CSV/JSON експорт (или месечни/областни партиди) с пълния списък на бенефициентите за 2025 г. и прилежащия им ЕИК.`,
          ``,
          `С уважение,`,
          `[Име и подпис]`,
        ].join('\n'),
      },
    };
  }

  function buildAdminZdoiSignal(a) {
    const today = '2026-11-23';
    const allEiks = [a.eik, ...(Array.isArray(a.extraEiks) ? a.extraEiks : [])].filter(Boolean);
    const od = a.openData || {};
    const ac = a.antiCorruption || {};
    const pr = a.procurement || {};
    const jf = a.judicialAndForensics || {};
    return {
      title: `ЗДОИ & Одит: ${a.shortName || a.name}`,
      file: `ZDOI_SIGNAL_${String(a.id || a.eik).toUpperCase()}_${today}.md`,
      text: [
        `ДО: Ръководството на ${a.name} (${allEiks.length > 1 ? 'Обединени ЕИК: ' + allEiks.join(', ') : 'ЕИК ' + a.eik})`,
        `КОПИЕ: Министерство на електронното управление (МЕУ), АДФИ, КЗК`,
        `ДАТА: ${today} · ИЗТОЧНИК: NAsvetlo Индекс на прозрачност (https://nasvetlo.website/razsledvaniya.html)`,
        ``,
        `ЗАЯВЛЕНИЕ ПО ЗДОИ (чл. 24, чл. 15б–15г ЗДОИ) И СИГНАЛ ЗА ПУБЛИКУВАНЕ НА ОТВОРЕНИ ДАННИ`,
        ``,
        `1. УСТАНОВЕН ПРОФИЛ НА ИНСТИТУЦИЯТА:`,
        `- Ресор: ${a.cluster}`,
        `- Проверен ресурс по ЗОП: ${fmtEur(pr.spentEur)} в ${fmtInt(pr.contracts)} договора`,
        `- Статус в data.egov.bg: ${ac.statusLabel || ac.accessStatus} (${fmtInt(od.totalDatasets || 0)} масива · последно обновление: ${od.latestUpdate || 'без данни'})`,
        `- Оценка на отворения достъп: ${ac.openAccessScore}/100 · Корупционна експозиция: ${ac.corruptionExposureScore}/100`,
        `- АДФИ / КЗК / Анекси: ${jf.adfiReports || 0} доклада АДФИ (${jf.adfiArt17 || 0} по чл. 17(7)), ${jf.kzkCount || 0} КЗК акта, ${jf.annexCount || 0} анекса (+${fmtEur(jf.annexEur || 0)})`,
        `- Портал: ${od.portalUrl} (HTTP ${od.portalProbe?.httpStatus || 0}${od.portalProbe?.hasWaf ? ', WAF' : ''}${od.portalProbe?.hasCaptcha ? ', CAPTCHA' : ''})`,
        ``,
        `2. КОНСТАТИРАНА БАРИЕРА И РИСКОВИ СХЕМИ:`,
        `- Ключов регистър: ${ac.keyRegistry}`,
        `- Доказуема схема: ${ac.corruptionSchemes}`,
        `- Липсващ отворен слой: ${ac.knownBarrier}`,
        `- Ключ за автоматично сечение: ${ac.crossLinkKey}`,
        ``,
        `3. ИСКАНЕ ЗА НЕЗАБАВНО ДЕЙСТВИЕ В 48 ЧАСА (МАШИННОЧЕТИМ CSV/JSON В DATA.EGOV.BG):`,
        `${ac.action48h}`,
        ``,
        `С уважение,`,
        `[Име / Гражданска организация] · [ССЕВ / Електронен адрес]`,
      ].join('\n'),
    };
  }

  function openInvSignalModal(docKey = 'exec_brief', adminId = null) {
    const bd = document.getElementById('invSignalModalBackdrop');
    const titleEl = document.getElementById('invSignalModalTitle');
    const textEl = document.getElementById('invSignalModalText');
    if (!bd || !titleEl || !textEl) return;

    let payload = null;
    if (adminId && admData) {
      const a = (admData.administrations || []).find((x) => String(x.id) === String(adminId));
      if (a) payload = buildAdminZdoiSignal(a);
    }
    if (!payload) {
      const tpls = getSignalTemplates();
      payload = tpls[docKey] || tpls.exec_brief;
    }

    lastSignalText = payload.text;
    lastSignalFile = payload.file;
    titleEl.textContent = payload.title;
    textEl.textContent = payload.text;

    document.querySelectorAll('#invSignalTabs [data-signal-doc]').forEach((b) => {
      b.classList.toggle('active', !adminId && b.dataset.signalDoc === docKey);
    });

    bd.classList.add('open');
    bd.setAttribute('aria-hidden', 'false');
  }

  function bindSignalModalEvents() {
    const closeModal = () => document.getElementById('invSignalModalBackdrop')?.classList.remove('open');
    document.getElementById('invSignalCloseBtn')?.addEventListener('click', closeModal);
    document.getElementById('invSignalModalBackdrop')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'invSignalModalBackdrop') closeModal();
    });
    document.getElementById('invSignalCopyBtn')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(lastSignalText).then(() => {
        const b = document.getElementById('invSignalCopyBtn');
        if (b) {
          b.textContent = 'Копирано!';
          setTimeout(() => { b.textContent = 'Копирай'; }, 1500);
        }
      });
    });
    document.getElementById('invSignalDownloadBtn')?.addEventListener('click', () => {
      const blob = new Blob([lastSignalText], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = lastSignalFile;
      a.click();
    });
    document.getElementById('invSignalPrintBtn')?.addEventListener('click', () => window.print());
    document.addEventListener('click', (e) => {
      const sigBtn = e.target.closest('[data-signal-doc]');
      if (sigBtn) {
        openInvSignalModal(sigBtn.dataset.signalDoc, null);
        return;
      }
      const admBtn = e.target.closest('[data-gen-admin-zdoi]');
      if (admBtn) {
        openInvSignalModal('exec_brief', admBtn.dataset.genAdminZdoi);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });
  }

  async function init() {
    try {
      const savedTheme = (() => { try { return localStorage.getItem('sigma3_theme'); } catch { return null; } })();
      if (savedTheme === 'dark' || savedTheme === 'light') applyTheme(savedTheme);

      const themeBtn = document.getElementById('themeToggleBtn');
      if (themeBtn) {
        themeBtn.addEventListener('click', () => {
          const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
          applyTheme(cur === 'dark' ? 'light' : 'dark');
        });
      }

      initVisitCounter();
      bindSignalModalEvents();

      const [invRes, admRes] = await Promise.all([
        fetch('data/nasvetlo_investigations.json'),
        fetch('data/nasvetlo_50_admins.json'),
      ]);
      invData = await invRes.json();
      admData = await admRes.json();

      document.getElementById('invTabBar')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-inv-tab]');
        if (!btn) return;
        activeInvTab = btn.dataset.invTab;
        document.querySelectorAll('#invTabBar [data-inv-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        renderCrossTab();
      });

      document.getElementById('audit50StatusBar')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-status-filter]');
        if (!btn) return;
        statusFilter = btn.dataset.statusFilter;
        document.querySelectorAll('#audit50StatusBar [data-status-filter]').forEach((b) => b.classList.toggle('active', b === btn));
        renderAudit50();
      });

      document.getElementById('audit50Search')?.addEventListener('input', (e) => {
        searchFilter = String(e.target.value || '').trim().toLowerCase();
        renderAudit50();
      });

      document.getElementById('audit50Cluster')?.addEventListener('change', (e) => {
        clusterFilter = e.target.value || 'ALL';
        renderAudit50();
      });

      document.getElementById('audit50Sort')?.addEventListener('change', (e) => {
        sortMode = e.target.value || 'priority';
        renderAudit50();
      });

      document.getElementById('audit50Tbody')?.addEventListener('click', (e) => {
        const tr = e.target.closest('.inv-admin-row');
        if (!tr) return;
        const id = tr.dataset.adminId;
        expandedAdminId = expandedAdminId === id ? null : id;
        renderAudit50();
      });

      document.querySelectorAll('[data-jump-tab]').forEach((card) => {
        card.addEventListener('click', () => {
          const tab = card.getAttribute('data-jump-tab');
          const btn = document.querySelector(`#invTabBar [data-inv-tab="${tab}"]`);
          if (btn) btn.click();
          document.getElementById('invCrossSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });

      document.querySelectorAll('[data-jump-status]').forEach((card) => {
        card.addEventListener('click', () => {
          const st = card.getAttribute('data-jump-status');
          const btn = document.querySelector(`#audit50StatusBar [data-status-filter="${st}"]`);
          if (btn) btn.click();
          document.getElementById('invAudit50Section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });
    } catch (err) {
      // Static SSG content stays intact even if dynamic fetch fails
      console.error('NAsvetlo hydration error:', err);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
