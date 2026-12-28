/* ============================================================================
 * NASVETLO WAVE-3 — СИМБИОЗАТА НА СВЕТЛО · Interactive Intelligence Cockpit
 * Zero dependencies · Strict XSS escaping · Full Light/Dark via CSS variables
 * Supports: 3-Mode Symbiosis Graph, WAI-ARIA Tabs (until-found + beforematch),
 *             Live Left-Rail Search & Filters, Right-Rail X-Ray Inspector
 * ============================================================================ */
(function () {
  'use strict';

  var DATA_URL = 'data/nasvetlo_wave3_symbiosis.json';
  var state = {
    data: null,
    activeTab: 'graph',
    graphMode: 'flow', // 'flow' | 'radial' | 'matrix'
    graphTopN: 16,
    minRadars: 3,
    radarFilter: '',
    corpSort: 'radars',
    personSort: 'zop',
    catalogWave: '',
    selected: { kind: 'corp', id: '113570147' },
    radialCenter: { kind: 'corp', id: '113570147' },
    zoom: 1,
    panX: 0,
    panY: 0,
    dragging: false,
    activeSvg: null,
    dragStartX: 0,
    dragStartY: 0,
    origPanX: 0,
    origPanY: 0,
    dragMoved: false,
    userInteracted: false
  };

  var RADAR_SHORT = {
    'ЦАИС ЕОП (ЗОП)': 'ЦАИС (ЗОП)',
    'ИСУН Изпълнител': 'ИСУН Изп.',
    'ИСУН Подизпълнител': 'ИСУН Подизп.',
    'КПК Свързаност': 'КПК Свърз.',
    'КПК (571 лица)': 'КПК (571)',
    'КПК Власт (2022–2026)': 'КПК Власт',
    'ЦПРС Заличен строител': 'ЦПРС Заличен',
    'АППК Държавно предпр.': 'АППК Предпр.',
    'АППК Държавен борд': 'АППК Борд',
    'КЕВР: kevr_licenses': 'КЕВР Лиценз',
    'ЕРИК Партии/Медии': 'ЕРИК',
    'КЗК Производство': 'КЗК',
    'АДФИ → Прокуратура': 'АДФИ → ПРБ',
    'ДЗЗД Консорциум': 'ДЗЗД',
    'СЕМ Медия': 'СЕМ Медия',
    'ИВСС Магистрат': 'ИВСС',
    'ТР Управител / ЗМИП': 'ТР / ЗМИП',
    'VIES Невалиден ДДС': 'VIES Невал.',
    'Министерство на финансите: mf_cop_contracts_2025': 'МФ ЦОП 2025',
    'Министерство на здравеопазването: mz_state_hospitals': 'МЗ Болница',
    'Министерство на здравеопазването: mz_narcotic_pharma': 'МЗ Фарма',
    'Министерски съвет: suni_investments': 'МС СУНИ'
  };

  function shortLabel(s) {
    return RADAR_SHORT[s] || String(s || '');
  }

  function shortCorpLabel(s) {
    var out = String(s || '').trim();
    out = out.replace(/УНИВЕРСИТЕТСКА\s+МНОГОПРОФИЛНА\s+БОЛНИЦА\s+ЗА\s+АКТИВНО\s+ЛЕЧЕНИЕ/gi, 'УМБАЛ');
    out = out.replace(/МНОГОПРОФИЛНА\s+БОЛНИЦА\s+ЗА\s+АКТИВНО\s+ЛЕЧЕНИЕ/gi, 'МБАЛ');
    out = out.replace(/ВОДОСНАБДЯВАНЕ\s+И\s+КАНАЛИЗАЦИЯ/gi, 'ВиК');
    out = out.replace(/Електроразпределителни/gi, 'Електроразпр.');
    out = out.replace(/ДИСТРИБЮШЪН/gi, 'ДИСТР.');
    if (out.length > 23) out = out.replace(/\s+(ЕАД|ЕООД|ООД|АД)$/i, '');
    return out;
  }

  function applyTheme(theme) {
    var t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    try {
      localStorage.setItem('sigma3_theme', t);
      localStorage.setItem('nasvetlo_theme', t);
    } catch (e) {}
    var btn = document.getElementById('themeToggleBtn');
    if (btn) {
      btn.textContent = t === 'dark' ? 'Светъл режим' : 'Тъмен режим';
      btn.title = t === 'dark' ? 'Превключи на Светъл режим' : 'Превключи на Тъмен режим';
      btn.setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
    }
  }

  function initTheme() {
    var saved = 'light';
    try {
      saved = localStorage.getItem('sigma3_theme') || localStorage.getItem('nasvetlo_theme') || 'light';
    } catch (e) {}
    applyTheme(saved === 'dark' ? 'dark' : 'light');
    var btn = document.getElementById('themeToggleBtn');
    if (btn) {
      btn.addEventListener('click', function () {
        var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
        applyTheme(cur === 'dark' ? 'light' : 'dark');
      });
    }
  }

  function syncStickyOffset() {
    var topbar = document.querySelector('.topbar');
    var shell = document.querySelector('.simb-shell');
    if (!topbar || !shell || !shell.style || !shell.style.setProperty) return;
    var rect = topbar.getBoundingClientRect ? topbar.getBoundingClientRect() : null;
    if (rect && rect.height > 20) {
      shell.style.setProperty('--simb-sticky-top', Math.round(rect.height + 12) + 'px');
    }
  }

  function setRadarFilter(rawFilter, displayLbl) {
    var token = String(rawFilter || '');
    var sel = document.getElementById('simbRadarSelect');
    if (!token) {
      state.radarFilter = '';
      if (sel) sel.value = '';
      return;
    }
    var matchedOpt = '';
    if (sel) {
      var low = token.toLowerCase();
      for (var i = 0; i < sel.options.length; i++) {
        var v = sel.options[i].value;
        if (!v) continue;
        var vl = v.toLowerCase();
        if (vl === low || low.indexOf(vl) !== -1 || vl.indexOf(low) !== -1) {
          matchedOpt = v;
          break;
        }
      }
      if (!matchedOpt) {
        var opt = document.createElement('option');
        opt.value = token;
        opt.textContent = displayLbl || shortLabel(token);
        sel.appendChild(opt);
        matchedOpt = token;
      }
      sel.value = matchedOpt;
    }
    state.radarFilter = matchedOpt || token;
  }

  function copyText(val, btn) {
    function markCopied() {
      if (!btn) return;
      btn.textContent = 'Копирано';
      setTimeout(function () { btn.textContent = 'Копирай'; }, 1400);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(val).then(markCopied).catch(function () { fallbackCopy(); });
      return;
    }
    fallbackCopy();
    function fallbackCopy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = val;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        markCopied();
      } catch (e) {}
    }
  }

  function srgbLin(c) {
    var s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }

  function relLum(rgb) {
    return 0.2126 * srgbLin(rgb[0]) + 0.7152 * srgbLin(rgb[1]) + 0.0722 * srgbLin(rgb[2]);
  }

  function contrastRatio(l1, l2) {
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function bestTextColor(fgRgb, alpha, bgRgb, lightInk, darkInk) {
    var blended = [
      fgRgb[0] * alpha + bgRgb[0] * (1 - alpha),
      fgRgb[1] * alpha + bgRgb[1] * (1 - alpha),
      fgRgb[2] * alpha + bgRgb[2] * (1 - alpha)
    ];
    var lumBg = relLum(blended);
    var cLight = contrastRatio(lumBg, relLum(lightInk.rgb));
    var cDark = contrastRatio(lumBg, relLum(darkInk.rgb));
    return cLight >= cDark ? lightInk.hex : darkInk.hex;
  }

  function setChipGroupState(selector, isMatch) {
    document.querySelectorAll(selector).forEach(function (b) {
      var active = !!isMatch(b);
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function flashInspector(box) {
    if (!box || !box.classList) return;
    box.classList.remove('is-updated');
    void box.offsetWidth;
    box.classList.add('is-updated');
  }

  function displayBadge(label) {
    if (label === 'КПК Власт (2022–2026)') return 'Декл. пред КПК (Власт)';
    if (label === 'КПК Свързаност') return 'Декл. пред КПК (Свърз.)';
    if (label === 'КПК (571 лица)') return 'КПК (571 лица)';
    return shortLabel(label);
  }

  function badgeClass(label) {
    var l = String(label || '').toLowerCase();
    if (l.indexOf('заличен') !== -1 || l.indexOf('невалиден') !== -1 || l.indexOf('невал') !== -1 || l.indexOf('запор') !== -1 || l.indexOf('адфи') !== -1) return 'simb-badge is-red';
    if (l.indexOf('кпк') !== -1 || l.indexOf('ерик') !== -1 || l.indexOf('кзк') !== -1) return 'simb-badge is-amber';
    if (l.indexOf('исун') !== -1 || l.indexOf('подизп') !== -1 || l.indexOf('аппк') !== -1) return 'simb-badge is-teal';
    if (l.indexOf('ивсс') !== -1 || l.indexOf('сем') !== -1 || l.indexOf('дззд') !== -1) return 'simb-badge is-purple';
    return 'simb-badge';
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    var u = String(url || '').trim();
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    if (/^[a-z0-9._\-\/#?=]+$/i.test(u)) return u;
    return '';
  }

  function trunc(str, max) {
    var s = String(str || '').trim();
    if (s.length <= max) return s;
    return s.slice(0, max - 1) + '…';
  }

  function fmtGroupedInt(v) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return '0';
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  }

  function fmtEur(v) {
    var n = Number(v || 0);
    if (!isFinite(n) || n === 0) return '0\u00a0€';
    if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2).replace('.', ',') + '\u00a0млрд.\u00a0€';
    if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2).replace('.', ',') + '\u00a0млн.\u00a0€';
    return fmtGroupedInt(n) + '\u00a0€';
  }

  function fmtPct(v) {
    if (v === null || v === undefined || typeof v === 'boolean' || String(v).trim() === '') return '—';
    var n = Number(v);
    if (!isFinite(n) || n < 0) return '—';
    if (n === 0) return '0%';
    return n.toFixed(1).replace('.', ',') + '%';
  }

  function fmtInt(v) {
    return fmtGroupedInt(Number(v || 0));
  }

  function radarFilterToken(label) {
    var l = String(label || '');
    if (l.indexOf('ЦАИС') !== -1) return '';
    var keys = ['ИСУН', 'КПК', 'ЦПРС', 'АППК', 'КЕВР', 'ЕРИК', 'КЗК', 'АДФИ', 'ДЗЗД', 'СЕМ', 'ИВСС', 'VIES'];
    for (var i = 0; i < keys.length; i++) {
      if (l.indexOf(keys[i]) !== -1) return keys[i];
    }
    return l;
  }

  function radarMatches(label, filter) {
    if (!filter) return true;
    var f = filter.toLowerCase();
    return String(label || '').toLowerCase().indexOf(f) !== -1;
  }

  function getCorps() {
    return (state.data && state.data.corporateSymbiosisLeaderboard) || [];
  }

  function getPeople() {
    return (state.data && state.data.personSymbiosisIndex) || [];
  }

  function getCatalog() {
    return (state.data && state.data.masterRegistryCatalog) || [];
  }

  function findCorp(eik) {
    var arr = getCorps();
    for (var i = 0; i < arr.length; i++) {
      if (String(arr[i].eik) === String(eik)) return arr[i];
    }
    return null;
  }

  function findPerson(nameOrIdx) {
    var arr = getPeople();
    if (typeof nameOrIdx === 'number' && arr[nameOrIdx]) return arr[nameOrIdx];
    var target = String(nameOrIdx || '');
    if (/^\d+$/.test(target) && arr[Number(target)]) return arr[Number(target)];
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].name === target) return arr[i];
    }
    return null;
  }

  function findCatalog(id) {
    var arr = getCatalog();
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].id === id) return arr[i];
    }
    return null;
  }

  function filteredCorps() {
    return getCorps().filter(function (c) {
      if ((c.radarsCount || 0) < state.minRadars) return false;
      if (state.radarFilter) {
        var ok = (c.radars || []).some(function (r) { return radarMatches(r, state.radarFilter); });
        if (!ok) return false;
      }
      return true;
    });
  }

  function filteredPeople() {
    return getPeople().filter(function (p) {
      if (!state.radarFilter) return true;
      var okSphere = (p.spheres || []).some(function (s) { return radarMatches(s, state.radarFilter); });
      var okRole = (p.roles || []).some(function (r) { return radarMatches(r.source + ' ' + r.detail, state.radarFilter); });
      return okSphere || okRole;
    });
  }

  // ==========================================================================
  // ACCESSIBLE TABS (WAI-ARIA + hidden="until-found" + beforematch)
  // ==========================================================================
  function activateTab(tabId, opts) {
    opts = opts || {};
    var tablist = document.getElementById('simbMainTabs');
    if (!tablist) return;
    var tabs = tablist.querySelectorAll('[role="tab"][data-tab]');
    var panels = document.querySelectorAll('[role="tabpanel"][data-tab-panel]');
    var activeBtn = null;

    tabs.forEach(function (btn) {
      var isSel = btn.getAttribute('data-tab') === tabId;
      btn.setAttribute('aria-selected', isSel ? 'true' : 'false');
      btn.setAttribute('tabindex', isSel ? '0' : '-1');
      if (isSel) activeBtn = btn;
    });

    panels.forEach(function (panel) {
      var isSel = panel.getAttribute('data-tab-panel') === tabId;
      if (isSel) {
        panel.removeAttribute('hidden');
        panel.setAttribute('tabindex', '0');
      } else {
        panel.setAttribute('hidden', 'until-found');
        panel.removeAttribute('tabindex');
      }
    });

    document.querySelectorAll('.simb-rail-link[data-go-tab]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-go-tab') === tabId);
    });

    state.activeTab = tabId;
    if (activeBtn && !opts.noScroll) {
      try {
        activeBtn.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
      } catch (e) {
        try { activeBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e2) {}
      }
    }
    if (opts.focus && activeBtn) {
      activeBtn.focus();
    }
    if (tabId === 'graph' && state.data) {
      renderGraph();
    }
  }

  function activatePillarTab(pillarKey, opts) {
    opts = opts || {};
    var list = document.getElementById('simbPillarTabs');
    if (!list) return;
    var btns = list.querySelectorAll('[role="tab"][data-pillar]');
    var panes = document.querySelectorAll('[role="tabpanel"][data-pane]');
    var activeBtn = null;

    btns.forEach(function (btn) {
      var isSel = btn.getAttribute('data-pillar') === pillarKey;
      btn.setAttribute('aria-selected', isSel ? 'true' : 'false');
      btn.setAttribute('tabindex', isSel ? '0' : '-1');
      btn.classList.toggle('is-active', isSel);
      if (isSel) activeBtn = btn;
    });

    panes.forEach(function (p) {
      var isSel = p.getAttribute('data-pane') === pillarKey;
      if (isSel) {
        p.removeAttribute('hidden');
        p.setAttribute('tabindex', '0');
      } else {
        p.setAttribute('hidden', 'until-found');
        p.removeAttribute('tabindex');
      }
    });

    if (activeBtn && !opts.noScroll) {
      try {
        activeBtn.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
      } catch (e) {
        try { activeBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e2) {}
      }
    }
    if (opts.focus && activeBtn) activeBtn.focus();
  }

  function bindTablistKeyboard(containerEl, onActivate) {
    if (!containerEl) return;
    containerEl.addEventListener('keydown', function (ev) {
      var tabs = Array.prototype.slice.call(containerEl.querySelectorAll('[role="tab"]'));
      var idx = tabs.indexOf(document.activeElement);
      if (idx === -1) return;
      var nextIdx = -1;
      if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (ev.key === 'Home') nextIdx = 0;
      else if (ev.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx !== -1) {
        ev.preventDefault();
        onActivate(tabs[nextIdx], { focus: true });
      }
    });
  }

  function setupScrollFadeFallback(scroller) {
    if (!scroller || !window.IntersectionObserver) return;
    if (window.CSS && CSS.supports && CSS.supports('animation-timeline', 'scroll()')) return;
    var first = scroller.firstElementChild;
    var last = scroller.lastElementChild;
    if (!first || !last) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        scroller.classList.toggle(en.target === first ? 'more-start' : 'more-end', en.intersectionRatio < 1);
      });
    }, { root: scroller, threshold: 1, rootMargin: '1px' });
    io.observe(first);
    io.observe(last);
  }

  // ==========================================================================
  // RIGHT RAIL X-RAY INSPECTOR
  // ==========================================================================
  function renderInspector(kind, id, extra) {
    var box = document.getElementById('simbInspector');
    if (!box) return;
    state.selected = { kind: kind, id: String(id) };

    document.querySelectorAll('.simb-hub-btn').forEach(function (b) {
      b.classList.toggle('is-selected', b.getAttribute('data-hub-kind') === kind && b.getAttribute('data-hub-id') === String(id));
    });
    document.querySelectorAll('#simbCorpsBody tr, #simbPeopleBody tr').forEach(function (tr) {
      tr.classList.toggle('is-selected', tr.getAttribute('data-entity-kind') === kind && tr.getAttribute('data-entity-id') === String(id));
    });

    if (kind === 'pair' && extra) {
      var shared = extra.corps || [];
      var listHtml = shared.slice(0, 25).map(function (c) {
        return '<button type="button" class="simb-insp-item" data-jump-kind="corp" data-jump-id="' + esc(c.eik) + '">' +
          '<strong>' + esc(trunc(c.name, 42)) + '</strong> · <span class="mono">' + esc(c.radarsCount) + ' рег. · ' + esc(fmtEur(c.zopEur)) + '</span>' +
          '</button>';
      }).join('');
      box.innerHTML =
        '<span class="simb-inspector-kind">СЪВПАДЕНИЕ МЕЖДУ 2 РЕГИСТЪРА</span>' +
        '<h3 class="simb-inspector-name">' + esc(shortLabel(extra.rA)) + ' × ' + esc(shortLabel(extra.rB)) + '</h3>' +
        '<div class="simb-insp-kpis">' +
          '<div class="simb-insp-kpi"><strong>' + fmtInt(shared.length) + '</strong><span>Общи компании</span></div>' +
          '<div class="simb-insp-kpi"><strong>' + esc(fmtEur(extra.totalEur)) + '</strong><span>Сумарен ЗОП обем</span></div>' +
        '</div>' +
        '<div class="simb-insp-section">' +
          '<div class="simb-insp-sec-lbl">Споделени компании (' + Math.min(25, shared.length) + ' / ' + shared.length + ')</div>' +
          '<div class="simb-insp-list">' + (listHtml || '<div class="simb-insp-item">Няма съвпадения в текущия срез.</div>') + '</div>' +
        '</div>' +
        '<div class="simb-insp-actions">' +
          '<button type="button" class="simb-insp-btn is-primary" data-filter-radar="' + esc(radarFilterToken(extra.rB)) + '">Филтрирай по ' + esc(shortLabel(extra.rB)) + '</button>' +
        '</div>';
      bindInspectorActions(box);
      return;
    }

    if (kind === 'radar') {
      var rName = String(id);
      var matchedCorps = getCorps().filter(function (c) {
        return (c.radars || []).indexOf(rName) !== -1;
      }).sort(function (a, b) { return (b.zopEur || 0) - (a.zopEur || 0); });
      var sumEur = matchedCorps.reduce(function (acc, c) { return acc + Number(c.zopEur || 0); }, 0);
      var corpsHtml = matchedCorps.slice(0, 18).map(function (c) {
        return '<button type="button" class="simb-insp-item" data-jump-kind="corp" data-jump-id="' + esc(c.eik) + '">' +
          '<strong>' + esc(trunc(c.name, 40)) + '</strong><br><span class="mono">' + esc(c.eik) + ' · ' + c.radarsCount + ' рег. · ' + esc(fmtEur(c.zopEur)) + '</span>' +
          '</button>';
      }).join('');
      var pMatches = getPeople().filter(function (p) {
        return (p.spheres || []).some(function (s) { return s === rName; }) ||
               (p.roles || []).some(function (r) { return rName.toLowerCase().indexOf(String(r.source || '').toLowerCase()) !== -1 && r.source; });
      });
      box.innerHTML =
        '<span class="simb-inspector-kind">РАДАР / РЕГИСТЪР</span>' +
        '<h3 class="simb-inspector-name">' + esc(displayBadge(rName)) + '</h3>' +
        '<div class="simb-inspector-eik-row"><span>Ключ: ' + esc(rName) + '</span></div>' +
        '<div class="simb-insp-kpis">' +
          '<div class="simb-insp-kpi"><strong>' + fmtInt(matchedCorps.length) + '</strong><span>Засечени фирми (3+ рег.)</span></div>' +
          '<div class="simb-insp-kpi"><strong>' + esc(fmtEur(sumEur)) + '</strong><span>ЗОП обем в среза</span></div>' +
        '</div>' +
        '<div class="simb-insp-section">' +
          '<div class="simb-insp-sec-lbl">Водещи фирми с този флаг</div>' +
          '<div class="simb-insp-list">' + (corpsHtml || '<div class="simb-insp-item">Липсват преки фирмени записи; свързаност през лица: ' + pMatches.length + '</div>') + '</div>' +
        '</div>' +
        '<div class="simb-insp-actions">' +
          '<button type="button" class="simb-insp-btn is-primary" data-center-kind="radar" data-center-id="' + esc(rName) + '">Радиална карта</button>' +
          '<button type="button" class="simb-insp-btn" data-filter-radar="' + esc(radarFilterToken(rName)) + '">Филтрирай таблица</button>' +
        '</div>';
      bindInspectorActions(box);
      return;
    }

    if (kind === 'person') {
      var p = findPerson(id);
      if (!p) return;
      var spheresHtml = (p.spheres || []).map(function (sp) {
        return '<span class="' + badgeClass(sp) + '">' + esc(displayBadge(sp)) + '</span>';
      }).join('');
      var rolesHtml = (p.roles || []).map(function (r) {
        var linkedCorp = r.eik ? findCorp(r.eik) : null;
        if (linkedCorp) {
          return '<button type="button" class="simb-insp-item" data-jump-kind="corp" data-jump-id="' + esc(linkedCorp.eik) + '">' +
            '<span class="mono"><strong>[' + esc(r.source) + ']</strong></span> ' + esc(r.detail) +
            ' <span class="mono">(' + esc(r.eik) + ' →)</span></button>';
        }
        return '<div class="simb-insp-item"><span class="mono"><strong>[' + esc(r.source) + ']</strong></span> ' + esc(r.detail) +
          (r.eik ? ' <span class="mono">(ЕИК ' + esc(r.eik) + ')</span>' : '') + '</div>';
      }).join('');
      var firstEik = (p.linkedEiks || [])[0] || '';
      box.innerHTML =
        '<span class="simb-inspector-kind">ЛИЦЕ · ' + esc(p.spheresCount || (p.spheres || []).length) + ' СФЕРИ</span>' +
        '<h3 class="simb-inspector-name">' + esc(p.name) + '</h3>' +
        '<div class="simb-inspector-eik-row">' +
          '<span>Съвпадение по три имена · 0 ЕГН</span>' +
        '</div>' +
        '<div class="simb-insp-kpis">' +
          '<div class="simb-insp-kpi"><strong>' + esc(fmtEur(p.linkedZopEur)) + '</strong><span>Свързан ЗОП ресурс</span></div>' +
          '<div class="simb-insp-kpi"><strong>' + fmtInt((p.linkedEiks || []).length) + '</strong><span>Свързани ЕИК</span></div>' +
        '</div>' +
        '<div class="simb-insp-section">' +
          '<div class="simb-insp-sec-lbl">Публични сфери</div>' +
          '<div class="simb-badges">' + spheresHtml + '</div>' +
        '</div>' +
        '<div class="simb-insp-section">' +
          '<div class="simb-insp-sec-lbl">Документирани роли (' + (p.roles || []).length + ')</div>' +
          '<div class="simb-insp-list">' + rolesHtml + '</div>' +
        '</div>' +
        '<div class="simb-insp-actions">' +
          '<button type="button" class="simb-insp-btn is-primary" data-center-kind="person" data-center-id="' + esc(p.name) + '">Радиална карта</button>' +
          (firstEik ? '<a class="simb-insp-btn" href="https://portal.registryagency.bg/CR/Reports/ActiveConditionTabResult?uic=' + encodeURIComponent(firstEik) + '" target="_blank" rel="noopener noreferrer">ТР ' + esc(firstEik) + ' ↗</a>' : '') +
        '</div>' +
        '<div class="simb-insp-section" style="font-size:0.68rem;color:var(--ink-muted);">' +
          esc(p.note || 'Подлежи на проверка по първичен акт/ЕИК.') +
        '</div>';
      bindInspectorActions(box);
      return;
    }

    if (kind === 'catalog') {
      var cat = findCatalog(id);
      if (!cat) return;
      var u = safeUrl(cat.url);
      var href = safeUrl(cat.targetHref);
      box.innerHTML =
        '<span class="simb-inspector-kind">' + esc(cat.wave) + '</span>' +
        '<h3 class="simb-inspector-name">' + esc(cat.title) + '</h3>' +
        '<div class="simb-inspector-eik-row"><span>Ведомство: ' + esc(cat.agency) + '</span></div>' +
        '<div class="simb-insp-kpis">' +
          '<div class="simb-insp-kpi"><strong>' + (cat.records > 0 ? fmtInt(cat.records) : 'Кръстосан') + '</strong><span>Записи в среза</span></div>' +
          '<div class="simb-insp-kpi"><strong>' + (cat.matchedZopEur > 0 ? esc(fmtEur(cat.matchedZopEur)) : '—') + '</strong><span>Свързан ЗОП обем</span></div>' +
        '</div>' +
        '<div class="simb-insp-actions">' +
          (href ? '<a class="simb-insp-btn is-primary" href="' + esc(href) + '">Отвори модула →</a>' : '') +
          (u ? '<a class="simb-insp-btn" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">Източник ↗</a>' : '') +
        '</div>';
      bindInspectorActions(box);
      return;
    }

    // Default: Corporate entity
    var c = findCorp(id);
    if (!c) return;
    var badgesHtml = (c.radars || []).map(function (r) {
      return '<span class="' + badgeClass(r) + '">' + esc(displayBadge(r)) + '</span>';
    }).join('');
    var linkedPeople = getPeople().filter(function (pl) {
      return (pl.linkedEiks || []).indexOf(String(c.eik)) !== -1;
    });
    var pplItems = linkedPeople.slice(0, 12).map(function (pl) {
      return '<button type="button" class="simb-insp-item" data-jump-kind="person" data-jump-id="' + esc(pl.name) + '">' +
        '<strong>' + esc(pl.name) + '</strong> · <span class="mono">' + (pl.spheresCount || 0) + ' сфери</span>' +
        '</button>';
    }).join('');
    var namedFallback = (!linkedPeople.length && (c.namedPeople || []).length)
      ? (c.namedPeople || []).map(function (nm) { return '<div class="simb-insp-item">' + esc(nm) + '</div>'; }).join('')
      : '';
    var isunStr = (c.isunEur > 0 || c.isunSubEur > 0)
      ? fmtEur((c.isunEur || 0) + (c.isunSubEur || 0))
      : '—';
    var s1CntTxt = (c.singleOfferPct !== null && c.singleOfferPct !== undefined) ? (fmtPct(c.singleOfferPct) + ' бр.') : '—';
    var s1EurTxt = (c.singleOfferEurPct !== null && c.singleOfferEurPct !== undefined) ? (' · ' + fmtPct(c.singleOfferEurPct) + ' €') : '';
    var s1Label = '1 оф.: ' + s1CntTxt + s1EurTxt;
    box.innerHTML =
      '<span class="simb-inspector-kind">ФИРМА · ' + esc(c.radarsCount) + ' РАДАРА</span>' +
      '<h3 class="simb-inspector-name">' + esc(c.name) + '</h3>' +
      '<div class="simb-inspector-eik-row">' +
        '<span>ЕИК ' + esc(c.eik) + '</span>' +
        '<button type="button" class="simb-copy-btn" data-copy="' + esc(c.eik) + '">Копирай</button>' +
      '</div>' +
      '<div class="simb-insp-kpis">' +
        '<div class="simb-insp-kpi"><strong>' + esc(fmtEur(c.zopEur)) + '</strong><span>ЗОП (' + esc(s1Label) + ')</span></div>' +
        '<div class="simb-insp-kpi"><strong>' + esc(isunStr) + '</strong><span>ИСУН (изп./подизп.)</span></div>' +
      '</div>' +
      '<div class="simb-insp-section">' +
        '<div class="simb-insp-sec-lbl">Активни регистри (' + (c.radars || []).length + ')</div>' +
        '<div class="simb-badges">' + badgesHtml + '</div>' +
      '</div>' +
      ((pplItems || namedFallback)
        ? '<div class="simb-insp-section"><div class="simb-insp-sec-lbl">Свързани лица (ТР / АППК / ЗМИП)</div><div class="simb-insp-list">' + (pplItems || namedFallback) + '</div></div>'
        : '') +
      '<div class="simb-insp-actions">' +
        '<button type="button" class="simb-insp-btn is-primary" data-center-kind="corp" data-center-id="' + esc(c.eik) + '">Радиална карта</button>' +
        (c.hasFirmaPage ? '<a class="simb-insp-btn" href="firma/' + encodeURIComponent(c.eik) + '.html">Досие ↗</a>' : '') +
        '<a class="simb-insp-btn" href="https://portal.registryagency.bg/CR/Reports/ActiveConditionTabResult?uic=' + encodeURIComponent(c.eik) + '" target="_blank" rel="noopener noreferrer">ТР ↗</a>' +
      '</div>';
    bindInspectorActions(box);
  }

  function bindInspectorActions(box) {
    box.querySelectorAll('[data-copy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        copyText(btn.getAttribute('data-copy') || '', btn);
      });
    });

    box.querySelectorAll('[data-jump-kind]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        renderInspector(btn.getAttribute('data-jump-kind'), btn.getAttribute('data-jump-id'));
      });
    });

    box.querySelectorAll('[data-center-kind]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        state.radialCenter = {
          kind: btn.getAttribute('data-center-kind'),
          id: btn.getAttribute('data-center-id')
        };
        state.graphMode = 'radial';
        resetPanZoom();
        syncGraphModeButtons();
        activateTab('graph');
        renderGraph();
      });
    });

    box.querySelectorAll('[data-filter-radar]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        setRadarFilter(btn.getAttribute('data-filter-radar') || '');
        applyFilters();
        activateTab('corps');
      });
    });
    if (state.userInteracted) flashInspector(box);
  }

  // ==========================================================================
  // 3-MODE INTERACTIVE SYMBIOSIS GRAPH
  // ==========================================================================
  function resetPanZoom() {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
  }

  function syncGraphModeButtons() {
    document.querySelectorAll('.simb-seg-btn[data-graph-mode]').forEach(function (b) {
      var active = b.getAttribute('data-graph-mode') === state.graphMode;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function syncZoomControls() {
    var isMatrix = state.graphMode === 'matrix';
    ['simbZoomIn', 'simbZoomOut', 'simbZoomReset'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.disabled = isMatrix;
    });
    var zLabel = document.getElementById('simbZoomLbl');
    if (zLabel) zLabel.textContent = isMatrix ? '—' : (Math.round(state.zoom * 100) + '%');
  }

  function applyTransform() {
    var g = document.getElementById('simbGraphViewport');
    if (g) {
      g.setAttribute('transform', 'translate(' + state.panX.toFixed(1) + ',' + state.panY.toFixed(1) + ') scale(' + state.zoom.toFixed(3) + ')');
    }
    syncZoomControls();
  }

  function renderGraph() {
    var stage = document.getElementById('simbGraphStage');
    var statEl = document.getElementById('simbGraphStats');
    if (!stage || !state.data) return;

    state.dragging = false;
    state.activeSvg = null;
    syncZoomControls();
    if (state.graphMode === 'matrix') {
      stage.classList.add('is-matrix');
      renderMatrixView(stage, statEl);
      return;
    }

    stage.classList.remove('is-matrix');
    if (state.graphMode === 'radial') {
      renderRadialGraph(stage, statEl);
    } else {
      renderFlowGraph(stage, statEl);
    }
  }

  function attachHoverHighlight(svg) {
    var nodes = svg.querySelectorAll('.simb-g-node[data-nid]');
    var edges = svg.querySelectorAll('.simb-g-edge[data-from]');

    function clearHover() {
      nodes.forEach(function (n) { n.classList.remove('is-dim'); });
      edges.forEach(function (e) { e.classList.remove('is-dim', 'is-hot'); });
    }

    nodes.forEach(function (n) {
      var nid = n.getAttribute('data-nid');
      n.addEventListener('mouseenter', function () {
        var connected = {};
        connected[nid] = true;
        edges.forEach(function (e) {
          var f = e.getAttribute('data-from');
          var t = e.getAttribute('data-to');
          if (f === nid || t === nid) {
            connected[f] = true;
            connected[t] = true;
            e.classList.add('is-hot');
            e.classList.remove('is-dim');
          } else {
            e.classList.add('is-dim');
            e.classList.remove('is-hot');
          }
        });
        nodes.forEach(function (other) {
          other.classList.toggle('is-dim', !connected[other.getAttribute('data-nid')]);
        });
      });
      n.addEventListener('mouseleave', clearHover);
      n.addEventListener('click', function (ev) {
        if (state.dragMoved) return;
        ev.stopPropagation();
        var k = n.getAttribute('data-kind');
        var id = n.getAttribute('data-id');
        if (k && id) {
          state.userInteracted = true;
          renderInspector(k, id);
          svg.querySelectorAll('.simb-g-node').forEach(function (x) {
            x.classList.toggle('is-selected', x === n);
          });
        }
      });
      n.addEventListener('dblclick', function (ev) {
        ev.stopPropagation();
        var k = n.getAttribute('data-kind');
        var id = n.getAttribute('data-id');
        if (k && id) {
          state.userInteracted = true;
          state.radialCenter = { kind: k, id: id };
          state.graphMode = 'radial';
          resetPanZoom();
          syncGraphModeButtons();
          renderGraph();
        }
      });
      n.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          var k = n.getAttribute('data-kind');
          var id = n.getAttribute('data-id');
          if (k && id) {
            state.userInteracted = true;
            renderInspector(k, id);
          }
        }
      });
    });

    // Panning (move/up tracked globally on window so releasing outside never sticks)
    svg.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      state.dragging = true;
      state.activeSvg = svg;
      state.dragMoved = false;
      state.dragStartX = ev.clientX;
      state.dragStartY = ev.clientY;
      state.origPanX = state.panX;
      state.origPanY = state.panY;
    });
    svg.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var delta = ev.deltaY < 0 ? 1.12 : 0.89;
      state.zoom = Math.max(0.6, Math.min(2.4, state.zoom * delta));
      applyTransform();
    }, { passive: false });
  }

  function renderFlowGraph(stage, statEl) {
    var corpsPool = filteredCorps().slice().sort(function (a, b) {
      return (b.radarsCount - a.radarsCount) || ((b.zopEur || 0) - (a.zopEur || 0));
    });
    var topCorps = corpsPool.slice(0, state.graphTopN);
    if (!topCorps.length) {
      stage.innerHTML = '<div class="simb-empty-state" style="margin:24px;">Няма фирми, отговарящи на текущите филтри. Нулирайте филтъра от лявата лента.</div>';
      return;
    }

    // Collect radars linked to topCorps (ranked by count)
    var rCounts = {};
    topCorps.forEach(function (c) {
      (c.radars || []).forEach(function (r) {
        rCounts[r] = (rCounts[r] || 0) + 1;
      });
    });
    var radars = Object.keys(rCounts).sort(function (a, b) { return rCounts[b] - rCounts[a]; }).slice(0, 12);
    var radarSet = {};
    radars.forEach(function (r) { radarSet[r] = true; });

    // Collect people linked to topCorps first, then highest-sphere multi-role people
    var corpEikSet = {};
    topCorps.forEach(function (c) { corpEikSet[String(c.eik)] = true; });
    var allPeople = filteredPeople().slice();
    var linkedFirst = allPeople.filter(function (p) {
      return (p.linkedEiks || []).some(function (e) { return corpEikSet[String(e)]; });
    });
    var others = allPeople.filter(function (p) {
      return !(p.linkedEiks || []).some(function (e) { return corpEikSet[String(e)]; });
    }).sort(function (a, b) {
      return ((b.spheresCount || 0) - (a.spheresCount || 0)) || ((b.linkedZopEur || 0) - (a.linkedZopEur || 0));
    });
    var topPeople = linkedFirst.concat(others).slice(0, Math.min(12, Math.max(8, Math.round(state.graphTopN * 0.7))));
    var linkedCount = topPeople.filter(function (p) {
      return (p.linkedEiks || []).some(function (e) { return corpEikSet[String(e)]; });
    }).length;
    var hasUnlinked = linkedCount > 0 && linkedCount < topPeople.length;

    var W = 1060;
    var H = Math.max(540, Math.max(radars.length * 40, topCorps.length * 33, topPeople.length * 40 + (hasUnlinked ? 62 : 0)) + 88);
    var col1X = 116;
    var col2X = 530;
    var col3X = 940;

    function yPos(i, n) {
      if (n <= 1) return H / 2;
      var top = 62;
      var bot = H - 34;
      return top + (i * (bot - top)) / (n - 1);
    }

    var rPos = {};
    radars.forEach(function (r, i) { rPos[r] = { x: col1X + 102, y: yPos(i, radars.length), cy: yPos(i, radars.length) }; });
    var cPos = {};
    topCorps.forEach(function (c, i) { cPos[c.eik] = { x: col2X, y: yPos(i, topCorps.length) }; });
    var pPos = {};
    var dividerLineY = 0;
    var dividerTextY = 0;
    if (hasUnlinked) {
      var nL = linkedCount;
      var nU = topPeople.length - nL;
      var topY = 62;
      var botY = H - 34;
      var dividerGap = 62;
      var lastLinkedY = topY;
      var uTop = topY + dividerGap;
      if (nL === 1 && nU === 1) {
        lastLinkedY = H / 2 - dividerGap / 2;
        uTop = H / 2 + dividerGap / 2;
        pPos[topPeople[0].name] = { x: col3X - 106, y: lastLinkedY };
        pPos[topPeople[1].name] = { x: col3X - 106, y: uTop };
      } else {
        var lSteps = Math.max(0, nL - 1);
        var uSteps = Math.max(0, nU - 1);
        var totalSteps = Math.max(1, lSteps + uSteps);
        var span = Math.max(0, (botY - topY) - dividerGap);
        var lSpan = (lSteps / totalSteps) * span;
        for (var li = 0; li < nL; li++) {
          pPos[topPeople[li].name] = { x: col3X - 106, y: nL === 1 ? topY : (topY + (li * lSpan) / lSteps) };
        }
        lastLinkedY = topY + lSpan;
        uTop = lastLinkedY + dividerGap;
        for (var ui = 0; ui < nU; ui++) {
          pPos[topPeople[nL + ui].name] = { x: col3X - 106, y: nU === 1 ? uTop : (uTop + (ui * (botY - uTop)) / uSteps) };
        }
      }
      dividerLineY = lastLinkedY + 24;
      dividerTextY = lastLinkedY + 37;
    } else {
      topPeople.forEach(function (p, i) { pPos[p.name] = { x: col3X - 106, y: yPos(i, topPeople.length) }; });
    }

    var edgesSvg = '';
    var edgeCount = 0;

    // Edges: Radar -> Corp
    topCorps.forEach(function (c) {
      var cp = cPos[c.eik];
      (c.radars || []).forEach(function (r) {
        if (!radarSet[r]) return;
        var rp = rPos[r];
        var isAlert = /заличен|невал|адфи|запор/i.test(r);
        var stroke = isAlert ? 'var(--crimson)' : 'var(--teal)';
        var mx = (rp.x + (cp.x - 123)) / 2;
        edgesSvg += '<path class="simb-g-edge" data-from="r:' + esc(r) + '" data-to="c:' + esc(c.eik) + '" ' +
          'd="M' + rp.x + ',' + rp.y.toFixed(1) + ' C' + mx.toFixed(1) + ',' + rp.y.toFixed(1) + ' ' + mx.toFixed(1) + ',' + cp.y.toFixed(1) + ' ' + (cp.x - 123) + ',' + cp.y.toFixed(1) + '" ' +
          'stroke="' + stroke + '" stroke-opacity="' + (isAlert ? '0.48' : '0.28') + '" stroke-width="' + (isAlert ? '1.8' : '1.3') + '"/>';
        edgeCount++;
      });
    });

    // Edges: Corp -> Person (direct EIK link OR sphere match indicator for 3-sphere bridges)
    topPeople.forEach(function (p) {
      var pp = pPos[p.name];
      var linked = false;
      (p.linkedEiks || []).forEach(function (eik) {
        if (cPos[eik]) {
          var cp = cPos[eik];
          var mx = ((cp.x + 123) + pp.x) / 2;
          edgesSvg += '<path class="simb-g-edge" data-from="c:' + esc(eik) + '" data-to="p:' + esc(p.name) + '" ' +
            'd="M' + (cp.x + 123) + ',' + cp.y.toFixed(1) + ' C' + mx.toFixed(1) + ',' + cp.y.toFixed(1) + ' ' + mx.toFixed(1) + ',' + pp.y.toFixed(1) + ' ' + pp.x + ',' + pp.y.toFixed(1) + '" ' +
            'stroke="var(--ochre)" stroke-opacity="0.72" stroke-width="2.2"/>';
          linked = true;
          edgeCount++;
        }
      });
      if (!linked && (p.spheres || []).indexOf('АППК Държавен борд') !== -1) {
        topCorps.forEach(function (c) {
          if ((c.radars || []).indexOf('АППК Държавно предпр.') !== -1 && (c.namedPeople || []).indexOf(p.name) !== -1) {
            var cp2 = cPos[c.eik];
            var mx2 = ((cp2.x + 123) + pp.x) / 2;
            edgesSvg += '<path class="simb-g-edge" data-from="c:' + esc(c.eik) + '" data-to="p:' + esc(p.name) + '" ' +
              'd="M' + (cp2.x + 123) + ',' + cp2.y.toFixed(1) + ' C' + mx2.toFixed(1) + ',' + cp2.y.toFixed(1) + ' ' + mx2.toFixed(1) + ',' + pp.y.toFixed(1) + ' ' + pp.x + ',' + pp.y.toFixed(1) + '" ' +
              'stroke="var(--simb-purple)" stroke-opacity="0.6" stroke-dasharray="4 3" stroke-width="1.8"/>';
            edgeCount++;
          }
        });
      }
    });

    // Nodes: Column 1 (Radars)
    var nodesSvg = '';
    radars.forEach(function (r) {
      var rp = rPos[r];
      var isAlert = /заличен|невал|адфи|запор/i.test(r);
      var fill = isAlert ? 'var(--crimson-bg)' : 'var(--teal-bg)';
      var stroke = isAlert ? 'var(--crimson)' : 'var(--teal)';
      nodesSvg += '<g class="simb-g-node" tabindex="0" data-nid="r:' + esc(r) + '" data-kind="radar" data-id="' + esc(r) + '">' +
        '<title>' + esc(r) + ' (' + rCounts[r] + ' фирми в среза)</title>' +
        '<rect class="g-shape" x="' + (col1X - 102) + '" y="' + (rp.cy - 13).toFixed(1) + '" width="204" height="26" rx="5" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.4"/>' +
        '<text class="simb-g-label" x="' + (col1X - 94) + '" y="' + (rp.cy + 3.5).toFixed(1) + '" font-size="10.2" font-weight="600">' + esc(trunc(shortLabel(r), 20)) + '</text>' +
        '<text class="simb-g-sub" x="' + (col1X + 94) + '" y="' + (rp.cy + 3.5).toFixed(1) + '" font-size="9.5" text-anchor="end">' + rCounts[r] + '</text>' +
        '</g>';
    });

    // Nodes: Column 2 (Companies)
    topCorps.forEach(function (c) {
      var cp = cPos[c.eik];
      var isCritical = c.radarsCount >= 5 || (c.radars || []).some(function (r) { return /VIES|запор/i.test(r); });
      var fill = isCritical ? 'var(--crimson-bg)' : 'var(--simb-card-bg)';
      var stroke = isCritical ? 'var(--crimson)' : 'var(--simb-blue)';
      var sel = (state.selected.kind === 'corp' && state.selected.id === String(c.eik)) ? ' is-selected' : '';
      nodesSvg += '<g class="simb-g-node' + sel + '" tabindex="0" data-nid="c:' + esc(c.eik) + '" data-kind="corp" data-id="' + esc(c.eik) + '">' +
        '<title>' + esc(c.name) + ' · ЕИК ' + esc(c.eik) + ' · ' + c.radarsCount + ' радара · ' + esc(fmtEur(c.zopEur)) + '</title>' +
        '<rect class="g-shape" x="' + (cp.x - 123) + '" y="' + (cp.y - 12.5).toFixed(1) + '" width="246" height="25" rx="12" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.5"/>' +
        '<text class="simb-g-label" x="' + (cp.x - 112) + '" y="' + (cp.y + 3.5).toFixed(1) + '" font-size="10" font-weight="600">' + esc(trunc(shortCorpLabel(c.name), 23)) + '</text>' +
        '<text class="simb-g-sub" x="' + (cp.x + 112) + '" y="' + (cp.y + 3.5).toFixed(1) + '" font-size="9" font-weight="700" text-anchor="end">' + c.radarsCount + ' рег.</text>' +
        '</g>';
    });

    if (hasUnlinked) {
      nodesSvg += '<line x1="' + (col3X - 102) + '" y1="' + dividerLineY.toFixed(1) + '" x2="' + (col3X + 102) + '" y2="' + dividerLineY.toFixed(1) + '" stroke="var(--rule-soft)" stroke-dasharray="3 3"/>' +
        '<rect x="' + (col3X - 92) + '" y="' + (dividerTextY - 9).toFixed(1) + '" width="184" height="12" rx="3" fill="var(--simb-canvas-bg)"/>' +
        '<text class="simb-g-divider-lbl" x="' + col3X + '" y="' + dividerTextY.toFixed(1) + '" text-anchor="middle">3-СФЕРНИ (ИЗВЪН ТОП СРЕЗА)</text>';
    }

    // Nodes: Column 3 (People)
    topPeople.forEach(function (p, idx) {
      var pp = pPos[p.name];
      var sel = (state.selected.kind === 'person' && state.selected.id === p.name) ? ' is-selected' : '';
      var isUnlinked = hasUnlinked && idx >= linkedCount;
      nodesSvg += '<g class="simb-g-node' + sel + (isUnlinked ? ' is-unlinked' : '') + '" tabindex="0" data-nid="p:' + esc(p.name) + '" data-kind="person" data-id="' + esc(p.name) + '">' +
        '<title>' + esc(p.name) + ' · ' + (p.spheresCount || 0) + ' сфери · ' + esc(fmtEur(p.linkedZopEur)) + (isUnlinked ? ' (извън текущия топ срез; двоен клик за радиална карта)' : '') + '</title>' +
        '<rect class="g-shape" x="' + pp.x + '" y="' + (pp.y - 13).toFixed(1) + '" width="214" height="26" rx="6" fill="var(--simb-purple-bg)" stroke="var(--simb-purple)" stroke-width="1.4"/>' +
        '<text class="simb-g-label" x="' + (pp.x + 8) + '" y="' + (pp.y + 3.5).toFixed(1) + '" font-size="9.9" font-weight="600">' + esc(trunc(p.name, 22)) + '</text>' +
        '<text class="simb-g-sub" x="' + (pp.x + 204) + '" y="' + (pp.y + 3.5).toFixed(1) + '" font-size="9" text-anchor="end">' + (p.spheresCount || 0) + ' сф.</text>' +
        '</g>';
    });

    stage.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Слоест граф на симбиозата между публични регистри, фирми и лица">' +
        '<g id="simbGraphViewport">' +
          '<text class="simb-g-col-hdr" x="' + col1X + '" y="28" text-anchor="middle">1. РАДАРНИ РЕГИСТРИ (' + radars.length + ')</text>' +
          '<text class="simb-g-col-hdr" x="' + col2X + '" y="28" text-anchor="middle">2. МУЛТИ-РАДАРНИ ФИРМИ (' + topCorps.length + ')</text>' +
          '<text class="simb-g-col-hdr" x="' + col3X + '" y="28" text-anchor="middle">3. КРЪСТОСАНИ ЛИЦА (' + topPeople.length + ')</text>' +
          '<line x1="' + col1X + '" y1="38" x2="' + col1X + '" y2="' + (H - 12) + '" stroke="var(--rule-soft)" stroke-dasharray="3 4"/>' +
          '<line x1="' + col2X + '" y1="38" x2="' + col2X + '" y2="' + (H - 12) + '" stroke="var(--rule-soft)" stroke-dasharray="3 4"/>' +
          '<line x1="' + col3X + '" y1="38" x2="' + col3X + '" y2="' + (H - 12) + '" stroke="var(--rule-soft)" stroke-dasharray="3 4"/>' +
          edgesSvg + nodesSvg +
        '</g>' +
      '</svg>';

    applyTransform();
    attachHoverHighlight(stage.querySelector('svg'));
    if (statEl) {
      var totZop = topCorps.reduce(function (a, c) { return a + Number(c.zopEur || 0); }, 0);
      statEl.innerHTML =
        '<div class="simb-mini-stat"><strong>' + (radars.length + topCorps.length + topPeople.length) + '</strong><span>Видими възела (3 слоя)</span></div>' +
        '<div class="simb-mini-stat"><strong>' + edgeCount + '</strong><span>Документирани връзки</span></div>' +
        '<div class="simb-mini-stat"><strong>' + esc(fmtEur(totZop)) + '</strong><span>ЗОП обем в графа</span></div>';
    }
  }

  function renderRadialGraph(stage, statEl) {
    var center = state.radialCenter || state.selected;
    var cObj = center.kind === 'corp' ? findCorp(center.id) : null;
    var pObj = center.kind === 'person' ? findPerson(center.id) : null;
    var rKey = center.kind === 'radar' ? center.id : null;

    if (!cObj && !pObj && !rKey) {
      cObj = getCorps()[0];
      center = { kind: 'corp', id: cObj ? cObj.eik : '' };
    }

    var ring1 = [];
    var ring2 = [];
    var centerTitle = '';
    var centerSub = '';
    var centerKind = center.kind;
    var centerId = center.id;

    if (cObj) {
      centerTitle = cObj.name;
      centerSub = cObj.radarsCount + ' радара · ' + fmtEur(cObj.zopEur);
      (cObj.radars || []).forEach(function (r) {
        ring1.push({ nid: 'r:' + r, kind: 'radar', id: r, label: shortLabel(r), sub: 'Регистър', tone: /заличен|невал|адфи|запор/i.test(r) ? 'red' : 'teal' });
      });
      getPeople().forEach(function (p) {
        if ((p.linkedEiks || []).indexOf(String(cObj.eik)) !== -1) {
          ring1.push({ nid: 'p:' + p.name, kind: 'person', id: p.name, label: p.name, sub: (p.spheresCount || 0) + ' сфери', tone: 'purple' });
        }
      });
      // Ring 2: peer companies sharing >=3 radars with cObj
      var cSet = {};
      (cObj.radars || []).forEach(function (r) { cSet[r] = true; });
      getCorps().filter(function (o) { return o.eik !== cObj.eik; })
        .map(function (o) {
          var shared = (o.radars || []).filter(function (r) { return cSet[r]; });
          return { corp: o, shared: shared };
        })
        .filter(function (x) { return x.shared.length >= 2; })
        .sort(function (a, b) { return b.shared.length - a.shared.length || (b.corp.zopEur || 0) - (a.corp.zopEur || 0); })
        .slice(0, 10)
        .forEach(function (x) {
          ring2.push({
            nid: 'c:' + x.corp.eik,
            kind: 'corp',
            id: x.corp.eik,
            label: x.corp.name,
            sub: x.shared.length + ' общи рег.',
            tone: 'blue',
            via: x.shared.map(function (r) { return 'r:' + r; })
          });
        });
    } else if (pObj) {
      centerTitle = pObj.name;
      centerSub = (pObj.spheresCount || 0) + ' сфери · ' + fmtEur(pObj.linkedZopEur);
      (pObj.spheres || []).forEach(function (sp) {
        ring1.push({ nid: 'r:' + sp, kind: 'radar', id: sp, label: shortLabel(sp), sub: 'Сфера', tone: 'amber' });
      });
      (pObj.linkedEiks || []).forEach(function (eik) {
        var linked = findCorp(eik);
        ring1.push({
          nid: 'c:' + eik,
          kind: linked ? 'corp' : 'person',
          id: linked ? eik : pObj.name,
          label: linked ? linked.name : ('ЕИК ' + eik),
          sub: linked ? (linked.radarsCount + ' рег.') : 'ТР/АППК',
          tone: 'blue'
        });
      });
      getPeople().filter(function (o) {
        return o.name !== pObj.name && (o.linkedEiks || []).some(function (e) { return (pObj.linkedEiks || []).indexOf(e) !== -1; });
      }).slice(0, 8).forEach(function (o) {
        var sharedE = (o.linkedEiks || []).filter(function (e) { return (pObj.linkedEiks || []).indexOf(e) !== -1; });
        ring2.push({
          nid: 'p:' + o.name,
          kind: 'person',
          id: o.name,
          label: o.name,
          sub: 'Общ ЕИК',
          tone: 'purple',
          via: sharedE.map(function (e) { return 'c:' + e; })
        });
      });
    } else if (rKey) {
      centerTitle = displayBadge(rKey);
      var mCorps = getCorps().filter(function (c) { return (c.radars || []).indexOf(rKey) !== -1; }).sort(function (a, b) { return (b.zopEur || 0) - (a.zopEur || 0); });
      centerSub = mCorps.length + ' фирми в среза';
      mCorps.slice(0, 12).forEach(function (c) {
        ring1.push({ nid: 'c:' + c.eik, kind: 'corp', id: c.eik, label: c.name, sub: c.radarsCount + ' рег.', tone: c.radarsCount >= 5 ? 'red' : 'blue' });
      });
      var peerRadars = {};
      mCorps.forEach(function (c) {
        (c.radars || []).forEach(function (r) {
          if (r !== rKey) peerRadars[r] = (peerRadars[r] || 0) + 1;
        });
      });
      Object.keys(peerRadars).sort(function (a, b) { return peerRadars[b] - peerRadars[a]; }).slice(0, 8).forEach(function (pr) {
        var via = mCorps.slice(0, 12).filter(function (c) { return (c.radars || []).indexOf(pr) !== -1; }).map(function (c) { return 'c:' + c.eik; });
        ring2.push({ nid: 'r:' + pr, kind: 'radar', id: pr, label: shortLabel(pr), sub: peerRadars[pr] + ' общи', tone: 'teal', via: via });
      });
    }

    if (ring1.length > 14) ring1 = ring1.slice(0, 14);
    var n1 = ring1.length;
    var n2 = ring2.length;
    var W = 1060, H = 620, CY = 324;
    var RX1 = 192, RY1 = 148, RX2 = 388, RY2 = 250;
    var r2Offset = 0.22;
    if (n1 > 8 && n1 <= 10) {
      W = 1160;
      H = 680;
      CY = 356;
      RX1 = 254;
      RY1 = 176;
      RX2 = 464;
      RY2 = 286;
      r2Offset = n2 > 0 ? Math.PI / n2 : 0;
    } else if (n1 > 10) {
      RX1 = n1 >= 13 ? 350 : 308;
      RY1 = n1 >= 13 ? 212 : 196;
      RX2 = RX1 + 168;
      RY2 = RY1 + 106;
      W = 2 * (RX2 + 86);
      CY = 36 + RY2 + 24;
      H = CY + RY2 + 44;
      r2Offset = n2 > 0 ? Math.PI / n2 : 0;
    }
    var CX = W / 2;
    var pos = { 'CENTER': { x: CX, y: CY } };

    ring1.forEach(function (n, i) {
      var ang = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, n1);
      pos[n.nid] = { x: CX + RX1 * Math.cos(ang), y: CY + RY1 * Math.sin(ang) };
    });
    ring2.forEach(function (n, i) {
      var ang = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, n2) + r2Offset;
      pos[n.nid] = { x: CX + RX2 * Math.cos(ang), y: CY + RY2 * Math.sin(ang) };
    });

    function toneColors(tone) {
      if (tone === 'red') return { fill: 'var(--crimson-bg)', stroke: 'var(--crimson)' };
      if (tone === 'teal') return { fill: 'var(--teal-bg)', stroke: 'var(--teal)' };
      if (tone === 'purple') return { fill: 'var(--simb-purple-bg)', stroke: 'var(--simb-purple)' };
      if (tone === 'amber') return { fill: 'var(--ochre-bg)', stroke: 'var(--ochre)' };
      return { fill: 'var(--simb-blue-bg)', stroke: 'var(--simb-blue)' };
    }

    function wrapCenterTitle(title) {
      var s = shortCorpLabel(title);
      if (s.length <= 15) return [s];
      var words = s.split(/\s+/);
      var l1 = '';
      var l2 = '';
      var overflowed = false;
      for (var wi = 0; wi < words.length; wi++) {
        var cand = l1 ? (l1 + ' ' + words[wi]) : words[wi];
        if (!overflowed && (cand.length <= 15 || !l1)) l1 = cand;
        else {
          overflowed = true;
          l2 = l2 ? (l2 + ' ' + words[wi]) : words[wi];
        }
      }
      return l2 ? [trunc(l1, 15), trunc(l2, 16)] : [trunc(l1, 15)];
    }

    var edgesSvg = '';
    var eCount = 0;
    ring1.forEach(function (n) {
      var p = pos[n.nid];
      edgesSvg += '<line class="simb-g-edge" data-from="CENTER" data-to="' + esc(n.nid) + '" x1="' + CX + '" y1="' + CY + '" x2="' + p.x.toFixed(1) + '" y2="' + p.y.toFixed(1) + '" stroke="' + toneColors(n.tone).stroke + '" stroke-opacity="0.5" stroke-width="2"/>';
      eCount++;
    });
    ring2.forEach(function (n) {
      var p2 = pos[n.nid];
      (n.via || []).slice(0, 3).forEach(function (v) {
        if (!pos[v]) return;
        edgesSvg += '<line class="simb-g-edge" data-from="' + esc(v) + '" data-to="' + esc(n.nid) + '" x1="' + pos[v].x.toFixed(1) + '" y1="' + pos[v].y.toFixed(1) + '" x2="' + p2.x.toFixed(1) + '" y2="' + p2.y.toFixed(1) + '" stroke="var(--ink-muted)" stroke-opacity="0.28" stroke-dasharray="3 3" stroke-width="1.2"/>';
        eCount++;
      });
    });

    var nodesSvg = '';
    ring2.forEach(function (n) {
      var p = pos[n.nid];
      var tc = toneColors(n.tone);
      nodesSvg += '<g class="simb-g-node" tabindex="0" data-nid="' + esc(n.nid) + '" data-kind="' + esc(n.kind) + '" data-id="' + esc(n.id) + '">' +
        '<title>' + esc(n.label) + ' · ' + esc(n.sub) + ' (двоен клик за център)</title>' +
        '<rect class="g-shape" x="' + (p.x - 69).toFixed(1) + '" y="' + (p.y - 16.5).toFixed(1) + '" width="138" height="33" rx="6" fill="' + tc.fill + '" stroke="' + tc.stroke + '" stroke-width="1.3"/>' +
        '<text class="simb-g-label" x="' + p.x.toFixed(1) + '" y="' + (p.y - 1).toFixed(1) + '" font-size="9.1" font-weight="600" text-anchor="middle">' + esc(trunc(shortCorpLabel(n.label), 18)) + '</text>' +
        '<text class="simb-g-sub" x="' + p.x.toFixed(1) + '" y="' + (p.y + 11).toFixed(1) + '" font-size="8.2" text-anchor="middle">' + esc(n.sub) + '</text>' +
        '</g>';
    });
    ring1.forEach(function (n) {
      var p = pos[n.nid];
      var tc = toneColors(n.tone);
      nodesSvg += '<g class="simb-g-node" tabindex="0" data-nid="' + esc(n.nid) + '" data-kind="' + esc(n.kind) + '" data-id="' + esc(n.id) + '">' +
        '<title>' + esc(n.label) + ' · ' + esc(n.sub) + ' (двоен клик за център)</title>' +
        '<rect class="g-shape" x="' + (p.x - 71).toFixed(1) + '" y="' + (p.y - 17).toFixed(1) + '" width="142" height="34" rx="14" fill="var(--simb-card-bg)" stroke="' + tc.stroke + '" stroke-width="1.8"/>' +
        '<text class="simb-g-label" x="' + p.x.toFixed(1) + '" y="' + (p.y - 1).toFixed(1) + '" font-size="9.2" font-weight="700" text-anchor="middle">' + esc(trunc(shortCorpLabel(n.label), 18)) + '</text>' +
        '<text class="simb-g-sub" x="' + p.x.toFixed(1) + '" y="' + (p.y + 11).toFixed(1) + '" font-size="8.3" text-anchor="middle">' + esc(n.sub) + '</text>' +
        '</g>';
    });

    // Center hub (2-line wrap fits comfortably inside r=68)
    var cLines = wrapCenterTitle(centerTitle);
    var cTextSvg = cLines.length === 2
      ? '<text class="simb-g-label" x="' + CX + '" y="' + (CY - 14) + '" font-size="10.4" font-weight="700" text-anchor="middle">' +
          '<tspan x="' + CX + '" dy="0">' + esc(cLines[0]) + '</tspan>' +
          '<tspan x="' + CX + '" dy="13">' + esc(cLines[1]) + '</tspan>' +
        '</text>' +
        '<text class="simb-g-sub" x="' + CX + '" y="' + (CY + 20) + '" font-size="8.8" text-anchor="middle">' + esc(trunc(centerSub, 21)) + '</text>'
      : '<text class="simb-g-label" x="' + CX + '" y="' + (CY - 5) + '" font-size="10.8" font-weight="700" text-anchor="middle">' + esc(cLines[0]) + '</text>' +
        '<text class="simb-g-sub" x="' + CX + '" y="' + (CY + 13) + '" font-size="8.8" text-anchor="middle">' + esc(trunc(centerSub, 21)) + '</text>';
    nodesSvg += '<g class="simb-g-node is-selected" tabindex="0" data-nid="CENTER" data-kind="' + esc(centerKind) + '" data-id="' + esc(centerId) + '">' +
      '<title>' + esc(centerTitle) + ' — ' + esc(centerSub) + '</title>' +
      '<circle class="g-shape" cx="' + CX + '" cy="' + CY + '" r="68" fill="var(--crimson-bg)" stroke="var(--crimson)" stroke-width="2.6"/>' +
      cTextSvg +
      '</g>';

    stage.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Радиална карта на връзките около ' + esc(centerTitle) + '">' +
        '<g id="simbGraphViewport">' +
          '<ellipse cx="' + CX + '" cy="' + CY + '" rx="' + RX1 + '" ry="' + RY1 + '" fill="none" stroke="var(--rule-soft)" stroke-dasharray="4 5"/>' +
          '<ellipse cx="' + CX + '" cy="' + CY + '" rx="' + RX2 + '" ry="' + RY2 + '" fill="none" stroke="var(--rule-soft)" stroke-dasharray="4 5"/>' +
          '<text class="simb-g-col-hdr" x="' + CX + '" y="24" text-anchor="middle">ЦЕНТЪР: ФОКУС · ВЪТРЕШЕН ПРЪСТЕН: ПРЕКИ ВРЪЗКИ · ВЪНШЕН ПРЪСТЕН: СВЪРЗАНИ ХЪБОВЕ (ДВОЕН КЛИК = ЦЕНТЪР)</text>' +
          edgesSvg + nodesSvg +
        '</g>' +
      '</svg>';

    applyTransform();
    attachHoverHighlight(stage.querySelector('svg'));
    if (statEl) {
      statEl.innerHTML =
        '<div class="simb-mini-stat"><strong>' + esc(trunc(centerTitle, 24)) + '</strong><span>Централен фокус</span></div>' +
        '<div class="simb-mini-stat"><strong>' + ring1.length + ' / ' + ring2.length + '</strong><span>Преки / вторични възли</span></div>' +
        '<div class="simb-mini-stat"><strong>' + eCount + '</strong><span>Картографирани връзки</span></div>';
    }
  }

  function renderMatrixView(stage, statEl) {
    var corps = filteredCorps();
    var rCount = {};
    corps.forEach(function (c) {
      (c.radars || []).forEach(function (r) { rCount[r] = (rCount[r] || 0) + 1; });
    });
    var topR = Object.keys(rCount).sort(function (a, b) { return rCount[b] - rCount[a]; }).slice(0, 10);
    if (!topR.length) {
      stage.innerHTML = '<div class="simb-empty-state">Няма данни за матрицата при текущите филтри.</div>';
      return;
    }

    var pairMap = {};
    var maxOffDiag = 1;
    topR.forEach(function (a) {
      pairMap[a] = {};
      topR.forEach(function (b) { pairMap[a][b] = []; });
    });
    corps.forEach(function (c) {
      var rs = (c.radars || []).filter(function (r) { return pairMap[r]; });
      for (var i = 0; i < rs.length; i++) {
        for (var j = 0; j < rs.length; j++) {
          pairMap[rs[i]][rs[j]].push(c);
          if (i !== j && pairMap[rs[i]][rs[j]].length > maxOffDiag) {
            maxOffDiag = pairMap[rs[i]][rs[j]].length;
          }
        }
      }
    });

    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    var baseRgb = isDark ? [185, 28, 28] : [153, 27, 27];
    var canvasRgb = isDark ? [18, 17, 15] : [252, 250, 246];
    var lightInk = { rgb: [255, 255, 255], hex: '#ffffff' };
    var darkInk = { rgb: [23, 21, 17], hex: '#171511' };
    var darkModeLightInk = { rgb: [244, 241, 234], hex: '#f4f1ea' };
    var darkModeDarkInk = { rgb: [17, 16, 14], hex: '#11100e' };
    var html = '<table class="simb-matrix-table"><thead><tr><th>Регистър ↓ / →</th>' +
      topR.map(function (r) { return '<th title="' + esc(r) + '">' + esc(trunc(shortLabel(r), 12)) + '</th>'; }).join('') +
      '</tr></thead><tbody>';

    topR.forEach(function (a, ia) {
      html += '<tr><th class="is-row-hdr" title="' + esc(a) + '">' + esc(shortLabel(a)) + '</th>';
      topR.forEach(function (b, ib) {
        var list = pairMap[a][b];
        var cnt = list.length;
        var diag = ia === ib;
        var alpha = diag ? 0.14 : (cnt === 0 ? 0 : Math.min(0.92, 0.16 + (cnt / maxOffDiag) * 0.76));
        var bg = diag
          ? (isDark ? 'rgba(148,163,184,0.18)' : 'rgba(23,21,17,0.08)')
          : (cnt === 0 ? 'transparent' : ('rgba(' + baseRgb[0] + ',' + baseRgb[1] + ',' + baseRgb[2] + ',' + alpha.toFixed(2) + ')'));
        var color = (diag || cnt === 0)
          ? 'var(--ink)'
          : (isDark
              ? bestTextColor(baseRgb, alpha, canvasRgb, darkModeLightInk, darkModeDarkInk)
              : bestTextColor(baseRgb, alpha, canvasRgb, lightInk, darkInk));
        html += '<td class="simb-matrix-cell' + (diag ? ' is-diag' : '') + '" style="background:' + bg + ';color:' + color + ';">' +
          '<button type="button" data-ra="' + esc(a) + '" data-rb="' + esc(b) + '" title="' + esc(shortLabel(a)) + (diag ? '' : (' × ' + esc(shortLabel(b)))) + ': ' + cnt + ' фирми">' +
          (cnt || '·') + '</button></td>';
      });
      html += '</tr>';
    });
    html += '</tbody></table>';
    stage.innerHTML = html;

    stage.querySelectorAll('button[data-ra]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        var ra = btn.getAttribute('data-ra');
        var rb = btn.getAttribute('data-rb');
        if (ra === rb) {
          renderInspector('radar', ra);
          return;
        }
        var shared = (pairMap[ra] && pairMap[ra][rb]) || [];
        var eur = shared.reduce(function (s, c) { return s + Number(c.zopEur || 0); }, 0);
        renderInspector('pair', ra + '|' + rb, { rA: ra, rB: rb, corps: shared, totalEur: eur });
      });
    });

    if (statEl) {
      statEl.innerHTML =
        '<div class="simb-mini-stat"><strong>' + topR.length + '×' + topR.length + '</strong><span>Матрица на припокриването</span></div>' +
        '<div class="simb-mini-stat"><strong>' + corps.length + '</strong><span>Анализирани компании</span></div>' +
        '<div class="simb-mini-stat"><strong>' + maxOffDiag + '</strong><span>Макс. общи фирми (двойка)</span></div>';
    }
  }

  // ==========================================================================
  // LIVE TABLES FILTERING & SORTING
  // ==========================================================================
  function applyFilters() {
    var corps = filteredCorps().slice();
    if (state.corpSort === 'zop') {
      corps.sort(function (a, b) { return (b.zopEur || 0) - (a.zopEur || 0); });
    } else if (state.corpSort === 'isun') {
      corps.sort(function (a, b) { return ((b.isunEur || 0) + (b.isunSubEur || 0)) - ((a.isunEur || 0) + (a.isunSubEur || 0)); });
    } else if (state.corpSort === 'name') {
      corps.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'bg'); });
    } else {
      corps.sort(function (a, b) { return (b.radarsCount - a.radarsCount) || ((b.zopEur || 0) - (a.zopEur || 0)); });
    }

    var corpsBody = document.getElementById('simbCorpsBody');
    var corpsCount = document.getElementById('simbCorpsCount');
    if (corpsCount) corpsCount.textContent = corps.length + ' / ' + getCorps().length;
    var corpsTabCnt = document.getElementById('simbTabCorpsCnt');
    if (corpsTabCnt) corpsTabCnt.textContent = String(corps.length);
    var railCorpsCnt = document.getElementById('simbRailCorpsCnt');
    if (railCorpsCnt) railCorpsCnt.textContent = String(corps.length);

    if (corpsBody && state.data) {
      if (!corps.length) {
        corpsBody.innerHTML = '<tr><td colspan="6"><div class="simb-empty-state">Няма фирми за текущия филтър.</div></td></tr>';
      } else {
        corpsBody.innerHTML = corps.map(function (c) {
          var sel = (state.selected.kind === 'corp' && state.selected.id === String(c.eik)) ? ' class="is-selected"' : '';
          var badges = (c.radars || []).map(function (r) {
            return '<span class="' + badgeClass(r) + '">' + esc(displayBadge(r)) + '</span>';
          }).join('');
          var isunHtml = '';
          if (c.isunEur > 0) isunHtml += '<div>Изп: ' + esc(fmtEur(c.isunEur)) + '</div>';
          if (c.isunSubEur > 0) isunHtml += '<div>Подизп: ' + esc(fmtEur(c.isunSubEur)) + '</div>';
          if (!isunHtml) isunHtml = '—';
          var s1Cnt = (c.singleOfferPct !== null && c.singleOfferPct !== undefined) ? (fmtPct(c.singleOfferPct) + ' бр.') : '—';
          var s1Eur = (c.singleOfferEurPct !== null && c.singleOfferEurPct !== undefined) ? (' · ' + fmtPct(c.singleOfferEurPct) + ' €') : '';
          return '<tr data-entity-kind="corp" data-entity-id="' + esc(c.eik) + '"' + sel + '>' +
            '<td>' + (c.hasFirmaPage ? '<a href="firma/' + encodeURIComponent(c.eik) + '.html" style="font-weight:700;">' + esc(c.name) + '</a>' : '<strong>' + esc(c.name) + '</strong>') +
              '<div class="mono" style="font-size:0.68rem;color:var(--ink-muted);">ЕИК ' + esc(c.eik) + ' · <a href="https://portal.registryagency.bg/CR/Reports/ActiveConditionTabResult?uic=' + encodeURIComponent(c.eik) + '" target="_blank" rel="noopener noreferrer">ТР ↗</a></div></td>' +
            '<td class="mono"><strong>' + esc(c.radarsCount) + '</strong></td>' +
            '<td><div class="simb-badges">' + badges + '</div></td>' +
            '<td class="mono" style="white-space:nowrap;"><strong>' + esc(fmtEur(c.zopEur)) + '</strong><div style="font-size:0.66rem;color:var(--ink-muted);" title="По брой договори с 1 оферта / по стойност (€)">1 оф.: ' + esc(s1Cnt + s1Eur) + '</div></td>' +
            '<td class="mono" style="white-space:nowrap;">' + isunHtml + '</td>' +
            '<td style="font-size:0.74rem;">' + esc((c.namedPeople || []).join(', ') || '—') + '</td>' +
            '</tr>';
        }).join('');
        bindEntityRows(corpsBody);
      }
    }

    var people = filteredPeople().slice();
    if (state.personSort === 'spheres') {
      people.sort(function (a, b) { return (b.spheresCount - a.spheresCount) || ((b.linkedZopEur || 0) - (a.linkedZopEur || 0)); });
    } else if (state.personSort === 'name') {
      people.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'bg'); });
    } else {
      people.sort(function (a, b) { return ((b.linkedZopEur || 0) - (a.linkedZopEur || 0)) || (b.spheresCount - a.spheresCount); });
    }

    var pplBody = document.getElementById('simbPeopleBody');
    var pplCount = document.getElementById('simbPeopleCount');
    if (pplCount) pplCount.textContent = people.length + ' / ' + getPeople().length;
    var pplTabCnt = document.getElementById('simbTabPeopleCnt');
    if (pplTabCnt) pplTabCnt.textContent = String(people.length);
    var railPplCnt = document.getElementById('simbRailPeopleCnt');
    if (railPplCnt) railPplCnt.textContent = String(people.length);

    if (pplBody && state.data) {
      if (!people.length) {
        pplBody.innerHTML = '<tr><td colspan="4"><div class="simb-empty-state">Няма лица за текущия филтър.</div></td></tr>';
      } else {
        pplBody.innerHTML = people.map(function (p) {
          var sel = (state.selected.kind === 'person' && state.selected.id === p.name) ? ' class="is-selected"' : '';
          var spHtml = (p.spheres || []).map(function (s) {
            return '<span class="' + badgeClass(s) + '">' + esc(displayBadge(s)) + '</span>';
          }).join('');
          var rolesHtml = (p.roles || []).map(function (r) {
            return '<div style="margin-bottom:2px;font-size:0.74rem;"><span class="mono" style="font-weight:600;">[' + esc(r.source) + ']</span> ' + esc(r.detail) +
              (r.eik ? ' <span class="mono" style="color:var(--ink-muted);">(' + esc(r.eik) + ')</span>' : '') + '</div>';
          }).join('');
          return '<tr data-entity-kind="person" data-entity-id="' + esc(p.name) + '"' + sel + '>' +
            '<td><strong>' + esc(p.name) + '</strong></td>' +
            '<td><div class="simb-badges">' + spHtml + '</div></td>' +
            '<td>' + rolesHtml + '</td>' +
            '<td class="mono" style="white-space:nowrap;"><strong>' + esc(fmtEur(p.linkedZopEur)) + '</strong></td>' +
            '</tr>';
        }).join('');
        bindEntityRows(pplBody);
      }
    }

    var resetBtn = document.getElementById('simbResetFilters');
    if (resetBtn) {
      resetBtn.hidden = !(state.minRadars > 3 || state.radarFilter);
    }

    if (state.data && state.activeTab === 'graph') {
      renderGraph();
    }
  }

  function applyCatalogFilter() {
    var rows = document.querySelectorAll('#simbCatalogBody tr[data-wave]');
    var visible = 0;
    rows.forEach(function (tr) {
      var show = !state.catalogWave || tr.getAttribute('data-wave') === state.catalogWave;
      tr.style.display = show ? '' : 'none';
      if (show) visible++;
    });
    var cnt = document.getElementById('simbCatalogCount');
    if (cnt) cnt.textContent = visible + ' / ' + rows.length + ' регистъра';
    setChipGroupState('.simb-mini-chip[data-wave-filter]', function (b) {
      return (b.getAttribute('data-wave-filter') || '') === state.catalogWave;
    });
  }

  function bindEntityRows(root) {
    (root || document).querySelectorAll('tr[data-entity-kind]').forEach(function (tr) {
      tr.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest('a')) return;
        state.userInteracted = true;
        renderInspector(tr.getAttribute('data-entity-kind'), tr.getAttribute('data-entity-id'));
      });
    });
  }

  // ==========================================================================
  // LIVE LEFT-RAIL SEARCH
  // ==========================================================================
  function setupSearch() {
    var input = document.getElementById('simbSearchInput');
    var clearBtn = document.getElementById('simbSearchClear');
    var hitsBox = document.getElementById('simbSearchHits');
    var cntEl = document.getElementById('simbSearchCount');
    if (!input || !hitsBox) return;

    function runSearch() {
      var q = (input.value || '').trim().toLowerCase();
      if (q.length < 2) {
        hitsBox.hidden = true;
        hitsBox.innerHTML = '';
        if (cntEl) {
          if (q.length === 0 && state.data) {
            cntEl.textContent = fmtInt(getCorps().length + getPeople().length + getCatalog().length) + ' об.';
          } else {
            cntEl.textContent = 'Мин. 2 знака';
          }
        }
        return;
      }
      if (!state.data) {
        if (cntEl) cntEl.textContent = 'Зареждане…';
        return;
      }

      var corpHits = [];
      getCorps().forEach(function (c) {
        var nameLow = String(c.name || '').toLowerCase();
        var eikLow = String(c.eik || '').toLowerCase();
        var blob = (eikLow + ' ' + nameLow + ' ' + (c.radars || []).join(' ') + ' ' + (c.namedPeople || []).join(' ')).toLowerCase();
        if (blob.indexOf(q) !== -1) {
          var prio = (eikLow.indexOf(q) !== -1 || nameLow.indexOf(q) !== -1) ? 0 : 1;
          corpHits.push({ prio: prio, kind: 'corp', id: c.eik, badge: 'ФИРМА · ' + c.radarsCount + ' рег.', name: c.name, sub: 'ЕИК ' + c.eik + ' · ' + fmtEur(c.zopEur) });
        }
      });
      corpHits.sort(function (a, b) { return a.prio - b.prio; });

      var pplHits = [];
      getPeople().forEach(function (p) {
        var nameLow = String(p.name || '').toLowerCase();
        var blob = (nameLow + ' ' + (p.spheres || []).join(' ') + ' ' + (p.roles || []).map(function (r) { return r.detail + ' ' + r.eik; }).join(' ')).toLowerCase();
        if (blob.indexOf(q) !== -1) {
          pplHits.push({ prio: nameLow.indexOf(q) !== -1 ? 0 : 1, kind: 'person', id: p.name, badge: 'ЛИЦЕ · ' + p.spheresCount + ' сф.', name: p.name, sub: (p.spheres || []).map(displayBadge).join(' · ') });
        }
      });
      pplHits.sort(function (a, b) { return a.prio - b.prio; });

      var catHits = [];
      getCatalog().forEach(function (r) {
        var blob = (r.agency + ' ' + r.title + ' ' + r.wave).toLowerCase();
        if (blob.indexOf(q) !== -1) {
          catHits.push({ prio: 0, kind: 'catalog', id: r.id, badge: 'РЕГИСТЪР', name: r.title, sub: r.agency });
        }
      });

      var totalHits = corpHits.length + pplHits.length + catHits.length;
      var hits = corpHits.slice(0, 14).concat(pplHits.slice(0, 10)).concat(catHits.slice(0, 6));

      if (cntEl) cntEl.textContent = totalHits + ' съвп.';
      hitsBox.hidden = false;
      if (!totalHits) {
        hitsBox.innerHTML = '<div class="simb-insp-item">Няма съвпадение за „' + esc(input.value.trim()) + '“.</div>';
        return;
      }
      hitsBox.innerHTML = hits.map(function (h) {
        return '<button type="button" class="simb-hit-btn" data-hit-kind="' + esc(h.kind) + '" data-hit-id="' + esc(h.id) + '">' +
          '<div class="simb-hit-meta"><span>' + esc(h.badge) + '</span><span>Рентген →</span></div>' +
          '<div class="simb-hit-name">' + esc(trunc(h.name, 46)) + '</div>' +
          '<div class="simb-hit-sub">' + esc(h.sub) + '</div>' +
          '</button>';
      }).join('');
      hitsBox.querySelectorAll('.simb-hit-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.userInteracted = true;
          renderInspector(btn.getAttribute('data-hit-kind'), btn.getAttribute('data-hit-id'));
        });
      });
    }

    input.addEventListener('input', runSearch);
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        input.value = '';
        runSearch();
      }
    });
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        input.value = '';
        runSearch();
        input.focus();
      });
    }
  }

  // ==========================================================================
  // BOOTSTRAP
  // ==========================================================================
  function applyRouteHash() {
    var hash = (window.location.hash || '').replace(/^#/, '');
    if (hash.indexOf('pillar-') === 0) {
      var map = {
        'pillar-isun_eu_subcontractors': 'isun',
        'pillar-appk_state_boards': 'appk',
        'pillar-ksb_deregistered_builders': 'ksb',
        'pillar-kpk_full_and_nonfilers': 'kpk',
        'pillar-ivss_eiss_judges': 'ivss',
        'pillar-cem_media_shield': 'cem',
        'pillar-cpc_antitrust': 'cpc',
        'pillar-tr_vies_corporate_xray': 'trvies'
      };
      if (map[hash]) {
        activateTab('pillars');
        activatePillarTab(map[hash]);
      }
    } else if (hash === 'peopleMatrix') activateTab('people');
    else if (hash === 'corpMatrix') activateTab('corps');
    else if (hash === 'masterCatalog') activateTab('catalog');
    else if (hash === 'mechanism3Tier') activateTab('mechanism');
    else if (hash === 'charts') activateTab('charts');
    else if (hash === 'graph') activateTab('graph');
  }

  function init() {
    initTheme();
    syncStickyOffset();
    var topbarEl = document.querySelector('.topbar');
    if (topbarEl && window.ResizeObserver) {
      try {
        var ro = new ResizeObserver(syncStickyOffset);
        ro.observe(topbarEl);
      } catch (e) {}
    }
    window.addEventListener('resize', syncStickyOffset);

    // Single global pointer listeners prevent stuck graph drags outside SVG bounds
    window.addEventListener('pointermove', function (ev) {
      if (!state.dragging || !state.activeSvg) return;
      var dx = ev.clientX - state.dragStartX;
      var dy = ev.clientY - state.dragStartY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) state.dragMoved = true;
      var rect = state.activeSvg.getBoundingClientRect();
      var vb = (state.activeSvg.getAttribute('viewBox') || '0 0 1060 560').split(' ').map(Number);
      var scaleX = rect.width ? (vb[2] / rect.width) : 1;
      var scaleY = rect.height ? (vb[3] / rect.height) : 1;
      state.panX = state.origPanX + dx * scaleX;
      state.panY = state.origPanY + dy * scaleY;
      applyTransform();
    });
    function endDrag() {
      if (!state.dragging) return;
      state.dragging = false;
      state.activeSvg = null;
      setTimeout(function () { state.dragMoved = false; }, 30);
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    var mainTabs = document.getElementById('simbMainTabs');
    if (mainTabs) {
      mainTabs.querySelectorAll('[role="tab"][data-tab]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activateTab(btn.getAttribute('data-tab'));
        });
      });
      bindTablistKeyboard(mainTabs, function (btn, opts) {
        activateTab(btn.getAttribute('data-tab'), opts);
      });
      setupScrollFadeFallback(mainTabs);
    }

    document.querySelectorAll('[role="tabpanel"][data-tab-panel]').forEach(function (panel) {
      panel.addEventListener('beforematch', function () {
        activateTab(panel.getAttribute('data-tab-panel'));
      });
    });

    var pillarTabs = document.getElementById('simbPillarTabs');
    if (pillarTabs) {
      pillarTabs.querySelectorAll('[role="tab"][data-pillar]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activatePillarTab(btn.getAttribute('data-pillar'));
        });
      });
      bindTablistKeyboard(pillarTabs, function (btn, opts) {
        activatePillarTab(btn.getAttribute('data-pillar'), opts);
      });
    }
    document.querySelectorAll('[role="tabpanel"][data-pane]').forEach(function (p) {
      p.addEventListener('beforematch', function () {
        activatePillarTab(p.getAttribute('data-pane'));
      });
    });

    document.querySelectorAll('.simb-rail-link[data-go-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activateTab(btn.getAttribute('data-go-tab'));
      });
    });

    document.querySelectorAll('.simb-hub-btn[data-hub-kind]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        var k = btn.getAttribute('data-hub-kind');
        var id = btn.getAttribute('data-hub-id');
        if (state.graphMode === 'radial') {
          state.radialCenter = { kind: k, id: id };
          resetPanZoom();
          renderGraph();
        }
        renderInspector(k, id);
      });
    });

    document.querySelectorAll('.simb-seg-btn[data-graph-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        state.graphMode = btn.getAttribute('data-graph-mode');
        resetPanZoom();
        syncGraphModeButtons();
        syncZoomControls();
        renderGraph();
      });
    });

    var topNSel = document.getElementById('simbGraphTopN');
    if (topNSel) {
      topNSel.addEventListener('change', function () {
        state.graphTopN = Number(topNSel.value || 16);
        renderGraph();
      });
    }

    var zIn = document.getElementById('simbZoomIn');
    var zOut = document.getElementById('simbZoomOut');
    var zReset = document.getElementById('simbZoomReset');
    if (zIn) zIn.addEventListener('click', function () { if (state.graphMode === 'matrix') return; state.zoom = Math.min(2.4, state.zoom * 1.18); applyTransform(); });
    if (zOut) zOut.addEventListener('click', function () { if (state.graphMode === 'matrix') return; state.zoom = Math.max(0.6, state.zoom / 1.18); applyTransform(); });
    if (zReset) zReset.addEventListener('click', function () { if (state.graphMode === 'matrix') return; resetPanZoom(); applyTransform(); });

    document.querySelectorAll('.simb-mini-chip[data-min-radars]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        state.minRadars = Number(btn.getAttribute('data-min-radars') || 3);
        setChipGroupState('.simb-mini-chip[data-min-radars]', function (b) {
          return Number(b.getAttribute('data-min-radars')) === state.minRadars;
        });
        applyFilters();
      });
    });

    var radarSel = document.getElementById('simbRadarSelect');
    if (radarSel) {
      radarSel.addEventListener('change', function () {
        state.userInteracted = true;
        state.radarFilter = radarSel.value || '';
        applyFilters();
      });
    }

    var resetFilters = document.getElementById('simbResetFilters');
    if (resetFilters) {
      resetFilters.addEventListener('click', function () {
        state.userInteracted = true;
        state.minRadars = 3;
        setRadarFilter('');
        setChipGroupState('.simb-mini-chip[data-min-radars]', function (b) {
          return b.getAttribute('data-min-radars') === '3';
        });
        applyFilters();
      });
    }

    document.querySelectorAll('[data-corp-sort]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.corpSort = btn.getAttribute('data-corp-sort');
        setChipGroupState('[data-corp-sort]', function (b) { return b === btn; });
        applyFilters();
      });
    });

    document.querySelectorAll('[data-person-sort]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.personSort = btn.getAttribute('data-person-sort');
        setChipGroupState('[data-person-sort]', function (b) { return b === btn; });
        applyFilters();
      });
    });

    document.querySelectorAll('.simb-mini-chip[data-wave-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.catalogWave = btn.getAttribute('data-wave-filter') || '';
        applyCatalogFilter();
      });
    });

    // Chart interactive shortcuts
    document.querySelectorAll('[data-chart-radar]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        setRadarFilter(btn.getAttribute('data-chart-radar') || '');
        applyFilters();
        activateTab('corps');
      });
    });
    document.querySelectorAll('[data-chart-person-sphere]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        setRadarFilter(btn.getAttribute('data-chart-person-sphere') || '');
        applyFilters();
        activateTab('people');
      });
    });
    document.querySelectorAll('[data-chart-min]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        state.minRadars = Number(btn.getAttribute('data-chart-min') || 3);
        setChipGroupState('.simb-mini-chip[data-min-radars]', function (b) {
          return Number(b.getAttribute('data-min-radars')) === state.minRadars;
        });
        applyFilters();
        activateTab('corps');
      });
    });
    document.querySelectorAll('[data-chart-pillar]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pk = btn.getAttribute('data-chart-pillar');
        activateTab('pillars');
        if (pk) activatePillarTab(pk);
      });
    });
    document.querySelectorAll('[data-chart-wave]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.catalogWave = btn.getAttribute('data-chart-wave') || '';
        applyCatalogFilter();
        activateTab('catalog');
      });
    });

    bindEntityRows(document);
    var ssrInsp = document.getElementById('simbInspector');
    if (ssrInsp) bindInspectorActions(ssrInsp);
    setupSearch();
    applyRouteHash();
    window.addEventListener('hashchange', applyRouteHash);

    // Theme observer refreshes matrix cell colors cleanly when toggled
    if (window.MutationObserver) {
      var mo = new MutationObserver(function () {
        if (state.data && state.graphMode === 'matrix' && state.activeTab === 'graph') {
          renderGraph();
        }
      });
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }

    // Bind SSR SVG hover/click immediately before fetch settles
    var initialSvg = document.querySelector('#simbGraphStage svg');
    if (initialSvg) attachHoverHighlight(initialSvg);

    fetch(DATA_URL)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (json) {
        state.data = json;
        if (!state.userInteracted) {
          renderInspector('corp', (getCorps()[0] && getCorps()[0].eik) || '113570147');
        } else if (state.selected && state.selected.kind && state.selected.id && state.selected.kind !== 'pair') {
          renderInspector(state.selected.kind, state.selected.id);
        }
        applyFilters();
        var sCnt = document.getElementById('simbSearchCount');
        if (sCnt && !(document.getElementById('simbSearchInput') && document.getElementById('simbSearchInput').value.trim().length >= 2)) {
          sCnt.textContent = fmtInt(getCorps().length + getPeople().length + getCatalog().length) + ' об.';
        }
      })
      .catch(function () {
        var sCnt = document.getElementById('simbSearchCount');
        if (sCnt) sCnt.textContent = 'Офлайн изглед';
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
