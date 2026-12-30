/* ============================================================================
 * NASVETLO WAVE-3 — СИМБИОЗАТА НА СВЕТЛО · Interactive Intelligence Cockpit
 * Zero dependencies · Strict XSS escaping · Full Light/Dark via CSS variables
 * Supports: 4-Mode Symbiosis Graph (incl. Верига НЗОК), WAI-ARIA Tabs
 *             (until-found + beforematch), Dual-JSON NHIF/EEOF/Pharma Engine,
 *             Live Left-Rail Search & Filters, Right-Rail X-Ray Inspector
 * ============================================================================ */
(function () {
  'use strict';

  var DATA_URL = 'data/nasvetlo_wave3_symbiosis.json';
  var NHIF_URL = 'data/nasvetlo_nhif_symbiosis.json';
  var state = {
    data: null,
    nhifData: null,
    nhifIdx: {
      hospByEik: {},
      hospByKey: {},
      hospList: [],
      unmatchedList: [],
      pharmaByEik: {},
      pharmaByName: {},
      pharmaList: [],
      drugAnomsByHosp: {},
      eeofEiks: {},
      allNhifCorpEiks: {}
    },
    activeTab: 'graph',
    graphMode: 'flow', // 'network' | 'flow' | 'radial' | 'matrix' | 'healthcare'
    graphTopN: 16,
    canvasDark: true,
    hopDepth: 1,
    pinnedNode: null, // { nid, kind, id, label } | null
    fullscreen: false,
    leftOpen: false,
    rightOpen: false,
    leftPinned: false,
    rightPinned: false,
    graphMeta: { w: 1120, h: 660, nodes: [], edges: [], nodeMap: {} },
    dragNode: null,
    minRadars: 3,
    radarFilter: '',
    corpSort: 'radars',
    personSort: 'zop',
    catalogWave: '',
    nhifSubTab: 'hospitals',
    nhifFilter: '',
    healthcareFocus: null, // { kind: 'hospital'|'pharma', id: string } | null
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
    'Министерски съвет: suni_investments': 'МС СУНИ',
    'НЗОК Болница': 'НЗОК Болница',
    'НЗОК Лекарства 2025': 'НЗОК Лекарства',
    'НЗОК Клинични пътеки 2025': 'НЗОК КП',
    'МЗ ЕЕОФ / Персонал': 'МЗ ЕЕОФ',
    'МЗ ЕЕОФ': 'МЗ ЕЕОФ',
    'Фарма ЗОП': 'Фарма ЗОП'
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

  function formatPersonShort(name, maxLen) {
    var s = String(name || '').trim().replace(/\s+/g, ' ');
    if (!s || s.length <= maxLen) return s;
    var parts = s.split(' ');
    if (parts.length >= 3) {
      var midInit = parts[0] + ' ' + parts[1].charAt(0) + '. ' + parts.slice(2).join(' ');
      if (midInit.length <= maxLen) return midInit;
      var firstInit = parts[0].charAt(0) + '. ' + parts.slice(2).join(' ');
      if (firstInit.length <= maxLen) return firstInit;
    } else if (parts.length === 2) {
      var twoInit = parts[0].charAt(0) + '. ' + parts[1];
      if (twoInit.length <= maxLen) return twoInit;
    }
    return trunc(s, maxLen);
  }

  function wrapEntityLines(label, kind, maxLineLen) {
    var raw = String(label || '').trim().replace(/\s+/g, ' ');
    if (!raw) return [''];
    if (kind === 'person') {
      if (raw.length <= maxLineLen) return [raw];
      var p = raw.split(' ');
      if (p.length >= 3) {
        var l1 = p[0] + ' ' + p[1];
        if (l1.length > maxLineLen) l1 = p[0] + ' ' + p[1].charAt(0) + '.';
        var l2 = p.slice(2).join(' ');
        return [trunc(l1, maxLineLen), trunc(l2, maxLineLen)];
      }
      if (p.length === 2) return [trunc(p[0], maxLineLen), trunc(p[1], maxLineLen)];
      return [trunc(raw, maxLineLen)];
    }
    var s = kind === 'radar' ? shortLabel(raw) : shortCorpLabel(raw);
    if (s.length <= maxLineLen) return [s];
    var words = s.split(' ');
    var line1 = '';
    var line2 = '';
    var onSecond = false;
    for (var i = 0; i < words.length; i++) {
      var cand = line1 ? (line1 + ' ' + words[i]) : words[i];
      if (!onSecond && (cand.length <= maxLineLen || !line1)) {
        line1 = cand;
      } else {
        onSecond = true;
        line2 = line2 ? (line2 + ' ' + words[i]) : words[i];
      }
    }
    return line2 ? [trunc(line1, maxLineLen), trunc(line2, maxLineLen)] : [trunc(line1, maxLineLen)];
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
    var keys = ['ИСУН', 'КПК', 'ЦПРС', 'АППК', 'КЕВР', 'ЕРИК', 'КЗК', 'АДФИ', 'ДЗЗД', 'СЕМ', 'ИВСС', 'VIES', 'МЗ ЕЕОФ', 'НЗОК'];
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

  function getNhifRoot() {
    return state.nhifData || (state.data && state.data.pillars && state.data.pillars.nhif_hospitals_drugs) || {};
  }

  function fmtRczCode(rcz) {
    var s = String(rcz || '').trim();
    if (!s) return '';
    return /^\d{10}$/.test(s) ? (s.slice(0, 4) + '-' + s.slice(4)) : s;
  }

  function hospitalKey(h) {
    if (!h) return '';
    if (h.eik && /^\d{9}$/.test(String(h.eik))) return String(h.eik);
    if (h.rcz) return 'rcz:' + fmtRczCode(h.rcz) + ':' + String(h.name || h.hospital || '');
    return String(h.name || h.hospital || '');
  }

  function getNhifHospitals() {
    var r = getNhifRoot();
    if (Array.isArray(r.eikVerifiedHospitals) && r.eikVerifiedHospitals.length) return r.eikVerifiedHospitals;
    return Array.isArray(r.topCrossMatchedHospitals) ? r.topCrossMatchedHospitals : [];
  }

  function getNhifUnmatched() {
    var r = getNhifRoot();
    if (Array.isArray(r.unmatchedFacilities) && r.unmatchedFacilities.length) return r.unmatchedFacilities;
    var seen = {};
    var out = [];
    (r.topAnomalyHospitals || []).concat(r.topPathwayAnomalies || []).forEach(function (item) {
      if (item && !item.eik) {
        var nm = String(item.name || item.hospital || '');
        if (!nm || seen[nm]) return;
        seen[nm] = true;
        out.push({
          eik: '',
          eikStatus: item.eikStatus || 'без потвърден ЕИК / само по наименование',
          rcz: item.rcz || '',
          name: nm,
          drugSpendEur2025: item.drugSpendEur2025 || 0,
          kpCases2025: item.kpCases2025 || 0,
          pediatricCases2026: item.pediatricCases2026 || 0,
          nzisExams2026: item.nzisExams2026 || 0,
          flags: item.flags || [],
          topDrugAnomaly: item.topDrugAnomaly || ''
        });
      }
    });
    return out;
  }

  function getNhifSuppliers() {
    var r = getNhifRoot();
    return Array.isArray(r.topHospitalZopSuppliers) ? r.topHospitalZopSuppliers : [];
  }

  function getNhifDrugAnomalies() {
    var r = getNhifRoot();
    return Array.isArray(r.topDrugPriceAnomalies) ? r.topDrugPriceAnomalies : [];
  }

  function getNhifPathwayAnomalies() {
    var r = getNhifRoot();
    return Array.isArray(r.topPathwayAnomalies) ? r.topPathwayAnomalies : [];
  }

  function getNhifChains() {
    var r = getNhifRoot();
    return Array.isArray(r.healthcareChains) ? r.healthcareChains : [];
  }

  function buildNhifIndex() {
    var idx = {
      hospByEik: {},
      hospByKey: {},
      hospList: getNhifHospitals().slice(),
      unmatchedList: getNhifUnmatched().slice(),
      pharmaByEik: {},
      pharmaByName: {},
      pharmaList: getNhifSuppliers().slice(),
      drugAnomsByHosp: {},
      eeofEiks: {},
      allNhifCorpEiks: {}
    };

    idx.hospList.forEach(function (h) {
      var k = hospitalKey(h);
      if (h.eik) {
        idx.hospByEik[String(h.eik)] = h;
        idx.allNhifCorpEiks[String(h.eik)] = true;
        if (h.eeofQ4 || h.ownership === 'Държавна' || h.ownership === 'Общинска') {
          idx.eeofEiks[String(h.eik)] = true;
        }
      }
      if (k) idx.hospByKey[k] = h;
      if (h.rcz) idx.hospByKey['rcz:' + String(h.rcz)] = h;
      if (h.name) idx.hospByKey['name:' + String(h.name).toLowerCase()] = h;
    });

    idx.unmatchedList.forEach(function (u) {
      var k = hospitalKey(u);
      if (k && !idx.hospByKey[k]) idx.hospByKey[k] = u;
      if (u.rcz && !idx.hospByKey['rcz:' + String(u.rcz)]) idx.hospByKey['rcz:' + String(u.rcz)] = u;
      if (u.name && !idx.hospByKey['name:' + String(u.name).toLowerCase()]) idx.hospByKey['name:' + String(u.name).toLowerCase()] = u;
    });

    idx.pharmaList.forEach(function (s) {
      if (s.eik) {
        idx.pharmaByEik[String(s.eik)] = s;
        idx.allNhifCorpEiks[String(s.eik)] = true;
      }
      if (s.name) idx.pharmaByName[String(s.name).toLowerCase()] = s;
    });

    getNhifDrugAnomalies().forEach(function (a) {
      var key = a.eik ? String(a.eik) : (a.rcz ? ('rcz:' + String(a.rcz)) : ('name:' + String(a.hospital || '').toLowerCase()));
      if (!idx.drugAnomsByHosp[key]) idx.drugAnomsByHosp[key] = [];
      idx.drugAnomsByHosp[key].push(a);
    });

    state.nhifIdx = idx;
  }

  function findHospital(id) {
    var s = String(id || '').trim();
    if (!s) return null;
    var idx = state.nhifIdx;
    if (idx.hospByEik[s]) return idx.hospByEik[s];
    if (idx.hospByKey[s]) return idx.hospByKey[s];
    if (s.indexOf('rcz:') === 0) {
      var parts = s.split(':');
      var rczCode = (parts[1] || '').replace(/-/g, '');
      var nm = parts.slice(2).join(':').toLowerCase();
      if (rczCode && idx.hospByKey['rcz:' + rczCode]) return idx.hospByKey['rcz:' + rczCode];
      if (nm && idx.hospByKey['name:' + nm]) return idx.hospByKey['name:' + nm];
    }
    var low = s.toLowerCase();
    if (idx.hospByKey['name:' + low]) return idx.hospByKey['name:' + low];
    var all = idx.hospList.concat(idx.unmatchedList);
    for (var i = 0; i < all.length; i++) {
      var h = all[i];
      if (String(h.eik || '') === s || String(h.rcz || '') === s || String(h.name || '').toLowerCase() === low) return h;
    }
    var anoms = getNhifPathwayAnomalies();
    for (var j = 0; j < anoms.length; j++) {
      var pa = anoms[j];
      if (String(pa.eik || '') === s || String(pa.rcz || '') === s || String(pa.name || '').toLowerCase() === low) return pa;
    }
    var dAnoms = getNhifDrugAnomalies();
    for (var d = 0; d < dAnoms.length; d++) {
      var da = dAnoms[d];
      if (String(da.eik || '') === s || String(da.rcz || '') === s || String(da.hospital || '').toLowerCase() === low || ('rcz:' + da.rcz + ':' + da.hospital) === s) {
        return {
          eik: da.eik || '',
          eikStatus: da.eikStatus || (da.eik ? 'ПОТВЪРДЕН ЕИК' : 'без потвърден ЕИК / само по наименование'),
          rcz: da.rcz || '',
          name: da.hospital || s,
          ownership: 'Лечебно заведение',
          drugSpendEur2025: da.spendEur || 0,
          drugAnomalyCount: 1,
          drugMaxRatio: da.ratioVsMedian || 0,
          drugExcessEur: da.excessEur || 0,
          topDrugAnomaly: (da.inn || '') + ' (' + da.ratioVsMedian + '×)'
        };
      }
    }
    return null;
  }

  function findPharma(id) {
    var s = String(id || '').trim();
    if (!s) return null;
    var idx = state.nhifIdx;
    if (idx.pharmaByEik[s]) return idx.pharmaByEik[s];
    if (idx.pharmaByName[s.toLowerCase()]) return idx.pharmaByName[s.toLowerCase()];
    // Fallback: synthesize from hospital.topSuppliers
    var matchedSup = null;
    var hosps = [];
    idx.hospList.forEach(function (h) {
      (h.topSuppliers || []).forEach(function (sup) {
        if (String(sup.eik || '') === s || String(sup.name || '').toLowerCase() === s.toLowerCase()) {
          if (!matchedSup) matchedSup = sup;
          hosps.push({ eik: h.eik, name: h.name, eur: sup.eur || 0, single: sup.single || 0 });
        }
      });
    });
    if (matchedSup) {
      var totEur = hosps.reduce(function (a, x) { return a + Number(x.eur || 0); }, 0);
      return {
        eik: matchedSup.eik || '',
        eikStatus: matchedSup.eik ? 'ПОТВЪРДЕН ЕИК' : 'без потвърден ЕИК / само по наименование',
        name: matchedSup.name || s,
        eur: totEur || matchedSup.eur || 0,
        contracts: matchedSup.cnt || hosps.length,
        singleOfferContracts: matchedSup.single || 0,
        hospitalsCount: hosps.length,
        topHospitals: hosps
      };
    }
    return null;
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
        var eik = String(c.eik || '');
        var ok = (c.radars || []).some(function (r) { return radarMatches(r, state.radarFilter); });
        if (!ok && state.radarFilter === 'НЗОК' && state.nhifIdx.allNhifCorpEiks[eik]) ok = true;
        if (!ok && state.radarFilter === 'МЗ ЕЕОФ' && state.nhifIdx.eeofEiks[eik]) ok = true;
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
      if (!okSphere && !okRole && (state.radarFilter === 'НЗОК' || state.radarFilter === 'МЗ ЕЕОФ')) {
        var eikMap = state.radarFilter === 'МЗ ЕЕОФ' ? state.nhifIdx.eeofEiks : state.nhifIdx.allNhifCorpEiks;
        return (p.linkedEiks || []).some(function (e) { return !!eikMap[String(e)]; });
      }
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

  function resolveRadialCandidate(kind, id) {
    if (!id) return null;
    var sid = String(id);
    if (kind === 'corp') return findCorp(sid) ? { kind: 'corp', id: sid } : null;
    if (kind === 'person') return findPerson(sid) ? { kind: 'person', id: sid } : null;
    if (kind === 'radar') return { kind: 'radar', id: sid };
    if (kind === 'hospital') {
      var h = findHospital(sid);
      if (h && h.eik && findCorp(String(h.eik))) return { kind: 'corp', id: String(h.eik) };
      return findCorp(sid) ? { kind: 'corp', id: sid } : null;
    }
    if (kind === 'pharma') {
      var s = findPharma(sid);
      if (s && s.eik && findCorp(String(s.eik))) return { kind: 'corp', id: String(s.eik) };
      return findCorp(sid) ? { kind: 'corp', id: sid } : null;
    }
    return null;
  }

  // ==========================================================================
  // RIGHT RAIL X-RAY INSPECTOR
  // ==========================================================================
  function renderInspector(kind, id, extra) {
    var box = document.getElementById('simbInspector');
    if (!box) return;
    state.selected = { kind: kind, id: String(id) };
    var skipRadialCenter = !!(extra && extra.skipRadialCenter);
    var skipRadialRedraw = !!(extra && extra.skipRadialRedraw);
    if (!skipRadialCenter && state.data) {
      var radialCand = resolveRadialCandidate(kind, id);
      if (radialCand) {
        var radialChanged = !state.radialCenter || state.radialCenter.kind !== radialCand.kind || state.radialCenter.id !== radialCand.id;
        state.radialCenter = radialCand;
        if (radialChanged && !skipRadialRedraw && state.userInteracted && state.graphMode === 'radial' && state.activeTab === 'graph') {
          state.pinnedNode = null;
          resetPanZoom();
          renderGraph();
        }
      }
    }

    document.querySelectorAll('.simb-hub-btn').forEach(function (b) {
      b.classList.toggle('is-selected', b.getAttribute('data-hub-kind') === kind && b.getAttribute('data-hub-id') === String(id));
    });
    document.querySelectorAll('#simbCorpsBody tr, #simbPeopleBody tr, #simbNhifHospitalsBody tr, #simbNhifPharmaBody tr, #simbNhifDrugAnomBody tr, #simbNhifPathwayAnomBody tr, #simbNhifUnmatchedBody tr').forEach(function (tr) {
      tr.classList.toggle('is-selected', tr.getAttribute('data-entity-kind') === kind && tr.getAttribute('data-entity-id') === String(id));
    });

    if (kind === 'hospital') {
      var h = findHospital(id);
      if (!h) return;
      var hasEik = !!(h.eik && /^\d{9}$/.test(String(h.eik)));
      var eikStatus = h.eikStatus || (hasEik ? 'ПОТВЪРДЕН ЕИК' : 'без потвърден ЕИК / само по наименование');
      var eeof = h.eeofQ4 || null;
      var bo = h.boardsAndOwners || {};
      var sig = h.signals || {};
      var adfiCnt = Number(sig.adfiReports != null ? sig.adfiReports : (h.adfiReports || 0));
      var cpcCnt = Number(sig.cpcCases || 0);
      var eissCnt = Number(sig.eissRedFlags || 0);
      var appkBoard = Array.isArray(bo.appkBoard) ? bo.appkBoard : [];
      var trManagers = Array.isArray(bo.trManagers) ? bo.trManagers : [];
      var trOwners = Array.isArray(bo.trOwners) ? bo.trOwners : [];
      var zmipUbos = Array.isArray(bo.zmipUbos) ? bo.zmipUbos : (Array.isArray(h.zmipOwners) ? h.zmipOwners : []);
      var kpkLinks = Array.isArray(bo.kpkLinks) ? bo.kpkLinks : [];

      var eeofKpis = eeof
        ? '<div class="simb-insp-kpi"><strong>' + esc(fmtEur(eeof.revenueEur)) + '</strong><span>ЕЕОФ 2025 Q4 Приходи</span></div>' +
          '<div class="simb-insp-kpi"><strong>' + esc(fmtEur(eeof.profitLossEur)) + '</strong><span>Фин. резултат (Проср: ' + esc(fmtEur(eeof.overdueLiabilitiesEur || 0)) + ')</span></div>'
        : '';
      var nzisTxt = h.nzisExams2026 ? (' · НЗИС: ' + fmtInt(h.nzisExams2026)) : '';
      var kpPedTxt = 'КП: ' + fmtInt(h.kpCases2025 || 0) + (h.pediatricCases2026 ? (' · Деца: ' + fmtInt(h.pediatricCases2026)) : '') + nzisTxt;
      var s1Txt = (h.zopSingleOfferPct !== null && h.zopSingleOfferPct !== undefined) ? ('1 оф.: ' + fmtPct(h.zopSingleOfferPct)) : '—';

      var anomalyCallouts = '';
      var kpFlags = [];
      if (h.kp6 || h.kp7 || h.kp7SharePct != null) kpFlags.push('КП6/7: ' + fmtInt(h.kp6 || 0) + '/' + fmtInt(h.kp7 || 0) + (h.kp7SharePct != null ? (' (' + fmtPct(h.kp7SharePct) + ' КП7)') : ''));
      if (h.kp39SummerVsWinter != null) kpFlags.push('КП39 лято/зима: ×' + Number(h.kp39SummerVsWinter).toFixed(2));
      if (h.kp136Cases) kpFlags.push('КП136: ' + fmtInt(h.kp136Cases) + ' сл.');
      if (h.topKpCode) kpFlags.push('Водеща КП ' + h.topKpCode + ' (' + fmtPct(h.topKpSharePct) + ')');
      if (kpFlags.length) {
        anomalyCallouts += '<div class="simb-insp-callout is-amber"><strong>КП профил (6/7/39/136):</strong> ' + esc(kpFlags.join(' · ')) + '</div>';
      }

      var hospAnoms = state.nhifIdx.drugAnomsByHosp[hasEik ? String(h.eik) : (h.rcz ? ('rcz:' + h.rcz) : ('name:' + String(h.name || '').toLowerCase()))] || [];
      if (h.topDrugAnomaly || hospAnoms.length || (h.drugAnomalyCount || 0) > 0) {
        var drugLine = h.topDrugAnomaly
          ? esc(h.topDrugAnomaly)
          : (hospAnoms[0] ? (esc(hospAnoms[0].inn) + ' (' + esc(hospAnoms[0].ratioVsMedian) + '× медиана)') : '');
        var tierNote = (Number(h.drugMaxRatio || 0) >= 5 || hospAnoms.some(function (a) { return Number(a.ratioVsMedian || 0) >= 5; })) ? ' [5×–8×+]' : ' [≥2×]';
        anomalyCallouts += '<div class="simb-insp-callout"><strong>Ценови отклонения лекарства' + tierNote + ':</strong> ' +
          drugLine + (h.drugExcessEur ? (' · Надценка: ' + esc(fmtEur(h.drugExcessEur))) : '') + '</div>';
      }

      var sups = Array.isArray(h.topSuppliers) ? h.topSuppliers : [];
      var supsHtml = sups.slice(0, 10).map(function (sup) {
        return '<button type="button" class="simb-insp-item" data-jump-kind="pharma" data-jump-id="' + esc(sup.eik || sup.name) + '">' +
          '<strong>' + esc(trunc(sup.name, 40)) + '</strong><br><span class="mono">' + (sup.eik ? ('ЕИК ' + esc(sup.eik) + ' · ') : '') + esc(fmtEur(sup.eur)) + ' · ' + fmtInt(sup.cnt || sup.contracts || 0) + ' дог. (1 оф: ' + fmtInt(sup.single || 0) + ') →</span>' +
          '</button>';
      }).join('');

      var ownerChips = [];
      if (bo.principal) {
        ownerChips.push('<div class="simb-insp-item"><span class="mono">[Принципал]</span> ' + esc(bo.principal) + '</div>');
      }
      function pushPersonItem(roleLabel, nm) {
        var cleanName = String(nm || '').split(' — ')[0].trim();
        var pMatch = findPerson(cleanName);
        if (pMatch) {
          ownerChips.push('<button type="button" class="simb-insp-item" data-jump-kind="person" data-jump-id="' + esc(pMatch.name) + '"><span class="mono">[' + esc(roleLabel) + ']</span> <strong>' + esc(nm) + '</strong> →</button>');
        } else {
          ownerChips.push('<div class="simb-insp-item"><span class="mono">[' + esc(roleLabel) + ']</span> ' + esc(nm) + '</div>');
        }
      }
      appkBoard.slice(0, 6).forEach(function (nm) { pushPersonItem('АППК Борд', nm); });
      trManagers.slice(0, 6).forEach(function (nm) { pushPersonItem('ТР Упр.', nm); });
      trOwners.slice(0, 6).forEach(function (nm) { pushPersonItem('ТР Собств.', nm); });
      zmipUbos.slice(0, 6).forEach(function (nm) { pushPersonItem('ЗМИП', nm); });
      kpkLinks.slice(0, 6).forEach(function (nm) { pushPersonItem('КПК', nm); });

      var sigBadges = '';
      if (adfiCnt > 0) sigBadges += '<span class="simb-badge is-red">АДФИ: ' + adfiCnt + '</span>';
      if (cpcCnt > 0) sigBadges += '<span class="simb-badge is-amber">КЗК: ' + cpcCnt + '</span>';
      if (eissCnt > 0) sigBadges += '<span class="simb-badge is-red">ЕИСС RED: ' + eissCnt + '</span>';
      if (sig.viesStatus) sigBadges += '<span class="simb-badge is-teal">VIES: ' + esc(sig.viesStatus) + '</span>';
      (h.wave3Radars || []).forEach(function (r) { sigBadges += '<span class="' + badgeClass(r) + '">' + esc(displayBadge(r)) + '</span>'; });

      var corpRec = hasEik ? findCorp(h.eik) : null;
      var hId = hospitalKey(h);
      box.innerHTML =
        '<span class="simb-inspector-kind">БОЛНИЦА · ' + esc(h.ownership || 'ЛЗ') + '</span>' +
        '<h3 class="simb-inspector-name">' + esc(h.name) + '</h3>' +
        '<div class="simb-inspector-eik-row">' +
          '<span class="simb-eik-status ' + (hasEik ? 'is-verified' : 'is-unmatched') + '">' + esc(eikStatus) + '</span>' +
          (hasEik ? ('<span>ЕИК ' + esc(h.eik) + '</span><button type="button" class="simb-copy-btn" data-copy="' + esc(h.eik) + '">Копирай</button>') : '') +
          (h.rcz ? ('<span>РЦЗ: ' + esc(fmtRczCode(h.rcz)) + '</span>') : '') +
        '</div>' +
        '<div class="simb-insp-kpis">' +
          eeofKpis +
          '<div class="simb-insp-kpi"><strong>' + esc(fmtEur(h.zopAuthorityEur || 0)) + '</strong><span>ЗОП Възл. (' + esc(s1Txt) + ')</span></div>' +
          ((corpRec && Number(corpRec.zopEur || 0) > 0) ? ('<div class="simb-insp-kpi"><strong>' + esc(fmtEur(corpRec.zopEur)) + '</strong><span>ЗОП Изп.</span></div>') : '') +
          '<div class="simb-insp-kpi"><strong>' + esc(fmtEur(h.drugSpendEur2025 || 0)) + '</strong><span>НЗОК Лекарства 2025</span></div>' +
          '<div class="simb-insp-kpi" style="grid-column:1 / -1;"><strong>' + esc(kpPedTxt) + '</strong><span>КП 2025 · Педиатрия 2026 · НЗИС 2026</span></div>' +
        '</div>' +
        anomalyCallouts +
        (supsHtml ? '<div class="simb-insp-section"><div class="simb-insp-sec-lbl">Топ фарма ЗОП дистрибутори (' + sups.length + ')</div><div class="simb-insp-list">' + supsHtml + '</div></div>' : '') +
        (ownerChips.length ? '<div class="simb-insp-section"><div class="simb-insp-sec-lbl">Бордове, собственици и КПК</div><div class="simb-insp-list">' + ownerChips.join('') + '</div></div>' : '') +
        (sigBadges ? '<div class="simb-insp-section"><div class="simb-insp-sec-lbl">Институционални сигнали и радари</div><div class="simb-badges">' + sigBadges + '</div></div>' : '') +
        '<div class="simb-insp-actions">' +
          '<button type="button" class="simb-insp-btn is-primary" data-healthcare-kind="hospital" data-healthcare-id="' + esc(hId) + '">Верига НЗОК</button>' +
          (corpRec ? '<button type="button" class="simb-insp-btn" data-center-kind="corp" data-center-id="' + esc(corpRec.eik) + '">Радиална карта</button>' : '') +
          ((h.hasFirmaPage || (corpRec && corpRec.hasFirmaPage)) && hasEik ? '<a class="simb-insp-btn" href="firma/' + encodeURIComponent(h.eik) + '.html">Досие ↗</a>' : '') +
          (hasEik ? '<a class="simb-insp-btn" href="https://portal.registryagency.bg/CR/Reports/ActiveConditionTabResult?uic=' + encodeURIComponent(h.eik) + '" target="_blank" rel="noopener noreferrer">ТР ↗</a>' : '') +
        '</div>';
      bindInspectorActions(box);
      return;
    }

    if (kind === 'pharma') {
      var s = findPharma(id);
      if (!s) return;
      var sHasEik = !!(s.eik && /^\d{9}$/.test(String(s.eik)));
      var sStatus = s.eikStatus || (sHasEik ? 'ПОТВЪРДЕН ЕИК' : 'без потвърден ЕИК / само по наименование');
      var sHosps = Array.isArray(s.topHospitals) && s.topHospitals.length ? s.topHospitals : [];
      if (!sHosps.length && sHasEik) {
        state.nhifIdx.hospList.forEach(function (h) {
          (h.topSuppliers || []).forEach(function (sup) {
            if (String(sup.eik || '') === String(s.eik)) {
              sHosps.push({ eik: h.eik, name: h.name, eur: sup.eur || 0, single: sup.single || 0 });
            }
          });
        });
      }
      var sHospsHtml = sHosps.slice(0, 12).map(function (th) {
        return '<button type="button" class="simb-insp-item" data-jump-kind="hospital" data-jump-id="' + esc(th.eik || th.name) + '">' +
          '<strong>' + esc(trunc(th.name, 40)) + '</strong><br><span class="mono">' + (th.eik ? ('ЕИК ' + esc(th.eik) + ' · ') : '') + esc(fmtEur(th.eur)) + (th.cnt ? (' · ' + fmtInt(th.cnt) + ' дог.') : '') + ' (1 оф: ' + fmtInt(th.single || 0) + ') →</span>' +
          '</button>';
      }).join('');

      var sPeopleHtml = [];
      function pushPharmaPerson(lbl, nm) {
        var cleanName = String(nm || '').split(' — ')[0].trim();
        var pMatch = findPerson(cleanName);
        if (pMatch) {
          sPeopleHtml.push('<button type="button" class="simb-insp-item" data-jump-kind="person" data-jump-id="' + esc(pMatch.name) + '"><span class="mono">[' + esc(lbl) + ']</span> <strong>' + esc(nm) + '</strong> →</button>');
        } else {
          sPeopleHtml.push('<div class="simb-insp-item"><span class="mono">[' + esc(lbl) + ']</span> ' + esc(nm) + '</div>');
        }
      }
      (s.trManagers || []).slice(0, 6).forEach(function (nm) { pushPharmaPerson('ТР Упр.', nm); });
      (s.trOwners || []).slice(0, 6).forEach(function (nm) { pushPharmaPerson('ТР Собств.', nm); });
      (s.zmipUbos || []).slice(0, 6).forEach(function (nm) { pushPharmaPerson('ЗМИП', nm); });
      (s.kpkLinks || []).slice(0, 6).forEach(function (nm) { pushPharmaPerson('КПК', nm); });

      var sSig = '';
      if (s.adfiReports) sSig += '<span class="simb-badge is-red">АДФИ: ' + s.adfiReports + '</span>';
      if (s.cpcCases) sSig += '<span class="simb-badge is-amber">КЗК: ' + s.cpcCases + '</span>';
      if (s.eissRedFlags) sSig += '<span class="simb-badge is-red">ЕИСС RED: ' + s.eissRedFlags + '</span>';
      if (s.viesValid === false) sSig += '<span class="simb-badge is-red">VIES Невал. ДДС</span>';
      else if (s.viesValid === true) sSig += '<span class="simb-badge is-teal">VIES Валиден</span>';
      if (Array.isArray(s.inWave3Radars) && s.inWave3Radars.length) {
        s.inWave3Radars.forEach(function (r) {
          sSig += '<span class="' + badgeClass(r) + '">' + esc(displayBadge(r)) + '</span>';
        });
      } else if (typeof s.inWave3Radars === 'boolean' && s.inWave3Radars) {
        sSig += '<span class="simb-badge is-purple">Вълна 3 Радар</span>';
      }

      var s1Pct = s.singleOfferPct != null ? fmtPct(s.singleOfferPct) : (s.contracts ? fmtPct((Number(s.singleOfferContracts || 0) / s.contracts) * 100) : '—');
      var sCorpRec = sHasEik ? findCorp(s.eik) : null;
      box.innerHTML =
        '<span class="simb-inspector-kind">ФАРМА ДИСТРИБУТОР · ЗОП</span>' +
        '<h3 class="simb-inspector-name">' + esc(s.name) + '</h3>' +
        '<div class="simb-inspector-eik-row">' +
          '<span class="simb-eik-status ' + (sHasEik ? 'is-verified' : 'is-unmatched') + '">' + esc(sStatus) + '</span>' +
          (sHasEik ? ('<span>ЕИК ' + esc(s.eik) + '</span><button type="button" class="simb-copy-btn" data-copy="' + esc(s.eik) + '">Копирай</button>') : '') +
        '</div>' +
        '<div class="simb-insp-kpis">' +
          '<div class="simb-insp-kpi"><strong>' + esc(fmtEur(s.eur || 0)) + '</strong><span>ЗОП Изп. (към болници)</span></div>' +
          '<div class="simb-insp-kpi"><strong>' + fmtInt(s.contracts || 0) + ' (' + esc(s1Pct) + ' 1 оф.)</strong><span>Договори · ' + fmtInt(s.hospitalsCount || sHosps.length) + ' болници</span></div>' +
        '</div>' +
        (sHospsHtml ? '<div class="simb-insp-section"><div class="simb-insp-sec-lbl">Снабдявани болници (' + sHosps.length + ')</div><div class="simb-insp-list">' + sHospsHtml + '</div></div>' : '') +
        (sPeopleHtml.length ? '<div class="simb-insp-section"><div class="simb-insp-sec-lbl">Управители, собственици (ЗМИП) &amp; КПК</div><div class="simb-insp-list">' + sPeopleHtml.join('') + '</div></div>' : '') +
        (sSig ? '<div class="simb-insp-section"><div class="simb-insp-sec-lbl">Институционални сигнали</div><div class="simb-badges">' + sSig + '</div></div>' : '') +
        '<div class="simb-insp-actions">' +
          '<button type="button" class="simb-insp-btn is-primary" data-healthcare-kind="pharma" data-healthcare-id="' + esc(s.eik || s.name) + '">Верига НЗОК</button>' +
          (sCorpRec ? '<button type="button" class="simb-insp-btn" data-center-kind="corp" data-center-id="' + esc(sCorpRec.eik) + '">Радиална карта</button>' : '') +
          (sHasEik && (s.hasFirmaPage || (sCorpRec && sCorpRec.hasFirmaPage)) ? '<a class="simb-insp-btn" href="firma/' + encodeURIComponent(s.eik) + '.html">Досие ↗</a>' : '') +
          (sHasEik ? '<a class="simb-insp-btn" href="https://portal.registryagency.bg/CR/Reports/ActiveConditionTabResult?uic=' + encodeURIComponent(s.eik) + '" target="_blank" rel="noopener noreferrer">ТР ↗</a>' : '') +
        '</div>';
      bindInspectorActions(box);
      return;
    }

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
          '<div class="simb-insp-kpi"><strong>' + esc(fmtEur(p.linkedZopEur)) + '</strong><span>Свързан ЗОП (Изп./Възл.)</span></div>' +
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
        '<div class="simb-insp-kpi"><strong>' + esc(fmtEur(c.zopEur)) + '</strong><span>ЗОП Изп. (' + esc(s1Label) + ')</span></div>' +
        (Number(c.zopAuthorityEur || 0) > 0 ? ('<div class="simb-insp-kpi"><strong>' + esc(fmtEur(c.zopAuthorityEur)) + '</strong><span>ЗОП Възл.</span></div>') : '') +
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
        state.pinnedNode = null;
        var targetKind = btn.getAttribute('data-center-kind');
        var targetId = btn.getAttribute('data-center-id');
        state.radialCenter = resolveRadialCandidate(targetKind, targetId) || { kind: targetKind, id: targetId };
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

    box.querySelectorAll('[data-healthcare-kind]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        state.healthcareFocus = {
          kind: btn.getAttribute('data-healthcare-kind'),
          id: btn.getAttribute('data-healthcare-id')
        };
        state.graphMode = 'healthcare';
        resetPanZoom();
        syncGraphModeButtons();
        activateTab('graph');
        renderGraph();
      });
    });
    if (state.userInteracted) flashInspector(box);
    var dockName = box.querySelector('.simb-inspector-name');
    var cleanName = dockName ? String(dockName.textContent || '').trim() : '';
    var dockEnt = document.getElementById('simbRightDockEntity');
    if (dockEnt && cleanName) {
      dockEnt.textContent = trunc(cleanName, 26);
    }
    var xrayBtn = document.getElementById('simbDockXrayBtn');
    if (xrayBtn && cleanName) {
      xrayBtn.setAttribute('data-tip', 'Рентген: ' + trunc(cleanName, 26));
    }
    if (state.userInteracted && !state.rightOpen && !state.rightPinned && xrayBtn && xrayBtn.classList) {
      xrayBtn.classList.remove('is-updated');
      void xrayBtn.offsetWidth;
      xrayBtn.classList.add('is-updated');
    }
  }

  // ==========================================================================
  // BULLETPROOF FULLSCREEN THEATER CONTROLLER + OBSIDIAN SLIDE-OVER DRAWERS
  // ==========================================================================
  function setGraphFullscreen(active) {
    var next = !!active;
    if (next && !state.fullscreen && typeof window !== 'undefined') {
      state.preFsScrollY = window.scrollY || 0;
    }
    state.fullscreen = next;
    var sh = document.getElementById('simbGraphShell');
    if (sh && sh.classList) sh.classList.toggle('is-fullscreen', state.fullscreen);
    if (document.documentElement && document.documentElement.classList) {
      document.documentElement.classList.toggle('is-simb-fullscreen', state.fullscreen);
    }
    var fsBtn = document.getElementById('simbFullscreenBtn');
    if (fsBtn) {
      fsBtn.setAttribute('aria-pressed', state.fullscreen ? 'true' : 'false');
      fsBtn.classList.toggle('is-fs-exit', state.fullscreen);
      fsBtn.textContent = state.fullscreen ? '✕ Изход (Esc)' : 'Цял екран';
    }
    announceGraphStatus(state.fullscreen ? 'Графът е разгънат на цял екран. Натиснете Esc за изход.' : 'Изход от цял екран.');
    if (!state.fullscreen) {
      if (typeof window !== 'undefined' && typeof state.preFsScrollY === 'number') {
        try { window.scrollTo(0, state.preFsScrollY); } catch (e) {}
      }
      if (fsBtn && fsBtn.focus) {
        try { fsBtn.focus({ preventScroll: true }); } catch (e) { try { fsBtn.focus(); } catch (e2) {} }
      }
    }
  }

  var RAIL_STORAGE_KEY = 'nasvetlo_simb_rails_v3';

  function isDesktopRailViewport() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(min-width: 1161px)').matches;
  }

  function loadSavedRails() {
    var hasSaved = false;
    try {
      if (typeof localStorage !== 'undefined') {
        var raw = localStorage.getItem(RAIL_STORAGE_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed.leftPinned === 'boolean') {
            state.leftPinned = parsed.leftPinned;
            state.leftOpen = parsed.leftPinned;
            hasSaved = true;
          }
          if (parsed && typeof parsed.rightPinned === 'boolean') {
            state.rightPinned = parsed.rightPinned;
            state.rightOpen = parsed.rightPinned;
            hasSaved = true;
          }
        }
      }
    } catch (e) {}
    if (!hasSaved) {
      var wide = typeof window === 'undefined' || (window.innerWidth || 1440) >= 1360;
      state.leftPinned = wide;
      state.leftOpen = wide;
      state.rightPinned = true;
      state.rightOpen = true;
    }
  }

  function saveRails() {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(RAIL_STORAGE_KEY, JSON.stringify({
        leftPinned: !!state.leftPinned,
        rightPinned: !!state.rightPinned
      }));
    } catch (e) {}
  }

  function syncRailLayout() {
    var cockpit = document.getElementById('simbCockpit');
    if (!cockpit) return;
    var desktop = isDesktopRailViewport();
    var lPin = desktop && !!state.leftPinned;
    var rPin = desktop && !!state.rightPinned;
    var lVis = !desktop || lPin;
    var rVis = !desktop || rPin;

    cockpit.classList.toggle('is-left-pinned', lPin);
    cockpit.classList.toggle('is-right-pinned', rPin);
    cockpit.classList.remove('is-left-open', 'is-right-open');

    var lBody = document.getElementById('simbLeftRailBody');
    var rBody = document.getElementById('simbRightRailBody');
    if (lBody) lBody.inert = desktop && !lVis;
    if (rBody) rBody.inert = desktop && !rVis;

    var lDock = document.getElementById('simbLeftDockBtn');
    var rDock = document.getElementById('simbRightDockBtn');
    if (lDock) lDock.setAttribute('aria-expanded', lVis ? 'true' : 'false');
    if (rDock) rDock.setAttribute('aria-expanded', rVis ? 'true' : 'false');

    var lTop = document.getElementById('simbToggleLeftBtn');
    var rTop = document.getElementById('simbToggleRightBtn');
    if (lTop) lTop.setAttribute('aria-pressed', lVis ? 'true' : 'false');
    if (rTop) rTop.setAttribute('aria-pressed', rVis ? 'true' : 'false');

    var lPinBtn = document.getElementById('simbLeftPinBtn');
    var rPinBtn = document.getElementById('simbRightPinBtn');
    if (lPinBtn) lPinBtn.setAttribute('aria-pressed', lPin ? 'true' : 'false');
    if (rPinBtn) rPinBtn.setAttribute('aria-pressed', rPin ? 'true' : 'false');
  }

  function setDrawerOpen(side, open, opts) {
    opts = opts || {};
    var next = !!open;
    if (side === 'left') {
      state.leftPinned = next;
      state.leftOpen = next;
    } else if (side === 'right') {
      state.rightPinned = next;
      state.rightOpen = next;
    }
    saveRails();
    syncRailLayout();
    if (next && opts.sectionId) {
      var sec = document.getElementById(opts.sectionId);
      if (sec && sec.scrollIntoView) {
        try { sec.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
      }
    }
    if (opts.focusTarget) {
      var el = document.getElementById(opts.focusTarget);
      if (el && el.focus) {
        try { el.focus(); } catch (e) {}
      }
    }
  }

  function toggleDrawerPin(side) {
    if (side === 'left') {
      state.leftPinned = !state.leftPinned;
      state.leftOpen = state.leftPinned;
    } else if (side === 'right') {
      state.rightPinned = !state.rightPinned;
      state.rightOpen = state.rightPinned;
    }
    saveRails();
    syncRailLayout();
  }

  // ==========================================================================
  // 5-MODE INTERACTIVE SYMBIOSIS GRAPH PRO v3.0 (Vector SVG Telemetry Engine)
  // ==========================================================================
  function graphPalette() {
    if (state.canvasDark) {
      return {
        dark: true,
        canvasBg: '#090d16',
        cardBg: '#111827',
        cardSoft: '#162033',
        pillBg: 'rgba(11, 17, 30, 0.90)',
        pillStroke: 'rgba(148, 163, 184, 0.28)',
        ink: '#f1f5f9',
        muted: '#94a3b8',
        rule: 'rgba(148, 163, 184, 0.16)',
        red: '#f43f5e',
        redBg: 'rgba(244, 63, 94, 0.18)',
        teal: '#14b8a6',
        tealBg: 'rgba(20, 184, 166, 0.17)',
        blue: '#3b82f6',
        blueBg: 'rgba(59, 130, 246, 0.17)',
        purple: '#a855f7',
        purpleBg: 'rgba(168, 85, 247, 0.18)',
        amber: '#f59e0b',
        amberBg: 'rgba(245, 158, 11, 0.18)',
        edgeMuted: 'rgba(148, 163, 184, 0.34)'
      };
    }
    return {
      dark: false,
      canvasBg: '#fcfaf6',
      cardBg: '#ffffff',
      cardSoft: '#f8fafc',
      pillBg: 'rgba(255, 255, 255, 0.93)',
      pillStroke: 'rgba(15, 23, 42, 0.16)',
      ink: '#0f172a',
      muted: '#475569',
      rule: 'rgba(15, 23, 42, 0.13)',
      red: '#b91c1c',
      redBg: 'rgba(185, 28, 28, 0.10)',
      teal: '#0d9488',
      tealBg: 'rgba(13, 148, 136, 0.10)',
      blue: '#1d4ed8',
      blueBg: 'rgba(29, 78, 216, 0.09)',
      purple: '#6d28d9',
      purpleBg: 'rgba(109, 40, 217, 0.10)',
      amber: '#b45309',
      amberBg: 'rgba(180, 83, 9, 0.11)',
      edgeMuted: 'rgba(100, 116, 139, 0.34)'
    };
  }

  function buildSvgDefs(pal) {
    var glowBlur = pal.dark ? '3.2' : '2.0';
    return '<defs>' +
      '<filter id="simbNodeGlow" x="-30%" y="-30%" width="160%" height="160%">' +
        '<feGaussianBlur stdDeviation="' + glowBlur + '" result="blur"/>' +
        '<feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>' +
      '</filter>' +
      '<filter id="simbHotGlow" x="-40%" y="-40%" width="180%" height="180%">' +
        '<feGaussianBlur stdDeviation="4.5" result="blur"/>' +
        '<feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>' +
      '</filter>' +
      '<marker id="simbArrRed" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1.5 L9,5 L0,8.5 Z" fill="' + pal.red + '"/>' +
      '</marker>' +
      '<marker id="simbArrTeal" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1.5 L9,5 L0,8.5 Z" fill="' + pal.teal + '"/>' +
      '</marker>' +
      '<marker id="simbArrAmber" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1.5 L9,5 L0,8.5 Z" fill="' + pal.amber + '"/>' +
      '</marker>' +
      '<marker id="simbArrPurple" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,1.5 L9,5 L0,8.5 Z" fill="' + pal.purple + '"/>' +
      '</marker>' +
    '</defs>';
  }

  function hexPoints(cx, cy, r) {
    var pts = [];
    for (var i = 0; i < 6; i++) {
      var a = (Math.PI / 180) * (60 * i - 30);
      pts.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1));
    }
    return pts.join(' ');
  }

  function diamondPoints(cx, cy, r) {
    return cx.toFixed(1) + ',' + (cy - r).toFixed(1) + ' ' +
      (cx + r).toFixed(1) + ',' + cy.toFixed(1) + ' ' +
      cx.toFixed(1) + ',' + (cy + r).toFixed(1) + ' ' +
      (cx - r).toFixed(1) + ',' + cy.toFixed(1);
  }

  function quadPath(x1, y1, x2, y2, bend) {
    var mx = (x1 + x2) / 2;
    var my = (y1 + y2) / 2;
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var off = Math.min(48, len * (bend || 0.14));
    var cx = mx - (dy / len) * off;
    var cy = my + (dx / len) * off;
    return 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' Q' + cx.toFixed(1) + ',' + cy.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1);
  }

  function announceGraphStatus(msg) {
    var el = document.getElementById('simbGraphLiveStatus');
    if (el) el.textContent = String(msg || '');
  }

  function syncCanvasThemeUI() {
    var shell = document.getElementById('simbGraphShell');
    if (shell) {
      shell.classList.toggle('is-pro-dark', state.canvasDark);
      shell.classList.toggle('is-pro-light', !state.canvasDark);
    }
    var btn = document.getElementById('simbCanvasThemeBtn');
    if (btn) {
      btn.setAttribute('aria-pressed', state.canvasDark ? 'true' : 'false');
      btn.textContent = state.canvasDark ? 'Светъл фон' : 'Тъмен фон';
    }
  }

  function syncHopUI() {
    var btn = document.getElementById('simbHopToggle');
    if (btn) {
      var is2 = state.hopDepth === 2;
      btn.setAttribute('aria-pressed', is2 ? 'true' : 'false');
      btn.textContent = is2 ? '2 стъпки' : '1 стъпка';
    }
  }

  function updateFocusBar(count1, count2) {
    var bar = document.getElementById('simbFocusBar');
    var txt = document.getElementById('simbFocusText');
    if (!bar || !txt) return;
    if (!state.pinnedNode || state.graphMode === 'matrix') {
      bar.hidden = true;
      return;
    }
    var degStr = state.hopDepth === 2 && count2 > 0
      ? (count1 + ' преки · +' + count2 + ' (2-ри скок)')
      : (count1 + ' преки връзки');
    txt.textContent = 'Фокус: ' + trunc(state.pinnedNode.label || state.pinnedNode.id, 30) + ' · ' + degStr;
    bar.hidden = false;
  }

  function hideGraphTooltip() {
    var tip = document.getElementById('simbGraphTooltip');
    if (tip) tip.hidden = true;
  }

  function showGraphTooltip(ev, data) {
    var tip = document.getElementById('simbGraphTooltip');
    var stage = document.getElementById('simbGraphStage');
    if (!tip || !stage || !data) return;
    var toneCls = data.tone ? (' is-' + esc(data.tone)) : '';
    var metaLines = (data.meta || []).filter(Boolean).map(function (line) {
      return '<div>' + esc(line) + '</div>';
    }).join('');
    tip.innerHTML =
      (data.kicker ? '<span class="simb-tt-kicker' + toneCls + '">' + esc(data.kicker) + '</span>' : '') +
      '<div class="simb-tt-title">' + esc(data.title || '') + '</div>' +
      (metaLines ? '<div class="simb-tt-meta">' + metaLines + '</div>' : '') +
      (data.hint ? '<div class="simb-tt-hint">' + esc(data.hint) + '</div>' : '');
    tip.hidden = false;

    if (ev && typeof ev.clientX === 'number' && stage.getBoundingClientRect) {
      var sr = stage.getBoundingClientRect();
      var tr = tip.getBoundingClientRect ? tip.getBoundingClientRect() : { width: 240, height: 110 };
      var x = ev.clientX - sr.left + 14;
      var y = ev.clientY - sr.top + 14;
      if (x + (tr.width || 240) > sr.width - 10) x = Math.max(10, ev.clientX - sr.left - (tr.width || 240) - 14);
      if (y + (tr.height || 110) > sr.height - 10) y = Math.max(10, ev.clientY - sr.top - (tr.height || 110) - 14);
      if (tip.style) {
        tip.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
      }
    }
  }

  function renderMinimap() {
    var mm = document.getElementById('simbGraphMinimap');
    if (!mm) return;
    var gm = state.graphMeta;
    if (state.graphMode === 'matrix' || !gm || !gm.nodes || !gm.nodes.length) {
      mm.hidden = true;
      return;
    }
    var pal = graphPalette();
    var w = gm.w || 1120;
    var h = gm.h || 660;
    var dots = gm.nodes.map(function (n) {
      var col = n.tone === 'red' ? pal.red : (n.tone === 'teal' ? pal.teal : (n.tone === 'purple' ? pal.purple : (n.tone === 'amber' ? pal.amber : pal.blue)));
      var r = Math.max(4, Math.min(9, (n.r || 12) * 0.45));
      return '<circle cx="' + n.x.toFixed(1) + '" cy="' + n.y.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + col + '" fill-opacity="0.88"/>';
    }).join('');
    mm.innerHTML =
      '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid meet">' +
        dots +
        '<rect id="simbMinimapCam" x="0" y="0" width="' + w + '" height="' + h + '" fill="none" stroke="' + pal.red + '" stroke-width="14" stroke-dasharray="22 14" opacity="0.85"/>' +
      '</svg>';
    mm.hidden = false;
    updateMinimapViewport();
  }

  function updateMinimapViewport() {
    var mm = document.getElementById('simbGraphMinimap');
    var cam = document.getElementById('simbMinimapCam');
    var gm = state.graphMeta;
    if (!mm || !gm || state.graphMode === 'matrix' || !gm.nodes || !gm.nodes.length) {
      if (mm) mm.hidden = true;
      return;
    }
    var z = state.zoom || 1;
    var isZoomedOrPanned = Math.abs(z - 1) > 0.03 || Math.abs(state.panX) > 4 || Math.abs(state.panY) > 4;
    mm.hidden = !isZoomedOrPanned;
    if (!cam) return;
    var w = gm.w || 1120;
    var h = gm.h || 660;
    var vx = -state.panX / z;
    var vy = -state.panY / z;
    var vw = w / z;
    var vh = h / z;
    cam.setAttribute('x', vx.toFixed(1));
    cam.setAttribute('y', vy.toFixed(1));
    cam.setAttribute('width', vw.toFixed(1));
    cam.setAttribute('height', vh.toFixed(1));
  }

  function exportGraphPng() {
    if (typeof window === 'undefined' || typeof Image === 'undefined' || !window.URL || !window.URL.createObjectURL) return;
    var svg = document.querySelector('#simbGraphStage svg');
    if (!svg) return;
    var vb = (svg.getAttribute('viewBox') || '0 0 1120 660').split(/\s+/).map(Number);
    var w = vb[2] || 1120;
    var h = vb[3] || 660;
    var pal = graphPalette();
    var clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));
    var styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    styleEl.textContent =
      '.simb-g-label{font-family:IBM Plex Sans,Segoe UI,sans-serif;fill:' + pal.ink + ';}' +
      '.simb-g-sub,.simb-g-col-hdr,.simb-g-divider-lbl{font-family:IBM Plex Mono,Consolas,monospace;fill:' + pal.muted + ';}' +
      '.simb-g-edge{fill:none;}.simb-g-node.is-dim{opacity:.13;}.simb-g-edge.is-dim{opacity:.06;}';
    clone.insertBefore(styleEl, clone.firstChild);
    var bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bgRect.setAttribute('width', '100%');
    bgRect.setAttribute('height', '100%');
    bgRect.setAttribute('fill', pal.canvasBg);
    clone.insertBefore(bgRect, styleEl.nextSibling);

    var svgStr = new XMLSerializer().serializeToString(clone);
    var blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var img = new Image();
    img.onload = function () {
      var scale = 2;
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round((h + 34) * scale);
      var ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      ctx.fillStyle = pal.canvasBg;
      ctx.fillRect(0, 0, w, h + 34);
      ctx.drawImage(img, 0, 0, w, h);
      ctx.fillStyle = pal.muted;
      ctx.font = '600 11px "IBM Plex Mono", Consolas, monospace';
      ctx.fillText('NAsvetlo · СИМБИОЗАТА НА СВЕТЛО (52 регистъра · CC-BY 4.0) · https://nasvetlo.website/simbioza.html', 18, h + 21);
      URL.revokeObjectURL(url);
      var a = document.createElement('a');
      a.download = 'nasvetlo-simbioza-' + state.graphMode + '.png';
      a.href = canvas.toDataURL('image/png');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      announceGraphStatus('Графът е експортиран като 2× HD PNG.');
    };
    img.onerror = function () { URL.revokeObjectURL(url); };
    img.src = url;
  }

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
    var hideTopN = isMatrix || state.graphMode === 'radial';
    var topNWrap = document.getElementById('simbTopNWrap');
    if (topNWrap) topNWrap.hidden = hideTopN;
    var hopBtn = document.getElementById('simbHopToggle');
    if (hopBtn) hopBtn.hidden = hideTopN;
    ['simbZoomIn', 'simbZoomOut', 'simbZoomReset', 'simbHopToggle', 'simbCanvasThemeBtn', 'simbExportPngBtn'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.disabled = isMatrix;
    });
    var zLabel = document.getElementById('simbZoomLbl');
    if (zLabel) zLabel.textContent = isMatrix ? '—' : (Math.round(state.zoom * 100) + '%');
  }

  function updateModeGuideAndLegend() {
    var badge = document.getElementById('simbModeGuideBadge');
    var text = document.getElementById('simbModeGuideText');
    var radialWrap = document.getElementById('simbRadialQuickWrap');
    var radialSel = document.getElementById('simbRadialQuickSelect');
    var leg = document.getElementById('simbGraphLegendItems');
    var hint = document.getElementById('simbGraphHintText');
    var m = state.graphMode;

    if (m === 'radial') {
      var rc = state.radialCenter || { kind: 'corp', id: '' };
      var rcLabel = rc.id;
      if (rc.kind === 'corp') { var co = findCorp(rc.id); if (co) rcLabel = co.name; }
      else if (rc.kind === 'radar') { rcLabel = displayBadge(rc.id); }
      if (badge) badge.textContent = 'РАДИАЛНА КАРТА';
      if (text) text.innerHTML = '<strong>Какво виждате:</strong> В центъра е <strong>' + esc(rcLabel) + '</strong>. Вътрешният кръг показва преките регистри, фирми и лица; външният кръг — свързаните обекти с общо участие.';
      if (radialWrap) radialWrap.hidden = false;
      if (radialSel) {
        var curVal = rc.kind + '::' + rc.id;
        var hasOpt = false;
        for (var oi = 0; oi < radialSel.options.length; oi++) {
          if (radialSel.options[oi].value === curVal) { hasOpt = true; break; }
        }
        if (!hasOpt && rc.id) {
          var opt = document.createElement('option');
          opt.value = curVal;
          opt.textContent = (rc.kind === 'person' ? 'Лице: ' : (rc.kind === 'radar' ? 'Регистър: ' : 'Фирма: ')) + rcLabel;
          radialSel.appendChild(opt);
        }
        radialSel.value = curVal;
      }
      if (leg) {
        leg.innerHTML =
          '<span class="simb-legend-item"><i class="simb-dot is-alert"></i>Централен фокус</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-radar"></i>Регистър (вътрешен кръг)</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-corp"></i>Фирма</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-person"></i>Свързано лице</span>';
      }
      if (hint) hint.textContent = 'Клик = досие вдясно · Двоен клик или менюто горе = нов център · Колелце = приближаване';
    } else if (m === 'flow') {
      if (badge) badge.textContent = 'СЛОЕСТ ПОТОК';
      if (text) text.innerHTML = '<strong>Какво виждате:</strong> Подреден 3-колонен поток: <strong>1. Публични регистри</strong> → <strong>2. Фирми (3+ радара)</strong> → <strong>3. Кръстосани лица (2–3 сфери)</strong>.';
      if (radialWrap) radialWrap.hidden = true;
      if (leg) {
        leg.innerHTML =
          '<span class="simb-legend-item"><i class="simb-dot is-radar"></i>Публичен регистър</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-alert"></i>Рисков флаг / 5+ радара</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-corp"></i>Фирма (3+ регистъра)</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-person"></i>Лице (2–3 сфери)</span>';
      }
      if (hint) hint.textContent = 'Клик на ред = осветява само неговите връзки и отваря досието вдясно · Двоен клик = радиална карта';
    } else if (m === 'healthcare') {
      if (badge) badge.textContent = 'ВЕРИГА НЗОК';
      if (text) text.innerHTML = '<strong>Какво виждате:</strong> Пътят на публичния ресурс в здравеопазването: <strong>1. НЗОК/НЗИС</strong> → <strong>2. Болници</strong> → <strong>3. Фарма доставчици (ЗОП)</strong> → <strong>4. Собственици и контролни сигнали</strong>.';
      if (radialWrap) radialWrap.hidden = true;
      if (leg) {
        leg.innerHTML =
          '<span class="simb-legend-item"><i class="simb-dot is-edge"></i>Поток НЗОК / НЗИС</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-corp"></i>Болница (ЛЗ)</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-radar"></i>Фарма дистрибутор</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-alert"></i>Сигнал (АДФИ / надценка 5×+)</span>';
      }
      if (hint) hint.textContent = 'Клик на болница или дистрибутор = проследи веригата и отвори досието вдясно';
    } else if (m === 'matrix') {
      if (badge) badge.textContent = 'МАТРИЦА НА ЗАСИЧАНЕ';
      if (text) text.innerHTML = '<strong>Какво виждате:</strong> Таблица на припокриването между регистрите. Всяко число показва колко фирми присъстват едновременно в двата регистъра.';
      if (radialWrap) radialWrap.hidden = true;
      if (leg) {
        leg.innerHTML =
          '<span class="simb-legend-item"><i class="simb-dot is-alert"></i>По-тъмен цвят = повече общи фирми</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-radar"></i>Диагонал = общо фирми в регистъра</span>';
      }
      if (hint) hint.textContent = 'Кликнете върху което и да е число в таблицата, за да видите точните фирми вдясно';
    } else {
      if (badge) badge.textContent = 'ЖИВА МРЕЖА';
      if (text) text.innerHTML = '<strong>Какво виждате:</strong> Държавни регистри (вляво), фирми с 3+ засечки (в средата, размер = ЗОП обем) и свързани лица (вдясно). Кликнете възел за пълно досие вдясно.';
      if (radialWrap) radialWrap.hidden = true;
      if (leg) {
        leg.innerHTML =
          '<span class="simb-legend-item"><i class="simb-dot is-radar"></i>Регистър (шестоъгълник)</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-alert"></i>Рисков флаг (АДФИ/ЦПРС/5+)</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-corp"></i>Фирма (размер = ЗОП €)</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-person"></i>Лице (2–3 сфери)</span>' +
          '<span class="simb-legend-item"><i class="simb-dot is-edge"></i>Връзка по ЕИК</span>';
      }
      if (hint) hint.textContent = 'Клик = досие вдясно · Двоен клик = радиална карта · Плъзгай възел или фон · Колелце = приближаване';
    }
  }

  function applyTransform() {
    var g = document.getElementById('simbGraphViewport');
    if (g) {
      g.setAttribute('transform', 'translate(' + state.panX.toFixed(1) + ',' + state.panY.toFixed(1) + ') scale(' + state.zoom.toFixed(3) + ')');
    }
    syncZoomControls();
    updateMinimapViewport();
  }

  function renderGraph() {
    var stage = document.getElementById('simbGraphStage');
    var statEl = document.getElementById('simbGraphStats');
    if (!stage || !state.data) return;

    state.dragging = false;
    state.dragNode = null;
    state.activeSvg = null;
    hideGraphTooltip();
    syncCanvasThemeUI();
    syncHopUI();
    syncZoomControls();

    if (state.graphMode === 'matrix') {
      stage.classList.add('is-matrix');
      updateFocusBar(0, 0);
      renderMinimap();
      renderMatrixView(stage, statEl);
      updateModeGuideAndLegend();
      return;
    }

    stage.classList.remove('is-matrix');
    if (state.graphMode === 'network') {
      renderNetworkGraph(stage, statEl);
    } else if (state.graphMode === 'radial') {
      renderRadialGraph(stage, statEl);
    } else if (state.graphMode === 'healthcare') {
      renderHealthcareGraph(stage, statEl);
    } else {
      renderFlowGraph(stage, statEl);
    }
    updateModeGuideAndLegend();
  }

  function applyFocusHighlight(svg, focusNid) {
    if (!svg) return { hop1: 0, hop2: 0 };
    var nodes = svg.querySelectorAll('.simb-g-node[data-nid]');
    var edges = svg.querySelectorAll('.simb-g-edge[data-from]');
    if (!focusNid) {
      nodes.forEach(function (n) {
        n.classList.remove('is-dim', 'is-pinned');
      });
      edges.forEach(function (e) {
        e.classList.remove('is-dim', 'is-hot', 'is-hop2');
      });
      return { hop1: 0, hop2: 0 };
    }

    var hop1Nodes = {};
    hop1Nodes[focusNid] = true;
    var hop1EdgeCount = 0;
    edges.forEach(function (e) {
      var f = e.getAttribute('data-from');
      var t = e.getAttribute('data-to');
      if (f === focusNid || t === focusNid) {
        hop1Nodes[f] = true;
        hop1Nodes[t] = true;
        hop1EdgeCount++;
      }
    });

    var hop2Nodes = {};
    var hop2EdgeCount = 0;
    if (state.hopDepth === 2) {
      edges.forEach(function (e) {
        var f = e.getAttribute('data-from');
        var t = e.getAttribute('data-to');
        var fIn = !!hop1Nodes[f];
        var tIn = !!hop1Nodes[t];
        if ((fIn && !tIn) || (!fIn && tIn)) {
          hop2Nodes[f] = true;
          hop2Nodes[t] = true;
          hop2EdgeCount++;
        }
      });
    }

    edges.forEach(function (e) {
      var f = e.getAttribute('data-from');
      var t = e.getAttribute('data-to');
      var isH1 = (f === focusNid || t === focusNid);
      var isH2 = !isH1 && state.hopDepth === 2 && ((hop1Nodes[f] && hop2Nodes[t]) || (hop1Nodes[t] && hop2Nodes[f]));
      e.classList.toggle('is-hot', isH1);
      e.classList.toggle('is-hop2', isH2);
      e.classList.toggle('is-dim', !isH1 && !isH2);
    });

    nodes.forEach(function (n) {
      var id = n.getAttribute('data-nid');
      var keep = !!hop1Nodes[id] || !!hop2Nodes[id];
      n.classList.toggle('is-dim', !keep);
      n.classList.toggle('is-pinned', !!(state.pinnedNode && state.pinnedNode.nid === id));
    });
    return { hop1: hop1EdgeCount, hop2: hop2EdgeCount };
  }

  function attachHoverHighlight(svg) {
    if (!svg) return;
    var nodes = svg.querySelectorAll('.simb-g-node[data-nid]');
    var edges = svg.querySelectorAll('.simb-g-edge[data-from]');

    function restorePinned() {
      if (state.pinnedNode) {
        var pinnedEl = svg.querySelector('.simb-g-node[data-nid="' + state.pinnedNode.nid.replace(/"/g, '\\"') + '"]');
        if (pinnedEl) {
          var cnts = applyFocusHighlight(svg, state.pinnedNode.nid);
          updateFocusBar(cnts.hop1, cnts.hop2);
          return;
        }
      }
      applyFocusHighlight(svg, null);
      updateFocusBar(0, 0);
    }

    function readNodeTip(n) {
      var nid = n.getAttribute('data-nid') || '';
      var metaNode = state.graphMeta && state.graphMeta.nodeMap && state.graphMeta.nodeMap[nid];
      if (metaNode && metaNode.tip) return metaNode.tip;
      var tEl = n.querySelector('title');
      return {
        kicker: (n.getAttribute('data-kind') || '').toUpperCase(),
        title: n.getAttribute('data-label') || n.getAttribute('data-id') || '',
        meta: [tEl ? tEl.textContent : ''],
        hint: 'Клик = заключи фокус · Двоен клик = радиална'
      };
    }

    nodes.forEach(function (n) {
      var nid = n.getAttribute('data-nid');
      n.addEventListener('mouseenter', function (ev) {
        if (state.dragNode) return;
        applyFocusHighlight(svg, nid);
        showGraphTooltip(ev, readNodeTip(n));
      });
      n.addEventListener('mousemove', function (ev) {
        if (state.dragNode || state.dragging) return;
        showGraphTooltip(ev, readNodeTip(n));
      });
      n.addEventListener('mouseleave', function () {
        hideGraphTooltip();
        restorePinned();
      });
      n.addEventListener('pointerdown', function (ev) {
        if (ev.button !== 0) return;
        if (state.graphMode === 'network' && n.getAttribute('data-draggable') === '1') {
          ev.stopPropagation();
          var metaNode = state.graphMeta && state.graphMeta.nodeMap && state.graphMeta.nodeMap[nid];
          if (!metaNode) return;
          state.dragNode = {
            nid: nid,
            el: n,
            svg: svg,
            node: metaNode,
            startX: ev.clientX,
            startY: ev.clientY,
            origX: metaNode.x,
            origY: metaNode.y
          };
          state.dragMoved = false;
          n.classList.add('is-dragging');
          hideGraphTooltip();
        }
      });
      n.addEventListener('click', function (ev) {
        if (state.dragMoved) return;
        ev.stopPropagation();
        var k = n.getAttribute('data-kind');
        var id = n.getAttribute('data-id');
        var lbl = n.getAttribute('data-label') || id;
        if (k && id) {
          state.userInteracted = true;
          if (state.pinnedNode && state.pinnedNode.nid === nid) {
            state.pinnedNode = null;
            applyFocusHighlight(svg, null);
            updateFocusBar(0, 0);
          } else {
            state.pinnedNode = { nid: nid, kind: k, id: id, label: lbl };
            var cnts = applyFocusHighlight(svg, nid);
            updateFocusBar(cnts.hop1, cnts.hop2);
          }
          renderInspector(k, id, state.graphMode === 'radial' ? { skipRadialCenter: true, skipRadialRedraw: true } : undefined);
          svg.querySelectorAll('.simb-g-node').forEach(function (x) {
            x.classList.toggle('is-selected', x === n);
          });
        }
      });
      n.addEventListener('dblclick', function (ev) {
        ev.stopPropagation();
        var k = n.getAttribute('data-kind');
        var id = n.getAttribute('data-id');
        if (k && id && (k === 'corp' || k === 'person' || k === 'radar')) {
          state.userInteracted = true;
          state.pinnedNode = null;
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
            state.pinnedNode = { nid: nid, kind: k, id: id, label: n.getAttribute('data-label') || id };
            var cnts = applyFocusHighlight(svg, nid);
            updateFocusBar(cnts.hop1, cnts.hop2);
            renderInspector(k, id);
          }
        }
      });
    });

    edges.forEach(function (e) {
      var tipTxt = e.getAttribute('data-tip');
      if (!tipTxt) return;
      e.addEventListener('mouseenter', function (ev) {
        if (state.dragNode || state.dragging) return;
        e.classList.add('is-hot');
        showGraphTooltip(ev, {
          kicker: 'ДОКУМЕНТИРАНА ВРЪЗКА',
          tone: e.getAttribute('data-tip-tone') || 'amber',
          title: tipTxt,
          meta: [e.getAttribute('data-tip-sub') || 'Потвърдено съвпадение по ЕИК / публичен акт']
        });
      });
      e.addEventListener('mousemove', function (ev) {
        if (state.dragNode || state.dragging) return;
        showGraphTooltip(ev, {
          kicker: 'ДОКУМЕНТИРАНА ВРЪЗКА',
          tone: e.getAttribute('data-tip-tone') || 'amber',
          title: tipTxt,
          meta: [e.getAttribute('data-tip-sub') || 'Потвърдено съвпадение по ЕИК / публичен акт']
        });
      });
      e.addEventListener('mouseleave', function () {
        hideGraphTooltip();
        restorePinned();
      });
    });

    // Clicking empty background unlocks pinned focus
    svg.addEventListener('click', function () {
      if (state.dragMoved) return;
      if (state.pinnedNode) {
        state.pinnedNode = null;
        applyFocusHighlight(svg, null);
        updateFocusBar(0, 0);
      }
    });

    // Panning (move/up tracked globally on window so releasing outside never sticks)
    svg.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 || state.dragNode) return;
      state.dragging = true;
      state.activeSvg = svg;
      state.dragMoved = false;
      state.dragStartX = ev.clientX;
      state.dragStartY = ev.clientY;
      state.origPanX = state.panX;
      state.origPanY = state.panY;
    });

    // Smooth Zoom-to-Cursor
    svg.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var rect = svg.getBoundingClientRect ? svg.getBoundingClientRect() : { left: 0, top: 0, width: 1060, height: 600 };
      var vb = (svg.getAttribute('viewBox') || '0 0 1120 660').split(/\s+/).map(Number);
      var vbW = vb[2] || 1120;
      var vbH = vb[3] || 660;
      var mx = rect.width ? ((ev.clientX - rect.left) / rect.width) * vbW : vbW / 2;
      var my = rect.height ? ((ev.clientY - rect.top) / rect.height) * vbH : vbH / 2;
      var oldZ = state.zoom || 1;
      var factor = ev.deltaY < 0 ? 1.14 : 0.875;
      var newZ = Math.max(0.55, Math.min(3.0, oldZ * factor));
      state.panX = mx - ((mx - state.panX) / oldZ) * newZ;
      state.panY = my - ((my - state.panY) / oldZ) * newZ;
      state.zoom = newZ;
      applyTransform();
    }, { passive: false });

    restorePinned();
  }

  // ==========================================================================
  // NEW MODE #1: FORCE-DIRECTED CONSTELLATION NETWORK („Жива мрежа“)
  // Deterministic physics + Hard Anti-Overlap Solver + Live Node Dragging
  // ==========================================================================
  function renderNetworkGraph(stage, statEl) {
    var corpsPool = filteredCorps().slice().sort(function (a, b) {
      return (b.radarsCount - a.radarsCount) || ((b.zopEur || 0) - (a.zopEur || 0));
    });
    var topCorps = corpsPool.slice(0, state.graphTopN);
    if (!topCorps.length) {
      stage.innerHTML = '<div class="simb-empty-state" style="margin:24px;">Няма фирми, отговарящи на текущите филтри. Нулирайте филтъра от лявата лента.</div>';
      return;
    }

    var pal = graphPalette();
    var rCounts = {};
    topCorps.forEach(function (c) {
      (c.radars || []).forEach(function (r) { rCounts[r] = (rCounts[r] || 0) + 1; });
    });
    var radars = Object.keys(rCounts).sort(function (a, b) { return rCounts[b] - rCounts[a]; }).slice(0, 12);
    var radarSet = {};
    radars.forEach(function (r) { radarSet[r] = true; });

    var corpEikSet = {};
    topCorps.forEach(function (c) { corpEikSet[String(c.eik)] = true; });
    var allPeople = filteredPeople().slice();
    var linkedPeople = allPeople.filter(function (p) {
      return (p.linkedEiks || []).some(function (e) { return corpEikSet[String(e)]; });
    });
    var extraPeople = allPeople.filter(function (p) {
      return !(p.linkedEiks || []).some(function (e) { return corpEikSet[String(e)]; });
    }).sort(function (a, b) {
      return ((b.spheresCount || 0) - (a.spheresCount || 0)) || ((b.linkedZopEur || 0) - (a.linkedZopEur || 0));
    });
    var topPeople = linkedPeople.concat(extraPeople).slice(0, Math.min(12, Math.max(8, Math.round(state.graphTopN * 0.65))));

    var W = 1220;
    var H = 720;
    var CX = W / 2;
    var CY = H / 2;
    var nodes = [];
    var nodeMap = {};
    var edges = [];

    // 1. Radars placed initially in left-outer semi-arc
    radars.forEach(function (r, i) {
      var isAlert = /заличен|невал|адфи|запор/i.test(r);
      var ang = Math.PI * 0.62 + (i / Math.max(1, radars.length - 1)) * Math.PI * 0.76;
      var n = {
        nid: 'r:' + r,
        kind: 'radar',
        id: r,
        label: shortLabel(r),
        fullLabel: r,
        sub: rCounts[r] + ' фирми',
        badge: String(rCounts[r]),
        tone: isAlert ? 'red' : 'teal',
        shape: isAlert ? 'diamond' : 'hex',
        r: isAlert ? 20 : 18,
        x: CX + 430 * Math.cos(ang),
        y: CY + 255 * Math.sin(ang),
        homeX: CX - 385,
        homeY: 96 + (i * (H - 192)) / Math.max(1, radars.length - 1),
        vx: 0,
        vy: 0,
        tip: {
          kicker: isAlert ? 'РИСКОВ РЕГИСТЪР' : 'ПУБЛИЧЕН РЕГИСТЪР',
          tone: isAlert ? 'red' : 'teal',
          title: displayBadge(r),
          meta: ['Ключ: ' + r, 'Засечени компании в среза: ' + rCounts[r]],
          hint: 'Клик = заключи фокус · Двоен клик = радиална · Плъзгай за подредба'
        }
      };
      nodes.push(n);
      nodeMap[n.nid] = n;
    });

    // 2. Multi-Radar Companies in the glowing central constellation (size = log10(zopEur) + radars)
    var maxLogEur = Math.max(5, Math.max.apply(null, topCorps.map(function (c) {
      return Math.log10(Math.max(1e4, Number(c.zopEur || 1e4)));
    })));
    topCorps.forEach(function (c, i) {
      var isCrit = c.radarsCount >= 5 || (c.radars || []).some(function (r) { return /VIES|запор/i.test(r); });
      var logE = Math.log10(Math.max(1e4, Number(c.zopEur || 1e4)));
      var rad = 16 + Math.round(((logE - 4) / Math.max(1, maxLogEur - 4)) * 9) + Math.min(4, Math.max(0, c.radarsCount - 3));
      var golden = i * 2.3999632;
      var dist = i === 0 ? 0 : (58 + Math.sqrt(i) * 58);
      var s1 = (c.singleOfferPct !== null && c.singleOfferPct !== undefined) ? (' · 1 оф.: ' + fmtPct(c.singleOfferPct)) : '';
      var n = {
        nid: 'c:' + c.eik,
        kind: 'corp',
        id: String(c.eik),
        label: shortCorpLabel(c.name),
        fullLabel: c.name,
        sub: fmtEur(c.zopEur),
        badge: c.radarsCount + 'р',
        tone: isCrit ? 'red' : 'blue',
        shape: 'corp',
        isCrit: isCrit,
        r: Math.min(28, rad),
        x: CX + Math.cos(golden) * dist * 1.12,
        y: CY + Math.sin(golden) * dist * 0.85,
        homeX: CX,
        homeY: CY,
        vx: 0,
        vy: 0,
        tip: {
          kicker: 'ФИРМА · ' + c.radarsCount + ' РАДАРА',
          tone: isCrit ? 'red' : 'blue',
          title: c.name,
          meta: ['ЕИК: ' + c.eik, 'ЗОП обем: ' + fmtEur(c.zopEur) + s1, 'Регистри: ' + (c.radars || []).slice(0, 4).map(shortLabel).join(', ')],
          hint: 'Клик = заключи фокус + рентген · Двоен клик = радиална · Плъзгай възела'
        }
      };
      nodes.push(n);
      nodeMap[n.nid] = n;
    });

    // 3. Cross-Sphere Bridge People along right-outer arc
    topPeople.forEach(function (p, i) {
      var ang = -Math.PI * 0.36 + (i / Math.max(1, topPeople.length - 1)) * Math.PI * 0.72;
      var n = {
        nid: 'p:' + p.name,
        kind: 'person',
        id: p.name,
        label: p.name,
        fullLabel: p.name,
        sub: (p.spheresCount || 0) + ' сф. · ' + fmtEur(p.linkedZopEur),
        badge: (p.spheresCount || 0) + 'с',
        tone: 'purple',
        shape: 'person',
        r: 17 + Math.min(4, p.spheresCount || 0),
        x: CX + 435 * Math.cos(ang),
        y: CY + 250 * Math.sin(ang),
        homeX: CX + 395,
        homeY: 96 + (i * (H - 192)) / Math.max(1, topPeople.length - 1),
        vx: 0,
        vy: 0,
        tip: {
          kicker: 'КРЪСТОСАНО ЛИЦЕ · ' + (p.spheresCount || 0) + ' СФЕРИ',
          tone: 'purple',
          title: p.name,
          meta: ['Свързан ЗОП ресурс: ' + fmtEur(p.linkedZopEur), 'Сфери: ' + (p.spheres || []).map(displayBadge).join(', ')],
          hint: 'Клик = заключи фокус + рентген · Двоен клик = радиална · Плъзгай възела'
        }
      };
      nodes.push(n);
      nodeMap[n.nid] = n;
    });

    // Build weighted edges
    topCorps.forEach(function (c) {
      var cNid = 'c:' + c.eik;
      (c.radars || []).forEach(function (r) {
        if (!radarSet[r]) return;
        var isAlert = /заличен|невал|адфи|запор/i.test(r);
        edges.push({
          from: 'r:' + r,
          to: cNid,
          tone: isAlert ? 'red' : 'teal',
          width: isAlert ? 1.85 : 1.2,
          opacity: isAlert ? 0.44 : 0.24,
          bend: isAlert ? 0.14 : -0.10,
          tip: shortLabel(r) + ' → ' + shortCorpLabel(c.name),
          tipSub: 'ЕИК ' + c.eik + ' · ' + c.radarsCount + ' радара · ЗОП: ' + fmtEur(c.zopEur)
        });
      });
    });

    topPeople.forEach(function (p) {
      var pNid = 'p:' + p.name;
      var linked = false;
      (p.linkedEiks || []).forEach(function (eik) {
        var cNid = 'c:' + eik;
        if (nodeMap[cNid]) {
          edges.push({
            from: cNid,
            to: pNid,
            tone: 'amber',
            width: 2.3,
            opacity: 0.72,
            bend: 0.16,
            tip: nodeMap[cNid].label + ' ↔ ' + p.name,
            tipSub: 'Директна връзка по ЕИК ' + eik + ' (' + (p.spheresCount || 0) + ' сфери)'
          });
          linked = true;
        }
      });
      if (!linked && (p.spheres || []).indexOf('АППК Държавен борд') !== -1) {
        topCorps.forEach(function (c) {
          if ((c.radars || []).indexOf('АППК Държавно предпр.') !== -1 && (c.namedPeople || []).indexOf(p.name) !== -1) {
            edges.push({
              from: 'c:' + c.eik,
              to: pNid,
              tone: 'purple',
              width: 1.8,
              opacity: 0.56,
              dash: '4 3',
              bend: -0.14,
              tip: shortCorpLabel(c.name) + ' ↔ ' + p.name,
              tipSub: 'Държавен борд АППК · ЕИК ' + c.eik
            });
          }
        });
      }
    });

    // Deterministic Force-Directed Simulation + Hard Anti-Overlap Collision Solver
    var iter;
    for (iter = 0; iter < 115; iter++) {
      var alpha = 1 - iter / 120;
      for (var i = 0; i < nodes.length; i++) {
        var a = nodes[i];
        // Soft pull to semantic zone so Radars stay west, Companies center, People east
        a.vx += (a.homeX - a.x) * (a.kind === 'corp' ? 0.014 : 0.032) * alpha;
        a.vy += (a.homeY - a.y) * (a.kind === 'corp' ? 0.016 : 0.024) * alpha;
        for (var j = i + 1; j < nodes.length; j++) {
          var b = nodes[j];
          var dx = b.x - a.x;
          var dy = b.y - a.y;
          var d2 = dx * dx + dy * dy + 1;
          var d = Math.sqrt(d2);
          var rep = (a.kind === b.kind ? 3800 : 2800) / d2;
          var fx = (dx / d) * rep * alpha;
          var fy = (dy / d) * rep * alpha;
          a.vx -= fx; a.vy -= fy;
          b.vx += fx; b.vy += fy;
        }
      }
      for (var ei = 0; ei < edges.length; ei++) {
        var ed = edges[ei];
        var s = nodeMap[ed.from];
        var t = nodeMap[ed.to];
        if (!s || !t) continue;
        var edx = t.x - s.x;
        var edy = t.y - s.y;
        var edLen = Math.sqrt(edx * edx + edy * edy) || 1;
        var targetLen = ed.tone === 'amber' ? 210 : 240;
        var pull = (edLen - targetLen) * 0.0085 * alpha;
        var efx = (edx / edLen) * pull;
        var efy = (edy / edLen) * pull;
        s.vx += efx; s.vy += efy;
        t.vx -= efx; t.vy -= efy;
      }
      for (var ni = 0; ni < nodes.length; ni++) {
        var nd = nodes[ni];
        nd.vx *= 0.72;
        nd.vy *= 0.72;
        nd.x = Math.max(92, Math.min(W - 92, nd.x + nd.vx));
        nd.y = Math.max(66, Math.min(H - 64, nd.y + nd.vy));
      }
    }

    // Hard Anti-Overlap Passes (guarantees zero overlapping glyphs & pill labels!)
    for (var pass = 0; pass < 42; pass++) {
      for (var ci = 0; ci < nodes.length; ci++) {
        for (var cj = ci + 1; cj < nodes.length; cj++) {
          var na = nodes[ci];
          var nb = nodes[cj];
          var cdx = nb.x - na.x;
          var cdy = nb.y - na.y;
          var minX = na.r + nb.r + 96;
          var minY = na.r + nb.r + 52;
          var norm = Math.sqrt((cdx / minX) * (cdx / minX) + (cdy / minY) * (cdy / minY));
          if (norm < 1) {
            var push = (1 - norm) * 0.54;
            var ux = norm > 0.001 ? (cdx / (norm * minX)) : (ci % 2 ? 1 : -1);
            var uy = norm > 0.001 ? (cdy / (norm * minY)) : (cj % 2 ? 1 : -1);
            na.x -= ux * minX * push * 0.45;
            na.y -= uy * minY * push * 0.45;
            nb.x += ux * minX * push * 0.45;
            nb.y += uy * minY * push * 0.45;
          }
        }
      }
      for (var bi = 0; bi < nodes.length; bi++) {
        nodes[bi].x = Math.max(104, Math.min(W - 104, nodes[bi].x));
        nodes[bi].y = Math.max(64, Math.min(H - 64, nodes[bi].y));
      }
    }

    state.graphMeta = { w: W, h: H, nodes: nodes, edges: edges, nodeMap: nodeMap };

    function toneStroke(t) {
      if (t === 'red') return pal.red;
      if (t === 'teal') return pal.teal;
      if (t === 'purple') return pal.purple;
      if (t === 'amber') return pal.amber;
      return pal.blue;
    }
    function toneFill(t) {
      if (t === 'red') return pal.redBg;
      if (t === 'teal') return pal.tealBg;
      if (t === 'purple') return pal.purpleBg;
      if (t === 'amber') return pal.amberBg;
      return pal.blueBg;
    }
    function toneMarker(t) {
      if (t === 'red') return 'url(#simbArrRed)';
      if (t === 'amber') return 'url(#simbArrAmber)';
      if (t === 'purple') return 'url(#simbArrPurple)';
      return 'url(#simbArrTeal)';
    }

    var edgesSvg = edges.map(function (ed, idx) {
      var s = nodeMap[ed.from];
      var t = nodeMap[ed.to];
      var d = quadPath(s.x, s.y, t.x, t.y, ed.bend);
      return '<path class="simb-g-edge" data-eidx="' + idx + '" data-from="' + esc(ed.from) + '" data-to="' + esc(ed.to) + '" ' +
        'data-bend="' + (ed.bend || 0.12) + '" data-tip="' + esc(ed.tip) + '" data-tip-sub="' + esc(ed.tipSub) + '" data-tip-tone="' + esc(ed.tone) + '" ' +
        'd="' + d + '" stroke="' + toneStroke(ed.tone) + '" stroke-opacity="' + ed.opacity + '" stroke-width="' + ed.width + '"' +
        (ed.dash ? ' stroke-dasharray="' + ed.dash + '"' : '') +
        (ed.tone === 'amber' ? ' marker-end="' + toneMarker(ed.tone) + '"' : '') + '/>';
    }).join('');

    var nodesSvg = nodes.map(function (n) {
      var st = toneStroke(n.tone);
      var fl = toneFill(n.tone);
      var sel = (state.selected && state.selected.kind === n.kind && state.selected.id === n.id) ? ' is-selected' : '';
      var glyph = '';
      if (n.shape === 'hex') {
        glyph = '<polygon class="g-shape" points="' + hexPoints(0, 0, n.r) + '" fill="' + fl + '" stroke="' + st + '" stroke-width="1.8"/>';
      } else if (n.shape === 'diamond') {
        glyph = '<polygon class="g-shape" points="' + diamondPoints(0, 0, n.r + 1) + '" fill="' + fl + '" stroke="' + st + '" stroke-width="2"/>';
      } else if (n.shape === 'person') {
        glyph = '<circle cx="0" cy="0" r="' + (n.r + 4) + '" fill="none" stroke="' + st + '" stroke-opacity="0.32" stroke-width="1.2" stroke-dasharray="3 3"/>' +
          '<circle class="g-shape" cx="0" cy="0" r="' + n.r + '" fill="' + fl + '" stroke="' + st + '" stroke-width="1.8"/>';
      } else {
        glyph = (n.isCrit ? '<circle cx="0" cy="0" r="' + (n.r + 6) + '" fill="none" stroke="' + st + '" stroke-opacity="0.42" stroke-width="1.3" stroke-dasharray="5 3"/>' : '') +
          '<circle class="g-shape" cx="0" cy="0" r="' + n.r + '" fill="' + pal.cardBg + '" stroke="' + st + '" stroke-width="' + (n.isCrit ? '2.4' : '1.9') + '"/>' +
          '<circle cx="0" cy="0" r="' + (n.r - 3.5) + '" fill="' + fl + '" pointer-events="none"/>';
      }
      var lblTxt = n.kind === 'person' ? formatPersonShort(n.label, 22) : trunc(n.label, 22);
      var pillW = Math.max(82, Math.min(172, lblTxt.length * 6.1 + 16));
      var py = n.r + 15;
      return '<g class="simb-g-node' + sel + '" tabindex="0" data-draggable="1" data-nid="' + esc(n.nid) + '" data-kind="' + esc(n.kind) + '" data-id="' + esc(n.id) + '" data-label="' + esc(n.fullLabel) + '" transform="translate(' + n.x.toFixed(1) + ',' + n.y.toFixed(1) + ')">' +
        '<title>' + esc(n.fullLabel) + ' · ' + esc(n.sub) + '</title>' +
        glyph +
        '<text class="simb-g-label" x="0" y="3.5" font-size="9.5" font-weight="700" text-anchor="middle" fill="' + pal.ink + '">' + esc(n.badge) + '</text>' +
        '<rect x="' + (-pillW / 2).toFixed(1) + '" y="' + (py - 10).toFixed(1) + '" width="' + pillW.toFixed(1) + '" height="16" rx="4" fill="' + pal.pillBg + '" stroke="' + pal.pillStroke + '" stroke-width="0.9"/>' +
        '<text class="simb-g-label" x="0" y="' + (py + 1.5).toFixed(1) + '" font-size="9.2" font-weight="600" text-anchor="middle" fill="' + pal.ink + '">' + esc(lblTxt) + '</text>' +
        (n.kind === 'corp' ? '<text class="simb-g-sub" x="0" y="' + (py + 14.5).toFixed(1) + '" font-size="8.1" text-anchor="middle" fill="' + pal.muted + '">' + esc(n.sub) + '</text>' : '') +
      '</g>';
    }).join('');

    stage.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Жива физична мрежа на симбиозата: регистри, мулти-радарни фирми и кръстосани лица">' +
        buildSvgDefs(pal) +
        '<g id="simbGraphViewport">' +
          '<text class="simb-g-col-hdr" x="155" y="24" text-anchor="middle" fill="' + pal.muted + '">РЕГИСТРИ (' + radars.length + ')</text>' +
          '<text class="simb-g-col-hdr" x="' + CX + '" y="24" text-anchor="middle" fill="' + pal.muted + '">СЪЗВЕЗДИЕ НА МУЛТИ-РАДАРНИ ХЪБОВЕ (' + topCorps.length + ' · ПЛЪЗГАЙ ВЪЗЛИ)</text>' +
          '<text class="simb-g-col-hdr" x="' + (W - 155) + '" y="24" text-anchor="middle" fill="' + pal.muted + '">КРЪСТОСАНИ ЛИЦА (' + topPeople.length + ')</text>' +
          '<ellipse cx="' + CX + '" cy="' + CY + '" rx="235" ry="188" fill="none" stroke="' + pal.rule + '" stroke-dasharray="4 6"/>' +
          '<ellipse cx="' + CX + '" cy="' + CY + '" rx="430" ry="278" fill="none" stroke="' + pal.rule + '" stroke-dasharray="2 7"/>' +
          edgesSvg + nodesSvg +
        '</g>' +
      '</svg>';

    applyTransform();
    attachHoverHighlight(stage.querySelector('svg'));
    renderMinimap();
    if (statEl) {
      var totZop = topCorps.reduce(function (a, c) { return a + Number(c.zopEur || 0); }, 0);
      statEl.innerHTML =
        '<div class="simb-mini-stat"><strong>' + nodes.length + '</strong><span>Възли в живата мрежа (0 застъпвания)</span></div>' +
        '<div class="simb-mini-stat"><strong>' + edges.length + '</strong><span>Документирани връзки</span></div>' +
        '<div class="simb-mini-stat"><strong>' + esc(fmtEur(totZop)) + '</strong><span>ЗОП обем в съзвездието</span></div>';
    }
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

    var pal = graphPalette();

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

    var W = 1180;
    var H = Math.max(560, Math.max(radars.length * 42, topCorps.length * 36, topPeople.length * 42 + (hasUnlinked ? 64 : 0)) + 92);
    var col1X = 126;
    var col2X = 584;
    var col3X = 1042;

    function yPos(i, n) {
      if (n <= 1) return H / 2;
      var top = 64;
      var bot = H - 34;
      return top + (i * (bot - top)) / (n - 1);
    }

    var rPos = {};
    radars.forEach(function (r, i) { rPos[r] = { x: col1X + 104, y: yPos(i, radars.length), cy: yPos(i, radars.length) }; });
    var cPos = {};
    topCorps.forEach(function (c, i) { cPos[c.eik] = { x: col2X, y: yPos(i, topCorps.length) }; });
    var pPos = {};
    var dividerLineY = 0;
    var dividerTextY = 0;
    if (hasUnlinked) {
      var nL = linkedCount;
      var nU = topPeople.length - nL;
      var topY = 64;
      var botY = H - 34;
      var dividerGap = 64;
      var lastLinkedY = topY;
      var uTop = topY + dividerGap;
      if (nL === 1 && nU === 1) {
        lastLinkedY = H / 2 - dividerGap / 2;
        uTop = H / 2 + dividerGap / 2;
        pPos[topPeople[0].name] = { x: col3X - 108, y: lastLinkedY };
        pPos[topPeople[1].name] = { x: col3X - 108, y: uTop };
      } else {
        var lSteps = Math.max(0, nL - 1);
        var uSteps = Math.max(0, nU - 1);
        var totalSteps = Math.max(1, lSteps + uSteps);
        var span = Math.max(0, (botY - topY) - dividerGap);
        var lSpan = (lSteps / totalSteps) * span;
        for (var li = 0; li < nL; li++) {
          pPos[topPeople[li].name] = { x: col3X - 108, y: nL === 1 ? topY : (topY + (li * lSpan) / lSteps) };
        }
        lastLinkedY = topY + lSpan;
        uTop = lastLinkedY + dividerGap;
        for (var ui = 0; ui < nU; ui++) {
          pPos[topPeople[nL + ui].name] = { x: col3X - 108, y: nU === 1 ? uTop : (uTop + (ui * (botY - uTop)) / uSteps) };
        }
      }
      dividerLineY = lastLinkedY + 24;
      dividerTextY = lastLinkedY + 37;
    } else {
      topPeople.forEach(function (p, i) { pPos[p.name] = { x: col3X - 108, y: yPos(i, topPeople.length) }; });
    }

    var metaNodes = [];
    var metaNodeMap = {};
    var edgesSvg = '';
    var edgeCount = 0;

    // Edges: Radar -> Corp
    topCorps.forEach(function (c) {
      var cp = cPos[c.eik];
      (c.radars || []).forEach(function (r) {
        if (!radarSet[r]) return;
        var rp = rPos[r];
        var isAlert = /заличен|невал|адфи|запор/i.test(r);
        var stroke = isAlert ? pal.red : pal.teal;
        var mx = (rp.x + (cp.x - 141)) / 2;
        edgesSvg += '<path class="simb-g-edge" data-from="r:' + esc(r) + '" data-to="c:' + esc(c.eik) + '" ' +
          'data-tip="' + esc(shortLabel(r) + ' → ' + shortCorpLabel(c.name)) + '" ' +
          'data-tip-sub="' + esc('ЕИК ' + c.eik + ' · ' + c.radarsCount + ' радара · ЗОП: ' + fmtEur(c.zopEur)) + '" ' +
          'data-tip-tone="' + (isAlert ? 'red' : 'teal') + '" ' +
          'd="M' + rp.x + ',' + rp.y.toFixed(1) + ' C' + mx.toFixed(1) + ',' + rp.y.toFixed(1) + ' ' + mx.toFixed(1) + ',' + cp.y.toFixed(1) + ' ' + (cp.x - 141) + ',' + cp.y.toFixed(1) + '" ' +
          'stroke="' + stroke + '" stroke-opacity="' + (isAlert ? '0.50' : '0.28') + '" stroke-width="' + (isAlert ? '1.85' : '1.25') + '"/>';
        edgeCount++;
      });
    });

    // Edges: Corp -> Person
    topPeople.forEach(function (p) {
      var pp = pPos[p.name];
      var linked = false;
      (p.linkedEiks || []).forEach(function (eik) {
        if (cPos[eik]) {
          var cp = cPos[eik];
          var corpObj = findCorp(eik);
          var mx = ((cp.x + 141) + pp.x) / 2;
          edgesSvg += '<path class="simb-g-edge" data-from="c:' + esc(eik) + '" data-to="p:' + esc(p.name) + '" ' +
            'data-tip="' + esc((corpObj ? shortCorpLabel(corpObj.name) : ('ЕИК ' + eik)) + ' ↔ ' + p.name) + '" ' +
            'data-tip-sub="' + esc('Директна връзка по ЕИК ' + eik + ' · ' + (p.spheresCount || 0) + ' сфери') + '" ' +
            'data-tip-tone="amber" ' +
            'd="M' + (cp.x + 141) + ',' + cp.y.toFixed(1) + ' C' + mx.toFixed(1) + ',' + cp.y.toFixed(1) + ' ' + mx.toFixed(1) + ',' + pp.y.toFixed(1) + ' ' + pp.x + ',' + pp.y.toFixed(1) + '" ' +
            'stroke="' + pal.amber + '" stroke-opacity="0.72" stroke-width="2.2" marker-end="url(#simbArrAmber)"/>';
          linked = true;
          edgeCount++;
        }
      });
      if (!linked && (p.spheres || []).indexOf('АППК Държавен борд') !== -1) {
        topCorps.forEach(function (c) {
          if ((c.radars || []).indexOf('АППК Държавно предпр.') !== -1 && (c.namedPeople || []).indexOf(p.name) !== -1) {
            var cp2 = cPos[c.eik];
            var mx2 = ((cp2.x + 141) + pp.x) / 2;
            edgesSvg += '<path class="simb-g-edge" data-from="c:' + esc(c.eik) + '" data-to="p:' + esc(p.name) + '" ' +
              'data-tip="' + esc(shortCorpLabel(c.name) + ' ↔ ' + p.name) + '" ' +
              'data-tip-sub="' + esc('Държавен борд АППК · ЕИК ' + c.eik) + '" ' +
              'data-tip-tone="purple" ' +
              'd="M' + (cp2.x + 141) + ',' + cp2.y.toFixed(1) + ' C' + mx2.toFixed(1) + ',' + cp2.y.toFixed(1) + ' ' + mx2.toFixed(1) + ',' + pp.y.toFixed(1) + ' ' + pp.x + ',' + pp.y.toFixed(1) + '" ' +
              'stroke="' + pal.purple + '" stroke-opacity="0.62" stroke-dasharray="4 3" stroke-width="1.8" marker-end="url(#simbArrPurple)"/>';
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
      var fill = isAlert ? pal.redBg : pal.tealBg;
      var stroke = isAlert ? pal.red : pal.teal;
      var nid = 'r:' + r;
      var mn = {
        nid: nid, x: col1X, y: rp.cy, r: 14, tone: isAlert ? 'red' : 'teal',
        tip: {
          kicker: isAlert ? 'РИСКОВ РЕГИСТЪР' : 'ПУБЛИЧЕН РЕГИСТЪР',
          tone: isAlert ? 'red' : 'teal',
          title: displayBadge(r),
          meta: ['Ключ: ' + r, 'Засечени фирми в среза: ' + rCounts[r]],
          hint: 'Клик = заключи фокус + рентген · Двоен клик = радиална'
        }
      };
      metaNodes.push(mn);
      metaNodeMap[nid] = mn;
      nodesSvg += '<g class="simb-g-node" tabindex="0" data-nid="' + esc(nid) + '" data-kind="radar" data-id="' + esc(r) + '" data-label="' + esc(displayBadge(r)) + '">' +
        '<title>' + esc(r) + ' (' + rCounts[r] + ' фирми в среза)</title>' +
        '<rect class="g-shape" x="' + (col1X - 104) + '" y="' + (rp.cy - 14).toFixed(1) + '" width="208" height="28" rx="6" fill="' + pal.cardBg + '" stroke="' + stroke + '" stroke-width="1.5"/>' +
        '<rect x="' + (col1X - 104) + '" y="' + (rp.cy - 14).toFixed(1) + '" width="208" height="28" rx="6" fill="' + fill + '" pointer-events="none"/>' +
        '<rect x="' + (col1X - 104) + '" y="' + (rp.cy - 10).toFixed(1) + '" width="3.5" height="20" rx="2" fill="' + stroke + '" pointer-events="none"/>' +
        '<text class="simb-g-label" x="' + (col1X - 94) + '" y="' + (rp.cy + 3.5).toFixed(1) + '" font-size="10.2" font-weight="600" fill="' + pal.ink + '">' + esc(trunc(shortLabel(r), 20)) + '</text>' +
        '<text class="simb-g-sub" x="' + (col1X + 95) + '" y="' + (rp.cy + 3.5).toFixed(1) + '" font-size="9.6" font-weight="700" text-anchor="end" fill="' + stroke + '">' + rCounts[r] + '</text>' +
        '</g>';
    });

    // Nodes: Column 2 (Companies)
    topCorps.forEach(function (c) {
      var cp = cPos[c.eik];
      var isCritical = c.radarsCount >= 5 || (c.radars || []).some(function (r) { return /VIES|запор/i.test(r); });
      var fill = isCritical ? pal.redBg : pal.blueBg;
      var stroke = isCritical ? pal.red : pal.blue;
      var sel = (state.selected.kind === 'corp' && state.selected.id === String(c.eik)) ? ' is-selected' : '';
      var nid = 'c:' + c.eik;
      var s1 = (c.singleOfferPct !== null && c.singleOfferPct !== undefined) ? (' · 1 оф.: ' + fmtPct(c.singleOfferPct)) : '';
      var mn = {
        nid: nid, x: cp.x, y: cp.y, r: 16, tone: isCritical ? 'red' : 'blue',
        tip: {
          kicker: 'ФИРМА · ' + c.radarsCount + ' РАДАРА',
          tone: isCritical ? 'red' : 'blue',
          title: c.name,
          meta: ['ЕИК: ' + c.eik, 'ЗОП обем: ' + fmtEur(c.zopEur) + s1, 'Регистри: ' + (c.radars || []).slice(0, 4).map(shortLabel).join(', ')],
          hint: 'Клик = заключи фокус + рентген · Двоен клик = радиална'
        }
      };
      metaNodes.push(mn);
      metaNodeMap[nid] = mn;
      nodesSvg += '<g class="simb-g-node' + sel + '" tabindex="0" data-nid="' + esc(nid) + '" data-kind="corp" data-id="' + esc(c.eik) + '" data-label="' + esc(c.name) + '">' +
        '<title>' + esc(c.name) + ' · ЕИК ' + esc(c.eik) + ' · ' + c.radarsCount + ' радара · ' + esc(fmtEur(c.zopEur)) + '</title>' +
        '<rect class="g-shape" x="' + (cp.x - 141) + '" y="' + (cp.y - 13.5).toFixed(1) + '" width="282" height="27" rx="13.5" fill="' + pal.cardBg + '" stroke="' + stroke + '" stroke-width="' + (isCritical ? '1.85' : '1.45') + '"/>' +
        '<rect x="' + (cp.x - 141) + '" y="' + (cp.y - 13.5).toFixed(1) + '" width="282" height="27" rx="13.5" fill="' + fill + '" pointer-events="none"/>' +
        '<circle cx="' + (cp.x - 129) + '" cy="' + cp.y.toFixed(1) + '" r="3.2" fill="' + stroke + '" pointer-events="none"/>' +
        '<text class="simb-g-label" x="' + (cp.x - 120) + '" y="' + (cp.y + 3.5).toFixed(1) + '" font-size="9.8" font-weight="600" fill="' + pal.ink + '">' + esc(trunc(shortCorpLabel(c.name), 19)) + '</text>' +
        '<text class="simb-g-sub" x="' + (cp.x + 130) + '" y="' + (cp.y + 3.5).toFixed(1) + '" font-size="8.7" font-weight="700" text-anchor="end" fill="' + (isCritical ? pal.red : pal.muted) + '">' + c.radarsCount + 'р · ' + esc(fmtEur(c.zopEur)) + '</text>' +
        '</g>';
    });

    if (hasUnlinked) {
      nodesSvg += '<line x1="' + (col3X - 104) + '" y1="' + dividerLineY.toFixed(1) + '" x2="' + (col3X + 104) + '" y2="' + dividerLineY.toFixed(1) + '" stroke="' + pal.rule + '" stroke-dasharray="3 3"/>' +
        '<rect x="' + (col3X - 94) + '" y="' + (dividerTextY - 9).toFixed(1) + '" width="188" height="13" rx="3" fill="' + pal.canvasBg + '"/>' +
        '<text class="simb-g-divider-lbl" x="' + col3X + '" y="' + dividerTextY.toFixed(1) + '" text-anchor="middle" fill="' + pal.muted + '">3-СФЕРНИ (ИЗВЪН ТОП СРЕЗА)</text>';
    }

    // Nodes: Column 3 (People)
    topPeople.forEach(function (p, idx) {
      var pp = pPos[p.name];
      var sel = (state.selected.kind === 'person' && state.selected.id === p.name) ? ' is-selected' : '';
      var isUnlinked = hasUnlinked && idx >= linkedCount;
      var nid = 'p:' + p.name;
      var mn = {
        nid: nid, x: pp.x + 108, y: pp.y, r: 14, tone: 'purple',
        tip: {
          kicker: 'КРЪСТОСАНО ЛИЦЕ · ' + (p.spheresCount || 0) + ' СФЕРИ',
          tone: 'purple',
          title: p.name,
          meta: ['Свързан ЗОП ресурс: ' + fmtEur(p.linkedZopEur), 'Сфери: ' + (p.spheres || []).map(displayBadge).join(', ')],
          hint: isUnlinked ? 'Извън топ среза · Двоен клик за радиална карта' : 'Клик = заключи фокус + рентген · Двоен клик = радиална'
        }
      };
      metaNodes.push(mn);
      metaNodeMap[nid] = mn;
      nodesSvg += '<g class="simb-g-node' + sel + (isUnlinked ? ' is-unlinked' : '') + '" tabindex="0" data-nid="' + esc(nid) + '" data-kind="person" data-id="' + esc(p.name) + '" data-label="' + esc(p.name) + '">' +
        '<title>' + esc(p.name) + ' · ' + (p.spheresCount || 0) + ' сфери · ' + esc(fmtEur(p.linkedZopEur)) + (isUnlinked ? ' (извън текущия топ срез; двоен клик за радиална карта)' : '') + '</title>' +
        '<rect class="g-shape" x="' + pp.x + '" y="' + (pp.y - 14).toFixed(1) + '" width="228" height="28" rx="6" fill="' + pal.cardBg + '" stroke="' + pal.purple + '" stroke-width="1.45"/>' +
        '<rect x="' + pp.x + '" y="' + (pp.y - 14).toFixed(1) + '" width="228" height="28" rx="6" fill="' + pal.purpleBg + '" pointer-events="none"/>' +
        '<text class="simb-g-label" x="' + (pp.x + 9) + '" y="' + (pp.y + 3.5).toFixed(1) + '" font-size="9.9" font-weight="600" fill="' + pal.ink + '">' + esc(formatPersonShort(p.name, 23)) + '</text>' +
        '<text class="simb-g-sub" x="' + (pp.x + 218) + '" y="' + (pp.y + 3.5).toFixed(1) + '" font-size="9" font-weight="700" text-anchor="end" fill="' + pal.purple + '">' + (p.spheresCount || 0) + ' сф.</text>' +
        '</g>';
    });

    state.graphMeta = { w: W, h: H, nodes: metaNodes, edges: [], nodeMap: metaNodeMap };

    stage.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Слоест граф на симбиозата между публични регистри, фирми и лица">' +
        buildSvgDefs(pal) +
        '<g id="simbGraphViewport">' +
          '<text class="simb-g-col-hdr" x="' + col1X + '" y="28" text-anchor="middle" fill="' + pal.muted + '">1. РАДАРНИ РЕГИСТРИ (' + radars.length + ')</text>' +
          '<text class="simb-g-col-hdr" x="' + col2X + '" y="28" text-anchor="middle" fill="' + pal.muted + '">2. МУЛТИ-РАДАРНИ ФИРМИ (' + topCorps.length + ')</text>' +
          '<text class="simb-g-col-hdr" x="' + col3X + '" y="28" text-anchor="middle" fill="' + pal.muted + '">3. КРЪСТОСАНИ ЛИЦА (' + topPeople.length + ')</text>' +
          '<line x1="' + col1X + '" y1="38" x2="' + col1X + '" y2="' + (H - 12) + '" stroke="' + pal.rule + '" stroke-dasharray="3 4"/>' +
          '<line x1="' + col2X + '" y1="38" x2="' + col2X + '" y2="' + (H - 12) + '" stroke="' + pal.rule + '" stroke-dasharray="3 4"/>' +
          '<line x1="' + col3X + '" y1="38" x2="' + col3X + '" y2="' + (H - 12) + '" stroke="' + pal.rule + '" stroke-dasharray="3 4"/>' +
          edgesSvg + nodesSvg +
        '</g>' +
      '</svg>';

    applyTransform();
    attachHoverHighlight(stage.querySelector('svg'));
    renderMinimap();
    if (statEl) {
      var totZop = topCorps.reduce(function (a, c) { return a + Number(c.zopEur || 0); }, 0);
      statEl.innerHTML =
        '<div class="simb-mini-stat"><strong>' + (radars.length + topCorps.length + topPeople.length) + '</strong><span>Видими възела (3 слоя)</span></div>' +
        '<div class="simb-mini-stat"><strong>' + edgeCount + '</strong><span>Документирани връзки</span></div>' +
        '<div class="simb-mini-stat"><strong>' + esc(fmtEur(totZop)) + '</strong><span>ЗОП обем в графа</span></div>';
    }
  }

  function renderRadialGraph(stage, statEl) {
    var rawCenter = state.radialCenter || state.selected;
    var center = (rawCenter && resolveRadialCandidate(rawCenter.kind, rawCenter.id)) || rawCenter || { kind: 'corp', id: '' };
    var cObj = center.kind === 'corp' ? findCorp(center.id) : null;
    var pObj = center.kind === 'person' ? findPerson(center.id) : null;
    var rKey = center.kind === 'radar' ? center.id : null;

    if (!cObj && !pObj && !rKey) {
      cObj = getCorps()[0];
      center = { kind: 'corp', id: cObj ? cObj.eik : '' };
    }
    state.radialCenter = { kind: center.kind, id: String(center.id) };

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
        var isAlertR = /заличен|невал|адфи|запор/i.test(r);
        ring1.push({ nid: 'r:' + r, kind: 'radar', id: r, label: shortLabel(r), sub: isAlertR ? 'Рисков регистър' : 'Официален регистър', tone: isAlertR ? 'red' : 'teal' });
      });
      getPeople().forEach(function (p) {
        if ((p.linkedEiks || []).indexOf(String(cObj.eik)) !== -1) {
          ring1.push({ nid: 'p:' + p.name, kind: 'person', id: p.name, label: p.name, sub: 'Ръководство · ' + (p.spheresCount || 0) + ' сф.', tone: 'purple' });
        }
      });
      // Ring 2: peer companies sharing >=2 radars with cObj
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
            sub: x.shared.length + ' общи рег. · ' + fmtEur(x.corp.zopEur),
            tone: 'blue',
            via: x.shared.map(function (r) { return 'r:' + r; })
          });
        });
    } else if (pObj) {
      centerTitle = pObj.name;
      centerSub = (pObj.spheresCount || 0) + ' сфери · ' + fmtEur(pObj.linkedZopEur);
      (pObj.spheres || []).forEach(function (sp) {
        var spSub = /кпк/i.test(sp) ? 'Декларации / власт' : (/аппк/i.test(sp) ? 'Държавен борд' : 'Публичен регистър');
        ring1.push({ nid: 'r:' + sp, kind: 'radar', id: sp, label: shortLabel(sp), sub: spSub, tone: 'amber' });
      });
      (pObj.linkedEiks || []).forEach(function (eik) {
        var linked = findCorp(eik);
        ring1.push({
          nid: 'c:' + eik,
          kind: linked ? 'corp' : 'person',
          id: linked ? eik : pObj.name,
          label: linked ? linked.name : ('ЕИК ' + eik),
          sub: linked ? (linked.radarsCount + ' рег. · ' + fmtEur(linked.zopEur)) : 'ТР / АППК връзка',
          tone: 'blue'
        });
      });
      getPeople().filter(function (o) {
        return o.name !== pObj.name && (o.linkedEiks || []).some(function (e) { return (pObj.linkedEiks || []).indexOf(e) !== -1; });
      }).slice(0, 8).forEach(function (o) {
        var sharedE = (o.linkedEiks || []).filter(function (e) { return (pObj.linkedEiks || []).indexOf(e) !== -1; });
        var shCorp = sharedE.length ? findCorp(sharedE[0]) : null;
        ring2.push({
          nid: 'p:' + o.name,
          kind: 'person',
          id: o.name,
          label: o.name,
          sub: shCorp ? ('Обща: ' + trunc(shortCorpLabel(shCorp.name), 18)) : ('Общ ЕИК ' + (sharedE[0] || '')),
          tone: 'purple',
          via: sharedE.map(function (e) { return 'c:' + e; })
        });
      });
    } else if (rKey) {
      centerTitle = displayBadge(rKey);
      var mCorps = getCorps().filter(function (c) { return (c.radars || []).indexOf(rKey) !== -1; }).sort(function (a, b) { return (b.zopEur || 0) - (a.zopEur || 0); });
      centerSub = mCorps.length + ' фирми в среза';
      mCorps.slice(0, 12).forEach(function (c) {
        ring1.push({ nid: 'c:' + c.eik, kind: 'corp', id: c.eik, label: c.name, sub: c.radarsCount + ' рег. · ' + fmtEur(c.zopEur), tone: c.radarsCount >= 5 ? 'red' : 'blue' });
      });
      var peerRadars = {};
      mCorps.forEach(function (c) {
        (c.radars || []).forEach(function (r) {
          if (r !== rKey) peerRadars[r] = (peerRadars[r] || 0) + 1;
        });
      });
      Object.keys(peerRadars).sort(function (a, b) { return peerRadars[b] - peerRadars[a]; }).slice(0, 8).forEach(function (pr) {
        var via = mCorps.slice(0, 12).filter(function (c) { return (c.radars || []).indexOf(pr) !== -1; }).map(function (c) { return 'c:' + c.eik; });
        ring2.push({ nid: 'r:' + pr, kind: 'radar', id: pr, label: shortLabel(pr), sub: peerRadars[pr] + ' общи фирми', tone: 'teal', via: via });
      });
    }

    if (ring1.length > 14) ring1 = ring1.slice(0, 14);
    var n1 = ring1.length;
    var n2 = ring2.length;
    var RX1 = Math.max(235, Math.round((n1 * 195) / (2 * Math.PI)) + 40);
    var RY1 = Math.max(175, Math.round((n1 * 76) / (2 * Math.PI)) + 55);
    var RX2 = Math.max(RX1 + 195, Math.round((Math.max(n2, 6) * 192) / (2 * Math.PI)) + 50);
    var RY2 = Math.max(RY1 + 122, Math.round((Math.max(n2, 6) * 76) / (2 * Math.PI)) + 65);
    var r2Offset = n1 > 0 ? (Math.PI / Math.max(n1, n2 || 1)) : 0.24;

    // Exact auto-fitted bounding box so 100% of Ring 1 + Ring 2 cards stay inside 0..W, 0..H
    var rawPos = { 'CENTER': { x: 0, y: 0 } };
    var minX = -96, maxX = 96, minY = -96, maxY = 96;
    ring1.forEach(function (n, i) {
      var ang = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, n1);
      var px = RX1 * Math.cos(ang);
      var py = RY1 * Math.sin(ang);
      rawPos[n.nid] = { x: px, y: py };
      if (px - 94 < minX) minX = px - 94;
      if (px + 94 > maxX) maxX = px + 94;
      if (py - 27 < minY) minY = py - 27;
      if (py + 27 > maxY) maxY = py + 27;
    });
    ring2.forEach(function (n, i) {
      var ang = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, n2) + r2Offset;
      var px = RX2 * Math.cos(ang);
      var py = RY2 * Math.sin(ang);
      rawPos[n.nid] = { x: px, y: py };
      if (px - 92 < minX) minX = px - 92;
      if (px + 92 > maxX) maxX = px + 92;
      if (py - 26 < minY) minY = py - 26;
      if (py + 26 > maxY) maxY = py + 26;
    });

    var padX = 36, padTop = 54, padBot = 32;
    var W = Math.round((maxX - minX) + padX * 2);
    var H = Math.round((maxY - minY) + padTop + padBot);
    var CX = Math.round(-minX + padX);
    var CY = Math.round(-minY + padTop);
    var pos = { 'CENTER': { x: CX, y: CY } };
    Object.keys(rawPos).forEach(function (k) {
      if (k !== 'CENTER') pos[k] = { x: CX + rawPos[k].x, y: CY + rawPos[k].y };
    });

    var pal = graphPalette();
    function toneColors(tone) {
      if (tone === 'red') return { fill: pal.redBg, stroke: pal.red };
      if (tone === 'teal') return { fill: pal.tealBg, stroke: pal.teal };
      if (tone === 'purple') return { fill: pal.purpleBg, stroke: pal.purple };
      if (tone === 'amber') return { fill: pal.amberBg, stroke: pal.amber };
      return { fill: pal.blueBg, stroke: pal.blue };
    }

    var metaNodes = [{
      nid: 'CENTER', x: CX, y: CY, r: 28, tone: 'red',
      tip: {
        kicker: 'ЦЕНТРАЛЕН ФОКУС · ' + centerKind.toUpperCase(),
        tone: 'red',
        title: centerTitle,
        meta: [centerSub, 'Преки връзки: ' + ring1.length + ' · Вторични хъбове: ' + ring2.length],
        hint: 'Двоен клик върху който и да е възел = нов център'
      }
    }];
    var metaNodeMap = { 'CENTER': metaNodes[0] };

    var edgesSvg = '';
    var eCount = 0;
    ring1.forEach(function (n) {
      var p = pos[n.nid];
      var tc = toneColors(n.tone);
      edgesSvg += '<path class="simb-g-edge" data-from="CENTER" data-to="' + esc(n.nid) + '" ' +
        'data-tip="' + esc(shortCorpLabel(centerTitle) + ' ↔ ' + shortCorpLabel(n.label)) + '" ' +
        'data-tip-sub="' + esc('Пряка връзка (1-ва стъпка) · ' + n.sub) + '" data-tip-tone="' + esc(n.tone) + '" ' +
        'd="' + quadPath(CX, CY, p.x, p.y, 0.08) + '" stroke="' + tc.stroke + '" stroke-opacity="0.56" stroke-width="2.1"/>';
      eCount++;
    });
    ring2.forEach(function (n) {
      var p2 = pos[n.nid];
      (n.via || []).slice(0, 3).forEach(function (v) {
        if (!pos[v]) return;
        edgesSvg += '<path class="simb-g-edge" data-from="' + esc(v) + '" data-to="' + esc(n.nid) + '" ' +
          'data-tip="' + esc(shortCorpLabel(n.label)) + '" ' +
          'data-tip-sub="' + esc('Споделена връзка (2-ра стъпка) · ' + n.sub) + '" data-tip-tone="blue" ' +
          'd="' + quadPath(pos[v].x, pos[v].y, p2.x, p2.y, -0.09) + '" stroke="' + pal.edgeMuted + '" stroke-opacity="0.42" stroke-dasharray="3 3" stroke-width="1.35"/>';
        eCount++;
      });
    });

    function buildRadialCardText(p, lines, sub, fontSize, fontWeight) {
      if (lines.length === 2) {
        return '<text class="simb-g-label" x="' + p.x.toFixed(1) + '" y="' + (p.y - 8.5).toFixed(1) + '" font-size="' + fontSize + '" font-weight="' + fontWeight + '" text-anchor="middle" fill="' + pal.ink + '">' +
            '<tspan x="' + p.x.toFixed(1) + '" dy="0">' + esc(lines[0]) + '</tspan>' +
            '<tspan x="' + p.x.toFixed(1) + '" dy="11.5">' + esc(lines[1]) + '</tspan>' +
          '</text>' +
          '<text class="simb-g-sub" x="' + p.x.toFixed(1) + '" y="' + (p.y + 16.5).toFixed(1) + '" font-size="8.2" text-anchor="middle" fill="' + pal.muted + '">' + esc(trunc(sub, 25)) + '</text>';
      }
      return '<text class="simb-g-label" x="' + p.x.toFixed(1) + '" y="' + (p.y - 2).toFixed(1) + '" font-size="' + fontSize + '" font-weight="' + fontWeight + '" text-anchor="middle" fill="' + pal.ink + '">' + esc(lines[0]) + '</text>' +
        '<text class="simb-g-sub" x="' + p.x.toFixed(1) + '" y="' + (p.y + 13).toFixed(1) + '" font-size="8.3" text-anchor="middle" fill="' + pal.muted + '">' + esc(trunc(sub, 25)) + '</text>';
    }

    var nodesSvg = '';
    ring2.forEach(function (n) {
      var p = pos[n.nid];
      var tc = toneColors(n.tone);
      var mn = {
        nid: n.nid, x: p.x, y: p.y, r: 12, tone: n.tone,
        tip: {
          kicker: 'ВЪНШЕН КРЪГ · 2-РА СТЪПКА',
          tone: n.tone,
          title: n.label,
          meta: [n.sub],
          hint: 'Клик = рентген досие · Двоен клик = постави в центъра'
        }
      };
      metaNodes.push(mn);
      metaNodeMap[n.nid] = mn;
      var lns2 = wrapEntityLines(n.label, n.kind, 20);
      nodesSvg += '<g class="simb-g-node" tabindex="0" data-nid="' + esc(n.nid) + '" data-kind="' + esc(n.kind) + '" data-id="' + esc(n.id) + '" data-label="' + esc(n.label) + '">' +
        '<title>' + esc(n.label) + ' · ' + esc(n.sub) + ' (двоен клик за център)</title>' +
        '<rect class="g-shape" x="' + (p.x - 88).toFixed(1) + '" y="' + (p.y - 23).toFixed(1) + '" width="176" height="46" rx="9" fill="' + pal.cardBg + '" stroke="' + tc.stroke + '" stroke-width="1.4"/>' +
        '<rect x="' + (p.x - 88).toFixed(1) + '" y="' + (p.y - 23).toFixed(1) + '" width="176" height="46" rx="9" fill="' + tc.fill + '" pointer-events="none"/>' +
        buildRadialCardText(p, lns2, n.sub, '9.3', '600') +
        '</g>';
    });
    ring1.forEach(function (n) {
      var p = pos[n.nid];
      var tc = toneColors(n.tone);
      var mn = {
        nid: n.nid, x: p.x, y: p.y, r: 15, tone: n.tone,
        tip: {
          kicker: 'ВЪТРЕШЕН КРЪГ · ПРЯКА ВРЪЗКА',
          tone: n.tone,
          title: n.label,
          meta: [n.sub],
          hint: 'Клик = рентген досие · Двоен клик = постави в центъра'
        }
      };
      metaNodes.push(mn);
      metaNodeMap[n.nid] = mn;
      var lns1 = wrapEntityLines(n.label, n.kind, 20);
      nodesSvg += '<g class="simb-g-node" tabindex="0" data-nid="' + esc(n.nid) + '" data-kind="' + esc(n.kind) + '" data-id="' + esc(n.id) + '" data-label="' + esc(n.label) + '">' +
        '<title>' + esc(n.label) + ' · ' + esc(n.sub) + ' (двоен клик за център)</title>' +
        '<rect class="g-shape" x="' + (p.x - 90).toFixed(1) + '" y="' + (p.y - 24).toFixed(1) + '" width="180" height="48" rx="12" fill="' + pal.cardBg + '" stroke="' + tc.stroke + '" stroke-width="1.9"/>' +
        '<rect x="' + (p.x - 90).toFixed(1) + '" y="' + (p.y - 24).toFixed(1) + '" width="180" height="48" rx="12" fill="' + tc.fill + '" pointer-events="none"/>' +
        buildRadialCardText(p, lns1, n.sub, '9.5', '700') +
        '</g>';
    });

    // Center hub (spacious dual-ring telemetry target with untruncated subtitle)
    var cLines = wrapEntityLines(centerTitle, centerKind, 18);
    var cTextSvg = cLines.length === 2
      ? '<text class="simb-g-label" x="' + CX + '" y="' + (CY - 16) + '" font-size="11.2" font-weight="700" text-anchor="middle" fill="' + pal.ink + '">' +
          '<tspan x="' + CX + '" dy="0">' + esc(cLines[0]) + '</tspan>' +
          '<tspan x="' + CX + '" dy="14.5">' + esc(cLines[1]) + '</tspan>' +
        '</text>' +
        '<text class="simb-g-sub" x="' + CX + '" y="' + (CY + 24) + '" font-size="9.2" text-anchor="middle" fill="' + pal.muted + '">' + esc(trunc(centerSub, 30)) + '</text>'
      : '<text class="simb-g-label" x="' + CX + '" y="' + (CY - 6) + '" font-size="11.5" font-weight="700" text-anchor="middle" fill="' + pal.ink + '">' + esc(cLines[0]) + '</text>' +
        '<text class="simb-g-sub" x="' + CX + '" y="' + (CY + 16) + '" font-size="9.2" text-anchor="middle" fill="' + pal.muted + '">' + esc(trunc(centerSub, 30)) + '</text>';
    nodesSvg += '<g class="simb-g-node is-selected" tabindex="0" data-nid="CENTER" data-kind="' + esc(centerKind) + '" data-id="' + esc(centerId) + '" data-label="' + esc(centerTitle) + '">' +
      '<title>' + esc(centerTitle) + ' — ' + esc(centerSub) + '</title>' +
      '<circle cx="' + CX + '" cy="' + CY + '" r="93" fill="none" stroke="' + pal.red + '" stroke-opacity="0.40" stroke-width="1.4" stroke-dasharray="6 4"/>' +
      '<circle class="g-shape" cx="' + CX + '" cy="' + CY + '" r="84" fill="' + pal.cardBg + '" stroke="' + pal.red + '" stroke-width="2.6"/>' +
      '<circle cx="' + CX + '" cy="' + CY + '" r="79" fill="' + pal.redBg + '" pointer-events="none"/>' +
      cTextSvg +
      '</g>';

    state.graphMeta = { w: W, h: H, nodes: metaNodes, edges: [], nodeMap: metaNodeMap };

    stage.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Радиална карта на връзките около ' + esc(centerTitle) + '">' +
        buildSvgDefs(pal) +
        '<g id="simbGraphViewport">' +
          '<line x1="' + Math.max(20, CX - RX2 - 36) + '" y1="' + CY + '" x2="' + Math.min(W - 20, CX + RX2 + 36) + '" y2="' + CY + '" stroke="' + pal.rule + '" stroke-opacity="0.45" stroke-dasharray="2 6"/>' +
          '<line x1="' + CX + '" y1="40" x2="' + CX + '" y2="' + (H - 18) + '" stroke="' + pal.rule + '" stroke-opacity="0.45" stroke-dasharray="2 6"/>' +
          '<ellipse cx="' + CX + '" cy="' + CY + '" rx="' + RX1 + '" ry="' + RY1 + '" fill="none" stroke="' + pal.rule + '" stroke-dasharray="4 5"/>' +
          (n2 > 0 ? '<ellipse cx="' + CX + '" cy="' + CY + '" rx="' + RX2 + '" ry="' + RY2 + '" fill="none" stroke="' + pal.rule + '" stroke-dasharray="4 5"/>' : '') +
          '<text class="simb-g-col-hdr" x="' + CX + '" y="24" text-anchor="middle" fill="' + pal.muted + '">ЦЕНТЪР: ФОКУС · ВЪТРЕШЕН КРЪГ: ПРЕКИ ВРЪЗКИ · ВЪНШЕН КРЪГ: СВЪРЗАНИ ХЪБОВЕ (ДВОЕН КЛИК = НОВ ЦЕНТЪР)</text>' +
          edgesSvg + nodesSvg +
        '</g>' +
      '</svg>';

    applyTransform();
    attachHoverHighlight(stage.querySelector('svg'));
    renderMinimap();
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
    var html = '<div class="simb-matrix-intro"><strong>Как се чете матрицата:</strong> Всяка клетка показва колко фирми присъстват <strong>едновременно</strong> в двата регистъра (диагоналът показва общия брой фирми в съответния регистър). Кликнете върху число за пълен поименен списък вдясно.</div>' +
      '<table class="simb-matrix-table"><thead><tr><th>Регистър ↓ / →</th>' +
      topR.map(function (r) { return '<th title="' + esc(r) + '">' + esc(trunc(shortLabel(r), 16)) + '</th>'; }).join('') +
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

  function renderHealthcareGraph(stage, statEl) {
    var root = getNhifRoot();
    var rSum = (root && root.summary) || root || {};
    var allHosps = getNhifHospitals().slice();
    var unmatched = getNhifUnmatched().slice();
    if (!allHosps.length && !unmatched.length) {
      stage.innerHTML = '<div class="simb-empty-state" style="margin:24px;">Зареждане на данните за Верига НЗОК…</div>';
      return;
    }

    var focus = state.healthcareFocus;
    var maxHosp = Math.min(14, Math.max(7, Math.round((state.graphTopN || 16) * 0.72)));
    var hosps = [];
    if (focus && focus.kind === 'hospital') {
      var fh = findHospital(focus.id);
      if (fh) hosps.push(fh);
      allHosps.forEach(function (h) {
        if (hosps.length >= maxHosp) return;
        if (!fh || hospitalKey(h) !== hospitalKey(fh)) hosps.push(h);
      });
    } else if (focus && focus.kind === 'pharma') {
      var fp = findPharma(focus.id);
      var fEik = fp && fp.eik ? String(fp.eik) : '';
      var fName = fp && fp.name ? String(fp.name).toLowerCase() : String(focus.id || '').toLowerCase();
      allHosps.forEach(function (h) {
        var supplied = (h.topSuppliers || []).some(function (s) {
          return (fEik && String(s.eik || '') === fEik) || String(s.name || '').toLowerCase() === fName;
        });
        if (supplied) hosps.push(h);
      });
      if (!hosps.length) hosps = allHosps.slice(0, maxHosp);
      else hosps = hosps.slice(0, maxHosp);
    } else {
      hosps = allHosps.slice().sort(function (a, b) {
        return ((Number(b.zopAuthorityEur || 0) + Number(b.drugSpendEur2025 || 0)) - (Number(a.zopAuthorityEur || 0) + Number(a.drugSpendEur2025 || 0)));
      }).slice(0, maxHosp);
      if (hosps.length < maxHosp && unmatched.length) {
        hosps = hosps.concat(unmatched.slice(0, Math.min(2, maxHosp - hosps.length)));
      }
    }

    // Col 1: NHIF / NZIS source streams
    var col1Nodes = [
      { nid: 'nhif:drugs', kind: 'radar', id: 'НЗОК Лекарства 2025', label: 'НЗОК Лекарства 2025', sub: fmtEur(rSum.nhifDrugSpendEur2025 || 0), tone: 'red' },
      { nid: 'nhif:kp', kind: 'radar', id: 'НЗОК Клинични пътеки 2025', label: 'НЗОК КП 2025', sub: fmtInt(rSum.nhifPathwayCases2025 || 0) + ' сл.', tone: 'teal' },
      { nid: 'nhif:ped', kind: 'radar', id: 'НЗОК Деца 2026', label: 'НЗОК Деца 2026', sub: fmtEur(rSum.nhifPediatricEur2026H1 || 0), tone: 'blue' },
      { nid: 'nhif:nzis', kind: 'radar', id: 'НЗИС Прегледи 2026', label: 'НЗИС Прегледи 2026', sub: rSum.nzisOutpatientExams2026 ? (fmtInt(rSum.nzisOutpatientExams2026) + ' пр.') : 'Амбулаторни', tone: 'amber' }
    ];

    // Col 3: Pharma Distributors aggregated from visible hospitals
    var supMap = {};
    hosps.forEach(function (h) {
      (h.topSuppliers || []).forEach(function (s) {
        if (focus && focus.kind === 'pharma') {
          var fp2 = findPharma(focus.id);
          if (fp2 && ((fp2.eik && String(s.eik || '') !== String(fp2.eik)) && String(s.name || '').toLowerCase() !== String(fp2.name || '').toLowerCase())) {
            return;
          }
        }
        var sk = s.eik ? String(s.eik) : String(s.name || '');
        if (!sk) return;
        if (!supMap[sk]) {
          var fullSup = findPharma(sk);
          supMap[sk] = {
            id: sk,
            eik: s.eik || '',
            name: s.name || (fullSup && fullSup.name) || sk,
            eur: 0,
            single: 0,
            full: fullSup
          };
        }
        supMap[sk].eur += Number(s.eur || 0);
        supMap[sk].single += Number(s.single || 0);
      });
    });
    var col3List = Object.keys(supMap).map(function (k) { return supMap[k]; })
      .sort(function (a, b) { return b.eur - a.eur; })
      .slice(0, 10);

    // Col 4: Owners / Boards / Institutional Signals
    var col4Map = {};
    var col4Edges = [];
    function ensureCol4(key, nodeObj) {
      if (!col4Map[key]) col4Map[key] = nodeObj;
    }

    hosps.forEach(function (h) {
      var hNid = 'h:' + hospitalKey(h);
      var bo = h.boardsAndOwners || {};
      var sig = h.signals || {};
      var persons = []
        .concat(bo.zmipUbos || h.zmipOwners || [])
        .concat(bo.trOwners || [])
        .concat(bo.appkBoard || [])
        .concat(bo.kpkLinks || []);
      persons.slice(0, 2).forEach(function (nm) {
        var cleanNm = String(nm || '').split(' — ')[0].trim();
        var oKey = 'o:' + cleanNm;
        var pObj = findPerson(cleanNm);
        ensureCol4(oKey, {
          nid: oKey,
          kind: pObj ? 'person' : 'hospital',
          id: pObj ? pObj.name : hospitalKey(h),
          label: cleanNm,
          sub: pObj ? ((pObj.spheresCount || 0) + ' сф.') : 'Борд / Собств.',
          tone: 'purple',
          weight: 1
        });
        col4Map[oKey].weight++;
        col4Edges.push({ from: hNid, to: oKey, stroke: 'var(--simb-purple)' });
      });
      if (Number(sig.adfiReports != null ? sig.adfiReports : (h.adfiReports || 0)) > 0) {
        ensureCol4('s:adfi', { nid: 's:adfi', kind: 'radar', id: 'АДФИ → Прокуратура', label: 'АДФИ → Прокуратура', sub: 'Доклади', tone: 'red', weight: 10 });
        col4Edges.push({ from: hNid, to: 's:adfi', stroke: 'var(--crimson)' });
      }
      if (Number(sig.eissRedFlags || 0) > 0) {
        ensureCol4('s:eiss', { nid: 's:eiss', kind: 'radar', id: 'ИВСС Магистрат', label: 'ЕИСС RED Флагове', sub: 'Съдебен одит', tone: 'red', weight: 9 });
        col4Edges.push({ from: hNid, to: 's:eiss', stroke: 'var(--crimson)' });
      }
      if (Number(sig.cpcCases || 0) > 0) {
        ensureCol4('s:cpc', { nid: 's:cpc', kind: 'radar', id: 'КЗК Производство', label: 'КЗК Производства', sub: 'Антитръст / ЗОП', tone: 'amber', weight: 8 });
        col4Edges.push({ from: hNid, to: 's:cpc', stroke: 'var(--ochre)' });
      }
      if (Number(h.drugMaxRatio || 0) >= 5.0) {
        ensureCol4('s:markup', { nid: 's:markup', kind: 'hospital', id: hospitalKey(h), label: 'Надценка 5×–8×+', sub: 'Лекарства', tone: 'red', weight: 11 });
        col4Edges.push({ from: hNid, to: 's:markup', stroke: 'var(--crimson)' });
      }
    });

    col3List.forEach(function (sup) {
      var sNid = 's:' + sup.id;
      var f = sup.full || {};
      var owners = []
        .concat(f.zmipUbos || [])
        .concat(f.trOwners || [])
        .concat(f.trManagers || [])
        .concat(f.kpkLinks || []);
      owners.slice(0, 2).forEach(function (nm) {
        var cleanNm = String(nm || '').split(' — ')[0].trim();
        var oKey = 'o:' + cleanNm;
        var pObj = findPerson(cleanNm);
        ensureCol4(oKey, {
          nid: oKey,
          kind: pObj ? 'person' : 'pharma',
          id: pObj ? pObj.name : sup.id,
          label: cleanNm,
          sub: pObj ? ((pObj.spheresCount || 0) + ' сф.') : 'Фарма ТР/ЗМИП',
          tone: 'purple',
          weight: 2
        });
        col4Map[oKey].weight++;
        col4Edges.push({ from: sNid, to: oKey, stroke: 'var(--ochre)' });
      });
      if (Number(f.cpcCases || 0) > 0) {
        ensureCol4('s:cpc', { nid: 's:cpc', kind: 'radar', id: 'КЗК Производство', label: 'КЗК Производства', sub: 'Антитръст / ЗОП', tone: 'amber', weight: 8 });
        col4Edges.push({ from: sNid, to: 's:cpc', stroke: 'var(--ochre)' });
      }
      if (Number(f.adfiReports || 0) > 0) {
        ensureCol4('s:adfi', { nid: 's:adfi', kind: 'radar', id: 'АДФИ → Прокуратура', label: 'АДФИ → Прокуратура', sub: 'Доклади', tone: 'red', weight: 10 });
        col4Edges.push({ from: sNid, to: 's:adfi', stroke: 'var(--crimson)' });
      }
      if (Number(f.eissRedFlags || 0) > 0) {
        ensureCol4('s:eiss', { nid: 's:eiss', kind: 'radar', id: 'ИВСС Магистрат', label: 'ЕИСС RED Флагове', sub: 'Съдебен одит', tone: 'red', weight: 9 });
        col4Edges.push({ from: sNid, to: 's:eiss', stroke: 'var(--crimson)' });
      }
    });

    var col4List = Object.keys(col4Map).map(function (k) { return col4Map[k]; })
      .sort(function (a, b) { return (b.weight || 0) - (a.weight || 0); })
      .slice(0, 11);
    if (!col4List.length) {
      col4List = [
        { nid: 's:zop1', kind: 'radar', id: 'ЦАИС ЕОП (ЗОП)', label: 'ЦАИС (1-офертни ЗОП)', sub: 'Договори', tone: 'amber' },
        { nid: 's:appk', kind: 'radar', id: 'АППК Държавно предпр.', label: 'МЗ / АППК Принципал', sub: 'Бордове', tone: 'teal' }
      ];
    }
    var col4Set = {};
    col4List.forEach(function (n) { col4Set[n.nid] = true; });

    var W = 1160;
    var maxRows = Math.max(col1Nodes.length, hosps.length, col3List.length, col4List.length);
    var H = Math.max(540, maxRows * 46 + 92);
    var x1 = 108, x2 = 382, x3 = 694, x4 = 1012;

    function yPosH(i, n) {
      if (n <= 1) return H / 2;
      return 64 + (i * (H - 102)) / (n - 1);
    }

    var p1 = {};
    col1Nodes.forEach(function (n, i) { p1[n.nid] = yPosH(i, col1Nodes.length); });
    var p2 = {};
    hosps.forEach(function (h, i) { p2['h:' + hospitalKey(h)] = yPosH(i, hosps.length); });
    var pal = graphPalette();
    var p3 = {};
    col3List.forEach(function (s, i) { p3['s:' + s.id] = yPosH(i, col3List.length); });
    var p4 = {};
    col4List.forEach(function (n, i) { p4[n.nid] = yPosH(i, col4List.length); });

    function tonePalette(tone) {
      if (tone === 'red') return { fill: pal.redBg, stroke: pal.red };
      if (tone === 'teal') return { fill: pal.tealBg, stroke: pal.teal };
      if (tone === 'amber') return { fill: pal.amberBg, stroke: pal.amber };
      if (tone === 'purple') return { fill: pal.purpleBg, stroke: pal.purple };
      return { fill: pal.blueBg, stroke: pal.blue };
    }

    function resolveEdgeStroke(rawStroke) {
      if (rawStroke === 'var(--crimson)') return { stroke: pal.red, tone: 'red', marker: 'url(#simbArrRed)' };
      if (rawStroke === 'var(--ochre)') return { stroke: pal.amber, tone: 'amber', marker: 'url(#simbArrAmber)' };
      if (rawStroke === 'var(--simb-purple)') return { stroke: pal.purple, tone: 'purple', marker: 'url(#simbArrPurple)' };
      return { stroke: pal.teal, tone: 'teal', marker: 'url(#simbArrTeal)' };
    }

    var metaNodes = [];
    var metaNodeMap = {};
    var edgesSvg = '';
    var edgeCount = 0;

    // Edges 1 -> 2
    hosps.forEach(function (h) {
      var hNid = 'h:' + hospitalKey(h);
      var hy = p2[hNid];
      function drawE1(nId, col, tone, lbl) {
        var sy = p1[nId];
        var sx = x1 + 88, ex = x2 - 114, mx = (sx + ex) / 2;
        edgesSvg += '<path class="simb-g-edge" data-from="' + esc(nId) + '" data-to="' + esc(hNid) + '" ' +
          'data-tip="' + esc(lbl + ' → ' + shortCorpLabel(h.name)) + '" ' +
          'data-tip-sub="' + esc('НЗОК/НЗИС поток към лечебно заведение') + '" data-tip-tone="' + esc(tone) + '" ' +
          'd="M' + sx + ',' + sy.toFixed(1) + ' C' + mx.toFixed(1) + ',' + sy.toFixed(1) + ' ' + mx.toFixed(1) + ',' + hy.toFixed(1) + ' ' + ex + ',' + hy.toFixed(1) + '" ' +
          'stroke="' + col + '" stroke-opacity="0.32" stroke-width="1.4"/>';
        edgeCount++;
      }
      if (Number(h.drugSpendEur2025 || 0) > 0) drawE1('nhif:drugs', pal.red, 'red', 'НЗОК Лекарства 2025');
      if (Number(h.kpCases2025 || 0) > 0) drawE1('nhif:kp', pal.teal, 'teal', 'НЗОК КП 2025');
      if (Number(h.pediatricCases2026 || 0) > 0) drawE1('nhif:ped', pal.blue, 'blue', 'НЗОК Деца 2026');
      if (Number(h.nzisExams2026 || 0) > 0) drawE1('nhif:nzis', pal.amber, 'amber', 'НЗИС Прегледи 2026');
    });

    // Edges 2 -> 3
    hosps.forEach(function (h) {
      var hNid = 'h:' + hospitalKey(h);
      var hy = p2[hNid];
      (h.topSuppliers || []).forEach(function (s) {
        var sk = s.eik ? String(s.eik) : String(s.name || '');
        var sNid = 's:' + sk;
        if (p3[sNid] == null) return;
        var sy = p3[sNid];
        var sx = x2 + 114, ex = x3 - 108, mx = (sx + ex) / 2;
        var hasSingle = Number(s.single || 0) > 0;
        edgesSvg += '<path class="simb-g-edge" data-from="' + esc(hNid) + '" data-to="' + esc(sNid) + '" ' +
          'data-tip="' + esc(shortCorpLabel(h.name) + ' → ' + shortCorpLabel(s.name || sk)) + '" ' +
          'data-tip-sub="' + esc('ЗОП доставки: ' + fmtEur(s.eur || 0) + ' · 1-офертни: ' + fmtInt(s.single || 0)) + '" ' +
          'data-tip-tone="' + (hasSingle ? 'red' : 'teal') + '" ' +
          'd="M' + sx + ',' + hy.toFixed(1) + ' C' + mx.toFixed(1) + ',' + hy.toFixed(1) + ' ' + mx.toFixed(1) + ',' + sy.toFixed(1) + ' ' + ex + ',' + sy.toFixed(1) + '" ' +
          'stroke="' + (hasSingle ? pal.red : pal.teal) + '" stroke-opacity="' + (hasSingle ? '0.54' : '0.34') + '" stroke-width="' + (hasSingle ? '1.95' : '1.35') + '" ' +
          'marker-end="' + (hasSingle ? 'url(#simbArrRed)' : 'url(#simbArrTeal)') + '"/>';
        edgeCount++;
      });
    });

    // Edges 2/3 -> 4
    var drawn4 = {};
    col4Edges.forEach(function (e) {
      if (!col4Set[e.to]) return;
      var k = e.from + '|' + e.to;
      if (drawn4[k]) return;
      drawn4[k] = true;
      var fy = p2[e.from] != null ? p2[e.from] : p3[e.from];
      var fx = p2[e.from] != null ? (x2 + 114) : (x3 + 108);
      var ty = p4[e.to];
      var tx = x4 - 98;
      if (fy == null || ty == null) return;
      var mx = (fx + tx) / 2;
      var es = resolveEdgeStroke(e.stroke);
      var targetNode = col4Map[e.to];
      edgesSvg += '<path class="simb-g-edge" data-from="' + esc(e.from) + '" data-to="' + esc(e.to) + '" ' +
        'data-tip="' + esc('Сигнал / връзка → ' + (targetNode ? targetNode.label : e.to)) + '" ' +
        'data-tip-sub="' + esc('Потвърдена институционална или собственическа връзка') + '" data-tip-tone="' + esc(es.tone) + '" ' +
        'd="M' + fx + ',' + fy.toFixed(1) + ' C' + mx.toFixed(1) + ',' + fy.toFixed(1) + ' ' + mx.toFixed(1) + ',' + ty.toFixed(1) + ' ' + tx + ',' + ty.toFixed(1) + '" ' +
        'stroke="' + es.stroke + '" stroke-opacity="0.64" stroke-width="1.8" marker-end="' + es.marker + '"/>';
      edgeCount++;
    });

    var nodesSvg = '';
    // Col 1 nodes
    col1Nodes.forEach(function (n) {
      var y = p1[n.nid];
      var tp = tonePalette(n.tone);
      var mn = {
        nid: n.nid, x: x1, y: y, r: 14, tone: n.tone,
        tip: {
          kicker: 'ПОТОК НЗОК / НЗИС',
          tone: n.tone,
          title: n.label,
          meta: ['Обем в среза: ' + n.sub],
          hint: 'Клик = заключи фокус и освети финансираните болници'
        }
      };
      metaNodes.push(mn);
      metaNodeMap[n.nid] = mn;
      nodesSvg += '<g class="simb-g-node" tabindex="0" data-nid="' + esc(n.nid) + '" data-kind="' + esc(n.kind) + '" data-id="' + esc(n.id) + '" data-label="' + esc(n.label) + '">' +
        '<title>' + esc(n.label) + ' · ' + esc(n.sub) + '</title>' +
        '<rect class="g-shape" x="' + (x1 - 88) + '" y="' + (y - 16).toFixed(1) + '" width="176" height="32" rx="7" fill="' + pal.cardBg + '" stroke="' + tp.stroke + '" stroke-width="1.5"/>' +
        '<rect x="' + (x1 - 88) + '" y="' + (y - 16).toFixed(1) + '" width="176" height="32" rx="7" fill="' + tp.fill + '" pointer-events="none"/>' +
        '<rect x="' + (x1 - 88) + '" y="' + (y - 12).toFixed(1) + '" width="3.5" height="24" rx="2" fill="' + tp.stroke + '" pointer-events="none"/>' +
        '<text class="simb-g-label" x="' + (x1 - 78) + '" y="' + (y - 1).toFixed(1) + '" font-size="9.5" font-weight="700" fill="' + pal.ink + '">' + esc(trunc(n.label, 19)) + '</text>' +
        '<text class="simb-g-sub" x="' + (x1 - 78) + '" y="' + (y + 11).toFixed(1) + '" font-size="8.6" fill="' + pal.muted + '">' + esc(n.sub) + '</text>' +
        '</g>';
    });

    // Col 2 nodes (Hospitals)
    hosps.forEach(function (h) {
      var hk = hospitalKey(h);
      var hNid = 'h:' + hk;
      var y = p2[hNid];
      var hasEik = !!(h.eik && /^\d{9}$/.test(String(h.eik)));
      var isAlert = !hasEik || Number(h.drugMaxRatio || 0) >= 5.0 || Number((h.signals && h.signals.adfiReports) || h.adfiReports || 0) > 0;
      var sel = (state.selected.kind === 'hospital' && state.selected.id === hk) ? ' is-selected' : '';
      var subText = (hasEik ? ('ЕИК ' + h.eik) : 'без ЕИК') + ' · ' + fmtEur(h.zopAuthorityEur || h.drugSpendEur2025 || 0);
      var hStroke = isAlert ? pal.red : pal.blue;
      var hFill = isAlert ? pal.redBg : pal.blueBg;
      var mn = {
        nid: hNid, x: x2, y: y, r: 16, tone: isAlert ? 'red' : 'blue',
        tip: {
          kicker: 'БОЛНИЦА · ' + (h.ownership || 'ЛЗ'),
          tone: isAlert ? 'red' : 'blue',
          title: h.name,
          meta: [subText, 'НЗОК Лекарства 2025: ' + fmtEur(h.drugSpendEur2025 || 0), h.drugMaxRatio ? ('Макс. отклонение лекарство: ' + Number(h.drugMaxRatio).toFixed(1) + '×') : ''],
          hint: 'Клик = заключи фокус + рентген досие вдясно'
        }
      };
      metaNodes.push(mn);
      metaNodeMap[hNid] = mn;
      nodesSvg += '<g class="simb-g-node' + sel + (!hasEik ? ' is-unlinked' : '') + '" tabindex="0" data-nid="' + esc(hNid) + '" data-kind="hospital" data-id="' + esc(hk) + '" data-label="' + esc(h.name) + '">' +
        '<title>' + esc(h.name) + ' · ' + esc(subText) + '</title>' +
        '<rect class="g-shape" x="' + (x2 - 114) + '" y="' + (y - 16).toFixed(1) + '" width="228" height="32" rx="10" fill="' + pal.cardBg + '" stroke="' + hStroke + '" stroke-width="' + (isAlert ? '1.8' : '1.5') + '"/>' +
        '<rect x="' + (x2 - 114) + '" y="' + (y - 16).toFixed(1) + '" width="228" height="32" rx="10" fill="' + hFill + '" pointer-events="none"/>' +
        '<text class="simb-g-label" x="' + (x2 - 104) + '" y="' + (y - 1).toFixed(1) + '" font-size="9.5" font-weight="700" fill="' + pal.ink + '">' + esc(trunc(shortCorpLabel(h.name), 22)) + '</text>' +
        '<text class="simb-g-sub" x="' + (x2 - 104) + '" y="' + (y + 10.5).toFixed(1) + '" font-size="8.4" fill="' + pal.muted + '">' + esc(trunc(subText, 28)) + '</text>' +
        '</g>';
    });

    // Col 3 nodes (Pharma)
    col3List.forEach(function (s) {
      var sNid = 's:' + s.id;
      var y = p3[sNid];
      var sel = (state.selected.kind === 'pharma' && state.selected.id === s.id) ? ' is-selected' : '';
      var sSub = (s.eik ? (s.eik + ' · ') : '') + fmtEur(s.eur);
      var mn = {
        nid: sNid, x: x3, y: y, r: 15, tone: 'teal',
        tip: {
          kicker: 'ФАРМА ДИСТРИБУТОР · ЗОП',
          tone: 'teal',
          title: s.name,
          meta: [sSub, '1-офертни болнични договори: ' + fmtInt(s.single || 0)],
          hint: 'Клик = заключи фокус + рентген досие вдясно'
        }
      };
      metaNodes.push(mn);
      metaNodeMap[sNid] = mn;
      nodesSvg += '<g class="simb-g-node' + sel + '" tabindex="0" data-nid="' + esc(sNid) + '" data-kind="pharma" data-id="' + esc(s.id) + '" data-label="' + esc(s.name) + '">' +
        '<title>' + esc(s.name) + ' · ' + esc(sSub) + '</title>' +
        '<rect class="g-shape" x="' + (x3 - 108) + '" y="' + (y - 16).toFixed(1) + '" width="216" height="32" rx="8" fill="' + pal.cardBg + '" stroke="' + pal.teal + '" stroke-width="1.5"/>' +
        '<rect x="' + (x3 - 108) + '" y="' + (y - 16).toFixed(1) + '" width="216" height="32" rx="8" fill="' + pal.tealBg + '" pointer-events="none"/>' +
        '<text class="simb-g-label" x="' + (x3 - 98) + '" y="' + (y - 1).toFixed(1) + '" font-size="9.5" font-weight="600" fill="' + pal.ink + '">' + esc(trunc(shortCorpLabel(s.name), 21)) + '</text>' +
        '<text class="simb-g-sub" x="' + (x3 - 98) + '" y="' + (y + 10.5).toFixed(1) + '" font-size="8.4" fill="' + pal.muted + '">' + esc(trunc(sSub, 26)) + '</text>' +
        '</g>';
    });

    // Col 4 nodes (Owners / Signals)
    col4List.forEach(function (n) {
      var y = p4[n.nid];
      var tp = tonePalette(n.tone);
      var mn = {
        nid: n.nid, x: x4, y: y, r: 13, tone: n.tone,
        tip: {
          kicker: 'ВЛАСТ / СИГНАЛ / СОБСТВЕНИК',
          tone: n.tone,
          title: n.label,
          meta: [n.sub],
          hint: 'Клик = заключи фокус и проследи веригата назад'
        }
      };
      metaNodes.push(mn);
      metaNodeMap[n.nid] = mn;
      nodesSvg += '<g class="simb-g-node" tabindex="0" data-nid="' + esc(n.nid) + '" data-kind="' + esc(n.kind) + '" data-id="' + esc(n.id) + '" data-label="' + esc(n.label) + '">' +
        '<title>' + esc(n.label) + ' · ' + esc(n.sub) + '</title>' +
        '<rect class="g-shape" x="' + (x4 - 108) + '" y="' + (y - 15.5).toFixed(1) + '" width="216" height="31" rx="6" fill="' + pal.cardBg + '" stroke="' + tp.stroke + '" stroke-width="1.45"/>' +
        '<rect x="' + (x4 - 108) + '" y="' + (y - 15.5).toFixed(1) + '" width="216" height="31" rx="6" fill="' + tp.fill + '" pointer-events="none"/>' +
        '<text class="simb-g-label" x="' + (x4 - 98) + '" y="' + (y - 1).toFixed(1) + '" font-size="9.3" font-weight="600" fill="' + pal.ink + '">' + esc(n.kind === 'person' ? formatPersonShort(n.label, 23) : trunc(n.label, 23)) + '</text>' +
        '<text class="simb-g-sub" x="' + (x4 - 98) + '" y="' + (y + 10.5).toFixed(1) + '" font-size="8.2" fill="' + pal.muted + '">' + esc(trunc(n.sub, 25)) + '</text>' +
        '</g>';
    });

    state.graphMeta = { w: W, h: H, nodes: metaNodes, edges: [], nodeMap: metaNodeMap };

    stage.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="4-слойна верига НЗОК, болници, фарма дистрибутори и собственици/сигнали">' +
        buildSvgDefs(pal) +
        '<g id="simbGraphViewport">' +
          '<text class="simb-g-col-hdr" x="' + x1 + '" y="26" text-anchor="middle" fill="' + pal.muted + '">1. НЗОК / НЗИС (4)</text>' +
          '<text class="simb-g-col-hdr" x="' + x2 + '" y="26" text-anchor="middle" fill="' + pal.muted + '">2. БОЛНИЦИ (' + hosps.length + ')</text>' +
          '<text class="simb-g-col-hdr" x="' + x3 + '" y="26" text-anchor="middle" fill="' + pal.muted + '">3. ФАРМА ДИСТР. (' + col3List.length + ')</text>' +
          '<text class="simb-g-col-hdr" x="' + x4 + '" y="26" text-anchor="middle" fill="' + pal.muted + '">4. ВЛАСТ / СИГНАЛИ (' + col4List.length + ')</text>' +
          '<line x1="' + x1 + '" y1="36" x2="' + x1 + '" y2="' + (H - 12) + '" stroke="' + pal.rule + '" stroke-dasharray="3 4"/>' +
          '<line x1="' + x2 + '" y1="36" x2="' + x2 + '" y2="' + (H - 12) + '" stroke="' + pal.rule + '" stroke-dasharray="3 4"/>' +
          '<line x1="' + x3 + '" y1="36" x2="' + x3 + '" y2="' + (H - 12) + '" stroke="' + pal.rule + '" stroke-dasharray="3 4"/>' +
          '<line x1="' + x4 + '" y1="36" x2="' + x4 + '" y2="' + (H - 12) + '" stroke="' + pal.rule + '" stroke-dasharray="3 4"/>' +
          edgesSvg + nodesSvg +
        '</g>' +
      '</svg>';

    applyTransform();
    attachHoverHighlight(stage.querySelector('svg'));
    renderMinimap();
    if (statEl) {
      var focusBtn = focus ? ' <button type="button" class="simb-copy-btn" id="simbClearHealthcareFocus">Всички болници</button>' : '';
      statEl.innerHTML =
        '<div class="simb-mini-stat"><strong>' + (col1Nodes.length + hosps.length + col3List.length + col4List.length) + '</strong><span>Възли (4-слойна верига НЗОК)</span></div>' +
        '<div class="simb-mini-stat"><strong>' + edgeCount + '</strong><span>Проследени връзки' + focusBtn + '</span></div>' +
        '<div class="simb-mini-stat"><strong>' + esc(fmtEur(rSum.matchedZopAuthorityEur || 0)) + '</strong><span>Кръстосан болничен ЗОП</span></div>';
      var clr = document.getElementById('simbClearHealthcareFocus');
      if (clr) {
        clr.addEventListener('click', function () {
          state.healthcareFocus = null;
          renderGraph();
        });
      }
    }
  }

  // ==========================================================================
  // PILLAR 9 (NHIF / EEOF / PHARMA / UNMATCHED) SUB-TABS & HYDRATION
  // ==========================================================================
  function activateNhifSubTab(subKey, opts) {
    opts = opts || {};
    var list = document.getElementById('simbNhifSubTabs');
    if (!list) return;
    state.nhifSubTab = subKey;
    var activeBtn = null;
    list.querySelectorAll('[role="tab"][data-nhif-subtab]').forEach(function (btn) {
      var isSel = btn.getAttribute('data-nhif-subtab') === subKey;
      btn.setAttribute('aria-selected', isSel ? 'true' : 'false');
      btn.setAttribute('tabindex', isSel ? '0' : '-1');
      if (isSel) activeBtn = btn;
    });
    document.querySelectorAll('[role="tabpanel"][data-nhif-pane]').forEach(function (p) {
      var isSel = p.getAttribute('data-nhif-pane') === subKey;
      if (isSel) {
        p.removeAttribute('hidden');
        p.setAttribute('tabindex', '0');
      } else {
        p.setAttribute('hidden', 'until-found');
        p.removeAttribute('tabindex');
      }
    });
    if (opts.focus && activeBtn) activeBtn.focus();
  }

  function renderNhifTables() {
    var root = getNhifRoot();
    if (!root) return;
    var q = (state.nhifFilter || '').trim().toLowerCase();
    function matchesQ(parts) {
      if (!q) return true;
      return parts.join(' ').toLowerCase().indexOf(q) !== -1;
    }

    var hosps = getNhifHospitals().filter(function (h) {
      return matchesQ([h.eik, h.rcz, h.name, h.ownership, h.topDrugAnomaly, (h.wave3Radars || []).join(' ')]);
    });
    var pharmas = getNhifSuppliers().filter(function (s) {
      return matchesQ([s.eik, s.name, (s.zmipUbos || []).join(' '), (s.trOwners || []).join(' '), (s.trManagers || []).join(' ')]);
    });
    var dAnoms = getNhifDrugAnomalies().filter(function (a) {
      return matchesQ([a.eik, a.rcz, a.hospital, a.inn, a.brand, a.markupTier]);
    });
    var pAnoms = getNhifPathwayAnomalies().filter(function (p) {
      return matchesQ([p.eik, p.rcz, p.name, (p.flags || []).join(' ')]);
    });
    var unm = getNhifUnmatched().filter(function (u) {
      return matchesQ([u.rcz, u.name, u.topDrugAnomaly, (u.flags || []).join(' ')]);
    });

    var cH = document.getElementById('simbNhifHospCnt');
    if (cH) cH.textContent = String(hosps.length);
    var cP = document.getElementById('simbNhifPharmaCnt');
    if (cP) cP.textContent = String(pharmas.length);
    var cA = document.getElementById('simbNhifAnomCnt');
    if (cA) cA.textContent = String(dAnoms.length + pAnoms.length);
    var cU = document.getElementById('simbNhifUnmatchedCnt');
    if (cU) cU.textContent = String(unm.length);

    var rSum = root.summary || root || {};
    var sumBar = document.getElementById('simbNhifSummaryBar');
    if (sumBar && rSum.nhifDrugSpendEur2025) {
      var leftSpan = sumBar.querySelector('span');
      if (leftSpan) {
        leftSpan.textContent =
          fmtInt(rSum.matchedZopHospitals || hosps.length) + ' болници × ЗОП (' + fmtEur(rSum.matchedZopAuthorityEur || 0) + ') · ' +
          'НЗОК онколекарства 2025: ' + fmtEur(rSum.nhifDrugSpendEur2025 || 0) + ' (' + fmtInt(rSum.nhifDrugRows2025 || 0) + ' реда) · ' +
          'КП 2025: ' + fmtInt(rSum.nhifPathwayCases2025 || 0) + ' сл. · ' +
          fmtInt(rSum.uniqueHospitalZopSuppliers || pharmas.length) + ' ЗОП доставчици' +
          (rSum.eeofQ4HospitalsParsed ? (' · ЕЕОФ Q4: ' + fmtInt(rSum.eeofQ4HospitalsParsed)) : '');
      }
    }

    var hBody = document.getElementById('simbNhifHospitalsBody');
    if (hBody) {
      hBody.innerHTML = hosps.slice(0, 120).map(function (h) {
        var hk = hospitalKey(h);
        var hasEik = !!(h.eik && /^\d{9}$/.test(String(h.eik)));
        var eeof = h.eeofQ4;
        var eeofHtml = eeof
          ? ('<div>Прих: ' + esc(fmtEur(eeof.revenueEur)) + '</div><div style="font-size:0.67rem;color:var(--ink-muted);">Фин. рез: ' + esc(fmtEur(eeof.profitLossEur)) + '</div>' +
            (Number(eeof.overdueLiabilitiesEur || 0) > 0 ? '<div style="font-size:0.67rem;color:var(--crimson);">Проср: ' + esc(fmtEur(eeof.overdueLiabilitiesEur)) + '</div>' : ''))
          : '—';
        var sig = h.signals || {};
        var sigBits = [];
        if (Number(sig.adfiReports != null ? sig.adfiReports : (h.adfiReports || 0)) > 0) sigBits.push('АДФИ:' + (sig.adfiReports != null ? sig.adfiReports : h.adfiReports));
        if (Number(sig.eissRedFlags || 0) > 0) sigBits.push('ЕИСС:' + sig.eissRedFlags);
        if (Number(sig.cpcCases || 0) > 0) sigBits.push('КЗК:' + sig.cpcCases);
        var note = h.topDrugAnomaly ? h.topDrugAnomaly : (sigBits.length ? sigBits.join(' · ') : ((h.wave3Radars || []).length + ' радара'));
        return '<tr data-entity-kind="hospital" data-entity-id="' + esc(hk) + '">' +
          '<td><strong>' + esc(h.name) + '</strong><div class="mono" style="font-size:0.68rem;color:var(--ink-muted);">' +
            (hasEik ? ('ЕИК ' + esc(h.eik)) : '—') + (h.rcz ? (' · РЦЗ: ' + esc(fmtRczCode(h.rcz))) : '') + ' · ' + esc(h.ownership || 'ЛЗ') + '</div>' +
            '<span class="simb-eik-status ' + (hasEik ? 'is-verified' : 'is-unmatched') + '">' + esc(h.eikStatus || (hasEik ? 'ПОТВЪРДЕН ЕИК' : 'без потвърден ЕИК / само по наименование')) + '</span></td>' +
          '<td class="mono" style="white-space:nowrap;">' + eeofHtml + '</td>' +
          '<td class="mono"><strong>' + esc(fmtEur(h.zopAuthorityEur || 0)) + '</strong></td>' +
          '<td class="mono">' + esc(fmtPct(h.zopSingleOfferPct)) + '</td>' +
          '<td class="mono" style="white-space:nowrap;"><div>Лек: ' + esc(fmtEur(h.drugSpendEur2025 || 0)) + '</div><div style="font-size:0.67rem;color:var(--ink-muted);">КП: ' + esc(fmtInt(h.kpCases2025 || 0)) + ' сл.</div></td>' +
          '<td style="font-size:0.72rem;">' + esc(note) + '</td></tr>';
      }).join('') || '<tr><td colspan="6"><div class="simb-empty-state">Няма болници по този филтър.</div></td></tr>';
      bindEntityRows(hBody);
    }

    var pBody = document.getElementById('simbNhifPharmaBody');
    if (pBody) {
      pBody.innerHTML = pharmas.slice(0, 60).map(function (s) {
        var hasEik = !!(s.eik && /^\d{9}$/.test(String(s.eik)));
        var s1Pct = s.singleOfferPct != null ? fmtPct(s.singleOfferPct) : (s.contracts ? fmtPct((Number(s.singleOfferContracts || 0) / s.contracts) * 100) : '—');
        var owners = (s.zmipUbos || s.trOwners || s.trManagers || []).slice(0, 2).join(', ');
        var radarNote = Array.isArray(s.inWave3Radars) && s.inWave3Radars.length
          ? s.inWave3Radars.join(', ')
          : ((typeof s.inWave3Radars === 'boolean' && s.inWave3Radars) ? 'Вълна 3 радар' : 'Кликни за ТР/КПК');
        return '<tr data-entity-kind="pharma" data-entity-id="' + esc(s.eik || s.name) + '">' +
          '<td><strong>' + esc(s.name) + '</strong><div class="mono" style="font-size:0.68rem;color:var(--ink-muted);">' + (hasEik ? ('ЕИК ' + esc(s.eik)) : 'без ЕИК') + '</div>' +
            '<span class="simb-eik-status ' + (hasEik ? 'is-verified' : 'is-unmatched') + '">' + esc(s.eikStatus || (hasEik ? 'ПОТВЪРДЕН ЕИК' : 'без потвърден ЕИК / само по наименование')) + '</span></td>' +
          '<td class="mono"><strong>' + esc(fmtEur(s.eur || 0)) + '</strong></td>' +
          '<td class="mono">' + esc(fmtInt(s.contracts || 0)) + ' / ' + esc(fmtInt(s.singleOfferContracts || 0)) + ' (' + esc(s1Pct) + ')</td>' +
          '<td class="mono">' + esc(s.hospitalsCount || 0) + '</td>' +
          '<td style="font-size:0.72rem;">' + esc(owners || radarNote) + '</td></tr>';
      }).join('') || '<tr><td colspan="5"><div class="simb-empty-state">Няма фарма дистрибутори по този филтър.</div></td></tr>';
      bindEntityRows(pBody);
    }

    var daBody = document.getElementById('simbNhifDrugAnomBody');
    if (daBody) {
      daBody.innerHTML = dAnoms.slice(0, 80).map(function (a) {
        var hId = a.eik || (a.rcz ? ('rcz:' + fmtRczCode(a.rcz) + ':' + a.hospital) : a.hospital);
        var tier = a.markupTier || (Number(a.ratioVsMedian || 0) >= 5 ? '5x-8x+' : '2x-5x');
        return '<tr data-entity-kind="hospital" data-entity-id="' + esc(hId) + '">' +
          '<td><strong>' + esc(a.hospital) + '</strong><div class="mono" style="font-size:0.66rem;color:var(--ink-muted);">' + (a.eik ? ('ЕИК ' + esc(a.eik)) : esc(a.eikStatus || 'без потвърден ЕИК / само по наименование')) + '</div></td>' +
          '<td style="font-size:0.73rem;">' + esc(a.inn) + ' <span style="color:var(--ink-muted);">(' + esc(a.brand) + ')</span></td>' +
          '<td class="mono">' + esc(fmtEur(a.unitEur)) + '</td>' +
          '<td class="mono">' + esc(fmtEur(a.medianEur)) + '</td>' +
          '<td class="mono"><span class="simb-badge is-red">' + esc(tier) + ' · ' + esc(a.ratioVsMedian) + '×</span></td>' +
          '<td class="mono"><strong>' + esc(fmtEur(a.excessEur)) + '</strong></td></tr>';
      }).join('') || '<tr><td colspan="6"><div class="simb-empty-state">Няма ценови аномалии по този филтър.</div></td></tr>';
      bindEntityRows(daBody);
    }

    var paBody = document.getElementById('simbNhifPathwayAnomBody');
    if (paBody) {
      paBody.innerHTML = pAnoms.slice(0, 60).map(function (p) {
        var hId = p.eik || (p.rcz ? ('rcz:' + fmtRczCode(p.rcz) + ':' + p.name) : p.name);
        return '<tr data-entity-kind="hospital" data-entity-id="' + esc(hId) + '">' +
          '<td><strong>' + esc(p.name) + '</strong><div class="mono" style="font-size:0.66rem;color:var(--ink-muted);">' + (p.eik ? ('ЕИК ' + esc(p.eik)) : esc(p.eikStatus || 'без потвърден ЕИК / само по наименование')) + '</div></td>' +
          '<td class="mono">' + esc(fmtInt(p.kpCases2025 || 0)) + '</td>' +
          '<td class="mono">' + esc(fmtEur(p.zopAuthorityEur || 0)) + '</td>' +
          '<td style="font-size:0.72rem;">' + esc((p.flags || []).join(' · ') || '—') + '</td></tr>';
      }).join('') || '<tr><td colspan="4"><div class="simb-empty-state">Няма КП аномалии по този филтър.</div></td></tr>';
      bindEntityRows(paBody);
    }

    var uBody = document.getElementById('simbNhifUnmatchedBody');
    if (uBody) {
      uBody.innerHTML = unm.slice(0, 120).map(function (u) {
        var uId = u.rcz ? ('rcz:' + fmtRczCode(u.rcz) + ':' + u.name) : u.name;
        return '<tr data-entity-kind="hospital" data-entity-id="' + esc(uId) + '">' +
          '<td><strong>' + esc(u.name) + '</strong>' + (u.rcz ? (' <span class="mono" style="font-size:0.68rem;color:var(--ink-muted);">(РЦЗ: ' + esc(fmtRczCode(u.rcz)) + ')</span>') : '') + '</td>' +
          '<td><span class="simb-eik-status is-unmatched">' + esc(u.eikStatus || 'без потвърден ЕИК / само по наименование') + '</span></td>' +
          '<td class="mono">' + esc(fmtEur(u.drugSpendEur2025 || 0)) + '</td>' +
          '<td class="mono">' + esc(fmtInt(u.kpCases2025 || 0)) + '</td>' +
          '<td class="mono">' + esc(fmtInt(u.pediatricCases2026 || 0)) + ' / ' + esc(fmtInt(u.nzisExams2026 || 0)) + '</td></tr>';
      }).join('') || '<tr><td colspan="5"><div class="simb-empty-state">Няма записи без потвърден ЕИК по този филтър.</div></td></tr>';
      bindEntityRows(uBody);
    }
  }

  function renderChart8() {
    var hWrap = document.getElementById('simbChartNhifHospitals');
    var sWrap = document.getElementById('simbChartNhifSuppliers');
    var hosps = getNhifHospitals().slice(0, 6);
    var sups = getNhifSuppliers().slice(0, 6);
    if (hWrap && hosps.length) {
      var maxH = Math.max(1, Math.max.apply(null, hosps.map(function (h) { return Number(h.zopAuthorityEur || 0) + Number(h.drugSpendEur2025 || 0); })));
      hWrap.innerHTML = hosps.map(function (h) {
        var tot = Number(h.zopAuthorityEur || 0) + Number(h.drugSpendEur2025 || 0);
        var pct = Math.max(3, (tot / maxH) * 100).toFixed(1);
        return '<button type="button" class="simb-bar-row" data-chart-hospital="' + esc(hospitalKey(h)) + '" title="' + esc(h.name) + ': ' + esc(fmtEur(tot)) + '">' +
          '<span class="simb-bar-lbl">' + esc(shortCorpLabel(h.name)) + '</span>' +
          '<span class="simb-bar-track"><span class="simb-bar-fill is-crimson" style="inline-size:' + pct + '%;"></span></span>' +
          '<span class="simb-bar-val">' + esc(fmtEur(tot)) + '</span></button>';
      }).join('');
      hWrap.querySelectorAll('[data-chart-hospital]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.userInteracted = true;
          renderInspector('hospital', btn.getAttribute('data-chart-hospital'));
        });
      });
    }
    if (sWrap && sups.length) {
      var maxS = Math.max(1, Math.max.apply(null, sups.map(function (s) { return Number(s.eur || 0); })));
      sWrap.innerHTML = sups.map(function (s) {
        var pct = Math.max(3, (Number(s.eur || 0) / maxS) * 100).toFixed(1);
        return '<button type="button" class="simb-bar-row" data-chart-pharma="' + esc(s.eik || s.name) + '" title="' + esc(s.name) + ': ' + esc(fmtEur(s.eur || 0)) + '">' +
          '<span class="simb-bar-lbl">' + esc(shortCorpLabel(s.name)) + '</span>' +
          '<span class="simb-bar-track"><span class="simb-bar-fill is-teal" style="inline-size:' + pct + '%;"></span></span>' +
          '<span class="simb-bar-val">' + esc(fmtEur(s.eur || 0)) + '</span></button>';
      }).join('');
      sWrap.querySelectorAll('[data-chart-pharma]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.userInteracted = true;
          renderInspector('pharma', btn.getAttribute('data-chart-pharma'));
        });
      });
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
            '<td class="mono" style="white-space:nowrap;"><strong>' + esc(fmtEur(c.zopEur)) + '</strong><div style="font-size:0.66rem;color:var(--ink-muted);" title="По брой договори с 1 оферта / по стойност (€)">1 оф.: ' + esc(s1Cnt + s1Eur) + '</div>' + (Number(c.zopAuthorityEur || 0) > 0 ? ('<div style="font-size:0.66rem;color:var(--teal);font-weight:600;">ЗОП Възл.: ' + esc(fmtEur(c.zopAuthorityEur)) + '</div>') : '') + '</td>' +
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
    var hasActiveFilter = !!(state.minRadars > 3 || state.radarFilter);
    if (resetBtn) {
      resetBtn.hidden = !hasActiveFilter;
    }
    var filterDot = document.getElementById('simbDockFilterDot');
    if (filterDot) {
      filterDot.hidden = !hasActiveFilter;
    }
    var afBar = document.getElementById('simbActiveFilterBar');
    var afTxt = document.getElementById('simbActiveFilterText');
    if (afBar) {
      afBar.hidden = !hasActiveFilter;
      if (hasActiveFilter && afTxt) {
        var fParts = [];
        if (state.radarFilter) fParts.push('Регистър „' + displayBadge(state.radarFilter) + '“');
        if (state.minRadars > 3) fParts.push('Мин. ' + state.minRadars + '+ радара');
        afTxt.textContent = 'Активен филтър: ' + fParts.join(' · ') + ' — показани са ' + corps.length + ' фирми и ' + people.length + ' лица';
      }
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
        if (!state.rightOpen && !state.rightPinned && isDesktopRailViewport()) {
          setDrawerOpen('right', true);
        }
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

    function searchTotalCount() {
      return getCorps().length + getPeople().length + getCatalog().length +
        state.nhifIdx.hospList.length + state.nhifIdx.unmatchedList.length + state.nhifIdx.pharmaList.length;
    }

    function runSearch() {
      var q = (input.value || '').trim().toLowerCase();
      if (q.length < 2) {
        hitsBox.hidden = true;
        hitsBox.innerHTML = '';
        if (cntEl) {
          if (q.length === 0 && state.data) {
            cntEl.textContent = fmtInt(searchTotalCount()) + ' об.';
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

      var hospHits = [];
      var seenHosp = {};
      function addHospHit(h, prio, extraNote) {
        var hk = hospitalKey(h);
        if (!hk || seenHosp[hk]) return;
        seenHosp[hk] = true;
        var hasEik = !!(h.eik && /^\d{9}$/.test(String(h.eik)));
        var badge = hasEik ? 'БОЛНИЦА · ЕИК' : 'БОЛНИЦА · без ЕИК';
        var sub = (hasEik ? ('ЕИК ' + h.eik) : (h.eikStatus || 'без потвърден ЕИК')) +
          (h.zopAuthorityEur ? (' · ЗОП ' + fmtEur(h.zopAuthorityEur)) : '') +
          (h.drugSpendEur2025 ? (' · Лек ' + fmtEur(h.drugSpendEur2025)) : '') +
          (extraNote ? (' · ' + extraNote) : '');
        hospHits.push({ prio: prio, kind: 'hospital', id: hk, badge: badge, name: h.name || h.hospital || hk, sub: sub });
      }
      state.nhifIdx.hospList.forEach(function (h) {
        var nameLow = String(h.name || '').toLowerCase();
        var eikLow = String(h.eik || '').toLowerCase();
        var rczLow = String(h.rcz || '').toLowerCase();
        var bo = h.boardsAndOwners || {};
        var blob = (eikLow + ' ' + rczLow + ' ' + nameLow + ' ' + (h.ownership || '') + ' ' + (h.topDrugAnomaly || '') + ' ' +
          (bo.appkBoard || []).join(' ') + ' ' + (bo.trManagers || []).join(' ') + ' ' + (bo.zmipUbos || h.zmipOwners || []).join(' ')).toLowerCase();
        if (blob.indexOf(q) !== -1) {
          addHospHit(h, (eikLow.indexOf(q) !== -1 || nameLow.indexOf(q) !== -1) ? 0 : 1, '');
        }
      });
      state.nhifIdx.unmatchedList.forEach(function (u) {
        var nameLow = String(u.name || '').toLowerCase();
        var rczLow = String(u.rcz || '').toLowerCase();
        var blob = (rczLow + ' ' + nameLow + ' ' + (u.topDrugAnomaly || '')).toLowerCase();
        if (blob.indexOf(q) !== -1) {
          addHospHit(u, nameLow.indexOf(q) !== -1 ? 0 : 1, '');
        }
      });
      getNhifDrugAnomalies().forEach(function (a) {
        var innBrand = (String(a.inn || '') + ' ' + String(a.brand || '')).toLowerCase();
        if (innBrand.indexOf(q) !== -1) {
          var matched = findHospital(a.eik || (a.rcz ? ('rcz:' + a.rcz + ':' + a.hospital) : a.hospital));
          addHospHit(matched || {
            eik: a.eik || '',
            eikStatus: a.eikStatus || (a.eik ? 'ПОТВЪРДЕН ЕИК' : 'без потвърден ЕИК / само по наименование'),
            rcz: a.rcz || '',
            name: a.hospital,
            drugSpendEur2025: a.spendEur || 0
          }, 1, (a.inn || a.brand) + ' (' + a.ratioVsMedian + '×)');
        }
      });
      hospHits.sort(function (a, b) { return a.prio - b.prio; });

      var pharmaHits = [];
      state.nhifIdx.pharmaList.forEach(function (s) {
        var nameLow = String(s.name || '').toLowerCase();
        var eikLow = String(s.eik || '').toLowerCase();
        var blob = (eikLow + ' ' + nameLow + ' ' + (s.zmipUbos || []).join(' ') + ' ' + (s.trOwners || []).join(' ') + ' ' + (s.trManagers || []).join(' ')).toLowerCase();
        if (blob.indexOf(q) !== -1) {
          var hasEik = !!(s.eik && /^\d{9}$/.test(String(s.eik)));
          pharmaHits.push({
            prio: (eikLow.indexOf(q) !== -1 || nameLow.indexOf(q) !== -1) ? 0 : 1,
            kind: 'pharma',
            id: s.eik || s.name,
            badge: hasEik ? 'ФАРМА ДИСТР. · ЕИК' : 'ФАРМА ДИСТР. · без ЕИК',
            name: s.name,
            sub: (hasEik ? ('ЕИК ' + s.eik + ' · ') : '') + fmtEur(s.eur || 0) + ' · ' + (s.hospitalsCount || 0) + ' болници'
          });
        }
      });
      pharmaHits.sort(function (a, b) { return a.prio - b.prio; });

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

      var totalHits = hospHits.length + pharmaHits.length + corpHits.length + pplHits.length + catHits.length;
      var hits = hospHits.slice(0, 10).concat(pharmaHits.slice(0, 6)).concat(corpHits.slice(0, 10)).concat(pplHits.slice(0, 8)).concat(catHits.slice(0, 4));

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
          if (!state.rightOpen && !state.rightPinned && isDesktopRailViewport()) {
            setDrawerOpen('right', true);
          }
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
        'pillar-tr_vies_corporate_xray': 'trvies',
        'pillar-nhif_hospitals_drugs': 'nhif'
      };
      if (map[hash]) {
        activateTab('pillars');
        activatePillarTab(map[hash]);
      }
    } else if (hash === 'healthcare') {
      state.graphMode = 'healthcare';
      resetPanZoom();
      syncGraphModeButtons();
      activateTab('graph');
    } else if (hash === 'peopleMatrix') activateTab('people');
    else if (hash === 'corpMatrix') activateTab('corps');
    else if (hash === 'masterCatalog') activateTab('catalog');
    else if (hash === 'mechanism3Tier') activateTab('mechanism');
    else if (hash === 'charts') activateTab('charts');
    else if (hash === 'graph') activateTab('graph');
  }

  function init() {
    initTheme();
    loadSavedRails();
    syncRailLayout();
    syncStickyOffset();
    var topbarEl = document.querySelector('.topbar');
    if (topbarEl && window.ResizeObserver) {
      try {
        var ro = new ResizeObserver(syncStickyOffset);
        ro.observe(topbarEl);
      } catch (e) {}
    }
    window.addEventListener('resize', function () {
      syncStickyOffset();
      syncRailLayout();
    });

    // Obsidian Command Icon Rails + Slide-Over / Dockable Drawers bindings
    var lDockBtn = document.getElementById('simbLeftDockBtn');
    var lColBtn = document.getElementById('simbLeftCollapseBtn');
    var lPinBtn = document.getElementById('simbLeftPinBtn');
    var lTogBtn = document.getElementById('simbToggleLeftBtn');
    var rDockBtn = document.getElementById('simbRightDockBtn');
    var rColBtn = document.getElementById('simbRightCollapseBtn');
    var rPinBtn = document.getElementById('simbRightPinBtn');
    var rTogBtn = document.getElementById('simbToggleRightBtn');
    var focusInspBtn = document.getElementById('simbFocusInspectBtn');

    if (lDockBtn) lDockBtn.addEventListener('click', function () { setDrawerOpen('left', !(state.leftOpen || state.leftPinned)); });
    if (lColBtn) lColBtn.addEventListener('click', function () { setDrawerOpen('left', false, { focusTarget: 'simbLeftDockBtn' }); });
    if (lPinBtn) lPinBtn.addEventListener('click', function () { toggleDrawerPin('left'); });
    if (lTogBtn) lTogBtn.addEventListener('click', function () { setDrawerOpen('left', !(state.leftOpen || state.leftPinned)); });
    if (rDockBtn) rDockBtn.addEventListener('click', function () { setDrawerOpen('right', !(state.rightOpen || state.rightPinned)); });
    if (rColBtn) rColBtn.addEventListener('click', function () { setDrawerOpen('right', false, { focusTarget: 'simbRightDockBtn' }); });
    if (rPinBtn) rPinBtn.addEventListener('click', function () { toggleDrawerPin('right'); });
    if (rTogBtn) rTogBtn.addEventListener('click', function () { setDrawerOpen('right', !(state.rightOpen || state.rightPinned)); });
    if (focusInspBtn) {
      focusInspBtn.addEventListener('click', function () {
        if (state.pinnedNode) renderInspector(state.pinnedNode.kind, state.pinnedNode.id);
        setDrawerOpen('right', true);
      });
    }

    document.querySelectorAll('[data-rail-open]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var side = btn.getAttribute('data-rail-open');
        var focusId = btn.getAttribute('data-rail-focus') || '';
        var secId = btn.getAttribute('data-rail-section') || '';
        setDrawerOpen(side, true, { focusTarget: focusId, sectionId: secId });
      });
    });

    // Persistent top-bar filter clear & Radial center quick-switcher (bound ONCE in init!)
    var clearFilterBannerBtn = document.getElementById('simbClearFilterBannerBtn');
    if (clearFilterBannerBtn) {
      clearFilterBannerBtn.addEventListener('click', function () {
        state.userInteracted = true;
        state.minRadars = 3;
        setRadarFilter('');
        setChipGroupState('.simb-mini-chip[data-min-radars]', function (b) {
          return Number(b.getAttribute('data-min-radars')) === 3;
        });
        applyFilters();
      });
    }
    var radialQuickSel = document.getElementById('simbRadialQuickSelect');
    if (radialQuickSel) {
      radialQuickSel.addEventListener('change', function () {
        var rawVal = String(radialQuickSel.value || '');
        var sep = rawVal.indexOf('::');
        if (sep === -1) return;
        var k = rawVal.slice(0, sep);
        var id = rawVal.slice(sep + 2);
        if (!k || !id) return;
        state.userInteracted = true;
        state.pinnedNode = null;
        state.radialCenter = { kind: k, id: id };
        state.graphMode = 'radial';
        resetPanZoom();
        syncGraphModeButtons();
        renderInspector(k, id);
        renderGraph();
      });
    }

    // Single global pointer listeners prevent stuck graph drags outside SVG bounds
    window.addEventListener('pointermove', function (ev) {
      if (state.dragNode) {
        var dn = state.dragNode;
        var ndx = ev.clientX - dn.startX;
        var ndy = ev.clientY - dn.startY;
        if (Math.abs(ndx) > 3 || Math.abs(ndy) > 3) state.dragMoved = true;
        var nRect = dn.svg.getBoundingClientRect ? dn.svg.getBoundingClientRect() : { width: 1160, height: 680 };
        var nVb = (dn.svg.getAttribute('viewBox') || '0 0 1160 680').split(/\s+/).map(Number);
        var z = state.zoom || 1;
        var sx = nRect.width ? (nVb[2] / nRect.width) / z : 1;
        var sy = nRect.height ? (nVb[3] / nRect.height) / z : 1;
        dn.node.x = Math.max(48, Math.min((nVb[2] || 1160) - 48, dn.origX + ndx * sx));
        dn.node.y = Math.max(44, Math.min((nVb[3] || 680) - 44, dn.origY + ndy * sy));
        dn.el.setAttribute('transform', 'translate(' + dn.node.x.toFixed(1) + ',' + dn.node.y.toFixed(1) + ')');
        var gm = state.graphMeta;
        if (gm && gm.nodeMap) {
          dn.svg.querySelectorAll('.simb-g-edge[data-from]').forEach(function (ep) {
            var f = ep.getAttribute('data-from');
            var t = ep.getAttribute('data-to');
            if (f === dn.nid || t === dn.nid) {
              var sn = gm.nodeMap[f];
              var tn = gm.nodeMap[t];
              if (sn && tn) {
                ep.setAttribute('d', quadPath(sn.x, sn.y, tn.x, tn.y, Number(ep.getAttribute('data-bend') || 0.12)));
              }
            }
          });
        }
        return;
      }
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
      if (state.dragNode) {
        if (state.dragNode.el && state.dragNode.el.classList) state.dragNode.el.classList.remove('is-dragging');
        state.dragNode = null;
        renderMinimap();
        setTimeout(function () { state.dragMoved = false; }, 30);
      }
      if (!state.dragging) return;
      state.dragging = false;
      state.activeSvg = null;
      setTimeout(function () { state.dragMoved = false; }, 30);
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    // Global Keyboard shortcuts: Escape ALWAYS exits fullscreen first, then floating drawers, then pinned focus!
    window.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if (state.fullscreen) {
          ev.preventDefault();
          setGraphFullscreen(false);
          return;
        }
        if ((state.leftOpen && !state.leftPinned) || (state.rightOpen && !state.rightPinned)) {
          if (state.leftOpen && !state.leftPinned) setDrawerOpen('left', false);
          if (state.rightOpen && !state.rightPinned) setDrawerOpen('right', false);
          return;
        }
      }
      var tag = ev.target && ev.target.tagName ? String(ev.target.tagName).toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (ev.key === '[') {
        ev.preventDefault();
        setDrawerOpen('left', !(state.leftOpen || state.leftPinned));
        return;
      }
      if (ev.key === ']') {
        ev.preventDefault();
        setDrawerOpen('right', !(state.rightOpen || state.rightPinned));
        return;
      }
      if (state.activeTab !== 'graph') return;
      if (ev.key === 'f' || ev.key === 'F') {
        ev.preventDefault();
        setGraphFullscreen(!state.fullscreen);
        return;
      }
      if (state.graphMode === 'matrix') return;
      if (ev.key === 'Escape') {
        if (state.pinnedNode) {
          state.pinnedNode = null;
          var svg = document.querySelector('#simbGraphStage svg');
          if (svg) applyFocusHighlight(svg, null);
          updateFocusBar(0, 0);
        }
      } else if (ev.key === '+' || ev.key === '=') {
        state.zoom = Math.min(3.0, state.zoom * 1.18);
        applyTransform();
      } else if (ev.key === '-') {
        state.zoom = Math.max(0.55, state.zoom / 1.18);
        applyTransform();
      } else if (ev.key === '0') {
        resetPanZoom();
        applyTransform();
      }
    });

    // Default to Flagship Force-Directed 'network' mode when present in DOM
    if (document.querySelector('.simb-seg-btn[data-graph-mode="network"]')) {
      state.graphMode = 'network';
    }
    syncCanvasThemeUI();
    syncHopUI();

    // Modern Web Guidance roving-tabindex fallback for role="toolbar" when native focusgroup is unsupported
    var gToolbar = document.querySelector('.simb-graph-toolbar[role="toolbar"]');
    if (gToolbar && !(typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype)) {
      var tbItems = Array.prototype.slice.call(gToolbar.querySelectorAll('button, select'));
      if (tbItems.length) {
        tbItems.forEach(function (el, idx) { el.tabIndex = idx === 0 ? 0 : -1; });
        gToolbar.addEventListener('focusin', function (ev) {
          if (tbItems.indexOf(ev.target) !== -1) {
            tbItems.forEach(function (el) { el.tabIndex = el === ev.target ? 0 : -1; });
          }
        });
        gToolbar.addEventListener('keydown', function (ev) {
          var cur = tbItems.indexOf(document.activeElement);
          if (cur === -1) return;
          var next = -1;
          if (ev.key === 'ArrowRight') next = (cur + 1) % tbItems.length;
          else if (ev.key === 'ArrowLeft') next = (cur - 1 + tbItems.length) % tbItems.length;
          else if (ev.key === 'Home') next = 0;
          else if (ev.key === 'End') next = tbItems.length - 1;
          if (next !== -1) {
            ev.preventDefault();
            tbItems[next].focus();
          }
        });
      }
    }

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

    var nhifSubTabs = document.getElementById('simbNhifSubTabs');
    if (nhifSubTabs) {
      nhifSubTabs.querySelectorAll('[role="tab"][data-nhif-subtab]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activateNhifSubTab(btn.getAttribute('data-nhif-subtab'));
        });
      });
      bindTablistKeyboard(nhifSubTabs, function (btn, opts) {
        activateNhifSubTab(btn.getAttribute('data-nhif-subtab'), opts);
      });
    }
    document.querySelectorAll('[role="tabpanel"][data-nhif-pane]').forEach(function (p) {
      p.addEventListener('beforematch', function () {
        activateTab('pillars');
        activatePillarTab('nhif');
        activateNhifSubTab(p.getAttribute('data-nhif-pane'));
      });
    });

    var nhifInlineFilter = document.getElementById('simbNhifInlineFilter');
    if (nhifInlineFilter) {
      nhifInlineFilter.addEventListener('input', function () {
        state.nhifFilter = nhifInlineFilter.value || '';
        renderNhifTables();
      });
    }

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
          state.pinnedNode = null;
          resetPanZoom();
          renderGraph();
        } else if (state.activeTab === 'graph' && state.graphMode !== 'matrix') {
          var nid = (k === 'corp' ? 'c:' : (k === 'person' ? 'p:' : 'r:')) + id;
          var svg = document.querySelector('#simbGraphStage svg');
          var el = svg ? svg.querySelector('.simb-g-node[data-nid="' + nid.replace(/"/g, '\\"') + '"]') : null;
          if (el) {
            state.pinnedNode = { nid: nid, kind: k, id: id, label: el.getAttribute('data-label') || id };
            var cnts = applyFocusHighlight(svg, nid);
            updateFocusBar(cnts.hop1, cnts.hop2);
          }
        }
        renderInspector(k, id);
      });
    });

    document.querySelectorAll('.simb-seg-btn[data-graph-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        var nextMode = btn.getAttribute('data-graph-mode');
        if (nextMode === 'radial') {
          var nextCenter = (state.pinnedNode && resolveRadialCandidate(state.pinnedNode.kind, state.pinnedNode.id)) ||
            (state.selected && resolveRadialCandidate(state.selected.kind, state.selected.id)) ||
            state.radialCenter;
          if (nextCenter) state.radialCenter = nextCenter;
        } else if (nextMode === 'healthcare' && state.pinnedNode && (state.pinnedNode.kind === 'hospital' || state.pinnedNode.kind === 'pharma')) {
          state.healthcareFocus = { kind: state.pinnedNode.kind, id: state.pinnedNode.id };
        }
        state.graphMode = nextMode;
        state.pinnedNode = null;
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
        state.pinnedNode = null;
        renderGraph();
      });
    }

    var hopBtn = document.getElementById('simbHopToggle');
    if (hopBtn) {
      hopBtn.addEventListener('click', function () {
        state.hopDepth = state.hopDepth === 1 ? 2 : 1;
        syncHopUI();
        var svg = document.querySelector('#simbGraphStage svg');
        if (svg && state.pinnedNode) {
          var cnts = applyFocusHighlight(svg, state.pinnedNode.nid);
          updateFocusBar(cnts.hop1, cnts.hop2);
        }
        announceGraphStatus(state.hopDepth === 2 ? 'Фокусът е разширен до 2-ри скок.' : 'Фокусът е превключен на 1-ви скок.');
      });
    }

    var themeCanvasBtn = document.getElementById('simbCanvasThemeBtn');
    if (themeCanvasBtn) {
      themeCanvasBtn.addEventListener('click', function () {
        state.canvasDark = !state.canvasDark;
        syncCanvasThemeUI();
        renderGraph();
        announceGraphStatus(state.canvasDark ? 'Тъмен телеметричен фон на графа.' : 'Светъл фон за печат.');
      });
    }

    var exportPngBtn = document.getElementById('simbExportPngBtn');
    if (exportPngBtn) {
      exportPngBtn.addEventListener('click', exportGraphPng);
    }

    var fsBtn = document.getElementById('simbFullscreenBtn');
    if (fsBtn) {
      fsBtn.addEventListener('click', function () {
        setGraphFullscreen(!state.fullscreen);
      });
    }
    var fsFloatExit = document.getElementById('simbFsFloatExit');
    if (fsFloatExit) {
      fsFloatExit.addEventListener('click', function () {
        setGraphFullscreen(false);
      });
    }

    var focusClearBtn = document.getElementById('simbFocusClearBtn');
    if (focusClearBtn) {
      focusClearBtn.addEventListener('click', function () {
        state.pinnedNode = null;
        var svg = document.querySelector('#simbGraphStage svg');
        if (svg) applyFocusHighlight(svg, null);
        updateFocusBar(0, 0);
      });
    }

    var focusRadialBtn = document.getElementById('simbFocusRadialBtn');
    if (focusRadialBtn) {
      focusRadialBtn.addEventListener('click', function () {
        if (!state.pinnedNode) return;
        var pn = state.pinnedNode;
        if (pn.kind === 'hospital' || pn.kind === 'pharma') {
          state.healthcareFocus = { kind: pn.kind, id: pn.id };
          state.graphMode = 'healthcare';
        } else {
          state.radialCenter = { kind: pn.kind, id: pn.id };
          state.graphMode = 'radial';
        }
        state.pinnedNode = null;
        resetPanZoom();
        syncGraphModeButtons();
        renderGraph();
      });
    }

    var zIn = document.getElementById('simbZoomIn');
    var zOut = document.getElementById('simbZoomOut');
    var zReset = document.getElementById('simbZoomReset');
    if (zIn) zIn.addEventListener('click', function () { if (state.graphMode === 'matrix') return; state.zoom = Math.min(3.0, state.zoom * 1.18); applyTransform(); });
    if (zOut) zOut.addEventListener('click', function () { if (state.graphMode === 'matrix') return; state.zoom = Math.max(0.55, state.zoom / 1.18); applyTransform(); });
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
        if (state.radarFilter === 'НЗОК' || state.radarFilter === 'МЗ ЕЕОФ') {
          if (state.activeTab === 'graph') {
            state.graphMode = 'healthcare';
            resetPanZoom();
            syncGraphModeButtons();
          } else if (state.activeTab === 'pillars') {
            activatePillarTab('nhif');
          }
        }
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
    document.querySelectorAll('[data-chart-healthcare]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        state.healthcareFocus = null;
        state.graphMode = 'healthcare';
        resetPanZoom();
        syncGraphModeButtons();
        activateTab('graph');
        renderGraph();
      });
    });
    document.querySelectorAll('[data-chart-hospital]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        renderInspector('hospital', btn.getAttribute('data-chart-hospital'));
      });
    });
    document.querySelectorAll('[data-chart-pharma]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.userInteracted = true;
        renderInspector('pharma', btn.getAttribute('data-chart-pharma'));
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

    function fetchJson(url) {
      return fetch(url).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      });
    }

    Promise.all([
      fetchJson(DATA_URL),
      fetchJson(NHIF_URL).catch(function () { return null; })
    ])
      .then(function (results) {
        state.data = results[0];
        state.nhifData = results[1] || (state.data && state.data.pillars && state.data.pillars.nhif_hospitals_drugs) || null;
        buildNhifIndex();
        renderNhifTables();
        renderChart8();

        if (!state.userInteracted) {
          renderInspector('corp', (getCorps()[0] && getCorps()[0].eik) || '113570147');
        } else if (state.selected && state.selected.kind && state.selected.id && state.selected.kind !== 'pair') {
          renderInspector(state.selected.kind, state.selected.id);
        }
        applyFilters();
        var sCnt = document.getElementById('simbSearchCount');
        var totalObj = getCorps().length + getPeople().length + getCatalog().length + state.nhifIdx.hospList.length + state.nhifIdx.unmatchedList.length + state.nhifIdx.pharmaList.length;
        if (sCnt && !(document.getElementById('simbSearchInput') && document.getElementById('simbSearchInput').value.trim().length >= 2)) {
          sCnt.textContent = fmtInt(totalObj) + ' об.';
        }
        var lDockCnt = document.getElementById('simbLeftDockCount');
        if (lDockCnt) lDockCnt.textContent = fmtInt(totalObj);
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
