/* NAsvetlo — Sofia Airport Concession Dossier (1-Click ZDOI Generator) */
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

  function buildZdoi() {
    var todayBg = new Date().toLocaleDateString('bg-BG');
    return [
      'ДО:',
      'МИНИСТЪРА НА ТРАНСПОРТА И СЪОБЩЕНИЯТА (ЕИК 000695388)',
      'КОПИЕ: Сметна палата на Република България · Агенция за държавна финансова инспекция (АДФИ)',
      '',
      'ЗАЯВЛЕНИЕ ЗА ДОСТЪП ДО ОБЩЕСТВЕНА ИНФОРМАЦИЯ (ЗДОИ)',
      'Относно: Изпълнение на Договора за концесия на Летище София с „СОФ Кънект“ ЕАД (ЕИК 206155179)',
      '',
      'Уважаеми господин Министър,',
      '',
      'На основание чл. 41 от Конституцията на РБ и чл. 24 във връзка с чл. 13, ал. 4 (надделяващ обществен интерес) от ЗДОИ, моля да ми бъде предоставена следната обществена информация към ' + todayBg + ':',
      '',
      '1. Пълният текст на Допълнителното споразумение (анекс) от април 2021 г. за 10-годишното отсрочване на годишните концесионни възнаграждения, както и всички последващи анекси към концесионния договор.',
      '2. Точният натрупан размер на отсрочените и неплатени в бюджета концесионни възнаграждения към 01.12.2026 г. (по години 2021–2026) и официалната методика/становище на Световната банка (МФК) за възстановяване на икономическия баланс.',
      '3. Отчетите за реално извършените инвестиции от „СОФ Кънект“ ЕАД по години срещу минималния инвестиционен ангажимент от €624 млн. и етапа на строителство на Терминал 3.',
      '4. Официалните констатации от проверките на МТС и ГВА относно спазването на изискванията за безопасност (EASA), ремонтите на пистата и наложените неустойки/предупреждения за оперативното обслужване през 2026 г.',
      '',
      'Моля информацията да ми бъде предоставена в електронен вид на следния имейл адрес / профил в ССЕВ (edelivery.egov.bg):',
      '[ВЪВЕДЕТЕ ВАШЕТО ИМЕ И ИМЕЙЛ / ССЕВ ПРОФИЛ]',
      '',
      'Дата: ' + todayBg,
      'Генерирано чрез независимата гражданска платформа NAsvetlo (https://nasvetlo.website/letishte-sofiya-koncesiya.html)',
    ].join('\n');
  }

  function init() {
    bindTheme();
    var openBtn = document.getElementById('sofZdoiOpenBtn');
    var modal = document.getElementById('sofZdoiModal');
    var pre = document.getElementById('sofModalPre');
    var closeBtn = document.getElementById('sofCloseModalBtn');
    var copyBtn = document.getElementById('sofCopyZdoiBtn');
    var dlBtn = document.getElementById('sofDownloadZdoiBtn');

    if (openBtn && modal && pre) {
      openBtn.addEventListener('click', function () {
        var txt = buildZdoi();
        pre.textContent = txt;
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
            a.download = 'ZDOI_Letishte_Sofiya_Koncesiya.txt';
            a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
          };
        }
      });
    }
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
