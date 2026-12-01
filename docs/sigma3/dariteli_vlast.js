/* NAsvetlo — KPK Officials & Party Donors (ERIK) Interactive Engine + Art. 72 ZPK Signal Modal */
(function () {
  'use strict';

  var DATA_URL = 'data/nasvetlo_dariteli_vlast.json';
  var state = {
    rows: [],
    mode: 'all', // 'all' | 'own' | 'mp' | 'muni' | 'undeclared' | 'family'
    sortBy: 'period', // 'period' | 'total' | 'risk'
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
      if (state.mode === 'own' && !r.ownInstitution) return false;
      if (state.mode === 'mp' && String(r.circle || '').indexOf('Народно събрание') === -1) return false;
      if (state.mode === 'muni' && String(r.circle || '').indexOf('Общини') === -1) return false;
      if (state.mode === 'undeclared' && !r.hasRegistryRole) return false;
      if (state.mode === 'family' && !r.hasFamilyStake) return false;
      if (q) {
        var compTxt = (r.companies || []).map(function (c) { return c.name + ' ' + c.eik; }).join(' ');
        var authTxt = (r.topAuthorities || []).map(function (a) { return a.name; }).join(' ');
        var hay = ((r.name || '') + ' ' + (r.institution || '') + ' ' + (r.circle || '') + ' ' + compTxt + ' ' + authTxt).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    out.sort(function (a, b) {
      if (state.sortBy === 'total') return (b.totalEur || 0) - (a.totalEur || 0);
      if (state.sortBy === 'risk') return (b.riskScore || 0) - (a.riskScore || 0);
      return (b.periodEur || 0) - (a.periodEur || 0);
    });
    return out;
  }

  function render() {
    var tbody = document.getElementById('kpkTableBody');
    var countEl = document.getElementById('kpkVisibleCount');
    var moreBtn = document.getElementById('kpkLoadMoreBtn');
    if (!tbody) return;

    var rows = getFiltered();
    var slice = rows.slice(0, state.limit);

    if (countEl) {
      countEl.textContent = 'Показани ' + slice.length + ' от ' + rows.length + ' лица';
    }
    if (moreBtn) {
      moreBtn.hidden = rows.length <= state.limit;
    }

    if (!slice.length) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--ink-muted);">Няма съвпадащи длъжностни лица.</td></tr>';
      return;
    }

    tbody.innerHTML = slice.map(function (r) {
      var flags = '';
      if (r.ownInstitution) flags += ' <span class="adfi-badge is-pros">СОБСТВЕНА ИНСТИТУЦИЯ</span>';
      if (r.hasRegistryRole) flags += ' <span class="adfi-badge is-sig">НЕДЕКЛАРИРАНА РОЛЯ В ТР</span>';
      if (r.hasFamilyStake) flags += ' <span class="adfi-badge is-std">СЕМЕЕН ДЯЛ</span>';

      var compsHtml = (r.companies || []).slice(0, 3).map(function (c) {
        var link = c.inTop500
          ? '<a href="firma/' + esc(c.eik) + '.html" style="font-weight:600;color:var(--ink);text-decoration:underline;">' + esc(c.name) + ' ↗</a>'
          : '<span style="font-weight:600;">' + esc(c.name) + '</span>';
        return '<div style="font-size:0.78rem;">' + link + ' <span class="mono" style="font-size:0.72rem;color:var(--ink-muted);">(' + esc(c.eik) + ')</span></div>';
      }).join('');

      var authHtml = (r.topAuthorities || []).slice(0, 2).map(function (a) {
        var alnk = a.muniSlug
          ? '<a href="obshtina/' + esc(a.muniSlug) + '.html" style="color:var(--ink);text-decoration:underline;">' + esc(a.name) + ' ↗</a>'
          : esc(a.name);
        return '<div style="font-size:0.74rem;color:var(--ink-muted);">' + alnk + ' (' + fmtEur(a.eur) + ')</div>';
      }).join('');

      return (
        '<tr class="' + (r.ownInstitution ? 'is-prosecutor-row' : '') + '">' +
          '<td>' +
            '<div style="font-weight:700;">' + esc(r.name) + '</div>' +
            '<div style="font-size:0.76rem;color:var(--ink-muted);">' + esc(r.institution) + '</div>' +
            '<div style="margin-top:3px;">' + flags + '</div>' +
          '</td>' +
          '<td>' + compsHtml + '</td>' +
          '<td>' + authHtml + '</td>' +
          '<td class="mono">' +
            '<strong>' + fmtEur(r.periodEur) + '</strong>' +
            '<div style="font-size:0.72rem;color:var(--ink-muted);">Общо: ' + fmtEur(r.totalEur) + ' (' + r.contractCount + ' дог.)</div>' +
          '</td>' +
          '<td>' + riskBadge(r.riskScore) + '</td>' +
          '<td>' +
            '<div class="adfi-row-actions">' +
              (r.kpkUrl ? '<a class="adfi-mini-btn" href="' + esc(r.kpkUrl) + '" target="_blank" rel="noopener noreferrer">КПК XML ↗</a>' : '') +
              '<button type="button" class="adfi-mini-btn is-primary" data-kpk-rank="' + r.rank + '">Сигнал КПК</button>' +
            '</div>' +
          '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function buildKpkSignal(r) {
    var todayBg = new Date().toLocaleDateString('bg-BG');
    var compList = (r.companies || []).map(function (c) {
      return '  - ' + c.name + ' (ЕИК: ' + c.eik + ') — ' + ((c.roles || []).join(', ') || 'свързаност');
    }).join('\n');
    var authList = (r.topAuthorities || []).map(function (a) {
      return '  - ' + a.name + ': ' + fmtEur(a.eur) + ' (' + a.contracts + ' договора)';
    }).join('\n');

    return [
      'ДО:',
      'КОМИСИЯ ЗА ПРОТИВОДЕЙСТВИЕ НА КОРУПЦИЯТА (КПК)',
      'КОПИЕ: Агенция за държавна финансова инспекция (АДФИ) · Сметна палата на РБ',
      '',
      'СИГНАЛ ПО ЧЛ. 72 ОТ ЗАКОНА ЗА ПРОТИВОДЕЙСТВИЕ НА КОРУПЦИЯТА (ЗПК)',
      'за проверка на конфликт на интереси и несъответствия в имуществени декларации',
      '',
      '1. ЛИЦЕ, ЗАЕМАЩО ПУБЛИЧНА ДЛЪЖНОСТ:',
      '   Име: ' + r.name,
      '   Институция / Кръг: ' + r.institution + ' (' + r.circle + ')',
      r.kpkUrl ? '   Официална декларация в регистъра на КПК (' + r.kpkYear + '): ' + r.kpkUrl : '',
      '',
      '2. УСТАНОВЕНИ В ПУБЛИЧНИТЕ РЕГИСТРИ СВЪРЗАНИ ДРУЖЕСТВА (ТРРЮЛНЦ × КПК):',
      compList || '  - (виж публичната декларация)',
      '',
      '3. ОБЩЕСТВЕНИ ПОРЪЧКИ В ЦАИС ЕОП:',
      '   Стойност на договорите по време на мандата: ' + fmtEur(r.periodEur) + ' (общо: ' + fmtEur(r.totalEur) + ' в ' + r.contractCount + ' договора).',
      r.ownInstitution ? '   ПРИОРИТЕТЕН ФЛАГ: Установени са договори със СОБСТВЕНАТА ИНСТИТУЦИЯ на длъжностното лице.' : '',
      r.hasRegistryRole ? '   ПРИОРИТЕТЕН ФЛАГ: Засечена е роля в Търговския регистър, недекларирана в годишната декларация пред КПК.' : '',
      '   Водещи възложители:',
      authList || '  - (виж ЦАИС ЕОП)',
      '',
      '4. ИСКАНЕ:',
      '   Моля КПК да извърши проверка по чл. 72 и сл. от ЗПК относно наличие на частен интерес при възлагането на посочените обществени поръчки, спазване на чл. 103, ал. 2 ЗОП и пълнотата на подадените декларации за имущество и интереси.',
      '',
      'Подател (име, адрес / ССЕВ профил, телефон):',
      '[ВЪВЕДЕТЕ ВАШИТЕ ДАННИ — за допустимост по чл. 72, ал. 2 ЗПК сигналът не може да е анонимен]',
      '',
      'Дата: ' + todayBg,
      'Източник на публичните данни: NAsvetlo (https://nasvetlo.website/dariteli-vlast.html)',
    ].filter(function (x) { return x !== ''; }).join('\n');
  }

  function openModal(rank) {
    var rec = state.rows.find(function (x) { return Number(x.rank) === Number(rank); });
    if (!rec) return;
    var modal = document.getElementById('kpkSignalModal');
    var titleEl = document.getElementById('kpkModalTitle');
    var preEl = document.getElementById('kpkModalPre');
    var copyBtn = document.getElementById('kpkCopyBtn');
    var dlBtn = document.getElementById('kpkDownloadBtn');
    if (!modal || !preEl) return;

    var txt = buildKpkSignal(rec);
    if (titleEl) titleEl.textContent = 'Сигнал до КПК (чл. 72 ЗПК) — ' + rec.name;
    preEl.textContent = txt;
    modal.hidden = false;

    if (copyBtn) {
      copyBtn.onclick = function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(function () {
            copyBtn.textContent = 'Копирано';
            setTimeout(function () { copyBtn.textContent = 'Копирай текста'; }, 2200);
          });
        }
      };
    }
    if (dlBtn) {
      dlBtn.onclick = function () {
        var blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'SIGNAL_KPK_ch72_' + rec.rank + '.txt';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      };
    }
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

    document.querySelectorAll('[data-kpk-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mode = btn.getAttribute('data-kpk-mode') || 'all';
        state.limit = 60;
        document.querySelectorAll('[data-kpk-mode]').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        render();
      });
    });

    var sortSel = document.getElementById('kpkSortSelect');
    if (sortSel) {
      sortSel.addEventListener('change', function () {
        state.sortBy = sortSel.value || 'period';
        render();
      });
    }

    var qInput = document.getElementById('kpkSearchInput');
    if (qInput) {
      qInput.addEventListener('input', function () {
        state.query = qInput.value || '';
        state.limit = 60;
        render();
      });
    }

    var moreBtn = document.getElementById('kpkLoadMoreBtn');
    if (moreBtn) {
      moreBtn.addEventListener('click', function () {
        state.limit += 100;
        render();
      });
    }

    var tbody = document.getElementById('kpkTableBody');
    if (tbody) {
      tbody.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('[data-kpk-rank]') : null;
        if (btn) openModal(btn.getAttribute('data-kpk-rank'));
      });
    }

    var modal = document.getElementById('kpkSignalModal');
    var closeBtn = document.getElementById('kpkCloseModalBtn');
    if (closeBtn && modal) {
      closeBtn.addEventListener('click', function () { modal.hidden = true; });
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) modal.hidden = true;
      });
    }

    fetch(DATA_URL)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.rows = Array.isArray(data.officials) ? data.officials : [];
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
