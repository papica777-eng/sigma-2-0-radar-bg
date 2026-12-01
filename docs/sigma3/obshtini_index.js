/* NAsvetlo — 265 Municipalities Interactive Hub & Vector Map ("Касичката на Моята Община") */
(function () {
  'use strict';

  var DATA_URL = 'data/nasvetlo_obshtini_index.json';
  var MAP_URL = 'data/bg_municipalities_265_map.json?v=20261201a';
  var SVG_NS = 'http://www.w3.org/2000/svg';

  // Major regional centers shown at full-country zoom
  var NATIONAL_LABELS = {
    'sofiya-stolichna': 'София',
    'plovdiv': 'Пловдив',
    'varna': 'Варна',
    'burgas': 'Бургас',
    'ruse': 'Русе',
    'stara-zagora': 'Ст. Загора',
    'pleven': 'Плевен',
    'blagoevgrad': 'Благоевград',
    'veliko-tarnovo': 'В. Търново',
    'vidin': 'Видин',
    'vratsa': 'Враца',
    'dobrich': 'Добрич',
    'kardzhali': 'Кърджали',
    'smolyan': 'Смолян',
    'sliven': 'Сливен',
    'haskovo': 'Хасково',
    'shumen': 'Шумен',
    'montana': 'Монтана',
    'yambol': 'Ямбол',
    'silistra': 'Силистра',
  };

  var state = {
    rows: [],
    bySlug: Object.create(null),
    mode: 'all', // 'all' | 'adfi' | 'single50' | 'big50m'
    region: 'all',
    sortBy: 'spend', // 'spend' | 'singlePct' | 'risk' | 'name'
    query: '',
    limit: 60,
    // Map state
    mapData: null,
    mapMetric: 'risk', // 'risk' | 'singlePct' | 'spend' | 'adfi'
    selectedSlug: '',
    svgEl: null,
    pathBySlug: Object.create(null),
    oblastPathByName: Object.create(null),
    labelsLayer: null,
    vb: { x: 0, y: 0, w: 1000, h: 640 },
    targetVb: { x: 0, y: 0, w: 1000, h: 640 },
    animRaf: 0,
    baseW: 1000,
    baseH: 640,
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shortMuniName(name) {
    return String(name || '')
      .replace(/^Столична община$/i, 'Столична')
      .replace(/^Община\s+град\s+/i, '')
      .replace(/^Община\s+/i, '');
  }

  function fmtEur(v) {
    var n = Number(v || 0);
    if (n >= 1e9) return (n / 1e9).toFixed(2).replace('.', ',') + ' млрд. €';
    if (n >= 1e6) return (n / 1e6).toFixed(2).replace('.', ',') + ' млн. €';
    return Math.round(n).toLocaleString('bg-BG') + ' €';
  }

  function riskBadge(score) {
    var n = Number(score || 0);
    var cls = n >= 65 ? 'is-crit' : n >= 45 ? 'is-high' : n >= 25 ? 'is-med' : 'is-low';
    return '<span class="obs-risk-pill ' + cls + '">' + n + '/100</span>';
  }

  // ---------------------------------------------------------------------------
  // Choropleth Color Scales & Legends
  // ---------------------------------------------------------------------------
  function getFillColor(m, metric) {
    if (!m) return '#cbd5e1';
    if (metric === 'singlePct') {
      var sp = Number(m.singleOfferValuePct || 0);
      if (sp >= 55) return '#991b1b';
      if (sp >= 45) return '#dc2626';
      if (sp >= 35) return '#ea580c';
      if (sp >= 22) return '#f59e0b';
      return '#10b981';
    }
    if (metric === 'spend') {
      var eur = Number(m.spentEur || 0);
      if (eur >= 100e6) return '#1e3a8a';
      if (eur >= 50e6) return '#1d4ed8';
      if (eur >= 25e6) return '#3b82f6';
      if (eur >= 10e6) return '#60a5fa';
      return '#bfdbfe';
    }
    if (metric === 'adfi') {
      var cnt = Number(m.adfiProsecutorCount || 0);
      if (cnt >= 4) return '#7f1d1d';
      if (cnt >= 2) return '#b91c1c';
      if (cnt >= 1) return '#ef4444';
      return '#cbd5e1';
    }
    // Default: municipalRiskScore (0..100)
    var r = Number(m.municipalRiskScore || 0);
    if (r >= 65) return '#b91c1c';
    if (r >= 50) return '#ea580c';
    if (r >= 38) return '#f59e0b';
    if (r >= 26) return '#84cc16';
    return '#10b981';
  }

  function renderLegend() {
    var leg = document.getElementById('obsMapLegend');
    if (!leg) return;
    var items = [];
    var title = '';
    if (state.mapMetric === 'singlePct') {
      title = 'Дял с 1 оферта:';
      items = [
        ['#10b981', '< 22%'],
        ['#f59e0b', '22–34%'],
        ['#ea580c', '35–44%'],
        ['#dc2626', '45–54%'],
        ['#991b1b', '≥ 55%'],
      ];
    } else if (state.mapMetric === 'spend') {
      title = 'ЗОП бюджет:';
      items = [
        ['#bfdbfe', '< €10 млн.'],
        ['#60a5fa', '€10–25 млн.'],
        ['#3b82f6', '€25–50 млн.'],
        ['#1d4ed8', '€50–100 млн.'],
        ['#1e3a8a', '≥ €100 млн.'],
      ];
    } else if (state.mapMetric === 'adfi') {
      title = 'Доклади АДФИ → Прокуратура:';
      items = [
        ['#cbd5e1', '0 доклада'],
        ['#ef4444', '1 доклад'],
        ['#b91c1c', '2–3 доклада'],
        ['#7f1d1d', '≥ 4 доклада'],
      ];
    } else {
      title = 'Индекс на риск:';
      items = [
        ['#10b981', 'Нисък (< 26)'],
        ['#84cc16', 'Умерен (26–37)'],
        ['#f59e0b', 'Среден (38–49)'],
        ['#ea580c', 'Висок (50–64)'],
        ['#b91c1c', 'Критичен (≥ 65)'],
      ];
    }
    leg.innerHTML =
      '<span class="obs-leg-title">' + esc(title) + '</span>' +
      items.map(function (it) {
        return '<span class="obs-leg-item"><span class="obs-leg-swatch" style="background:' + it[0] + ';"></span>' + esc(it[1]) + '</span>';
      }).join('');
  }

  // ---------------------------------------------------------------------------
  // Table Filtering & Rendering
  // ---------------------------------------------------------------------------
  function getFiltered() {
    var q = state.query.trim().toLowerCase();
    var out = state.rows.filter(function (r) {
      if (state.mode === 'adfi' && !(r.adfiProsecutorCount > 0)) return false;
      if (state.mode === 'single50' && !(r.singleOfferValuePct >= 50)) return false;
      if (state.mode === 'big50m' && !(r.spentEur >= 50e6)) return false;
      if (state.region !== 'all' && r.region !== state.region) return false;
      if (q) {
        var hay = (
          (r.name || '') + ' ' +
          (r.region || '') + ' ' +
          (r.eik || '') + ' ' +
          (r.topContractor || '')
        ).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    out.sort(function (a, b) {
      if (state.sortBy === 'singlePct') return (b.singleOfferValuePct || 0) - (a.singleOfferValuePct || 0);
      if (state.sortBy === 'risk') return (b.municipalRiskScore || 0) - (a.municipalRiskScore || 0);
      if (state.sortBy === 'name') return String(a.name || '').localeCompare(String(b.name || ''), 'bg');
      return (b.spentEur || 0) - (a.spentEur || 0);
    });
    return out;
  }

  function renderTable() {
    var tbody = document.getElementById('obsTableBody');
    var countEl = document.getElementById('obsVisibleCount');
    var moreBtn = document.getElementById('obsLoadMoreBtn');
    if (!tbody) return;

    var rows = getFiltered();
    var slice = rows.slice(0, state.limit);

    if (countEl) {
      countEl.textContent = 'Показани ' + slice.length + ' от ' + rows.length + ' общини';
    }
    if (moreBtn) {
      moreBtn.hidden = rows.length <= state.limit;
    }

    if (!slice.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--ink-muted);">Няма съвпадащи общини за избрания филтър.</td></tr>';
      return;
    }

    tbody.innerHTML = slice.map(function (r) {
      var href = 'obshtina/' + encodeURIComponent(r.slug) + '.html';
      var adfiTag = r.adfiProsecutorCount > 0
        ? ' <span class="adfi-badge is-pros" title="Има доклад на АДФИ към Прокуратурата">АДФИ ×' + r.adfiProsecutorCount + '</span>'
        : '';
      var singleStyle = r.singleOfferValuePct >= 45 ? 'color:#b91c1c;font-weight:700;' : 'font-weight:600;';
      return (
        '<tr class="' + (r.adfiProsecutorCount > 0 ? 'is-prosecutor-row' : '') + '">' +
          '<td class="mono">#' + r.rankBySpend + '</td>' +
          '<td>' +
            '<a href="' + href + '" style="font-weight:700;color:var(--ink);text-decoration:none;">' + esc(r.name) + '</a>' + adfiTag +
            '<div class="mono" style="font-size:0.73rem;color:var(--ink-muted);">обл. ' + esc(r.region) + ' · ЕИК ' + esc(r.eik) + '</div>' +
          '</td>' +
          '<td class="mono"><strong>' + fmtEur(r.spentEur) + '</strong><div style="font-size:0.72rem;color:var(--ink-muted);">' + Number(r.contracts || 0).toLocaleString('bg-BG') + ' дог.</div></td>' +
          '<td class="mono"><span style="' + singleStyle + '">' + r.singleOfferValuePct + '%</span><div style="font-size:0.72rem;color:var(--ink-muted);">' + fmtEur(r.singleOfferEur) + '</div></td>' +
          '<td style="font-size:0.79rem;">' + esc(r.topContractor || '—') + '<div class="mono" style="font-size:0.72rem;color:var(--ink-muted);">Топ 3 дял: ' + r.top3SharePct + '%</div></td>' +
          '<td>' + riskBadge(r.municipalRiskScore) + '</td>' +
          '<td><a class="adfi-mini-btn is-primary" href="' + href + '">Отвори досие →</a></td>' +
        '</tr>'
      );
    }).join('');
  }

  // ---------------------------------------------------------------------------
  // Interactive SVG Map Engine (265 Municipalities + 28 Oblasts)
  // ---------------------------------------------------------------------------
  function clampViewBox(vb) {
    var minW = 130;
    var w = Math.max(minW, Math.min(state.baseW, vb.w));
    var h = w * (state.baseH / state.baseW);
    var x = Math.max(0, Math.min(state.baseW - w, vb.x));
    var y = Math.max(0, Math.min(state.baseH - h, vb.y));
    return { x: x, y: y, w: w, h: h };
  }

  function applyViewBox(vb) {
    state.vb = clampViewBox(vb);
    if (!state.svgEl) return;
    state.svgEl.setAttribute(
      'viewBox',
      state.vb.x.toFixed(1) + ' ' + state.vb.y.toFixed(1) + ' ' + state.vb.w.toFixed(1) + ' ' + state.vb.h.toFixed(1)
    );
    var zoom = state.baseW / state.vb.w;
    state.svgEl.classList.toggle('is-zoomed', zoom > 1.05);
    updateMapLabels(zoom);
  }

  function animateToViewBox(target) {
    state.targetVb = clampViewBox(target);
    if (state.animRaf) cancelAnimationFrame(state.animRaf);
    var startVb = { x: state.vb.x, y: state.vb.y, w: state.vb.w, h: state.vb.h };
    var t0 = performance.now();
    var dur = 280;

    function step(now) {
      var p = Math.min(1, (now - t0) / dur);
      var ease = 1 - Math.pow(1 - p, 3);
      applyViewBox({
        x: startVb.x + (state.targetVb.x - startVb.x) * ease,
        y: startVb.y + (state.targetVb.y - startVb.y) * ease,
        w: startVb.w + (state.targetVb.w - startVb.w) * ease,
        h: startVb.h + (state.targetVb.h - startVb.h) * ease,
      });
      if (p < 1) {
        state.animRaf = requestAnimationFrame(step);
      } else {
        state.animRaf = 0;
      }
    }
    state.animRaf = requestAnimationFrame(step);
  }

  function zoomByFactor(factor) {
    var cx = state.vb.x + state.vb.w * 0.5;
    var cy = state.vb.y + state.vb.h * 0.5;
    var nw = state.vb.w * factor;
    var nh = nw * (state.baseH / state.baseW);
    animateToViewBox({ x: cx - nw * 0.5, y: cy - nh * 0.5, w: nw, h: nh });
  }

  function zoomToRegion(regionName) {
    if (!state.mapData) return;
    var badge = document.getElementById('obsMapScopeBadge');
    if (!regionName || regionName === 'all') {
      if (badge) badge.textContent = 'Цяла България · 265 общини';
      animateToViewBox({ x: 0, y: 0, w: state.baseW, h: state.baseH });
      return;
    }
    var ob = (state.mapData.oblasts || []).find(function (o) { return o.name === regionName; });
    if (!ob || !ob.b) return;
    var bx = ob.b[0], by = ob.b[1], bw = ob.b[2], bh = ob.b[3];
    var padX = Math.max(24, bw * 0.22);
    var padY = Math.max(20, bh * 0.22);
    var targetW = bw + padX * 2;
    var targetH = bh + padY * 2;
    var aspect = state.baseW / state.baseH;
    if (targetW / targetH < aspect) {
      targetW = targetH * aspect;
    } else {
      targetH = targetW / aspect;
    }
    var cx = bx + bw * 0.5;
    var cy = by + bh * 0.5;
    var regCount = state.rows.filter(function (r) { return r.region === regionName; }).length;
    if (badge) badge.textContent = 'обл. ' + regionName + ' · ' + regCount + ' общини';
    animateToViewBox({ x: cx - targetW * 0.5, y: cy - targetH * 0.5, w: targetW, h: targetH });
  }

  function updateMapLabels(zoom) {
    if (!state.labelsLayer || !state.mapData) return;
    var munis = state.mapData.municipalities || [];
    var showLocal = zoom >= 1.85 || state.region !== 'all';
    var fontSize = Math.max(3.6, Math.min(11.5, 10.5 / Math.pow(zoom, 0.82)));
    var strokeW = Math.max(0.9, fontSize * 0.28);
    var vb = state.vb;
    var frag = document.createDocumentFragment();

    for (var i = 0; i < munis.length; i++) {
      var gm = munis[i];
      var isSelected = gm.slug === state.selectedSlug;
      var label = null;
      if (showLocal) {
        if (state.region !== 'all' && gm.r !== state.region && !isSelected) continue;
        if (gm.cx < vb.x - 10 || gm.cx > vb.x + vb.w + 10 || gm.cy < vb.y - 10 || gm.cy > vb.y + vb.h + 10) continue;
        var row = state.bySlug[gm.slug];
        label = row ? shortMuniName(row.name) : gm.slug;
      } else {
        if (NATIONAL_LABELS[gm.slug]) {
          label = NATIONAL_LABELS[gm.slug];
        } else if (isSelected) {
          var sRow = state.bySlug[gm.slug];
          label = sRow ? shortMuniName(sRow.name) : gm.slug;
        }
      }
      if (!label) continue;

      var txt = document.createElementNS(SVG_NS, 'text');
      txt.setAttribute('x', gm.cx);
      txt.setAttribute('y', gm.cy);
      txt.setAttribute('class', 'obs-map-label');
      txt.setAttribute('font-size', (isSelected ? fontSize * 1.15 : fontSize).toFixed(1));
      txt.setAttribute('style', 'stroke-width:' + strokeW.toFixed(1) + 'px;');
      txt.textContent = label;
      frag.appendChild(txt);
    }

    state.labelsLayer.innerHTML = '';
    state.labelsLayer.appendChild(frag);
  }

  function updateMapStyles() {
    if (!state.mapData || !state.svgEl) return;
    var filtered = getFiltered();
    var filteredSet = Object.create(null);
    for (var i = 0; i < filtered.length; i++) {
      filteredSet[filtered[i].slug] = true;
    }
    var hasActiveFilter = (
      state.mode !== 'all' ||
      state.region !== 'all' ||
      state.query.trim().length > 0
    );
    var isSearch = state.query.trim().length > 0;

    var munis = state.mapData.municipalities || [];
    for (var j = 0; j < munis.length; j++) {
      var slug = munis[j].slug;
      var el = state.pathBySlug[slug];
      if (!el) continue;
      var meta = state.bySlug[slug];
      el.setAttribute('fill', getFillColor(meta, state.mapMetric));

      var inFilter = !!filteredSet[slug];
      el.classList.toggle('is-dimmed', hasActiveFilter && !inFilter);
      el.classList.toggle('is-match', isSearch && inFilter);
      el.classList.toggle('is-selected', slug === state.selectedSlug);
    }

    // Highlight active oblast outline
    Object.keys(state.oblastPathByName).forEach(function (obName) {
      var obEl = state.oblastPathByName[obName];
      if (obEl) obEl.classList.toggle('is-active-oblast', state.region === obName);
    });

    // If user typed a search matching exactly 1 municipality, auto-show it in inspector
    if (isSearch && filtered.length === 1 && state.selectedSlug !== filtered[0].slug) {
      selectMunicipality(filtered[0].slug, false);
    }

    renderLegend();
    updateMapLabels(state.baseW / state.vb.w);
  }

  function showTooltip(slug, clientX, clientY) {
    var tt = document.getElementById('obsMapTooltip');
    var stage = document.getElementById('obsMapStage');
    var m = state.bySlug[slug];
    if (!tt || !stage || !m) return;

    var adfiHtml = m.adfiProsecutorCount > 0
      ? '<div class="obs-tt-adfi">АДФИ → Прокуратура: ' + m.adfiProsecutorCount + ' доклад' + (m.adfiProsecutorCount === 1 ? '' : 'а') + '</div>'
      : '';

    tt.innerHTML =
      '<div class="obs-tt-name">' + esc(m.name) + '</div>' +
      '<div class="obs-tt-reg">обл. ' + esc(m.region) + ' · Ранг #' + m.rankBySpend + ' · ЕИК ' + esc(m.eik) + '</div>' +
      '<div class="obs-tt-grid">' +
        '<div><span class="obs-tt-lbl">ЗОП Бюджет</span><strong>' + fmtEur(m.spentEur) + '</strong></div>' +
        '<div><span class="obs-tt-lbl">1 оферта</span><strong>' + m.singleOfferValuePct + '%</strong></div>' +
        '<div><span class="obs-tt-lbl">Договори</span><strong>' + Number(m.contracts || 0).toLocaleString('bg-BG') + '</strong></div>' +
        '<div><span class="obs-tt-lbl">Риск индекс</span><strong>' + m.municipalRiskScore + '/100</strong></div>' +
      '</div>' +
      adfiHtml +
      '<div class="obs-tt-foot">Клик: преглед вдясно · Двоен клик: отвори досието</div>';

    tt.hidden = false;

    var rect = stage.getBoundingClientRect();
    var ttW = tt.offsetWidth || 240;
    var ttH = tt.offsetHeight || 130;
    var x = clientX - rect.left + 14;
    var y = clientY - rect.top + 14;
    if (x + ttW > rect.width - 8) x = clientX - rect.left - ttW - 14;
    if (y + ttH > rect.height - 46) y = clientY - rect.top - ttH - 12;
    if (x < 8) x = 8;
    if (y < 8) y = 8;
    tt.style.left = Math.round(x) + 'px';
    tt.style.top = Math.round(y) + 'px';
  }

  function hideTooltip() {
    var tt = document.getElementById('obsMapTooltip');
    if (tt) tt.hidden = true;
  }

  function selectMunicipality(slug, bringToFront) {
    var m = state.bySlug[slug];
    var inspector = document.getElementById('obsMapInspector');
    if (!m || !inspector) return;
    state.selectedSlug = slug;

    Object.keys(state.pathBySlug).forEach(function (k) {
      state.pathBySlug[k].classList.toggle('is-selected', k === slug);
    });

    if (bringToFront && state.pathBySlug[slug] && state.pathBySlug[slug].parentNode) {
      state.pathBySlug[slug].parentNode.appendChild(state.pathBySlug[slug]);
    }

    var href = 'obshtina/' + encodeURIComponent(m.slug) + '.html';
    var adfiBox = m.adfiProsecutorCount > 0
      ? '<div class="obs-ins-adfi-box">Засечени ' + m.adfiProsecutorCount + ' доклад' + (m.adfiProsecutorCount === 1 ? '' : 'а') + ' на АДФИ, изпратени към Прокуратурата (чл. 5, ал. 1, т. 5 ЗДФИ).</div>'
      : '';

    var isRegionZoomed = state.region === m.region;
    var regionBtnLabel = isRegionZoomed
      ? 'Покажи цяла България (265 общини)'
      : 'Приближи област ' + m.region;

    inspector.innerHTML =
      '<div class="obs-ins-header">' +
        '<div>' +
          '<div class="mono obs-inspector-kicker">РАНГ #' + m.rankBySpend + ' ПО ЗОП · ОБЛ. ' + esc(String(m.region || '').toUpperCase()) + '</div>' +
          '<h3>' + esc(m.name) + '</h3>' +
          '<div class="obs-ins-meta">ЕИК ' + esc(m.eik) + ' · ' + Number(m.contracts || 0).toLocaleString('bg-BG') + ' договора · ' + Number(m.suppliers || 0).toLocaleString('bg-BG') + ' изпълнители</div>' +
        '</div>' +
        riskBadge(m.municipalRiskScore) +
      '</div>' +
      '<div class="obs-ins-kpis">' +
        '<div class="obs-ins-kpi"><div class="obs-ins-val is-navy">' + fmtEur(m.spentEur) + '</div><div class="obs-ins-lbl">Общо по ЗОП</div></div>' +
        '<div class="obs-ins-kpi"><div class="obs-ins-val' + (m.singleOfferValuePct >= 45 ? ' is-danger' : '') + '">' + m.singleOfferValuePct + '%</div><div class="obs-ins-lbl">С 1 оферта (' + fmtEur(m.singleOfferEur) + ')</div></div>' +
        '<div class="obs-ins-kpi"><div class="obs-ins-val">' + fmtEur(m.euFundedEur) + '</div><div class="obs-ins-lbl">Евросредства</div></div>' +
        '<div class="obs-ins-kpi"><div class="obs-ins-val">' + Number(m.linkedOfficials || 0) + '</div><div class="obs-ins-lbl">Свързани лица (КПК)</div></div>' +
      '</div>' +
      adfiBox +
      '<div class="obs-ins-contractor">' +
        '<div class="obs-ins-c-lbl">Водещ изпълнител №1 по обем средства</div>' +
        '<div class="obs-ins-c-name">' + esc(m.topContractor || 'Няма данни') + '</div>' +
        '<div class="obs-ins-c-sub">' + (m.topContractorEur ? fmtEur(m.topContractorEur) + ' · ' : '') + 'Топ 3 изпълнители: ' + m.top3SharePct + '% от бюджета</div>' +
      '</div>' +
      '<div class="obs-ins-actions">' +
        '<a class="obs-inspector-cta" href="' + href + '">Отвори пълното досие на ' + esc(shortMuniName(m.name)) + ' →</a>' +
        '<button type="button" class="obs-inspector-sec-btn" id="obsInsRegionToggleBtn" data-target-region="' + esc(isRegionZoomed ? 'all' : m.region) + '">' + esc(regionBtnLabel) + '</button>' +
      '</div>';

    var regBtn = document.getElementById('obsInsRegionToggleBtn');
    if (regBtn) {
      regBtn.addEventListener('click', function () {
        var nextReg = regBtn.getAttribute('data-target-region') || 'all';
        setRegion(nextReg);
        selectMunicipality(slug, false);
      });
    }

    updateMapLabels(state.baseW / state.vb.w);
  }

  function buildMapSvg() {
    var host = document.getElementById('obsMapSvgHost');
    if (!host || !state.mapData) return;

    state.baseW = Number(state.mapData.width || 1000);
    state.baseH = Number(state.mapData.height || 640);
    state.vb = { x: 0, y: 0, w: state.baseW, h: state.baseH };

    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'obs-map-svg');
    svg.setAttribute('viewBox', '0 0 ' + state.baseW + ' ' + state.baseH);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Интерактивна карта на всички 265 общини в България');

    var muniGroup = document.createElementNS(SVG_NS, 'g');
    muniGroup.setAttribute('id', 'obsMapMuniLayer');

    var munis = state.mapData.municipalities || [];
    state.pathBySlug = Object.create(null);

    for (var i = 0; i < munis.length; i++) {
      var gm = munis[i];
      var m = state.bySlug[gm.slug];
      var p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', gm.d);
      p.setAttribute('class', 'obs-muni-path');
      p.setAttribute('data-slug', gm.slug);
      p.setAttribute('data-region', gm.r);
      p.setAttribute('tabindex', '0');
      p.setAttribute('role', 'button');
      p.setAttribute('aria-label', (m ? m.name + ', област ' + m.region : gm.slug));
      p.setAttribute('fill', getFillColor(m, state.mapMetric));
      muniGroup.appendChild(p);
      state.pathBySlug[gm.slug] = p;
    }

    var obGroup = document.createElementNS(SVG_NS, 'g');
    obGroup.setAttribute('id', 'obsMapOblastLayer');
    state.oblastPathByName = Object.create(null);
    var oblasts = state.mapData.oblasts || [];
    for (var k = 0; k < oblasts.length; k++) {
      var ob = oblasts[k];
      var op = document.createElementNS(SVG_NS, 'path');
      op.setAttribute('d', ob.d);
      op.setAttribute('class', 'obs-oblast-border');
      op.setAttribute('data-oblast', ob.name);
      obGroup.appendChild(op);
      state.oblastPathByName[ob.name] = op;
    }

    var labelsGroup = document.createElementNS(SVG_NS, 'g');
    labelsGroup.setAttribute('id', 'obsMapLabelsLayer');
    state.labelsLayer = labelsGroup;

    svg.appendChild(muniGroup);
    svg.appendChild(obGroup);
    svg.appendChild(labelsGroup);

    host.innerHTML = '';
    host.appendChild(svg);
    state.svgEl = svg;

    // Event delegation on SVG for zero-overhead interaction across all 265 paths
    var dragState = null;
    var didDrag = false;

    svg.addEventListener('pointerdown', function (ev) {
      if (state.baseW / state.vb.w <= 1.05) return;
      if (ev.button && ev.button !== 0) return;
      dragState = {
        startX: ev.clientX,
        startY: ev.clientY,
        vbX: state.vb.x,
        vbY: state.vb.y,
      };
      didDrag = false;
    });

    window.addEventListener('pointermove', function (ev) {
      if (!dragState || !state.svgEl) return;
      var dxPx = ev.clientX - dragState.startX;
      var dyPx = ev.clientY - dragState.startY;
      if (!didDrag && Math.abs(dxPx) + Math.abs(dyPx) > 5) {
        didDrag = true;
        state.svgEl.classList.add('is-panning');
        hideTooltip();
      }
      if (!didDrag) return;
      var rect = state.svgEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var scaleX = state.vb.w / rect.width;
      var scaleY = state.vb.h / rect.height;
      applyViewBox({
        x: dragState.vbX - dxPx * scaleX,
        y: dragState.vbY - dyPx * scaleY,
        w: state.vb.w,
        h: state.vb.h,
      });
    });

    window.addEventListener('pointerup', function () {
      if (dragState && state.svgEl) {
        state.svgEl.classList.remove('is-panning');
      }
      dragState = null;
      setTimeout(function () { didDrag = false; }, 30);
    });

    svg.addEventListener('mousemove', function (ev) {
      if (didDrag) return;
      var target = ev.target && ev.target.closest ? ev.target.closest('.obs-muni-path') : null;
      if (target) {
        showTooltip(target.getAttribute('data-slug'), ev.clientX, ev.clientY);
      } else {
        hideTooltip();
      }
    });

    svg.addEventListener('mouseleave', hideTooltip);

    svg.addEventListener('click', function (ev) {
      if (didDrag) return;
      var target = ev.target && ev.target.closest ? ev.target.closest('.obs-muni-path') : null;
      if (!target) return;
      var slug = target.getAttribute('data-slug');
      if (slug) selectMunicipality(slug, true);
    });

    svg.addEventListener('dblclick', function (ev) {
      var target = ev.target && ev.target.closest ? ev.target.closest('.obs-muni-path') : null;
      if (!target) return;
      var slug = target.getAttribute('data-slug');
      if (slug) window.location.href = 'obshtina/' + encodeURIComponent(slug) + '.html';
    });

    svg.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var target = ev.target && ev.target.closest ? ev.target.closest('.obs-muni-path') : null;
      if (!target) return;
      ev.preventDefault();
      var slug = target.getAttribute('data-slug');
      if (slug) selectMunicipality(slug, true);
    });

    updateMapStyles();
  }

  function setRegion(regionVal) {
    state.region = regionVal || 'all';
    state.limit = 60;
    var regSel = document.getElementById('obsRegionSelect');
    if (regSel && regSel.value !== state.region) {
      regSel.value = state.region;
    }
    var regBtn = document.getElementById('obsInsRegionToggleBtn');
    if (regBtn && state.selectedSlug && state.bySlug[state.selectedSlug]) {
      var m = state.bySlug[state.selectedSlug];
      var isRegZoomed = state.region === m.region;
      regBtn.setAttribute('data-target-region', isRegZoomed ? 'all' : m.region);
      regBtn.textContent = isRegZoomed
        ? 'Покажи цяла България (265 общини)'
        : 'Приближи област ' + m.region;
    }
    renderTable();
    updateMapStyles();
    zoomToRegion(state.region);
  }

  function renderAll() {
    renderTable();
    updateMapStyles();
  }

  function bindTheme() {
    var btn = document.getElementById('themeToggleBtn');
    if (!btn) return;
    var saved = localStorage.getItem('nasvetlo_theme') || 'light';
    document.documentElement.setAttribute('data-theme', saved);
    btn.textContent = saved === 'dark' ? 'Светъл режим' : 'Тъмен режим';
    btn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', cur);
      localStorage.setItem('nasvetlo_theme', cur);
      btn.textContent = cur === 'dark' ? 'Светъл режим' : 'Тъмен режим';
    });
  }

  function init() {
    bindTheme();

    // Table filter pills
    document.querySelectorAll('[data-obs-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mode = btn.getAttribute('data-obs-mode') || 'all';
        state.limit = 60;
        document.querySelectorAll('[data-obs-mode]').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        renderAll();
      });
    });

    // Map metric toggles
    document.querySelectorAll('[data-map-metric]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mapMetric = btn.getAttribute('data-map-metric') || 'risk';
        document.querySelectorAll('[data-map-metric]').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        updateMapStyles();
      });
    });

    // Map zoom buttons
    var zIn = document.getElementById('obsMapZoomIn');
    var zOut = document.getElementById('obsMapZoomOut');
    var zReset = document.getElementById('obsMapResetBtn');
    if (zIn) zIn.addEventListener('click', function () { zoomByFactor(0.68); });
    if (zOut) zOut.addEventListener('click', function () { zoomByFactor(1.45); });
    if (zReset) {
      zReset.addEventListener('click', function () {
        setRegion('all');
      });
    }

    // Quick-pick municipality chips
    document.querySelectorAll('[data-pick-slug]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var slug = chip.getAttribute('data-pick-slug');
        if (slug && state.bySlug[slug]) {
          selectMunicipality(slug, true);
        }
      });
    });

    var regSel = document.getElementById('obsRegionSelect');
    if (regSel) {
      regSel.addEventListener('change', function () {
        setRegion(regSel.value || 'all');
      });
    }

    var sortSel = document.getElementById('obsSortSelect');
    if (sortSel) {
      sortSel.addEventListener('change', function () {
        state.sortBy = sortSel.value || 'spend';
        renderTable();
      });
    }

    var qInput = document.getElementById('obsSearchInput');
    if (qInput) {
      qInput.addEventListener('input', function () {
        state.query = qInput.value || '';
        state.limit = 60;
        renderAll();
      });
      qInput.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          var matches = getFiltered();
          if (matches.length === 1) {
            window.location.href = 'obshtina/' + encodeURIComponent(matches[0].slug) + '.html';
          }
        }
      });
    }

    var jumpBtn = document.getElementById('obsQuickJumpBtn');
    if (jumpBtn) {
      jumpBtn.addEventListener('click', function () {
        if (state.selectedSlug && !state.query.trim()) {
          window.location.href = 'obshtina/' + encodeURIComponent(state.selectedSlug) + '.html';
          return;
        }
        var matches = getFiltered();
        if (matches.length > 0) {
          window.location.href = 'obshtina/' + encodeURIComponent(matches[0].slug) + '.html';
        }
      });
    }

    var moreBtn = document.getElementById('obsLoadMoreBtn');
    if (moreBtn) {
      moreBtn.addEventListener('click', function () {
        state.limit += 100;
        renderTable();
      });
    }

    // Load municipalities data + 265-polygon vector map in parallel
    Promise.all([
      fetch(DATA_URL).then(function (r) { return r.json(); }),
      fetch(MAP_URL).then(function (r) { return r.json(); }).catch(function () { return null; }),
    ])
      .then(function (results) {
        var data = results[0] || {};
        var mapJson = results[1];
        state.rows = Array.isArray(data.municipalities) ? data.municipalities : [];
        state.bySlug = Object.create(null);
        for (var i = 0; i < state.rows.length; i++) {
          state.bySlug[state.rows[i].slug] = state.rows[i];
        }
        renderTable();
        if (mapJson && Array.isArray(mapJson.municipalities)) {
          state.mapData = mapJson;
          buildMapSvg();
        }
      })
      .catch(function () {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
