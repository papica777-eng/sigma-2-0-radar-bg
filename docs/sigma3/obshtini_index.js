/* NAsvetlo — 265 Municipalities Interactive Hub ("Касичката на Моята Община") */
(function () {
  'use strict';

  var DATA_URL = 'data/nasvetlo_obshtini_index.json';
  var state = {
    rows: [],
    mode: 'all', // 'all' | 'adfi' | 'single50' | 'big50m'
    region: 'all',
    sortBy: 'spend', // 'spend' | 'singlePct' | 'risk' | 'name'
    query: '',
    limit: 60,
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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

  function render() {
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

    document.querySelectorAll('[data-obs-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mode = btn.getAttribute('data-obs-mode') || 'all';
        state.limit = 60;
        document.querySelectorAll('[data-obs-mode]').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        render();
      });
    });

    var regSel = document.getElementById('obsRegionSelect');
    if (regSel) {
      regSel.addEventListener('change', function () {
        state.region = regSel.value || 'all';
        state.limit = 60;
        render();
      });
    }

    var sortSel = document.getElementById('obsSortSelect');
    if (sortSel) {
      sortSel.addEventListener('change', function () {
        state.sortBy = sortSel.value || 'spend';
        render();
      });
    }

    var qInput = document.getElementById('obsSearchInput');
    if (qInput) {
      qInput.addEventListener('input', function () {
        state.query = qInput.value || '';
        state.limit = 60;
        render();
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
        render();
      });
    }

    fetch(DATA_URL)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.rows = Array.isArray(data.municipalities) ? data.municipalities : [];
        render();
      })
      .catch(function () {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
