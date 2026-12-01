/* NAsvetlo — Municipality Dossier Page (1-Click ZDOI / EPPO Signal + Share) */
(function () {
  'use strict';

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

  function buildContractZdoi(ds) {
    var todayBg = new Date().toLocaleDateString('bg-BG');
    var isEu = ds.eu === '1';
    var addressees = [
      'ДО:',
      '1) КМЕТА НА ' + String(ds.muni || '').toUpperCase() + ' (ЕИК: ' + (ds.muniEik || '') + ')',
      '2) Агенция за държавна финансова инспекция (АДФИ) — за проверка по чл. 5, ал. 1, т. 3 ЗДФИ',
    ];
    if (isEu) {
      addressees.push('3) ЕВРОПЕЙСКА ПРОКУРАТУРА (EPPO) & OLAF — договорът е маркиран с финансиране от фондове на ЕС!');
    }

    return addressees.concat([
      '',
      'ЗАЯВЛЕНИЕ ПО ЗДОИ И СИГНАЛ ЗА ФИНАНСОВА ИНСПЕКЦИЯ',
      'Относно обществена поръчка с УИН в ЦАИС ЕОП: ' + (ds.unp || '—'),
      'Изпълнител: ' + (ds.contractor || '—') + (ds.contractorEik ? ' (ЕИК: ' + ds.contractorEik + ')' : ''),
      'Договорена сума: ' + (ds.eurFmt || '—') + ' · Дата: ' + (ds.date || '—') + ' · Подадени оферти: ' + (ds.bids || '—'),
      'Предмет: ' + (ds.subject || '—'),
      '',
      'Уважаеми дами и господа,',
      '',
      'На основание чл. 41 от Конституцията на РБ и чл. 24 във връзка с чл. 13, ал. 4 (надделяващ обществен интерес) от Закона за достъп до обществена информация (ЗДОИ), моля да ми бъдат предоставени в електронен вид:',
      '',
      '1. Пълните протоколи на комисията и мотивите за допускане/отстраняване на участници по процедура УИН ' + (ds.unp || '—') + ' (подадени оферти: ' + (ds.bids || '—') + ').',
      '2. Всички подписани анекси (допълнителни споразумения), актове обр. 19 и реално изплатени суми към днешна дата.',
      '3. Списък на всички подизпълнители и декларациите за липса на конфликт на интереси по чл. 103, ал. 2 ЗОП.',
      isEu ? '4. Копия от докладите за верификация и наложени финансови корекции от Управляващия орган по европейската програма.' : '4. Информация дали договорът е проверяван от Сметната палата или АДФИ.',
      '',
      'Моля отговорът да бъде изпратен по електронен път / през ССЕВ (edelivery.egov.bg):',
      '[ВЪВЕДЕТЕ ВАШЕТО ИМЕ И ИМЕЙЛ / ССЕВ ПРОФИЛ]',
      '',
      'Дата: ' + todayBg,
      'Източник на публичните данни: NAsvetlo (' + window.location.href + ')',
    ]).join('\n');
  }

  function init() {
    bindTheme();

    var copyLinkBtn = document.getElementById('obsCopyLinkBtn');
    if (copyLinkBtn) {
      copyLinkBtn.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(window.location.href).then(function () {
            copyLinkBtn.textContent = '✓ Линкът е копиран!';
            setTimeout(function () { copyLinkBtn.textContent = '🔗 Копирай линк'; }, 2200);
          });
        }
      });
    }

    var modal = document.getElementById('obsZdoiModal');
    var titleEl = document.getElementById('obsModalTitle');
    var preEl = document.getElementById('obsModalPre');
    var closeBtn = document.getElementById('obsCloseModalBtn');
    var copyBtn = document.getElementById('obsCopyZdoiBtn');
    var dlBtn = document.getElementById('obsDownloadZdoiBtn');

    document.querySelectorAll('[data-contract-zdoi]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!modal || !preEl) return;
        var ds = btn.dataset;
        var txt = buildContractZdoi(ds);
        if (titleEl) {
          titleEl.textContent = 'ЗДОИ / Сигнал по УИН ' + (ds.unp || '') + (ds.eu === '1' ? ' (+ EPPO / OLAF)' : '');
        }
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
            a.download = 'ZDOI_UIN_' + String(ds.unp || 'contract').replace(/[^a-zA-Z0-9_-]/g, '_') + '.txt';
            a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
          };
        }
      });
    });

    if (closeBtn && modal) {
      closeBtn.addEventListener('click', function () { modal.hidden = true; });
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) modal.hidden = true;
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
