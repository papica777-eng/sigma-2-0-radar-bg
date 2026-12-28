/* NAsvetlo — Top 500 Procurement Companies & Political/UBO Dossier Index */
(function () {
  'use strict';

  var DATA_URL = 'data/nasvetlo_firmi_index.json';
  var state = {
    rows: [],
    mode: 'all', // 'all' | 'political' | 'dzzd' | 'ubo' | 'single50'
    sortBy: 'total', // 'total' | 'direct' | 'dzzd' | 'singlePct' | 'risk'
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
    if (!n) return '—';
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
      if (state.mode === 'political' && !r.hasPoliticalLink) return false;
      if (state.mode === 'dzzd' && !(r.dzzdEur > 0)) return false;
      if (state.mode === 'ubo' && !(r.ubos && r.ubos.length)) return false;
      if (state.mode === 'single50' && !(r.singleOfferPct >= 50)) return false;
      if (q) {
        var hay = (
          (r.eik || '') + ' ' +
          (r.name || '') + ' ' +
          (r.politicalLabel || '') + ' ' +
          (r.topAuthority || '') + ' ' +
          ((r.ubos || []).join(' '))
        ).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    out.sort(function (a, b) {
      if (state.sortBy === 'direct') return (b.directEur || 0) - (a.directEur || 0);
      if (state.sortBy === 'dzzd') return (b.dzzdEur || 0) - (a.dzzdEur || 0);
      if (state.sortBy === 'singlePct') return (b.singleOfferPct != null ? b.singleOfferPct : -1) - (a.singleOfferPct != null ? a.singleOfferPct : -1);
      if (state.sortBy === 'risk') return (b.riskScore || 0) - (a.riskScore || 0);
      return (b.totalFootprintEur || 0) - (a.totalFootprintEur || 0);
    });
    return out;
  }

  function render() {
    var tbody = document.getElementById('firmiTableBody');
    var countEl = document.getElementById('firmiVisibleCount');
    var moreBtn = document.getElementById('firmiLoadMoreBtn');
    if (!tbody) return;

    var rows = getFiltered();
    var slice = rows.slice(0, state.limit);

    if (countEl) {
      countEl.textContent = 'Показани ' + slice.length + ' от ' + rows.length + ' фирми';
    }
    if (moreBtn) {
      moreBtn.hidden = rows.length <= state.limit;
    }

    if (!slice.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--ink-muted);">Няма съвпадащи фирми за избрания филтър.</td></tr>';
      return;
    }

    tbody.innerHTML = slice.map(function (r) {
      var href = 'firma/' + encodeURIComponent(r.eik) + '.html';
      var badges = '';
      if (r.hasAdfi) badges += ' <span class="adfi-badge is-pros">АДФИ ПРОК.</span>';
      if (r.hasPoliticalLink) badges += ' <span class="adfi-badge is-pros">КПК / ПОЛИТИК</span>';
      if (r.dzzdEur > 0) badges += ' <span class="adfi-badge is-sig">ДЗЗД</span>';

      var ownerMeta = '';
      if (r.ubos && r.ubos.length) {
        ownerMeta += '<div style="font-size:0.73rem;color:var(--ink);">ЗМИП: <strong>' + esc(r.ubos[0]) + '</strong></div>';
      }
      if (r.politicalLabel) {
        ownerMeta += '<div style="font-size:0.73rem;color:#991b1b;">Свързано лице: <strong>' + esc(r.politicalLabel) + '</strong></div>';
      }

      return (
        '<tr class="' + (r.hasPoliticalLink || r.hasAdfi ? 'is-prosecutor-row' : '') + '">' +
          '<td class="mono">#' + r.rank + '</td>' +
          '<td>' +
            '<a href="' + href + '" style="font-weight:700;color:var(--ink);text-decoration:none;">' + esc(r.name) + '</a>' + badges +
            '<div class="mono" style="font-size:0.73rem;color:var(--ink-muted);">ЕИК: ' + esc(r.eik) + ' · Топ възложител: ' + esc(r.topAuthority || '—') + '</div>' +
            ownerMeta +
          '</td>' +
          '<td class="mono"><strong>' + fmtEur(r.directEur) + '</strong><div style="font-size:0.72rem;color:var(--ink-muted);">' + Number(r.contracts || 0).toLocaleString('bg-BG') + ' дог.</div></td>' +
          '<td class="mono">' + (r.dzzdEur > 0 ? '<strong style="color:#9a3412;">+' + fmtEur(r.dzzdEur) + '</strong>' + (r.shadowMultiplier ? '<div style="font-size:0.72rem;color:var(--ink-muted);">×' + r.shadowMultiplier + ' сянка</div>' : '') : '<span style="color:var(--ink-muted);">—</span>') + '</td>' +
          '<td class="mono"><span style="' + (r.singleOfferPct != null && r.singleOfferPct >= 50 ? 'color:#b91c1c;font-weight:700;' : 'font-weight:600;') + '">' + (r.singleOfferPct != null ? r.singleOfferPct + '%' : '—') + '</span><div style="font-size:0.72rem;color:var(--ink-muted);">' + (r.singleOfferPct != null ? fmtEur(r.singleOfferEur) : 'Необявен брой оф.') + '</div></td>' +
          '<td>' + riskBadge(r.riskScore) + '</td>' +
          '<td><a class="adfi-mini-btn is-primary" href="' + href + '">Досие →</a></td>' +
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

    document.querySelectorAll('[data-firmi-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mode = btn.getAttribute('data-firmi-mode') || 'all';
        state.limit = 60;
        document.querySelectorAll('[data-firmi-mode]').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        render();
      });
    });

    var sortSel = document.getElementById('firmiSortSelect');
    if (sortSel) {
      sortSel.addEventListener('change', function () {
        state.sortBy = sortSel.value || 'total';
        render();
      });
    }

    var qInput = document.getElementById('firmiSearchInput');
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
            window.location.href = 'firma/' + encodeURIComponent(matches[0].eik) + '.html';
          }
        }
      });
    }

    var jumpBtn = document.getElementById('firmiQuickJumpBtn');
    if (jumpBtn) {
      jumpBtn.addEventListener('click', function () {
        var matches = getFiltered();
        if (matches.length > 0) {
          window.location.href = 'firma/' + encodeURIComponent(matches[0].eik) + '.html';
        }
      });
    }

    var moreBtn = document.getElementById('firmiLoadMoreBtn');
    if (moreBtn) {
      moreBtn.addEventListener('click', function () {
        state.limit += 100;
        render();
      });
    }

    fetch(DATA_URL)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.rows = Array.isArray(data.companies) ? data.companies : [];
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
