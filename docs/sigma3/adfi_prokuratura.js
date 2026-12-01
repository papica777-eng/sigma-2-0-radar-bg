/* NAsvetlo — ADFI -> Prosecutor Silence Radar & Zero-IP Whistleblower Engine */
(function () {
  'use strict';

  var DATA_URL = 'data/nasvetlo_adfi_prosecutor.json';
  var SIGNAL_ENDPOINT = 'https://nasvetlo-telemetry.anchialo-v2.workers.dev/signal';

  var state = {
    reports: [],
    filterMode: 'prosecutor', // 'prosecutor' | 'all' | 'cais'
    entityType: 'all',
    sortBy: 'newest', // 'newest' | 'silence' | 'budget'
    query: '',
    limit: 60,
  };

  function esc(str) {
    return String(str == null ? '' : str)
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

  function calcDaysLive(dateIso, fallbackDays) {
    if (!dateIso) return Number(fallbackDays || 0);
    var parts = dateIso.split('-');
    if (parts.length !== 3) return Number(fallbackDays || 0);
    var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
    var now = new Date();
    var todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    var diff = Math.floor((todayUtc - d.getTime()) / 86400000);
    return diff >= 0 ? diff : Number(fallbackDays || 0);
  }

  function daysChipHtml(days, isPros) {
    var cls = days >= 90 ? 'is-hot' : days >= 21 ? 'is-warm' : 'is-fresh';
    var suffix = isPros ? ' дни мълчание' : ' дни';
    return '<span class="adfi-days-chip ' + cls + '">' + days + suffix + '</span>';
  }

  function basisBadgeHtml(r) {
    if (r.isProsecutor) {
      return '<span class="adfi-badge is-pros">ПРОКУРАТУРА · чл. 5, т. 5</span>';
    }
    if (String(r.basis || '').indexOf('т. 3') !== -1) {
      return '<span class="adfi-badge is-sig">СИГНАЛ · чл. 5, т. 3</span>';
    }
    return '<span class="adfi-badge is-std">' + esc(r.basisTag || 'ЗДФИ') + '</span>';
  }

  function getFiltered() {
    var q = state.query.trim().toLowerCase();
    var out = state.reports.filter(function (r) {
      if (state.filterMode === 'prosecutor' && !r.isProsecutor) return false;
      if (state.filterMode === 'cais' && !r.matchedCais) return false;
      if (state.entityType !== 'all' && r.entityType !== state.entityType) return false;
      if (q) {
        var hay = (
          (r.code || '') + ' ' +
          (r.entity || '') + ' ' +
          (r.eik || '') + ' ' +
          (r.region || '') + ' ' +
          (r.basis || '')
        ).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    out.sort(function (a, b) {
      if (state.sortBy === 'silence') {
        return b._daysLive - a._daysLive;
      }
      if (state.sortBy === 'budget') {
        return (b.zopSpentEur || 0) - (a.zopSpentEur || 0);
      }
      var da = a.dateIso || '0000-00-00';
      var db = b.dateIso || '0000-00-00';
      if (db !== da) return db.localeCompare(da);
      return (b.isProsecutor ? 1 : 0) - (a.isProsecutor ? 1 : 0);
    });

    return out;
  }

  function renderTable() {
    var tbody = document.getElementById('adfiTableBody');
    var countEl = document.getElementById('adfiVisibleCount');
    var loadMoreBtn = document.getElementById('adfiLoadMoreBtn');
    if (!tbody) return;

    var rows = getFiltered();
    var slice = rows.slice(0, state.limit);

    if (countEl) {
      countEl.textContent = 'Показани ' + slice.length + ' от ' + rows.length + ' доклада';
    }
    if (loadMoreBtn) {
      loadMoreBtn.hidden = rows.length <= state.limit;
    }

    if (!slice.length) {
      tbody.innerHTML =
        '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--ink-muted);">Няма съвпадащи доклади на АДФИ за избрания филтър.</td></tr>';
      return;
    }

    var html = slice.map(function (r) {
      var eikLine = r.eik
        ? '<div class="mono" style="font-size:0.74rem;color:var(--ink-muted);">ЕИК: <strong>' +
          esc(r.eik) + '</strong>' + (r.region ? ' · обл. ' + esc(r.region) : '') + '</div>'
        : '<div class="mono" style="font-size:0.73rem;color:var(--ink-muted);">' + esc(r.entityType || 'институция') + '</div>';

      var zopCell = r.matchedCais
        ? '<div class="mono" style="font-weight:700;">' + fmtEur(r.zopSpentEur) + '</div>' +
          '<div style="font-size:0.74rem;color:var(--ink-muted);">' +
          Number(r.zopContracts || 0).toLocaleString('bg-BG') + ' дог. · ' +
          Number(r.linkedOfficials || 0) + ' свърз. лица</div>'
        : '<span style="color:var(--ink-muted);font-size:0.76rem;">Извън топ ЦАИС</span>';

      return (
        '<tr class="' + (r.isProsecutor ? 'is-prosecutor-row' : '') + '">' +
          '<td class="mono" style="white-space:nowrap;">' +
            '<strong>' + esc(r.code) + '</strong>' +
            '<div style="font-size:0.74rem;color:var(--ink-muted);">' + esc(r.dateBg || r.dateIso) + '</div>' +
          '</td>' +
          '<td>' +
            '<div style="font-weight:600;">' + esc(r.entity) + '</div>' +
            eikLine +
          '</td>' +
          '<td>' +
            basisBadgeHtml(r) +
            '<div style="font-size:0.73rem;color:var(--ink-muted);margin-top:3px;">' + esc(r.basis) + '</div>' +
          '</td>' +
          '<td>' + daysChipHtml(r._daysLive, r.isProsecutor) + '</td>' +
          '<td>' + zopCell + '</td>' +
          '<td>' +
            '<div class="adfi-row-actions">' +
              '<a class="adfi-mini-btn" href="' + esc(r.pdfUrl) + '" target="_blank" rel="noopener noreferrer">PDF АДФИ ↗</a>' +
              '<button type="button" class="adfi-mini-btn is-primary" data-zdoi-code="' + esc(r.code) + '">ЗДОИ / Сигнал</button>' +
            '</div>' +
          '</td>' +
        '</tr>'
      );
    }).join('');

    tbody.innerHTML = html;
  }

  function buildZdoiText(r) {
    var todayBg = new Date().toLocaleDateString('bg-BG');
    var eikPart = r.eik ? ' (ЕИК: ' + r.eik + ')' : '';
    var prosPart = r.isProsecutor
      ? 'Докладът е изготвен на основание чл. 5, ал. 1, т. 5 от ЗДФИ (по възлагане/преписка на Прокуратурата на Република България). Към днешна дата са изминали ' + r._daysLive + ' дни от публикуването му.'
      : 'Докладът е изготвен на основание ' + r.basis + '.';

    return [
      'ДО:',
      '1) ОКРЪЖНА / РАЙОННА ПРОКУРАТУРА ПО КОМПЕТЕНТНОСТ И ВЪРХОВНА ПРОКУРАТУРА (ПРБ)',
      '2) ' + String(r.entity || '').toUpperCase() + eikPart,
      'КОПИЕ: Агенция за държавна финансова инспекция (АДФИ) · Комисия за противодействие на корупцията (КПК)',
      '',
      'ЗАЯВЛЕНИЕ ПО ЗДОИ И ГРАЖДАНСКО ЗАПИТВАНЕ ЗА ХОДА НА ПРОКУРОРСКА ПРЕПИСКА',
      'Относно: Доклад на АДФИ № ' + r.code + ' от ' + (r.dateBg || r.dateIso),
      'Източник (официален PDF): ' + r.pdfUrl,
      '',
      'Уважаеми дами и господа,',
      '',
      'На основание чл. 41 от Конституцията на Република България и чл. 24 във връзка с чл. 13, ал. 4 (надделяващ обществен интерес) от Закона за достъп до обществена информация (ЗДОИ), моля да ми бъде предоставена следната обществена информация във връзка с доклад на АДФИ № ' + r.code + ' за ' + r.entity + eikPart + ':',
      '',
      prosPart,
      '',
      '1. Образувано ли е досъдебно производство по констатациите в доклад на АДФИ № ' + r.code + ', под кой номер на преписка и на какъв процесуален етап се намира към ' + todayBg + '?',
      '2. Има ли повдигнати обвинения срещу длъжностни лица или представители на фирмите-изпълнители, или преписката е прекратена / спряна (и на какво основание)?',
      '3. Какви имуществени санкции, актове за начет и финансови корекции са наложени и реално събрани в бюджета на ' + r.entity + '?',
      '4. Предприети ли са действия за прекратяване или изменение на договорите по ЗОП, обхванати от проверката на АДФИ?',
      '',
      'Желая информацията да ми бъде предоставена в електронен вид на следния имейл адрес / профил в ССЕВ (edelivery.egov.bg):',
      '[ВЪВЕДЕТЕ ВАШЕТО ИМЕ И ИМЕЙЛ / ССЕВ ПРОФИЛ]',
      '',
      'Дата: ' + todayBg,
      'Генерирано чрез независимата гражданска платформа NAsvetlo (https://nasvetlo.website/adfi-prokuratura.html)',
    ].join('\n');
  }

  function openZdoiModal(code) {
    var rec = state.reports.find(function (x) { return x.code === code; });
    if (!rec) return;
    var modal = document.getElementById('adfiZdoiModal');
    var titleEl = document.getElementById('adfiModalTitle');
    var preEl = document.getElementById('adfiModalPre');
    var copyBtn = document.getElementById('adfiCopyZdoiBtn');
    var dlBtn = document.getElementById('adfiDownloadZdoiBtn');
    if (!modal || !preEl) return;

    var txt = buildZdoiText(rec);
    if (titleEl) titleEl.textContent = 'ЗДОИ / Запитване за доклад ' + rec.code + ' (' + rec.entity + ')';
    preEl.textContent = txt;
    modal.hidden = false;

    if (copyBtn) {
      copyBtn.onclick = function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(function () {
            copyBtn.textContent = '✓ Копирано!';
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
        a.download = 'ZDOI_ADFI_' + String(rec.code).replace(/[^a-zA-Z0-9_-]/g, '_') + '.txt';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      };
    }
  }

  function bindFilters() {
    document.querySelectorAll('[data-adfi-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filterMode = btn.getAttribute('data-adfi-mode') || 'prosecutor';
        state.limit = 60;
        document.querySelectorAll('[data-adfi-mode]').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        renderTable();
      });
    });

    var typeSel = document.getElementById('adfiTypeSelect');
    if (typeSel) {
      typeSel.addEventListener('change', function () {
        state.entityType = typeSel.value || 'all';
        state.limit = 60;
        renderTable();
      });
    }

    var sortSel = document.getElementById('adfiSortSelect');
    if (sortSel) {
      sortSel.addEventListener('change', function () {
        state.sortBy = sortSel.value || 'newest';
        renderTable();
      });
    }

    var searchInput = document.getElementById('adfiSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        state.query = searchInput.value || '';
        state.limit = 60;
        renderTable();
      });
    }

    var loadMoreBtn = document.getElementById('adfiLoadMoreBtn');
    if (loadMoreBtn) {
      loadMoreBtn.addEventListener('click', function () {
        state.limit += 80;
        renderTable();
      });
    }

    var tbody = document.getElementById('adfiTableBody');
    if (tbody) {
      tbody.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('[data-zdoi-code]') : null;
        if (btn) {
          openZdoiModal(btn.getAttribute('data-zdoi-code'));
        }
      });
    }

    var modal = document.getElementById('adfiZdoiModal');
    var closeBtn = document.getElementById('adfiCloseModalBtn');
    if (closeBtn && modal) {
      closeBtn.addEventListener('click', function () { modal.hidden = true; });
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) modal.hidden = true;
      });
    }
  }

  function bindWhistleblowerForm() {
    var form = document.getElementById('wbSignalForm');
    if (!form) return;

    // Optional prefill when arriving from a municipality dossier (?muni=...&eik=...)
    try {
      var params = new URLSearchParams(window.location.search);
      var preMuni = params.get('muni');
      var preEik = params.get('eik');
      if (preMuni) {
        var instInput = document.getElementById('wbInstitution');
        var catSel = document.getElementById('wbCategory');
        if (instInput && !instInput.value) instInput.value = preMuni;
        if (catSel) catSel.value = 'Община / Кметство';
      }
      if (preEik) {
        var eikInput = document.getElementById('wbEik');
        if (eikInput && !eikInput.value) eikInput.value = preEik;
      }
    } catch (e) {}

    var statusEl = document.getElementById('wbStatusBox');
    var submitBtn = document.getElementById('wbSubmitBtn');

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!statusEl || !submitBtn) return;

      var fd = new FormData(form);
      var payload = {
        category: String(fd.get('category') || '').trim(),
        institution: String(fd.get('institution') || '').trim(),
        eikOrUin: String(fd.get('eikOrUin') || '').trim(),
        details: String(fd.get('details') || '').trim(),
        evidenceLink: String(fd.get('evidenceLink') || '').trim(),
        contact: String(fd.get('contact') || '').trim(),
        website_url: String(fd.get('website_url') || '').trim(),
      };

      if (payload.institution.length < 2) {
        statusEl.hidden = false;
        statusEl.className = 'wb-status is-err';
        statusEl.textContent = 'Моля, въведете име на институция, община или фирма.';
        return;
      }
      if (payload.details.length < 20) {
        statusEl.hidden = false;
        statusEl.className = 'wb-status is-err';
        statusEl.textContent = 'Моля, опишете фактите с поне 20 символа.';
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Изпращане (Zero-IP)...';
      statusEl.hidden = true;

      fetch(SIGNAL_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        referrerPolicy: 'no-referrer',
        credentials: 'omit',
        body: JSON.stringify(payload),
      })
        .then(function (resp) {
          return resp.json().then(function (data) {
            return { ok: resp.ok, data: data };
          });
        })
        .then(function (res) {
          statusEl.hidden = false;
          if (res.ok && res.data && res.data.ok) {
            statusEl.className = 'wb-status is-ok';
            statusEl.innerHTML =
              '<strong>✓ Сигналът е приет анонимно (Zero-IP потвърдено).</strong><br>' +
              'Криптографска разписка: <code class="mono">' + esc(res.data.receiptId) + '</code><br>' +
              'SHA-256 печат: <code class="mono" style="word-break:break-all;">' + esc(res.data.sha256) + '</code><br>' +
              'Запазете кода на разписката — нито вашият IP адрес, нито данни за браузъра са записани.';
            form.reset();
          } else {
            statusEl.className = 'wb-status is-err';
            statusEl.textContent = (res.data && res.data.error) || 'Грешка при изпращане. Опитайте отново.';
          }
        })
        .catch(function () {
          statusEl.hidden = false;
          statusEl.className = 'wb-status is-err';
          statusEl.textContent = 'Мрежова грешка при връзка със защитения канал. Проверете интернет връзката и опитайте отново.';
        })
        .finally(function () {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Изпрати анонимен сигнал (Zero-IP)';
        });
    });
  }

  function bindThemeToggle() {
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
    bindThemeToggle();
    bindFilters();
    bindWhistleblowerForm();

    fetch(DATA_URL)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var raw = Array.isArray(data.reports) ? data.reports : [];
        state.reports = raw.map(function (r) {
          r._daysLive = calcDaysLive(r.dateIso, r.daysSince);
          return r;
        });

        // Update live cumulative silence clock dynamically in browser
        var pros = state.reports.filter(function (x) { return x.isProsecutor && x.dateIso; });
        var cumDays = pros.reduce(function (acc, x) { return acc + x._daysLive; }, 0);
        var clockEl = document.getElementById('adfiLiveSilenceTotal');
        if (clockEl && cumDays > 0) {
          clockEl.textContent = cumDays.toLocaleString('bg-BG') + ' дни';
        }
        renderTable();
      })
      .catch(function () {
        var tbody = document.getElementById('adfiTableBody');
        if (tbody) {
          tbody.innerHTML = '<tr><td colspan="6" style="padding:20px;color:#b91c1c;">Грешка при зареждане на масива на АДФИ.</td></tr>';
        }
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
