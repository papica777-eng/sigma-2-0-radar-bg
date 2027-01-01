// =============================================================================
// NAsvetlo · „От мрак към светлина“ — Автоматичен таймер, SHA-256 ключ,
// Навигатор по 6 Министерства / Дейности, Компактен превключвател на графики
// и Десен панел (Slide-Over Drawer) за проследяване на зависимостите по веригата
// =============================================================================
(function () {
  'use strict';

  var EXCLUDED_RE = /росица.*велкова|велкова-желева|поля.*занева|занева-димитрова/i;
  var PRIVACY_STRIP_RE = new RegExp(
    '\\u0412\\u0445\\.\\s*\\u2116[^\\s,;]*|\\x32\\x30\\.\\u0414-72[^\\s,;]*|\\x39\\x34-00-322[^\\s,;]*|\\b\\d{10}\\b',
    'g'
  );

  function pad(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/["„“'’`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtEur(n) {
    var v = Number(n || 0);
    if (!isFinite(v)) return '€0';
    if (v >= 1e9) return '€' + (v / 1e9).toFixed(2).replace('.', ',') + ' млрд.';
    if (v >= 1e6) return '€' + (v / 1e6).toFixed(2).replace('.', ',') + ' млн.';
    return '€' + Math.round(v).toLocaleString('bg-BG');
  }

  function fmtInt(n) {
    return Math.round(Number(n || 0)).toLocaleString('bg-BG');
  }

  function isExcludedName(name) {
    return EXCLUDED_RE.test(String(name || ''));
  }

  function sanitizeText(text) {
    var s = String(text == null ? '' : text)
      .replace(PRIVACY_STRIP_RE, '')
      .replace(/\s+/g, ' ')
      .trim();
    return isExcludedName(s) ? '' : s;
  }

  function extractEiks(text) {
    var m = String(text || '').match(/\b\d{9}\b/g);
    if (!m) return [];
    var seen = {};
    var out = [];
    m.forEach(function (e) {
      if (!seen[e]) {
        seen[e] = true;
        out.push(e);
      }
    });
    return out;
  }

  var mergedPayloadCache = null;
  var runtimePayloadPromise = null;

  function parsePayload() {
    if (mergedPayloadCache) return mergedPayloadCache;
    var el = document.getElementById('svetlinaGraphPayload');
    if (!el) return null;
    try {
      return JSON.parse(el.textContent || '{}');
    } catch (e) {
      return null;
    }
  }

  function ensureRuntimePayload() {
    if (runtimePayloadPromise) return runtimePayloadPromise;
    var base = parsePayload() || {};
    if (base.judicialMap && base.networkData) {
      mergedPayloadCache = base;
      runtimePayloadPromise = Promise.resolve(base);
      return runtimePayloadPromise;
    }
    var url = base.runtimePayloadUrl || 'data/svetlina_runtime_payload.json?v=20270101a';
    runtimePayloadPromise = fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (extra) {
        mergedPayloadCache = Object.assign({}, base, extra || {});
        return mergedPayloadCache;
      })
      .catch(function () {
        mergedPayloadCache = base;
        return base;
      });
    return runtimePayloadPromise;
  }

  // ===========================================================================
  // THEME TOGGLE (Light / Dark mode parity with main platform)
  // ===========================================================================
  function initTheme() {
    var btn = document.getElementById('themeToggleBtn');
    var root = document.documentElement;
    var saved = '';
    try {
      saved = localStorage.getItem('nasvetlo_theme') || '';
    } catch (e) {}
    if (saved === 'dark') {
      root.setAttribute('data-theme', 'dark');
      if (btn) btn.textContent = 'Светъл режим';
    }
    if (btn) {
      btn.addEventListener('click', function () {
        var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        root.setAttribute('data-theme', next);
        btn.textContent = next === 'dark' ? 'Светъл режим' : 'Тъмен режим';
        try {
          localStorage.setItem('nasvetlo_theme', next);
        } catch (e) {}
      });
    }
  }

  // ===========================================================================
  // PUBLISHED AUDIT GATE (INSTANT UNLOCK & SHA-256 PREVIEW KEY SUPPORT)
  // ===========================================================================
  function initGate() {
    var vault = document.getElementById('svetlinaVault');
    var content = document.getElementById('svetlinaVaultContent');
    if (!vault || !content) return;

    var timerGrid = document.getElementById('svetlinaTimerGrid');
    var progressWrap = document.getElementById('svetlinaProgressWrap');

    function unlockNow() {
      vault.classList.add('is-unlocked');
      if (timerGrid) {
        timerGrid.hidden = true;
        timerGrid.style.display = 'none';
      }
      if (progressWrap) {
        progressWrap.hidden = true;
        progressWrap.style.display = 'none';
      }
      content.hidden = false;
      content.removeAttribute('hidden');
    }

    // Always immediately unlock for published access
    unlockNow();

    var params = new URLSearchParams(window.location.search || '');
    var rawKey = params.get('key');
    if (rawKey && window.crypto && window.crypto.subtle) {
      var enc = new TextEncoder().encode(rawKey);
      window.crypto.subtle.digest('SHA-256', enc).then(function (buf) {
        var hex = Array.from(new Uint8Array(buf))
          .map(function (b) {
            return b.toString(16).padStart(2, '0');
          })
          .join('');
        if (hex === '4abaffd563b1d5e58ffb14fa19a5543f5bc1495c20463c9786ccf04758612b3c') {
          unlockNow();
        }
      });
    }
  }

  // ===========================================================================
  // LIVE PUBLIC DATASET LOADER + UNIVERSAL DEPENDENCY CHAIN RIGHT DRAWER
  // ===========================================================================
  function initDependencyDrawer(filterApi, graphProxy) {
    var payload = parsePayload();
    var backdrop = document.getElementById('svetDrawerBackdrop');
    var drawer = document.getElementById('svetDrawer');
    var closeBtn = document.getElementById('svetDrawerClose');
    var backBtn = document.getElementById('svetDrawerBack');
    var navBar = document.getElementById('svetDrawerNav');
    var crumbsEl = document.getElementById('svetDrawerBreadcrumbs');
    var kickerEl = document.getElementById('svetDrawerKicker');
    var titleEl = document.getElementById('svetDrawerTitle');
    var badgesEl = document.getElementById('svetDrawerBadges');
    var bodyEl = document.getElementById('svetDrawerBody');

    if (!payload || !drawer || !backdrop || !bodyEl) return;

    // Index all local curated records across the 5 tables
    var localById = {};
    var allLocal = [];
    var oblastByNuts3 = {};
    var allJudicialFlags = [];
    if (payload.judicialMap && Array.isArray(payload.judicialMap.oblasts)) {
      payload.judicialMap.oblasts.forEach(function (ob) {
        oblastByNuts3[ob.nuts3] = ob;
        (ob.topFlags || []).forEach(function (tf) {
          allJudicialFlags.push(Object.assign({ nuts3: ob.nuts3, oblastName: ob.name }, tf));
        });
      });
    }
    function registerList(list, kind) {
      (list || []).forEach(function (item) {
        var rec = Object.assign({ _kind: kind }, item);
        localById[rec.id] = rec;
        allLocal.push(rec);
      });
    }
    registerList(payload.politicians, 'politician');
    registerList(payload.corpFlags, 'corp');
    registerList(payload.securityFlags, 'security');
    registerList(payload.cartelZmipRows, 'cartel');
    registerList(payload.eppoLawSecurityRows, 'eppo');

    var live = {
      loaded: false,
      loadingPromise: null,
      officials: [],
      officialsBySlug: {},
      officialsByNormName: {},
      companiesByEik: {},
      companiesList: [],
      authoritiesByEik: {},
      authoritiesList: [],
      deepBySlug: {},
      deepLinksByEik: {},
      deepLinksByPerson: {},
      coBiddingPairs: [],
      consortiumHubsByEik: {},
      judicialCompanies: {},
    };

    function fetchJson(url) {
      return fetch(url)
        .then(function (r) {
          return r.ok ? r.json() : null;
        })
        .catch(function () {
          return null;
        });
    }

    function ensureLiveDatasets() {
      if (live.loaded) return Promise.resolve(live);
      if (live.loadingPromise) return live.loadingPromise;

      live.loadingPromise = Promise.all([
        fetchJson('data/officials_all.json'),
        fetchJson('data/companies_index.json'),
        fetchJson('data/authorities_index.json'),
        fetchJson('data/deep_links.json'),
        fetchJson('data/sigma3_macro.json'),
        fetchJson('data/sigma3_judicial_6.json'),
      ]).then(function (res) {
        var offJson = res[0];
        var compJson = res[1];
        var authJson = res[2];
        var deepJson = res[3];
        var macroJson = res[4];
        var j6Json = res[5];

        if (offJson && Array.isArray(offJson.officials)) {
          offJson.officials.forEach(function (o) {
            if (isExcludedName(o.name)) return;
            live.officials.push(o);
            if (o.slug) live.officialsBySlug[o.slug] = o;
            live.officialsByNormName[norm(o.name)] = o;
          });
        }

        if (compJson && Array.isArray(compJson.rows)) {
          compJson.rows.forEach(function (r) {
            var c = {
              eik: String(r[0] || ''),
              name: String(r[1] || ''),
              isConsortium: Boolean(r[2]),
              settlement: String(r[3] || ''),
              wonEur: Number(r[4] || 0),
              contracts: Number(r[5] || 0),
              authorities: Number(r[6] || 0),
              sector: String(r[7] || ''),
              linkedOfficials: Number(r[8] || 0),
              consortiumCount: Number(r[9] || 0),
              consortiumEur: Number(r[10] || 0),
            };
            live.companiesList.push(c);
            if (c.eik) live.companiesByEik[c.eik] = c;
          });
        }

        if (authJson && Array.isArray(authJson.rows)) {
          authJson.rows.forEach(function (r) {
            var a = {
              eik: String(r[0] || ''),
              name: String(r[1] || ''),
              type: String(r[2] || ''),
              settlement: String(r[3] || ''),
              region: String(r[4] || ''),
              spentEur: Number(r[5] || 0),
              contracts: Number(r[6] || 0),
              suppliers: Number(r[7] || 0),
              avgEur: Number(r[8] || 0),
              hhi: Number(r[9] || 0),
              linkedCount: Number(r[12] || 0),
              ownHits: Number(r[13] || 0),
              riskScore: Number(r[14] || 0),
            };
            live.authoritiesList.push(a);
            if (a.eik) live.authoritiesByEik[a.eik] = a;
          });
        }

        if (deepJson) {
          (deepJson.hiddenConsortiumLeaderboard || []).forEach(function (lb) {
            if (lb.slug) live.deepBySlug[lb.slug] = lb;
          });
          (deepJson.deepLinks || []).forEach(function (dl) {
            if (isExcludedName(dl.politician)) return;
            var eik = String(dl.companyEik || '');
            if (eik) {
              if (!live.deepLinksByEik[eik]) live.deepLinksByEik[eik] = [];
              live.deepLinksByEik[eik].push(dl);
            }
            var pn = norm(dl.politician);
            if (pn) {
              if (!live.deepLinksByPerson[pn]) live.deepLinksByPerson[pn] = [];
              live.deepLinksByPerson[pn].push(dl);
            }
          });
        }

        if (macroJson && macroJson.cartelEngine) {
          live.coBiddingPairs = macroJson.cartelEngine.coBiddingPairs || [];
          (macroJson.cartelEngine.consortiumHubs || []).forEach(function (h) {
            if (h.eik) live.consortiumHubsByEik[h.eik] = h;
          });
        }

        if (j6Json && j6Json.riskAdjustments && j6Json.riskAdjustments.companies) {
          live.judicialCompanies = j6Json.riskAdjustments.companies;
        }

        live.loaded = true;
        return live;
      });

      return live.loadingPromise;
    }

    function findOfficial(nameOrSlug) {
      if (!nameOrSlug || isExcludedName(nameOrSlug)) return null;
      if (live.officialsBySlug[nameOrSlug]) return live.officialsBySlug[nameOrSlug];
      var q = norm(nameOrSlug);
      if (live.officialsByNormName[q]) return live.officialsByNormName[q];
      // Support composite labels separated by " / "
      var parts = String(nameOrSlug).split('/').map(function (x) { return norm(x); }).filter(Boolean);
      for (var i = 0; i < parts.length; i++) {
        if (live.officialsByNormName[parts[i]]) return live.officialsByNormName[parts[i]];
      }
      for (var j = 0; j < live.officials.length; j++) {
        var o = live.officials[j];
        var on = norm(o.name);
        if (q.length >= 6 && (on.indexOf(q) !== -1 || q.indexOf(on) !== -1)) return o;
      }
      return null;
    }

    function findDeepLinksForPerson(name) {
      if (!name || isExcludedName(name)) return [];
      var out = [];
      var parts = String(name).split('/').map(function (x) { return norm(x); }).filter(Boolean);
      parts.forEach(function (p) {
        if (live.deepLinksByPerson[p]) {
          out = out.concat(live.deepLinksByPerson[p]);
        } else {
          Object.keys(live.deepLinksByPerson).forEach(function (k) {
            if (p.length >= 6 && (k.indexOf(p) !== -1 || p.indexOf(k) !== -1)) {
              out = out.concat(live.deepLinksByPerson[k]);
            }
          });
        }
      });
      return out;
    }

    function findCompany(eikOrName) {
      if (!eikOrName) return null;
      var s = String(eikOrName).trim();
      if (live.companiesByEik[s]) return live.companiesByEik[s];
      var eiks = extractEiks(s);
      for (var i = 0; i < eiks.length; i++) {
        if (live.companiesByEik[eiks[i]]) return live.companiesByEik[eiks[i]];
      }
      var q = norm(s).replace(/\s*\(\d{9}.*$/, '');
      if (q.length < 4) return null;
      for (var j = 0; j < live.companiesList.length; j++) {
        if (norm(live.companiesList[j].name).indexOf(q) !== -1) return live.companiesList[j];
      }
      return null;
    }

    function findAuthority(eikOrName) {
      if (!eikOrName) return null;
      var s = String(eikOrName).trim();
      if (live.authoritiesByEik[s]) return live.authoritiesByEik[s];
      var q = norm(s);
      if (q.length < 4) return null;
      for (var i = 0; i < live.authoritiesList.length; i++) {
        var an = norm(live.authoritiesList[i].name);
        if (an === q || an.indexOf(q) !== -1 || q.indexOf(an) !== -1) return live.authoritiesList[i];
      }
      return null;
    }

    function findLocalRelated(tokens, excludeId) {
      var clean = (tokens || [])
        .map(function (t) { return norm(t); })
        .filter(function (t) { return t.length >= 4; });
      if (!clean.length) return [];
      var matches = [];
      allLocal.forEach(function (rec) {
        if (rec.id === excludeId) return;
        var blob = norm(
          [
            rec.name,
            rec.company,
            rec.party,
            rec.judge,
            rec.firm,
            rec.owner,
            rec.signal,
            rec.court,
            rec.details,
            rec.eik,
            rec.authEik,
            (rec.eiks || []).join(' '),
          ].join(' ')
        );
        var hit = clean.some(function (tok) {
          return blob.indexOf(tok) !== -1;
        });
        if (hit) matches.push(rec);
      });
      return matches;
    }

    function recordDisplayTitle(rec) {
      if (rec._kind === 'politician') return rec.name;
      if (rec._kind === 'corp' || rec._kind === 'security') return rec.party + ' → ' + rec.judge;
      if (rec._kind === 'cartel') return rec.firm;
      return rec.name;
    }

    function recordKindLabel(rec) {
      if (rec._kind === 'politician') return 'Политическо лице / Борд';
      if (rec._kind === 'corp') return 'ЕИСС Корпоративен флаг';
      if (rec._kind === 'security') return 'ЕИСС ЧНД / Орган';
      if (rec._kind === 'cartel') return 'ЗМИП / Анекси';
      return rec.cat || 'EPPO / ЗЧОД';
    }

    // Navigation history stack for infinite multi-hop tracing
    var historyStack = [];
    var currentView = null;
    var lastCopyText = '';

    function syncOverlayHost(el, zVal) {
      if (!el) return;
      var fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl && el.parentNode !== fsEl) {
        fsEl.appendChild(el);
        el.style.zIndex = String(zVal);
      } else if (!fsEl && el.parentNode !== document.body) {
        document.body.appendChild(el);
        el.style.zIndex = '';
      }
    }

    function openDrawerShell() {
      syncOverlayHost(backdrop, 20010);
      syncOverlayHost(drawer, 20020);
      backdrop.classList.add('open');
      backdrop.setAttribute('aria-hidden', 'false');
      drawer.classList.add('open');
      drawer.setAttribute('aria-hidden', 'false');
    }

    function closeDrawerShell() {
      backdrop.classList.remove('open');
      backdrop.setAttribute('aria-hidden', 'true');
      drawer.classList.remove('open');
      drawer.setAttribute('aria-hidden', 'true');
    }

    function onDrawerFullscreenChange() {
      syncOverlayHost(backdrop, 20010);
      syncOverlayHost(drawer, 20020);
    }
    document.addEventListener('fullscreenchange', onDrawerFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onDrawerFullscreenChange);

    function renderBreadcrumbs() {
      if (!navBar || !crumbsEl) return;
      if (historyStack.length <= 1) {
        navBar.hidden = true;
        return;
      }
      navBar.hidden = false;
      crumbsEl.innerHTML = historyStack
        .map(function (entry, idx) {
          var isLast = idx === historyStack.length - 1;
          var shortLbl = entry.label.length > 26 ? entry.label.slice(0, 25) + '…' : entry.label;
          if (isLast) {
            return '<span class="svet-crumb is-current">' + esc(shortLbl) + '</span>';
          }
          return (
            '<button type="button" class="svet-crumb" data-svet-crumb="' +
            idx +
            '">' +
            esc(shortLbl) +
            '</button><span class="svet-crumb-sep">&rarr;</span>'
          );
        })
        .join('');
    }

    function buildChainVisualHtml(steps) {
      return (
        '<div class="drawer-section">' +
        '<h4>Верига на зависимостите (клик върху възел за преход)</h4>' +
        '<div class="svet-chain-flow">' +
        steps
          .map(function (st, idx) {
            var pills = (st.nodes || [])
              .map(function (n) {
                if (n.action) {
                  return (
                    '<button type="button" class="svet-chain-pill ' +
                    esc(n.cls || '') +
                    '" ' +
                    n.action +
                    '>' +
                    esc(n.label) +
                    ' &rarr;</button>'
                  );
                }
                return '<span class="svet-chain-pill is-static ' + esc(n.cls || '') + '">' + esc(n.label) + '</span>';
              })
              .join('');
            return (
              '<div class="svet-chain-step">' +
              '<div class="svet-chain-step-num">' +
              (idx + 1) +
              '. ' +
              esc(st.stage) +
              '</div>' +
              '<div class="svet-chain-pills">' +
              (pills || '<span class="muted">Няма директно засичане</span>') +
              '</div>' +
              '</div>'
            );
          })
          .join('') +
        '</div>' +
        '</div>'
      );
    }

    function buildLocalMatchesSection(matches) {
      if (!matches || !matches.length) return '';
      return (
        '<div class="drawer-section">' +
        '<h4>Свързани записи в крос-регистърния радар (' +
        matches.length +
        ')</h4>' +
        '<ul class="cluster-people">' +
        matches
          .slice(0, 12)
          .map(function (m) {
            return (
              '<li data-svet-open-record="' +
              esc(m.id) +
              '">' +
              '<span><span class="svetlina-badge is-indigo" style="margin-right:6px;">' +
              esc(recordKindLabel(m)) +
              '</span><strong>' +
              esc(recordDisplayTitle(m)) +
              '</strong></span>' +
              '<span class="mono" style="color:var(--crimson);font-weight:700;">' +
              esc(m.mult || m.eur || m.zop || m.val || 'Досие →') +
              '</span>' +
              '</li>'
            );
          })
          .join('') +
        '</ul>' +
        '</div>'
      );
    }

    function buildActionToolbar(filterQuery, jumpQuery) {
      var jQuery = sanitizeText(jumpQuery || filterQuery || '');
      return (
        '<div class="svet-drawer-actions">' +
        '<button type="button" class="btn btn-dark" id="svetCopyBriefBtn">Копирай одитна справка</button>' +
        '<button type="button" class="btn svet-signal-btn" id="svetDrawerSignalBtn">⚖ Генерирай сигнал</button>' +
        (jQuery
          ? '<button type="button" class="btn" data-svet-jump-graph="' +
            esc(jQuery) +
            '">Виж в графа &rarr;</button>'
          : '') +
        (filterQuery
          ? '<button type="button" class="btn" data-svet-apply-filter="' +
            esc(filterQuery) +
            '">Филтрирай таблиците по този възел</button>'
          : '') +
        '<span class="svet-copy-toast" id="svetCopyToast" hidden>Копирано в клипборда</span>' +
        '</div>'
      );
    }

    // -------------------------------------------------------------------------
    // RENDERER 1: CURATED RECORD DOSSIER (ANY ROW FROM THE 5 TABLES)
    // -------------------------------------------------------------------------
    function renderRecord(recId) {
      var rec = localById[recId];
      if (!rec) return;

      var title = recordDisplayTitle(rec);
      kickerEl.textContent = recordKindLabel(rec).toUpperCase() + ' · ' + (rec.sectorLabel || '');
      titleEl.textContent = title;

      var allEiks = []
        .concat(rec.eiks || [])
        .concat(rec.eik ? [rec.eik] : [])
        .concat(extractEiks(rec.company || rec.party || rec.firm || rec.name || ''));
      var uniqEiks = [];
      allEiks.forEach(function (e) {
        if (e && uniqEiks.indexOf(e) === -1) uniqEiks.push(e);
      });

      var badgeParts = [];
      if (rec.risk) badgeParts.push('<span class="tag tag-crimson">Риск индекс: ' + esc(rec.risk) + '/100</span>');
      if (rec.level) {
        badgeParts.push(
          '<span class="tag ' +
            (rec.level === 'RED' ? 'tag-crimson' : 'tag-ochre') +
            '">ЕИСС Флаг: ' +
            esc(rec.level) +
            '</span>'
        );
      }
      if (rec.mult) badgeParts.push('<span class="tag tag-crimson">Кратност: ' + esc(rec.mult) + '</span>');
      if (uniqEiks[0]) {
        badgeParts.push(
          '<a class="tag tag-navy" href="https://sigma.midt.bg/companies/' +
            esc(uniqEiks[0]) +
            '" target="_blank" rel="noopener">СИГМА 2.0 ↗</a>'
        );
        badgeParts.push(
          '<a class="tag tag-teal" href="https://portal.registryagency.bg/CR/Reports/ActiveConditionTabResult?uic=' +
            esc(uniqEiks[0]) +
            '" target="_blank" rel="noopener">Търговски регистър ↗</a>'
        );
      }
      if (rec.judge) {
        badgeParts.push(
          '<a class="tag tag-navy" href="https://ecase.justice.bg/" target="_blank" rel="noopener noreferrer">ЕПЕП / ЕИСС ↗</a>'
        );
      }
      badgesEl.innerHTML = badgeParts.join('');

      var off = rec._kind === 'politician' ? findOfficial(rec.name) : null;
      var deepPersonHits = rec._kind === 'politician' ? findDeepLinksForPerson(rec.name) : [];
      var primaryComp = uniqEiks.length ? findCompany(uniqEiks[0]) : findCompany(rec.party || rec.firm || rec.name);
      var primaryAuth = rec.authEik ? findAuthority(rec.authEik) : findAuthority(rec.party || '');

      // Collect linked officials for the primary EIKs
      var linkedOfficials = [];
      if (live.loaded && uniqEiks.length) {
        live.officials.forEach(function (o) {
          if (
            (o.companies || []).some(function (oc) {
              return oc.eik && uniqEiks.indexOf(oc.eik) !== -1;
            })
          ) {
            linkedOfficials.push(o);
          }
        });
      }
      var deepEikHits = [];
      uniqEiks.forEach(function (e) {
        if (live.deepLinksByEik[e]) deepEikHits = deepEikHits.concat(live.deepLinksByEik[e]);
      });

      // Collect co-bidding partners & consortium hubs
      var pairs = [];
      var hub = null;
      if (live.loaded && uniqEiks.length) {
        pairs = live.coBiddingPairs.filter(function (p) {
          return uniqEiks.indexOf(p.eikA) !== -1 || uniqEiks.indexOf(p.eikB) !== -1;
        });
        for (var hi = 0; hi < uniqEiks.length; hi++) {
          if (live.consortiumHubsByEik[uniqEiks[hi]]) {
            hub = live.consortiumHubsByEik[uniqEiks[hi]];
            break;
          }
        }
      }

      // Local cross-matches across the 5 tables
      var searchTokens = uniqEiks.slice();
      if (rec.judge) searchTokens.push(rec.judge.split('(')[0].split('/')[0].trim());
      if (rec.name) searchTokens.push(rec.name.split('/')[0].trim());
      if (rec.party) searchTokens.push(rec.party.split('(')[0].trim());
      if (rec.firm) searchTokens.push(rec.firm.split('(')[0].trim());
      var localMatches = findLocalRelated(searchTokens, rec.id);

      // Build interactive 4-step dependency chain diagram
      var stage1Nodes = [];
      if (rec._kind === 'politician') {
        stage1Nodes.push({
          label: rec.name + ' (' + rec.role + ')',
          cls: 'is-crimson',
          action: off ? 'data-svet-open-official="' + esc(off.slug) + '"' : '',
        });
      } else {
        linkedOfficials.slice(0, 3).forEach(function (lo) {
          stage1Nodes.push({
            label: lo.name + ' · ' + lo.primaryInstitution,
            cls: 'is-crimson',
            action: 'data-svet-open-official="' + esc(lo.slug) + '"',
          });
        });
        deepEikHits.slice(0, 3).forEach(function (dl) {
          stage1Nodes.push({
            label: dl.politician + ' (' + dl.institution + ')',
            cls: 'is-crimson',
            action: 'data-svet-open-official="' + esc(dl.politician) + '"',
          });
        });
        if (!stage1Nodes.length && primaryAuth) {
          stage1Nodes.push({
            label: primaryAuth.name,
            cls: 'is-navy',
            action: 'data-svet-open-authority="' + esc(primaryAuth.eik) + '"',
          });
        }
        if (!stage1Nodes.length && rec.owner) {
          stage1Nodes.push({ label: rec.owner, cls: 'is-ochre' });
        }
      }

      var stage2Nodes = [];
      uniqEiks.slice(0, 4).forEach(function (e) {
        var c = live.companiesByEik[e];
        stage2Nodes.push({
          label: (c ? c.name : 'ЕИК ' + e) + ' (' + e + ')',
          cls: 'is-plum',
          action: 'data-svet-open-company="' + esc(e) + '"',
        });
      });
      if (!stage2Nodes.length && (rec.party || rec.firm || rec.company)) {
        stage2Nodes.push({ label: rec.party || rec.firm || rec.company, cls: 'is-plum' });
      }

      var stage3Nodes = [];
      if (off && off.byAuthority && off.byAuthority.length) {
        off.byAuthority.slice(0, 3).forEach(function (a) {
          stage3Nodes.push({
            label: a.name + ' (' + fmtEur(a.valueEur) + ')',
            cls: 'is-navy',
            action: 'data-svet-open-authority="' + esc(a.id) + '"',
          });
        });
      } else if (primaryAuth) {
        stage3Nodes.push({
          label: primaryAuth.name + ' (' + fmtEur(primaryAuth.spentEur) + ')',
          cls: 'is-navy',
          action: 'data-svet-open-authority="' + esc(primaryAuth.eik) + '"',
        });
      } else if (pairs.length) {
        pairs.slice(0, 2).forEach(function (p) {
          var isA = uniqEiks.indexOf(p.eikA) !== -1;
          var pEik = isA ? p.eikB : p.eikA;
          var pName = isA ? p.nameB : p.nameA;
          stage3Nodes.push({
            label: 'ДЗЗД партньор: ' + pName + ' (' + p.jointCount + '×)',
            cls: 'is-ochre',
            action: 'data-svet-open-company="' + esc(pEik) + '"',
          });
        });
      }
      if (!stage3Nodes.length) {
        stage3Nodes.push({ label: rec.sectorLabel || 'Публичен сектор', cls: 'is-navy' });
      }

      var stage4Nodes = [];
      if (rec.judge) {
        stage4Nodes.push({
          label: rec.judge + ' · ' + rec.court + ' (' + rec.mult + ')',
          cls: 'is-indigo',
          action: 'data-svet-open-judge="' + esc(rec.judge.split('(')[0].split('/')[0].trim()) + '"',
        });
      }
      localMatches.forEach(function (m) {
        if ((m._kind === 'corp' || m._kind === 'security') && stage4Nodes.length < 3) {
          stage4Nodes.push({
            label: m.judge + ' · ' + m.court + ' (' + m.mult + ')',
            cls: 'is-indigo',
            action: 'data-svet-open-judge="' + esc(m.judge.split('(')[0].split('/')[0].trim()) + '"',
          });
        }
      });
      if (!stage4Nodes.length && (rec.court || rec.details)) {
        stage4Nodes.push({ label: rec.court || rec.cat || 'Крос-регистърна проверка', cls: 'is-indigo' });
      }

      // KPI Strip
      var kpiHtml = '';
      if (rec._kind === 'politician') {
        kpiHtml =
          '<div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:14px;">' +
          '<div class="kpi-card"><div class="kpi-label">Риск индекс</div><div class="kpi-val" style="font-size:15px;color:var(--crimson);">' +
          esc(rec.risk) +
          '/100</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">ЗОП &amp; ДЗЗД обем</div><div class="kpi-val" style="font-size:13px;">' +
          esc(rec.eur) +
          '</div></div>' +
          '<div class="kpi-card emphasis"><div class="kpi-label">Свързани ЕИК</div><div class="kpi-val" style="font-size:15px;color:var(--plum);">' +
          uniqEiks.length +
          '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Връзки в радара</div><div class="kpi-val" style="font-size:15px;">' +
          (localMatches.length + (off ? off.contractCount : 0)) +
          '</div></div>' +
          '</div>';
      } else if (rec._kind === 'corp' || rec._kind === 'security') {
        kpiHtml =
          '<div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:14px;">' +
          '<div class="kpi-card emphasis"><div class="kpi-label">Разпределени (k/n)</div><div class="kpi-val" style="font-size:14px;">' +
          esc(rec.kn) +
          '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Очаквани (случайно)</div><div class="kpi-val" style="font-size:15px;">' +
          esc(rec.exp || 'биномно') +
          '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Кратност</div><div class="kpi-val" style="font-size:15px;color:var(--crimson);">' +
          esc(rec.mult) +
          '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">FDR q-стойност</div><div class="kpi-val" style="font-size:14px;">' +
          esc(rec.q) +
          '</div></div>' +
          '</div>';
      } else {
        kpiHtml =
          '<div class="kpi-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:14px;">' +
          '<div class="kpi-card emphasis"><div class="kpi-label">Финансов обем</div><div class="kpi-val" style="font-size:14px;">' +
          esc(rec.zop || rec.val) +
          '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Ресор</div><div class="kpi-val" style="font-size:13px;">' +
          esc(rec.sectorLabel) +
          '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Свързани записи</div><div class="kpi-val" style="font-size:15px;color:var(--crimson);">' +
          (localMatches.length + pairs.length) +
          '</div></div>' +
          '</div>';
      }

      // Main Forensic Summary Block
      var summaryRows = '';
      if (rec.signal || rec.details) {
        summaryRows +=
          '<div class="contract-row" style="border-left:3px solid var(--crimson);"><strong>Крос-регистърна констатация:</strong> ' +
          esc(rec.signal || rec.details) +
          '</div>';
      }
      if (rec.annex) {
        summaryRows +=
          '<div class="contract-row" style="border-left:3px solid var(--ochre);"><strong>Изменения чрез анекси (Модул F7):</strong> ' +
          esc(rec.annex) +
          '</div>';
      }
      if (rec.owner) {
        summaryRows +=
          '<div class="contract-row"><strong>Действителен собственик / ТР статус:</strong> ' + esc(rec.owner) + '</div>';
      }
      if (rec.court && rec._kind === 'cartel') {
        summaryRows += '<div class="contract-row"><strong>Съдебен / ЗМИП статус:</strong> ' + esc(rec.court) + '</div>';
      }

      // Live enrichment sections
      var liveHtml = '';
      if (!live.loaded) {
        liveHtml =
          '<div class="drawer-section"><div class="muted" style="font-size:12px;">Зареждане на пълните публични регистри на NAsvetlo (СИГМА 2.0, ДЗЗД партньори, договори и КПК XML)...</div></div>';
      } else {
        // Official details (if politician found in officials_all.json)
        if (off) {
          liveHtml += buildOfficialLiveBlocks(off);
        }
        // Deep links (Table 9 / declarations) for politician or EIK
        var allDeep = deepPersonHits.concat(deepEikHits);
        if (allDeep.length) {
          var seenDl = {};
          var dedupDeep = allDeep.filter(function (d) {
            var k = d.politician + '|' + d.companyEik + '|' + d.declarationYear;
            if (seenDl[k]) return false;
            seenDl[k] = true;
            return true;
          });
          liveHtml +=
            '<div class="drawer-section">' +
            '<h4>Декларации в КПК / Табл. 9 и Търговски регистър (' +
            dedupDeep.length +
            ')</h4>' +
            dedupDeep
              .slice(0, 8)
              .map(function (d) {
                return (
                  '<div class="contract-row" style="border-left:3px solid var(--plum);">' +
                  '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
                  '<strong>' +
                  esc(d.politician) +
                  '</strong>' +
                  '<span class="mono muted">' +
                  esc(d.declarationYear) +
                  ' · ' +
                  esc(d.linkType) +
                  '</span>' +
                  '</div>' +
                  '<div style="font-size:12px;margin-top:3px;">' +
                  esc(d.institution) +
                  ' (' +
                  esc(d.position) +
                  ') &rarr; <a href="#" data-svet-open-company="' +
                  esc(d.companyEik) +
                  '"><strong>' +
                  esc(d.companyName) +
                  '</strong></a> (ЕИК ' +
                  esc(d.companyEik) +
                  ') · ЗОП: <strong>' +
                  fmtEur(d.companyWonEur) +
                  '</strong></div>' +
                  (d.rawSnippet ? '<div class="muted" style="font-size:11.5px;margin-top:3px;">' + esc(d.rawSnippet) + '</div>' : '') +
                  (d.declarationUrl
                    ? '<div style="margin-top:4px;"><a class="mono" style="font-size:11.5px;" href="' +
                      esc(d.declarationUrl) +
                      '" target="_blank" rel="noopener">Оригинална XML декларация (КПК / Сметна палата) ↗</a></div>'
                    : '') +
                  '</div>'
                );
              })
              .join('') +
            '</div>';
        }

        // Primary company profile + co-bidding DZZD partners
        if (primaryComp) {
          liveHtml += buildCompanyQuickBlock(primaryComp, pairs, hub);
        }
      }

      var copyLines = [
        'NASVETLO · ОДИТНА СПРАВКА ЗА ПРОСЛЕДЯВАНЕ НА ЗАВИСИМОСТИ',
        'Възел: ' + title,
        'Ресор: ' + (rec.sectorLabel || ''),
        rec.role ? 'Длъжност: ' + rec.role : '',
        rec.company ? 'Свързани компании: ' + rec.company : '',
        rec.court ? 'Съд: ' + rec.court : '',
        rec.judge ? 'Съдия: ' + rec.judge + ' (' + (rec.kn || '') + ', ' + (rec.mult || '') + ', FDR q=' + (rec.q || '') + ')' : '',
        rec.eur || rec.zop || rec.val ? 'Финансов обем: ' + (rec.eur || rec.zop || rec.val) : '',
        rec.signal || rec.details ? 'Констатация: ' + (rec.signal || rec.details) : '',
        'Източник: NAsvetlo (отворени данни CC-BY 4.0) · За всички лица важи презумпцията за невиновност.',
      ].filter(Boolean);
      lastCopyText = copyLines.join('\n');

      bodyEl.innerHTML =
        buildActionToolbar(
          rec._kind === 'politician'
            ? rec.name.split('/')[0].trim()
            : rec.judge
            ? rec.judge.split('(')[0].split('/')[0].trim()
            : uniqEiks[0] || ''
        ) +
        kpiHtml +
        buildChainVisualHtml([
          { stage: 'Политическо лице / Орган / Собственик', nodes: stage1Nodes },
          { stage: 'Свързани дружества & ЕИК', nodes: stage2Nodes },
          { stage: 'Възложители, Ресор & ДЗЗД партньори', nodes: stage3Nodes },
          { stage: 'Съдебен възел в ЕИСС / Контролен орган', nodes: stage4Nodes },
        ]) +
        (summaryRows ? '<div class="drawer-section"><h4>Крос-регистърни данни</h4>' + summaryRows + '</div>' : '') +
        liveHtml +
        buildLocalMatchesSection(localMatches);
    }

    function buildOfficialLiveBlocks(o) {
      var html = '';
      // Institutions
      if (o.institutions && o.institutions.length) {
        html +=
          '<div class="drawer-section"><h4>Декларирани публични длъжности (СИГМА / КПК)</h4>' +
          o.institutions
            .map(function (inst) {
              return (
                '<div class="contract-row"><strong>' +
                esc(inst.institution) +
                '</strong><br/><span class="muted">' +
                esc((inst.positions || []).join('; ')) +
                ' · Години: ' +
                esc((inst.years || []).join(', ')) +
                '</span></div>'
              );
            })
            .join('') +
          '</div>';
      }
      // Companies
      if (o.companies && o.companies.length) {
        html +=
          '<div class="drawer-section"><h4>Свързани дружества (' +
          o.companies.length +
          ') — клик за досие на фирмата</h4>' +
          o.companies
            .map(function (c) {
              return (
                '<div class="contract-row">' +
                '<div style="display:flex;justify-content:space-between;gap:8px;">' +
                '<strong><a href="#" data-svet-open-company="' +
                esc(c.eik) +
                '">' +
                esc(c.name) +
                ' &rarr;</a></strong>' +
                '<span class="mono muted">ЕИК ' +
                esc(c.eik) +
                '</span></div>' +
                '<div class="muted" style="margin-top:3px;font-size:12px;">Роля: ' +
                esc((c.roles || []).join(', ')) +
                (c.missingYears && c.missingYears.length
                  ? ' · Липсва в декл.: <strong style="color:var(--crimson);">' + esc(c.missingYears.join(', ')) + '</strong>'
                  : '') +
                '</div></div>'
              );
            })
            .join('') +
          '</div>';
      }
      // Relatives
      if (o.relatives && o.relatives.length) {
        html +=
          '<div class="drawer-section"><h4>Свързани физически лица (Търговски регистър)</h4>' +
          o.relatives
            .map(function (r) {
              return (
                '<div class="contract-row"><strong style="color:var(--plum);">' +
                esc(r.name) +
                '</strong> <span class="muted">(' +
                esc(r.role) +
                ')</span></div>'
              );
            })
            .join('') +
          '</div>';
      }
      // Hidden DZZD
      var dc = o.slug && live.deepBySlug[o.slug];
      if (dc && dc.topConsortia && dc.topConsortia.length) {
        html +=
          '<div class="drawer-section">' +
          '<h4 style="color:var(--plum);">Скрити ДЗЗД консорциуми (+' +
          fmtEur(dc.hiddenConsortiumEur) +
          ' · ' +
          fmtInt(dc.hiddenConsortiumCount) +
          ' ДЗЗД)</h4>' +
          dc.topConsortia
            .slice(0, 6)
            .map(function (tc) {
              return (
                '<div class="contract-row" style="border-left:3px solid var(--plum);">' +
                '<div style="display:flex;justify-content:space-between;gap:8px;"><strong class="mono" style="color:var(--plum);">' +
                fmtEur(tc.wonEur) +
                '</strong><span class="mono muted">' +
                fmtInt(tc.contracts) +
                ' дог.</span></div>' +
                '<div style="font-size:12px;margin-top:2px;">' +
                esc(tc.name) +
                '</div></div>'
              );
            })
            .join('') +
          '</div>';
      }
      // Authorities
      if (o.byAuthority && o.byAuthority.length) {
        html +=
          '<div class="drawer-section"><h4>Основни възложители (Топ ' +
          Math.min(8, o.byAuthority.length) +
          ' от ' +
          fmtInt(o.byAuthorityTotal || o.byAuthority.length) +
          ')</h4>' +
          o.byAuthority
            .slice(0, 8)
            .map(function (a) {
              return (
                '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--border);font-size:12.5px;">' +
                '<a href="#" data-svet-open-authority="' +
                esc(a.id) +
                '">' +
                esc(a.name) +
                ' &rarr;</a>' +
                '<span class="mono" style="white-space:nowrap;font-weight:600;">' +
                fmtEur(a.valueEur) +
                ' (' +
                fmtInt(a.contracts) +
                ')</span></div>'
              );
            })
            .join('') +
          '</div>';
      }
      // Top Contracts
      if (o.topContracts && o.topContracts.length) {
        html +=
          '<div class="drawer-section"><h4>Най-големи договори по ЦАИС ЕОП (Топ ' +
          Math.min(6, o.topContracts.length) +
          ')</h4>' +
          o.topContracts
            .slice(0, 6)
            .map(function (ct) {
              return (
                '<div class="contract-row">' +
                '<div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:3px;flex-wrap:wrap;">' +
                '<span class="mono" style="font-weight:700;">' +
                fmtEur(ct.valueEur) +
                '</span>' +
                '<span class="mono muted">' +
                esc(ct.signedAt) +
                (ct.duringOffice ? ' <span class="tag tag-ochre">в периода</span>' : '') +
                '</span></div>' +
                '<div style="font-size:12px;margin-bottom:4px;">' +
                esc(ct.subject) +
                '</div>' +
                '<div class="muted" style="font-size:11.5px;">Възложител: <a href="#" data-svet-open-authority="' +
                esc(ct.authorityId || ct.authority) +
                '"><strong>' +
                esc(ct.authority) +
                '</strong></a> · Изпълнител: <a href="#" data-svet-open-company="' +
                esc(ct.eik) +
                '">' +
                esc(ct.company) +
                '</a></div></div>'
              );
            })
            .join('') +
          '</div>';
      }
      // Declarations
      if (o.declarations && o.declarations.length) {
        html +=
          '<div class="drawer-section"><h4>Декларации в КПК / Сметна палата (' +
          o.declarations.length +
          ')</h4>' +
          o.declarations
            .slice(0, 6)
            .map(function (d) {
              return (
                '<div style="display:flex;justify-content:space-between;gap:8px;padding:5px 0;font-size:12px;border-bottom:1px solid var(--border);">' +
                '<span><strong>' +
                esc(d.year) +
                '</strong> (' +
                esc(d.type) +
                ') · ' +
                esc(d.institution) +
                '</span>' +
                (d.url ? '<a href="' + esc(d.url) + '" target="_blank" rel="noopener" class="mono">XML ↗</a>' : '') +
                '</div>'
              );
            })
            .join('') +
          '</div>';
      }
      return html;
    }

    function buildCompanyQuickBlock(c, pairs, hub) {
      var html = '';
      var jComp = c.eik && live.judicialCompanies[c.eik];
      html +=
        '<div class="drawer-section">' +
        '<h4>Корпоративен профил в ЦАИС ЕОП — <a href="#" data-svet-open-company="' +
        esc(c.eik) +
        '">' +
        esc(c.name) +
        ' (ЕИК ' +
        esc(c.eik) +
        ') &rarr;</a></h4>' +
        '<div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:10px;">' +
        '<div class="kpi-card"><div class="kpi-label">Директни (€)</div><div class="kpi-val" style="font-size:14px;">' +
        fmtEur(c.wonEur) +
        '</div></div>' +
        '<div class="kpi-card emphasis"><div class="kpi-label">Чрез ДЗЗД (€)</div><div class="kpi-val" style="font-size:14px;color:var(--plum);">+' +
        fmtEur(c.consortiumEur) +
        '</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">Договори</div><div class="kpi-val" style="font-size:14px;">' +
        fmtInt(c.contracts) +
        '</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">Възложители</div><div class="kpi-val" style="font-size:14px;">' +
        fmtInt(c.authorities) +
        '</div></div>' +
        '</div>';

      if (jComp && jComp.reasons && jComp.reasons.length) {
        html +=
          '<div class="contract-row" style="border-left:3px solid #4f46e5;"><strong>Криминалистичен профил (Модул J6 · Риск ' +
          esc(jComp.score) +
          '/100):</strong> ' +
          jComp.reasons
            .map(function (r) {
              return '<span class="tag tag-crimson" style="margin:2px;">' + esc(r) + '</span>';
            })
            .join(' ') +
          '</div>';
      }
      html += '</div>';

      if (pairs && pairs.length) {
        html +=
          '<div class="drawer-section">' +
          '<h4>Повтарящи се ДЗЗД партньори по веригата (' +
          pairs.length +
          ')</h4>' +
          pairs
            .slice(0, 8)
            .map(function (p) {
              var isA = p.eikA === c.eik;
              var pName = isA ? p.nameB : p.nameA;
              var pEik = isA ? p.eikB : p.eikA;
              return (
                '<div class="contract-row"><div style="display:flex;justify-content:space-between;gap:8px;">' +
                '<a href="#" data-svet-open-company="' +
                esc(pEik) +
                '"><strong>' +
                esc(pName) +
                '</strong> (ЕИК ' +
                esc(pEik) +
                ') &rarr;</a>' +
                '<span class="mono" style="color:var(--crimson);font-weight:700;">' +
                fmtInt(p.jointCount) +
                ' ДЗЗД · ' +
                fmtEur(p.jointEur) +
                '</span></div></div>'
              );
            })
            .join('') +
          '</div>';
      }

      if (hub && hub.sampleConsortia && hub.sampleConsortia.length) {
        html +=
          '<div class="drawer-section">' +
          '<h4>Участия в ДЗЗД консорциуми (' +
          fmtInt(hub.consortiumCount) +
          ' общо · Множител ' +
          esc(hub.shadowMultiplier) +
          '×)</h4>' +
          hub.sampleConsortia
            .slice(0, 6)
            .map(function (sc) {
              return (
                '<div class="contract-row"><strong class="mono" style="color:var(--plum);">' +
                fmtEur(sc.wonEur) +
                '</strong> · ' +
                esc(sc.name) +
                '</div>'
              );
            })
            .join('') +
          '</div>';
      }
      return html;
    }

    // -------------------------------------------------------------------------
    // RENDERER 2: OFFICIAL DOSSIER (DRILL-DOWN BY SLUG OR NAME)
    // -------------------------------------------------------------------------
    function renderOfficial(slugOrName) {
      if (isExcludedName(slugOrName)) return;
      var o = findOfficial(slugOrName);
      var deepHits = findDeepLinksForPerson(o ? o.name : slugOrName);
      var displayName = o ? o.name : slugOrName;

      kickerEl.textContent = o
        ? 'ДЛЪЖНОСТНО ЛИЦЕ · ' + String(o.circle || 'ПУБЛИЧЕН РЕГИСТЪР').toUpperCase()
        : 'ДЛЪЖНОСТНО ЛИЦЕ · КПК / ТАБЛ. 9';
      titleEl.textContent = displayName;

      var badges = [];
      if (o && o.sigmaUrl) {
        badges.push('<a class="tag tag-navy" href="' + esc(o.sigmaUrl) + '" target="_blank" rel="noopener">СИГМА 2.0 ↗</a>');
      }
      if (o && o.ownInstitution) badges.push('<span class="tag tag-crimson">Самовъзлагане (собствена институция)</span>');
      if (o && o.riskScore) badges.push('<span class="tag tag-crimson">Риск индекс: ' + esc(o.riskScore) + '/100</span>');
      badgesEl.innerHTML = badges.join('');

      var eiks = o ? (o.companies || []).map(function (c) { return c.eik; }).filter(Boolean) : [];
      deepHits.forEach(function (d) {
        if (d.companyEik && eiks.indexOf(d.companyEik) === -1) eiks.push(d.companyEik);
      });
      var localMatches = findLocalRelated([displayName].concat(eiks), '');

      var dc = o && o.slug ? live.deepBySlug[o.slug] : null;
      var kpiHtml = o
        ? '<div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:14px;">' +
          '<div class="kpi-card"><div class="kpi-label">В периода</div><div class="kpi-val" style="font-size:14px;">' +
          fmtEur(o.periodEur) +
          '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Общо ЗОП</div><div class="kpi-val" style="font-size:14px;">' +
          fmtEur(o.totalEur) +
          '</div></div>' +
          '<div class="kpi-card emphasis"><div class="kpi-label">Скрити ДЗЗД</div><div class="kpi-val" style="font-size:14px;color:var(--plum);">+' +
          fmtEur(dc ? dc.hiddenConsortiumEur : 0) +
          '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Договори</div><div class="kpi-val" style="font-size:14px;">' +
          fmtInt(o.contractCount) +
          '</div></div></div>'
        : '';

      var deepHtml = deepHits.length
        ? '<div class="drawer-section"><h4>КПК Табл. 9 / Търговски регистър (' +
          deepHits.length +
          ')</h4>' +
          deepHits
            .map(function (d) {
              return (
                '<div class="contract-row" style="border-left:3px solid var(--plum);">' +
                '<strong>' +
                esc(d.institution) +
                '</strong> (' +
                esc(d.position) +
                ') · ' +
                esc(d.linkType) +
                '<br/><a href="#" data-svet-open-company="' +
                esc(d.companyEik) +
                '"><strong>' +
                esc(d.companyName) +
                '</strong> (ЕИК ' +
                esc(d.companyEik) +
                ') &rarr;</a> · ЗОП: <strong>' +
                fmtEur(d.companyWonEur) +
                '</strong>' +
                (d.declarationUrl
                  ? '<div style="margin-top:4px;"><a class="mono" style="font-size:11.5px;" href="' +
                    esc(d.declarationUrl) +
                    '" target="_blank" rel="noopener">Оригинална XML декларация ↗</a></div>'
                  : '') +
                '</div>'
              );
            })
            .join('') +
          '</div>'
        : '';

      lastCopyText =
        'NASVETLO · ПРОФИЛ НА ДЛЪЖНОСТНО ЛИЦЕ\n' +
        'Лице: ' +
        displayName +
        (o ? '\nИнституция: ' + o.primaryInstitution + '\nОбщо ЗОП: ' + fmtEur(o.totalEur) + ' (' + o.contractCount + ' дог.)' : '') +
        '\nИзточник: NAsvetlo (CC-BY 4.0) · Презумпция за невиновност.';

      bodyEl.innerHTML =
        buildActionToolbar(displayName) +
        kpiHtml +
        (o ? buildOfficialLiveBlocks(o) : '') +
        deepHtml +
        buildLocalMatchesSection(localMatches);
    }

    // -------------------------------------------------------------------------
    // RENDERER 3: COMPANY DOSSIER (DRILL-DOWN BY EIK OR NAME)
    // -------------------------------------------------------------------------
    function renderCompany(eikOrName) {
      var c = findCompany(eikOrName);
      var eik = c ? c.eik : extractEiks(eikOrName)[0] || String(eikOrName);
      var name = c ? c.name : String(eikOrName);

      kickerEl.textContent =
        c && c.isConsortium ? 'КОНСОРЦИУМ / ДЗЗД ОБЕДИНЕНИЕ' : 'КОМПАНИЯ ИЗПЪЛНИТЕЛ · ЕИК ' + eik;
      titleEl.textContent = name;

      var badges = [];
      if (/^\d{9}$/.test(eik)) {
        badges.push(
          '<a class="tag tag-navy" href="https://sigma.midt.bg/companies/' +
            esc(eik) +
            '" target="_blank" rel="noopener">СИГМА 2.0 ↗</a>'
        );
        badges.push(
          '<a class="tag tag-teal" href="https://portal.registryagency.bg/CR/Reports/ActiveConditionTabResult?uic=' +
            esc(eik) +
            '" target="_blank" rel="noopener">Търговски регистър ↗</a>'
        );
      }
      if (c && c.settlement) badges.push('<span class="tag">' + esc(c.settlement) + '</span>');
      badgesEl.innerHTML = badges.join('');

      var linkedOffs = live.officials.filter(function (o) {
        return (o.companies || []).some(function (oc) {
          return oc.eik && oc.eik === eik;
        });
      });
      var deepEik = live.deepLinksByEik[eik] || [];
      var pairs = live.coBiddingPairs.filter(function (p) {
        return p.eikA === eik || p.eikB === eik;
      });
      var hub = live.consortiumHubsByEik[eik] || null;
      var localMatches = findLocalRelated([eik, name], '');

      var stage1 = linkedOffs
        .map(function (o) {
          return {
            label: o.name + ' (' + o.primaryInstitution + ')',
            cls: 'is-crimson',
            action: 'data-svet-open-official="' + esc(o.slug) + '"',
          };
        })
        .concat(
          deepEik.slice(0, 4).map(function (d) {
            return {
              label: d.politician + ' (' + d.institution + ')',
              cls: 'is-crimson',
              action: 'data-svet-open-official="' + esc(d.politician) + '"',
            };
          })
        );

      var stage3 = pairs.slice(0, 3).map(function (p) {
        var isA = p.eikA === eik;
        return {
          label: (isA ? p.nameB : p.nameA) + ' (' + p.jointCount + ' ДЗЗД)',
          cls: 'is-ochre',
          action: 'data-svet-open-company="' + esc(isA ? p.eikB : p.eikA) + '"',
        };
      });

      var stage4 = localMatches
        .filter(function (m) { return m.judge; })
        .slice(0, 3)
        .map(function (m) {
          return {
            label: m.judge + ' · ' + m.court + ' (' + m.mult + ')',
            cls: 'is-indigo',
            action: 'data-svet-open-judge="' + esc(m.judge.split('(')[0].split('/')[0].trim()) + '"',
          };
        });

      var offListHtml = '';
      if (linkedOffs.length || deepEik.length) {
        offListHtml =
          '<div class="drawer-section"><h4>Свързани длъжностни лица и политици (СИГМА &times; КПК Табл. 9)</h4><ul class="cluster-people">' +
          linkedOffs
            .map(function (o) {
              return (
                '<li data-svet-open-official="' +
                esc(o.slug) +
                '"><span><strong>' +
                esc(o.name) +
                '</strong> <span class="muted">· ' +
                esc(o.primaryInstitution) +
                '</span></span><span class="mono">' +
                fmtEur(o.periodEur) +
                '</span></li>'
              );
            })
            .join('') +
          deepEik
            .slice(0, 8)
            .map(function (d) {
              return (
                '<li data-svet-open-official="' +
                esc(d.politician) +
                '"><span><strong>' +
                esc(d.politician) +
                '</strong> <span class="muted">· ' +
                esc(d.institution) +
                ' (' +
                esc(d.linkType) +
                ')</span></span><span class="mono">' +
                esc(d.declarationYear) +
                '</span></li>'
              );
            })
            .join('') +
          '</ul></div>';
      }

      lastCopyText =
        'NASVETLO · КОРПОРАТИВНА СПРАВКА\n' +
        'Дружество: ' +
        name +
        ' (ЕИК ' +
        eik +
        ')' +
        (c ? '\nДиректни ЗОП: ' + fmtEur(c.wonEur) + ' | Чрез ДЗЗД: ' + fmtEur(c.consortiumEur) + ' | Договори: ' + c.contracts : '') +
        '\nИзточник: NAsvetlo (CC-BY 4.0) · Презумпция за невиновност.';

      bodyEl.innerHTML =
        buildActionToolbar(eik) +
        buildChainVisualHtml([
          { stage: 'Свързани политически и длъжностни лица', nodes: stage1 },
          { stage: 'Изследвано дружество', nodes: [{ label: name + ' (' + eik + ')', cls: 'is-plum' }] },
          { stage: 'Повтарящи се ДЗЗД партньори', nodes: stage3 },
          { stage: 'Съдебни концентрации в ЕИСС', nodes: stage4 },
        ]) +
        (c ? buildCompanyQuickBlock(c, pairs, hub) : '') +
        offListHtml +
        buildLocalMatchesSection(localMatches);
    }

    // -------------------------------------------------------------------------
    // RENDERER 4: AUTHORITY / MINISTRY DOSSIER
    // -------------------------------------------------------------------------
    function renderAuthority(eikOrName) {
      var a = findAuthority(eikOrName);
      var title = a ? a.name : String(eikOrName);
      var eik = a ? a.eik : extractEiks(eikOrName)[0] || '';

      kickerEl.textContent = 'ПУБЛИЧЕН ВЪЗЛОЖИТЕЛ · ' + String((a && a.type) || 'ИНСТИТУЦИЯ').toUpperCase();
      titleEl.textContent = title;
      badgesEl.innerHTML = eik
        ? '<a class="tag tag-navy" href="https://sigma.midt.bg/authorities/' +
          esc(eik) +
          '" target="_blank" rel="noopener">СИГМА 2.0 ↗</a>' +
          (a && a.region ? '<span class="tag">' + esc(a.region) + '</span>' : '')
        : '';

      var linkedOffs = live.officials.filter(function (o) {
        return (o.byAuthority || []).some(function (ba) {
          return (eik && ba.id === eik) || norm(ba.name) === norm(title);
        });
      });
      var localMatches = findLocalRelated([eik, title], '');

      var kpiHtml = a
        ? '<div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:14px;">' +
          '<div class="kpi-card emphasis"><div class="kpi-label">Разпределени ЗОП</div><div class="kpi-val" style="font-size:14px;">' +
          fmtEur(a.spentEur) +
          '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Договори</div><div class="kpi-val" style="font-size:14px;">' +
          fmtInt(a.contracts) +
          '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Изпълнители</div><div class="kpi-val" style="font-size:14px;">' +
          fmtInt(a.suppliers) +
          '</div></div>' +
          '<div class="kpi-card"><div class="kpi-label">Свързани лица</div><div class="kpi-val" style="font-size:14px;color:var(--crimson);">' +
          fmtInt(a.linkedCount) +
          '</div></div></div>'
        : '';

      var offHtml = linkedOffs.length
        ? '<div class="drawer-section"><h4>Длъжностни лица с договори при този възложител (' +
          linkedOffs.length +
          ')</h4><ul class="cluster-people">' +
          linkedOffs
            .slice(0, 12)
            .map(function (o) {
              var hit = (o.byAuthority || []).find(function (ba) {
                return (eik && ba.id === eik) || norm(ba.name) === norm(title);
              });
              return (
                '<li data-svet-open-official="' +
                esc(o.slug) +
                '"><span><strong>' +
                esc(o.name) +
                '</strong> <span class="muted">· ' +
                esc(o.primaryInstitution) +
                '</span></span><span class="mono">' +
                (hit ? fmtEur(hit.valueEur) : fmtEur(o.periodEur)) +
                '</span></li>'
              );
            })
            .join('') +
          '</ul></div>'
        : '';

      lastCopyText =
        'NASVETLO · СПРАВКА ЗА ВЪЗЛОЖИТЕЛ\n' +
        'Възложител: ' +
        title +
        (eik ? ' (ЕИК ' + eik + ')' : '') +
        (a ? '\nОбем ЗОП: ' + fmtEur(a.spentEur) + ' (' + a.contracts + ' дог.)' : '') +
        '\nИзточник: NAsvetlo (CC-BY 4.0).';

      bodyEl.innerHTML = buildActionToolbar(title.slice(0, 20)) + kpiHtml + offHtml + buildLocalMatchesSection(localMatches);
    }

    // -------------------------------------------------------------------------
    // RENDERER 5: EISS JUDGE / COURT CLUSTER DOSSIER
    // -------------------------------------------------------------------------
    function renderJudge(judgeName) {
      var cleanJ = String(judgeName || '').trim();
      var jNorm = norm(cleanJ);
      var judgeCases = allLocal.filter(function (rec) {
        return rec.judge && norm(rec.judge).indexOf(jNorm) !== -1;
      });
      var mapFlagsForJudge = allJudicialFlags.filter(function (tf) {
        return tf.judge && norm(tf.judge).indexOf(jNorm) !== -1;
      });

      var totalCount = Math.max(judgeCases.length, mapFlagsForJudge.length);
      kickerEl.textContent = 'СЪДЕБЕН ВЪЗЕЛ В ЕПЕП / ЕИСС · СТАТИСТИЧЕСКИ ОДИТ';
      titleEl.textContent = cleanJ;
      badgesEl.innerHTML =
        '<span class="tag tag-crimson">' +
        totalCount +
        ' статистически флага в радара</span>' +
        '<a class="tag tag-navy" href="https://ecase.justice.bg/" target="_blank" rel="noopener noreferrer">ЕПЕП / ЕИСС ↗</a>';

      var partyEiks = [];
      judgeCases.forEach(function (jc) {
        if (jc.eik && partyEiks.indexOf(jc.eik) === -1) partyEiks.push(jc.eik);
      });
      mapFlagsForJudge.forEach(function (mf) {
        if (mf.eik && partyEiks.indexOf(mf.eik) === -1) partyEiks.push(mf.eik);
      });
      var linkedRecs = findLocalRelated(partyEiks, '');

      var unifiedCases = mapFlagsForJudge.length
        ? mapFlagsForJudge.map(function (mf) {
            return {
              court: mf.court + ' · ' + mf.kind + ' (' + mf.year + ')',
              party: mf.party + (mf.eik ? ' (' + mf.eik + ')' : ''),
              eik: mf.eik,
              kn: mf.k + ' / ' + mf.n,
              exp: String(mf.exp),
              mult: '×' + Number(mf.ratio).toFixed(2).replace('.', ','),
              q: Number(mf.q) < 0.001 ? Number(mf.q).toExponential(2) : Number(mf.q).toFixed(4),
              caseUrl: mf.caseUrl,
              caseRef: mf.caseRef,
              nuts3: mf.nuts3,
              oblastName: mf.oblastName,
            };
          })
        : judgeCases.map(function (jc) {
            return {
              court: jc.court,
              party: jc.party,
              eik: jc.eik,
              kn: jc.kn,
              exp: jc.exp,
              mult: jc.mult,
              q: jc.q,
              caseUrl: '',
              caseRef: '',
              nuts3: '',
              oblastName: '',
            };
          });

      var stageParties = unifiedCases.slice(0, 5).map(function (jc) {
        return {
          label: jc.party + ' (' + jc.mult + ')',
          cls: 'is-plum',
          action: jc.eik ? 'data-svet-open-company="' + esc(jc.eik) + '"' : '',
        };
      });

      var casesHtml =
        '<div class="drawer-section"><h4>Засечени концентрации при съдия ' +
        esc(cleanJ) +
        ' (' +
        unifiedCases.length +
        ')</h4>' +
        unifiedCases
          .map(function (jc) {
            return (
              '<div class="contract-row" style="border-left:3px solid var(--crimson);">' +
              '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<strong>' +
              esc(jc.party) +
              '</strong>' +
              '<span class="mono" style="color:var(--crimson);font-weight:700;">' +
              esc(jc.mult) +
              ' · FDR q=' +
              esc(jc.q) +
              '</span></div>' +
              '<div class="muted" style="font-size:12px;margin-top:3px;">' +
              esc(jc.court) +
              ' · Разпределени дела: <strong>' +
              esc(jc.kn) +
              '</strong>' +
              (jc.exp ? ' (очаквани при случайност: ' + esc(jc.exp) + ')' : '') +
              '</div>' +
              '<div style="margin-top:5px;display:flex;gap:6px;flex-wrap:wrap;">' +
              (jc.eik
                ? '<button type="button" class="svet-chain-pill is-plum" data-svet-open-company="' +
                  esc(jc.eik) +
                  '">Корпоративна верига (ЕИК ' +
                  esc(jc.eik) +
                  ') &rarr;</button>'
                : '') +
              (jc.nuts3
                ? '<button type="button" class="svet-chain-pill is-navy" data-svet-open-oblast="' +
                  esc(jc.nuts3) +
                  '">Област ' +
                  esc(jc.oblastName) +
                  ' &rarr;</button>'
                : '') +
              (jc.caseUrl
                ? '<a class="svet-chain-pill is-indigo" href="' +
                  esc(jc.caseUrl) +
                  '" target="_blank" rel="noopener noreferrer">Примерно дело ' +
                  esc(jc.caseRef) +
                  ' в ЕПЕП ↗</a>'
                : '') +
              '</div></div>'
            );
          })
          .join('') +
        '</div>';

      lastCopyText =
        'NASVETLO · СЪДЕБНА СТАТИСТИЧЕСКА СПРАВКА (ЕИСС)\n' +
        'Съдия-докладчик: ' +
        cleanJ +
        '\nБрой флагове в радара: ' +
        unifiedCases.length +
        '\n' +
        unifiedCases
          .map(function (jc) {
            return '- ' + jc.court + ' | ' + jc.party + ' | ' + jc.kn + ' | ' + jc.mult + ' | FDR q=' + jc.q;
          })
          .join('\n') +
        '\nЗабележка: Статистически сигнал върху публични данни от ЕПЕП/ЕИСС. Презумпция за невиновност.';

      bodyEl.innerHTML =
        buildActionToolbar(cleanJ) +
        buildChainVisualHtml([
          { stage: 'Съдия-докладчик в ЕИСС', nodes: [{ label: cleanJ, cls: 'is-indigo' }] },
          { stage: 'Концентрирани страни / институции', nodes: stageParties },
          {
            stage: 'Свързани политици / бордове по ЕИК',
            nodes: linkedRecs
              .filter(function (m) { return m._kind === 'politician'; })
              .slice(0, 4)
              .map(function (m) {
                return {
                  label: m.name + ' (' + m.role + ')',
                  cls: 'is-crimson',
                  action: 'data-svet-open-record="' + esc(m.id) + '"',
                };
              }),
          },
        ]) +
        casesHtml +
        buildLocalMatchesSection(linkedRecs.filter(function (m) { return m._kind !== 'corp' && m._kind !== 'security'; }));
    }

    // -------------------------------------------------------------------------
    // RENDERER 6: 28-OBLAST JUDICIAL RADAR DOSSIER (ALL COURTS & RED FLAGS)
    // -------------------------------------------------------------------------
    function renderOblast(nuts3) {
      var ob = oblastByNuts3[nuts3];
      if (!ob) return;

      kickerEl.textContent = 'СЪДЕБЕН ПРОФИЛ НА ОБЛАСТ · ' + ob.nuts3 + ' · ' + String(ob.nuts2Name || '').toUpperCase();
      titleEl.textContent = 'Област ' + ob.name + ' — ' + ob.courtsCount + ' съдилища в ЕИСС';
      badgesEl.innerHTML =
        '<span class="tag ' +
        (ob.redFlags >= 10 ? 'tag-crimson' : ob.redFlags > 0 ? 'tag-ochre' : 'tag-teal') +
        '">' +
        ob.redFlags +
        ' RED флага (q &lt; 0,01)</span>' +
        '<span class="tag tag-navy">' +
        ob.amberFlags +
        ' AMBER флага</span>' +
        '<span class="tag">Макс. кратност: ×' +
        Number(ob.maxRatio || 0).toFixed(2).replace('.', ',') +
        '</span>';

      var oblastNameShort = ob.name.replace(/\s*\(столица\)/i, '').trim();
      var localMatches = findLocalRelated([oblastNameShort], '');

      var kpiHtml =
        '<div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:14px;">' +
        '<div class="kpi-card"><div class="kpi-label">Съдилища</div><div class="kpi-val" style="font-size:15px;">' +
        fmtInt(ob.courtsCount) +
        '</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">Дела (' +
        esc((payload.universeMeta && payload.universeMeta.yearRange) || '2023–2026') +
        ')</div><div class="kpi-val" style="font-size:14px;">' +
        fmtInt(ob.cases) +
        '</div></div>' +
        '<div class="kpi-card emphasis"><div class="kpi-label">RED (Необяснени)</div><div class="kpi-val" style="font-size:15px;color:var(--crimson);">' +
        fmtInt(ob.redFlags) +
        ' <span style="font-size:11px;color:var(--ink-secondary);">(' +
        fmtInt(ob.unexplainedRed || 0) +
        ')</span></div></div>' +
        '<div class="kpi-card"><div class="kpi-label">RED / 10 000 дела</div><div class="kpi-val" style="font-size:14px;">' +
        String(ob.ratePer10k).replace('.', ',') +
        '</div></div></div>';

      var courtsHtml =
        '<div class="drawer-section"><h4>Всички съдилища в област ' +
        esc(ob.name) +
        ' (' +
        ob.courts.length +
        ')</h4>' +
        '<div class="table-wrap" style="max-height:240px;overflow-y:auto;"><table><thead><tr>' +
        '<th>Съд</th><th class="num">Дела</th><th class="num">Съдии</th><th class="num">RED</th><th class="num">AMBER</th>' +
        '</tr></thead><tbody>' +
        ob.courts
          .map(function (c) {
            return (
              '<tr><td><strong>' +
              esc(c.name) +
              '</strong></td><td class="mono num">' +
              fmtInt(c.cases) +
              '</td><td class="mono num">' +
              fmtInt(c.judges) +
              '</td><td class="mono num" style="color:' +
              (c.red > 0 ? 'var(--crimson);font-weight:700;' : 'var(--ink-muted);') +
              '">' +
              fmtInt(c.red) +
              '</td><td class="mono num">' +
              fmtInt(c.amber) +
              '</td></tr>'
            );
          })
          .join('') +
        '</tbody></table></div></div>';

      var flagsHtml = ob.topFlags.length
        ? '<div class="drawer-section"><h4>Всички статистически RED концентрации Страна &rarr; Съдия в областта (' +
          ob.topFlags.length +
          ' от ' +
          ob.redFlags +
          ')</h4>' +
          (ob.topFlags.length > 8
            ? '<input type="search" id="svetOblastFlagSearch" placeholder="Филтрирай по съд, съдия, страна или ЕИК в област ' +
              esc(ob.name) +
              '..." style="width:100%;padding:7px 10px;margin-bottom:10px;border:1px solid var(--border);border-radius:4px;background:var(--surface);color:var(--ink);font-size:12.5px;" />'
            : '') +
          '<div id="svetOblastFlagsWrap">' +
          ob.topFlags
            .map(function (tf) {
              var qStr = Number(tf.q) < 0.001 ? Number(tf.q).toExponential(2) : Number(tf.q).toFixed(4);
              var isUnexp = tf.tier === 'UNEXPLAINED_PRIORITY';
              var borderCol = isUnexp ? 'var(--crimson)' : tf.tier === 'STATUTORY_ZSRS_DUTY' ? 'var(--teal)' : 'var(--ochre)';
              var maxDayPct = Math.round(Number(tf.maxDayShare || 0) * 100);
              return (
                '<div class="contract-row svet-ob-flag-row" style="border-left:3px solid ' +
                borderCol +
                ';">' +
                '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">' +
                '<strong>' +
                esc(tf.party) +
                (tf.eik ? ' (' + esc(tf.eik) + ')' : '') +
                '</strong>' +
                '<span class="mono" style="color:var(--crimson);font-weight:700;">×' +
                Number(tf.ratio).toFixed(2).replace('.', ',') +
                ' (' +
                tf.k +
                '/' +
                tf.n +
                ')</span></div>' +
                '<div style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' +
                '<span class="svetlina-badge ' +
                esc(tf.tierCls || 'is-indigo') +
                '">' +
                esc(tf.tierShort || tf.tierLabel || '') +
                '</span>' +
                (tf.distinctDays
                  ? '<span class="mono muted" style="font-size:11px;">' +
                    tf.distinctDays +
                    ' д. / ' +
                    tf.distinctMonths +
                    ' мес. (макс. ' +
                    maxDayPct +
                    '%/ден)</span>'
                  : '') +
                (tf.procEur > 0
                  ? '<span class="mono" style="font-size:11px;color:var(--ochre);font-weight:700;">ЗОП: ' +
                    fmtEur(tf.procEur) +
                    '</span>'
                  : '') +
                '</div>' +
                '<div class="muted" style="font-size:12px;margin-top:3px;">' +
                esc(tf.court) +
                ' · ' +
                esc(tf.kind) +
                ' (' +
                esc(tf.year) +
                ') · Съдия: <strong>' +
                esc(tf.judge) +
                '</strong> · FDR q=' +
                esc(qStr) +
                '</div>' +
                (tf.basis
                  ? '<div class="muted" style="font-size:11px;margin-top:3px;font-style:italic;">' +
                    esc(tf.basis) +
                    '</div>'
                  : '') +
                '<div style="margin-top:5px;display:flex;gap:6px;flex-wrap:wrap;">' +
                '<button type="button" class="svet-chain-pill is-indigo" data-svet-open-judge="' +
                esc(tf.judge) +
                '">Профил на съдията &rarr;</button>' +
                (tf.eik
                  ? '<button type="button" class="svet-chain-pill is-plum" data-svet-open-company="' +
                    esc(tf.eik) +
                    '">Верига ЕИК ' +
                    esc(tf.eik) +
                    ' &rarr;</button>'
                  : '') +
                (tf.caseUrl
                  ? '<a class="svet-chain-pill is-navy" href="' +
                    esc(tf.caseUrl) +
                    '" target="_blank" rel="noopener noreferrer">Дело ' +
                    esc(tf.caseRef) +
                    ' в ЕПЕП ↗</a>'
                  : '') +
                '</div></div>'
              );
            })
            .join('') +
          '</div></div>'
        : '<div class="drawer-section"><div class="contract-row" style="border-left:3px solid #0d7a5f;">В област ' +
          esc(ob.name) +
          ' няма засечени RED флагове при праг q &lt; 0,01, k ≥ 5 и кратност ≥ 3.</div></div>';

      lastCopyText =
        'NASVETLO · ОБЛАСТНА СЪДЕБНА СПРАВКА (ЕИСС)\n' +
        'Област: ' +
        ob.name +
        ' (' +
        ob.nuts3 +
        ')\nСъдилища: ' +
        ob.courtsCount +
        ' | Дела: ' +
        ob.cases +
        ' | Съдии: ' +
        ob.judges +
        '\nRED флагове: ' +
        ob.redFlags +
        ' | AMBER флагове: ' +
        ob.amberFlags +
        ' | Макс. кратност: ×' +
        ob.maxRatio +
        '\nИзточник: ЕПЕП / ЕИСС (' +
        ((payload.universeMeta && payload.universeMeta.yearRange) || '2023–2026') +
        ') · Статистически сигнали при презумпция за невиновност.';

      var oblastJumpTarget =
        (ob.topFlags && ob.topFlags[0] && !isExcludedName(ob.topFlags[0].judge) && ob.topFlags[0].judge) ||
        (ob.courts && ob.courts[0] && ob.courts[0].name) ||
        oblastNameShort;

      bodyEl.innerHTML =
        buildActionToolbar(oblastNameShort, oblastJumpTarget) +
        kpiHtml +
        courtsHtml +
        flagsHtml +
        buildLocalMatchesSection(localMatches);

      var obSearch = document.getElementById('svetOblastFlagSearch');
      if (obSearch) {
        obSearch.addEventListener('input', function () {
          var q = norm(obSearch.value);
          var items = bodyEl.querySelectorAll('.svet-ob-flag-row');
          items.forEach(function (it) {
            it.hidden = Boolean(q) && norm(it.textContent).indexOf(q) === -1;
          });
        });
      }
    }

    // Dispatcher with history stack + progressive live enrichment
    function navigateTo(view, pushHistory) {
      currentView = view;
      if (pushHistory !== false) {
        historyStack.push(view);
        if (historyStack.length > 14) historyStack.shift();
      }
      renderBreadcrumbs();
      openDrawerShell();
      bodyEl.scrollTop = 0;

      function runRender() {
        if (view.type === 'record') renderRecord(view.key);
        else if (view.type === 'official') renderOfficial(view.key);
        else if (view.type === 'company') renderCompany(view.key);
        else if (view.type === 'authority') renderAuthority(view.key);
        else if (view.type === 'judge') renderJudge(view.key);
        else if (view.type === 'oblast') renderOblast(view.key);
      }

      runRender();
      if (!live.loaded) {
        ensureLiveDatasets().then(function () {
          if (currentView === view) runRender();
        });
      }
    }

    // Delegated click handler across the entire page + inside the drawer
    document.addEventListener('click', function (ev) {
      var target = ev.target;
      if (!target || !target.closest) return;

      var obDrawerEl = target.closest('[data-svet-open-oblast]');
      if (obDrawerEl) {
        ev.preventDefault();
        var n3 = obDrawerEl.getAttribute('data-svet-open-oblast');
        var obObj = oblastByNuts3[n3];
        navigateTo({ type: 'oblast', key: n3, label: obObj ? 'Обл. ' + obObj.name : n3 }, true);
        return;
      }

      var recEl = target.closest('[data-svet-open-record]');
      if (recEl) {
        ev.preventDefault();
        var rid = recEl.getAttribute('data-svet-open-record');
        var rec = localById[rid];
        navigateTo({ type: 'record', key: rid, label: rec ? recordDisplayTitle(rec) : rid }, true);
        return;
      }

      var offEl = target.closest('[data-svet-open-official]');
      if (offEl) {
        ev.preventDefault();
        var okey = offEl.getAttribute('data-svet-open-official');
        var oObj = live.officialsBySlug[okey];
        navigateTo({ type: 'official', key: okey, label: oObj ? oObj.name : okey }, true);
        return;
      }

      var compEl = target.closest('[data-svet-open-company]');
      if (compEl) {
        ev.preventDefault();
        var ckey = compEl.getAttribute('data-svet-open-company');
        var cObj = live.companiesByEik[ckey];
        navigateTo({ type: 'company', key: ckey, label: cObj ? cObj.name : 'ЕИК ' + ckey }, true);
        return;
      }

      var authEl = target.closest('[data-svet-open-authority]');
      if (authEl) {
        ev.preventDefault();
        var akey = authEl.getAttribute('data-svet-open-authority');
        var aObj = live.authoritiesByEik[akey];
        navigateTo({ type: 'authority', key: akey, label: aObj ? aObj.name : akey }, true);
        return;
      }

      var judgeEl = target.closest('[data-svet-open-judge]');
      if (judgeEl) {
        ev.preventDefault();
        var jkey = judgeEl.getAttribute('data-svet-open-judge');
        navigateTo({ type: 'judge', key: jkey, label: 'Съдия ' + jkey }, true);
        return;
      }

      var crumbEl = target.closest('[data-svet-crumb]');
      if (crumbEl) {
        var idx = Number(crumbEl.getAttribute('data-svet-crumb'));
        if (idx >= 0 && idx < historyStack.length) {
          var targetView = historyStack[idx];
          historyStack = historyStack.slice(0, idx + 1);
          navigateTo(targetView, false);
        }
        return;
      }

      var jumpGraphEl = target.closest('[data-svet-jump-graph]');
      if (jumpGraphEl) {
        ev.preventDefault();
        var jq = jumpGraphEl.getAttribute('data-svet-jump-graph') || '';
        historyStack = [];
        closeDrawerShell();
        var graphPanel = document.getElementById('svetGraphPanel');
        var graphVizBtn = document.querySelector('[data-svet-viz="graph"]');
        if (graphPanel && graphPanel.hidden) {
          if (graphVizBtn) {
            graphVizBtn.click();
          } else {
            graphPanel.hidden = false;
            if (graphProxy && graphProxy.activate) graphProxy.activate();
          }
        } else if (graphProxy && graphProxy.activate) {
          graphProxy.activate();
        }
        if (graphPanel && graphPanel.scrollIntoView) {
          graphPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        if (graphProxy && graphProxy.focusNodeByQuery) {
          graphProxy.focusNodeByQuery(jq);
        }
        return;
      }

      var applyFilterEl = target.closest('[data-svet-apply-filter]');
      if (applyFilterEl) {
        var q = applyFilterEl.getAttribute('data-svet-apply-filter') || '';
        if (filterApi && filterApi.searchAll) {
          filterApi.searchAll(q);
        }
        closeDrawerShell();
        return;
      }

      if (target.id === 'svetCopyBriefBtn') {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(lastCopyText).then(function () {
            var toast = document.getElementById('svetCopyToast');
            if (toast) {
              toast.hidden = false;
              window.setTimeout(function () {
                toast.hidden = true;
              }, 2200);
            }
          });
        }
        return;
      }

      if (target.id === 'svetDrawerSignalBtn') {
        document.dispatchEvent(
          new CustomEvent('svet:open-signal', {
            detail: {
              kind: 'drawer',
              title: titleEl ? titleEl.textContent : 'Досие от ЕИСС',
              summary: lastCopyText || '',
            },
          })
        );
      }
    });

    // Keyboard Enter/Space accessibility on clickable table rows & SVG nodes
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && drawer.classList.contains('open')) {
        ev.stopImmediatePropagation();
        closeDrawerShell();
        return;
      }
      if ((ev.key === 'Enter' || ev.key === ' ') && document.activeElement) {
        var el = document.activeElement;
        if (
          el.hasAttribute('data-svet-open-record') ||
          el.hasAttribute('data-svet-open-company') ||
          el.hasAttribute('data-svet-open-judge')
        ) {
          ev.preventDefault();
          el.click();
        }
      }
    });

    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        historyStack = [];
        closeDrawerShell();
      });
    }
    backdrop.addEventListener('click', function () {
      historyStack = [];
      closeDrawerShell();
    });
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        if (historyStack.length > 1) {
          historyStack.pop();
          var prev = historyStack[historyStack.length - 1];
          navigateTo(prev, false);
        }
      });
    }

    return {
      openJudge: function (name) {
        if (name && !isExcludedName(name)) {
          navigateTo({ type: 'judge', key: name, label: 'Съдия ' + name }, true);
        }
      },
      openCompany: function (eikOrName) {
        if (!eikOrName) return;
        var cObj = live.companiesByEik[eikOrName];
        navigateTo({ type: 'company', key: eikOrName, label: cObj ? cObj.name : 'ЕИК ' + eikOrName }, true);
      },
      openOfficial: function (nameOrSlug) {
        if (!nameOrSlug || isExcludedName(nameOrSlug)) return;
        var oObj = live.officialsBySlug[nameOrSlug] || live.officialsByNormName[norm(nameOrSlug)];
        navigateTo({ type: 'official', key: oObj ? oObj.slug : nameOrSlug, label: oObj ? oObj.name : nameOrSlug }, true);
      },
      openRecord: function (rid) {
        if (!rid) return;
        var rec = localById[rid];
        navigateTo({ type: 'record', key: rid, label: rec ? recordDisplayTitle(rec) : rid }, true);
      },
      openOblast: function (n3) {
        if (!n3) return;
        var obObj = oblastByNuts3[n3];
        navigateTo({ type: 'oblast', key: n3, label: obObj ? 'Обл. ' + obObj.name : n3 }, true);
      },
    };
  }

  // ===========================================================================
  // MINISTRY SECTORS, VISUAL CHART DECK, REGISTER TABS & SEARCH CONTROLS
  // ===========================================================================
  function initControls(networkGraphApi) {
    var input = document.getElementById('svetlinaSearchInput');
    var resetBtn = document.getElementById('svetlinaResetBtn');
    var statusEl = document.getElementById('svetlinaSearchStatus');
    var activeSectorNameEl = document.getElementById('svetlinaActiveSectorName');
    var tabButtons = document.querySelectorAll('[data-svet-tab]');
    var sections = document.querySelectorAll('[data-svet-section]');
    var quickChips = document.querySelectorAll('[data-svet-quick]');
    var funnelSteps = document.querySelectorAll('[data-svet-jump]');
    var sectorButtons = document.querySelectorAll('[data-svet-sector]');
    var vizButtons = document.querySelectorAll('[data-svet-viz]');
    var chartCards = document.querySelectorAll('[data-svet-chart]');
    var allRedTierSel = document.getElementById('svetAllRedTierFilter');
    var allRedTierPills = document.querySelectorAll('[data-svet-tier-pick]');
    var allRedOblastSel = document.getElementById('svetAllRedOblastFilter');
    var allRedKindSel = document.getElementById('svetAllRedKindFilter');
    var allRedCountEl = document.getElementById('svetAllRedCount');
    var allRedTbody = document.getElementById('svetAllRedTbody');
    var loadAllRedBtn = document.getElementById('svetLoadAllRedBtn');
    var allRedMoreBar = document.getElementById('svetAllRedMoreBar');
    if (!input) return null;

    var extraRowsHydrated = false;
    function ensureExtraRowsHydrated() {
      if (extraRowsHydrated) return;
      extraRowsHydrated = true;
      var payload = parsePayload() || {};
      var extraRows = payload.extraRedRows || [];
      if (allRedTbody && extraRows.length) {
        var frag = document.createDocumentFragment();
        extraRows.forEach(function (rf) {
          var tr = document.createElement('tr');
          tr.className = 'svet-row-clickable';
          tr.setAttribute('data-sector', 'jud');
          tr.setAttribute('data-nuts3', rf.nuts3 || '');
          tr.setAttribute('data-kind', rf.kind || '');
          tr.setAttribute('data-tier', rf.tier || '');
          tr.setAttribute('data-svet-open-judge', rf.judge || '');
          tr.setAttribute('tabindex', '0');

          var qNum = Number(rf.q || 0);
          var qStr = qNum < 0.001 ? qNum.toExponential(2) : qNum.toFixed(4);
          var ratioStr = Number(rf.ratio || 0).toFixed(2).replace('.', ',');
          var obShort = String(rf.oblastName || '').replace(' (столица)', ' (гр.)');
          var zopHtml = Number(rf.procEur || 0) > 0 ? '<div class="sv-zop">ЗОП: ' + esc(fmtEur(rf.procEur)) + '</div>' : '';
          var restrHtml = Number(rf.restrPct || 0) >= 50 ? '<div class="muted">Огр. достъп: ' + esc(rf.restrPct) + '%</div>' : '';
          var eikHtml = rf.eik ? '<div class="mono muted sv-eik">ЕИК ' + esc(rf.eik) + '</div>' : '';
          var caseHtml = rf.caseUrl
            ? '<a class="svet-inspect-pill" href="' + esc(rf.caseUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(rf.caseRef || 'ЕПЕП') + ' ↗</a>'
            : '<span class="svet-inspect-pill">Досие &rarr;</span>';

          tr.innerHTML =
            '<td class="mono muted">' + esc(rf.idx) + '</td>' +
            '<td><span class="svetlina-badge ' + esc(rf.tierCls) + '">' + esc(rf.tierShort) + '</span></td>' +
            '<td><span class="svetlina-badge is-indigo">' + esc(obShort) + '</span></td>' +
            '<td><strong>' + esc(rf.court) + '</strong><div class="muted sv-sub">' + esc(rf.kind) + ' (' + esc(rf.year) + ')</div></td>' +
            '<td><strong>' + esc(rf.party) + '</strong>' + eikHtml + '</td>' +
            '<td><strong>' + esc(rf.judge) + '</strong></td>' +
            '<td class="mono num"><strong>' + esc(rf.k) + ' / ' + esc(rf.n) + '</strong></td>' +
            '<td class="mono num sv-rat">&times;' + esc(ratioStr) + '</td>' +
            '<td class="mono sv-tm"><div><strong>' + esc(rf.distinctDays) + ' д. / ' + esc(rf.distinctMonths) + ' мес.</strong> <span class="muted">(макс. ' + esc(rf.maxDayPct) + '%/д)</span></div>' + zopHtml + restrHtml + '</td>' +
            '<td class="mono num">' + esc(qStr) + '</td>' +
            '<td><div class="svet-cell-actions">' + caseHtml + '<button type="button" class="svet-signal-btn" data-svet-signal-idx="' + esc(rf.idx) + '" title="Създай готов сигнал по Глава VIII АПК">⚖ Сигнал</button></div></td>';
          frag.appendChild(tr);
        });
        allRedTbody.appendChild(frag);
      }
      if (allRedMoreBar) allRedMoreBar.hidden = true;
    }

    if (loadAllRedBtn) {
      loadAllRedBtn.addEventListener('click', function () {
        ensureExtraRowsHydrated();
        applyFilter();
      });
    }

    var activeSector = 'jud';
    var activeTab = 'all';

    var um = (parsePayload() || {}).universeMeta || {};
    var sectorNames = {
      all: 'Всички 6 стълба (Пълен национален регистър)',
      jud: 'Стълб 01 · Съдийски и прокурорски концентрации в ЕИСС (' + (um.casesFmt || '3 288 453') + ' дела · ' + (um.redTotal || 1460) + ' RED)',
      corp_fin: 'Стълб 02 · Съдебни дела на банки, застрахователи, телекоми и КЗК (×60,02 ЕИСС)',
      law: 'Стълб 03 · Адвокатски кантори (J3), ЕПЕП юристи, EPPO и ЗЧОД',
      mrrb: 'Стълб 04 · Свързани политици и институции — МРРБ, АПИ и пътно строителство (€3,84 млрд.)',
      me_mz: 'Стълб 05 · Свързани политици — Енергетика (МЕ), БДЖ, Здравеопазване (МЗ) и НОИ (€3,28 млрд.)',
      mun: 'Стълб 06 · Местна власт, Общини (София, Хасково, Варна, Плевен) и МС (€1,85 млрд.)',
    };

    function syncSectorUI() {
      sectorButtons.forEach(function (btn) {
        var s = btn.getAttribute('data-svet-sector');
        btn.classList.toggle('active', s === activeSector);
      });
      if (activeSectorNameEl) {
        activeSectorNameEl.textContent = sectorNames[activeSector] || sectorNames.all;
      }
    }

    function applyFilter() {
      var q = norm(input.value);
      var tierFilter = allRedTierSel ? allRedTierSel.value : '';
      var obFilter = allRedOblastSel ? allRedOblastSel.value : '';
      var kindFilter = allRedKindSel ? allRedKindSel.value : '';
      if (q || tierFilter || obFilter || kindFilter || activeTab === 'allred') {
        ensureExtraRowsHydrated();
      }
      var totalRows = 0;
      var shownRows = 0;

      sections.forEach(function (sec) {
        var secKey = sec.getAttribute('data-svet-section');
        var tabMatch = activeTab === 'all' || activeTab === secKey;
        if (!tabMatch) {
          sec.hidden = true;
          return;
        }
        var rows = sec.querySelectorAll('tbody tr');
        var secShown = 0;
        var secTotal = rows.length;
        rows.forEach(function (tr) {
          totalRows += 1;
          var rowSector = tr.getAttribute('data-sector') || '';
          var sectorOk = activeSector === 'all' || rowSector === activeSector;
          if (secKey === 'allred') {
            if (tierFilter && tr.getAttribute('data-tier') !== tierFilter) sectorOk = false;
            if (obFilter && tr.getAttribute('data-nuts3') !== obFilter) sectorOk = false;
            if (kindFilter && tr.getAttribute('data-kind') !== kindFilter) sectorOk = false;
          }
          var text = norm(tr.textContent);
          var searchOk = !q || text.indexOf(q) !== -1;
          var ok = sectorOk && searchOk;
          tr.hidden = !ok;
          if (ok) {
            secShown += 1;
            shownRows += 1;
          }
        });
        if (secKey === 'allred' && allRedCountEl) {
          var payloadObj = parsePayload() || {};
          var payloadRedTotal =
            Number(um.redTotal || 0) ||
            Number(allRedCountEl.getAttribute('data-total-red') || 0) ||
            (secTotal + (payloadObj.extraRedRows || []).length);
          var universeRedTotal = extraRowsHydrated ? secTotal : Math.max(secTotal, payloadRedTotal);
          allRedCountEl.textContent = 'Показани: ' + secShown + ' от ' + universeRedTotal + ' RED флага';
        }
        sec.hidden = secShown === 0 && !(secKey === 'allred' && activeTab === 'allred');
      });

      if (statusEl) {
        statusEl.textContent = 'Показани записи на екрана: ' + shownRows + ' от ' + totalRows;
      }
    }

    function syncTierPills(val) {
      allRedTierPills.forEach(function (b) {
        b.classList.toggle('active', (b.getAttribute('data-svet-tier-pick') || '') === val);
      });
    }

    if (allRedTierSel) {
      allRedTierSel.addEventListener('change', function () {
        syncTierPills(allRedTierSel.value);
        applyFilter();
      });
    }
    allRedTierPills.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var val = btn.getAttribute('data-svet-tier-pick') || '';
        if (allRedTierSel) allRedTierSel.value = val;
        syncTierPills(val);
        applyFilter();
      });
    });
    if (allRedOblastSel) {
      allRedOblastSel.addEventListener('change', applyFilter);
    }
    if (allRedKindSel) {
      allRedKindSel.addEventListener('change', applyFilter);
    }

    vizButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-svet-viz') || 'map';
        vizButtons.forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        chartCards.forEach(function (card) {
          var pair = card.getAttribute('data-svet-chart');
          card.hidden = !(mode === 'all' || mode === pair);
        });
        if (networkGraphApi) {
          if (mode === 'graph' || mode === 'all') {
            networkGraphApi.activate();
          } else {
            networkGraphApi.pause();
          }
        }
      });
    });

    var heroOpenGraphBtn = document.getElementById('svetOpenGraphQuickBtn');
    if (heroOpenGraphBtn) {
      heroOpenGraphBtn.addEventListener('click', function () {
        var gPanel = document.getElementById('svetGraphPanel');
        if (gPanel && gPanel.hidden) {
          var gVizBtn = document.querySelector('[data-svet-viz="graph"]');
          if (gVizBtn) gVizBtn.click();
          else gPanel.hidden = false;
        }
        if (networkGraphApi) networkGraphApi.activate();
        if (gPanel && gPanel.scrollIntoView) {
          gPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }

    if (networkGraphApi) {
      var initialGraphPanel = document.getElementById('svetGraphPanel');
      if (initialGraphPanel && !initialGraphPanel.hidden) {
        networkGraphApi.activate();
      }
      if (window.location.hash === '#graph' || window.location.hash === '#svetGraphPanel' || /[?&]viz=graph\b/.test(window.location.search)) {
        if (initialGraphPanel) {
          initialGraphPanel.hidden = false;
          networkGraphApi.activate();
          window.setTimeout(function () {
            initialGraphPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 120);
        }
      }
    }

    sectorButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeSector = btn.getAttribute('data-svet-sector') || 'all';
        syncSectorUI();
        applyFilter();
      });
    });

    tabButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeTab = btn.getAttribute('data-svet-tab') || 'all';
        tabButtons.forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        applyFilter();
      });
    });

    function searchAll(val) {
      input.value = val || '';
      activeSector = 'all';
      activeTab = 'all';
      syncSectorUI();
      tabButtons.forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-svet-tab') === 'all');
      });
      applyFilter();
      var tabsEl = document.getElementById('svetlinaTabBar');
      if (tabsEl && tabsEl.scrollIntoView) {
        tabsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }

    quickChips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        searchAll(chip.getAttribute('data-svet-quick') || '');
      });
    });

    funnelSteps.forEach(function (step) {
      step.addEventListener('click', function () {
        var targetTab = step.getAttribute('data-svet-jump') || 'all';
        activeSector = 'all';
        activeTab = targetTab;
        syncSectorUI();
        tabButtons.forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-svet-tab') === targetTab);
        });
        applyFilter();
        var tabsEl = document.getElementById('svetlinaTabBar');
        if (tabsEl && tabsEl.scrollIntoView) {
          tabsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    input.addEventListener('input', function () {
      if (norm(input.value).length > 0 && activeSector !== 'all') {
        activeSector = 'all';
        syncSectorUI();
      }
      applyFilter();
    });

    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        input.value = '';
        if (allRedOblastSel) allRedOblastSel.value = '';
        if (allRedKindSel) allRedKindSel.value = '';
        activeSector = 'jud';
        activeTab = 'all';
        syncSectorUI();
        tabButtons.forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-svet-tab') === 'all');
        });
        applyFilter();
      });
    }

    syncSectorUI();
    applyFilter();

    return { searchAll: searchAll };
  }

  // ===========================================================================
  // 28-OBLAST JUDICIAL RADAR MAP OF BULGARIA (GISCO NUTS 2021 x 180 COURTS)
  // ===========================================================================
  function initJudicialMap() {
    var payload = parsePayload();
    var host = document.getElementById('svetJudicialMapHost');
    var legendEl = document.getElementById('svetJudicialMapLegend');
    var detailEl = document.getElementById('svetOblastPanel');
    var titleEl = document.getElementById('svetJudMapTitle');
    var metricBtns = document.querySelectorAll('[data-svet-map-metric]');
    if (!payload || !payload.judicialMap || !host || !detailEl) return;

    var jm = payload.judicialMap;
    var oblasts = jm.oblasts || [];
    var activeMetric = 'redFlags';
    var selectedNuts3 = 'BG411'; // Sofia-grad by default

    var titles = {
      redFlags: 'Радар карта на съдилищата в България — Всички RED флагове по 28 области (180 съдилища)',
      unexplainedRed: 'Радар карта — Необяснени RED флагове (Приоритет ИВСС след Ниво 1 филтър за ЗСРС и пакетно подаване)',
      maxRatio: 'Радар карта на съдилищата — Максимална кратност (× над очакваното при случайност)',
      ratePer10k: 'Радар карта на съдилищата — Нормализиран индекс (RED флагове на 10 000 дела)',
      cases: 'Радар карта на съдилищата — Общ брой разпределени дела в ЕИСС (' + ((payload.universeMeta && payload.universeMeta.yearRange) || '2023–2026') + ')',
    };

    function getVal(ob) {
      return Number(ob[activeMetric] || 0);
    }

    function renderMap() {
      if (titleEl) titleEl.textContent = titles[activeMetric] || titles.redFlags;
      var vals = oblasts.map(getVal);
      var maxV = Math.max.apply(null, vals.concat([1]));
      var useLog = activeMetric === 'redFlags' || activeMetric === 'unexplainedRed' || activeMetric === 'cases';

      var palette =
        activeMetric === 'cases'
          ? ['#eff6ff', '#bfdbfe', '#60a5fa', '#2563eb', '#1e3a8a']
          : activeMetric === 'maxRatio'
          ? ['#fffbeb', '#fde68a', '#f59e0b', '#dc2626', '#991b1b']
          : ['#fef2f2', '#fecaca', '#f87171', '#dc2626', '#991b1b'];

      function colorFor(v) {
        if (v <= 0) return palette[0];
        var n = useLog ? Math.log1p(v) / Math.log1p(maxV) : v / maxV;
        var idx = Math.min(palette.length - 1, Math.max(1, Math.ceil(n * (palette.length - 1))));
        return palette[idx];
      }

      var polys = oblasts
        .map(function (ob) {
          var v = getVal(ob);
          var sel = ob.nuts3 === selectedNuts3 ? 'selected' : '';
          var shortN = String(ob.name || '').replace(' (столица)', ' (гр.)');
          var badgeNum =
            activeMetric === 'redFlags'
              ? ob.redFlags > 0
                ? ob.redFlags + ' RED'
                : '0'
              : activeMetric === 'unexplainedRed'
              ? ob.unexplainedRed > 0
                ? ob.unexplainedRed + ' необ.'
                : '0'
              : activeMetric === 'maxRatio'
              ? ob.maxRatio > 0
                ? '×' + ob.maxRatio
                : '—'
              : activeMetric === 'ratePer10k'
              ? String(ob.ratePer10k).replace('.', ',')
              : fmtInt(ob.cases);
          return (
            '<g data-svet-select-oblast="' +
            esc(ob.nuts3) +
            '">' +
            '<path class="oblast-poly ' +
            sel +
            '" d="' +
            esc(ob.d) +
            '" fill="' +
            colorFor(v) +
            '">' +
            '<title>' +
            esc(ob.name) +
            ' (' +
            esc(ob.nuts3) +
            '): ' +
            ob.courtsCount +
            ' съдилища · ' +
            fmtInt(ob.cases) +
            ' дела · ' +
            ob.redFlags +
            ' RED флага · Макс. ×' +
            ob.maxRatio +
            '</title></path>' +
            '<text class="oblast-lbl" x="' +
            ob.cx +
            '" y="' +
            (Number(ob.cy) - 2) +
            '">' +
            esc(shortN) +
            '</text>' +
            '<text class="oblast-sub-lbl" x="' +
            ob.cx +
            '" y="' +
            (Number(ob.cy) + 11) +
            '">' +
            esc(badgeNum) +
            '</text>' +
            '</g>'
          );
        })
        .join('');

      host.innerHTML =
        '<svg class="bg-map-svg" viewBox="' +
        esc(jm.viewBox) +
        '" role="img" aria-label="Интерактивна радар карта на съдилищата по 28 области в България">' +
        polys +
        '</svg>';

      if (legendEl) {
        var maxStr =
          activeMetric === 'maxRatio'
            ? '×' + maxV
            : activeMetric === 'cases'
            ? fmtInt(maxV) + ' дела'
            : activeMetric === 'ratePer10k'
            ? String(maxV).replace('.', ',') + ' / 10к'
            : maxV + ' RED';
        legendEl.innerHTML =
          '<span>0</span>' +
          palette
            .map(function (c) {
              return '<i class="atlas-swatch" style="background:' + c + ';"></i>';
            })
            .join('') +
          '<span>Макс: ' +
          esc(maxStr) +
          '</span>';
      }

      renderSelectedOblastCard();
    }

    function renderSelectedOblastCard() {
      var ob =
        oblasts.find(function (x) {
          return x.nuts3 === selectedNuts3;
        }) || oblasts[0];
      if (!ob) return;

      var topCourts = (ob.courts || []).slice(0, 6);
      var topFlags = (ob.topFlags || []).slice(0, 4);

      detailEl.innerHTML =
        '<div class="svet-ob-head">' +
        '<div><div class="kpi-label">' +
        esc(ob.nuts3) +
        ' · ' +
        esc(ob.nuts2Name) +
        '</div><h3>Област ' +
        esc(ob.name) +
        '</h3></div>' +
        '<button type="button" class="btn btn-dark" style="padding:5px 10px;font-size:11.5px;" data-svet-open-oblast="' +
        esc(ob.nuts3) +
        '">Пълно досие &rarr;</button>' +
        '</div>' +
        '<div class="svet-ob-kpis">' +
        '<div><span>Съдилища</span><strong>' +
        fmtInt(ob.courtsCount) +
        '</strong></div>' +
        '<div><span>Дела (ЕИСС)</span><strong>' +
        fmtInt(ob.cases) +
        '</strong></div>' +
        '<div><span>RED (Необясн.)</span><strong style="color:var(--crimson);">' +
        fmtInt(ob.redFlags) +
        ' (' +
        fmtInt(ob.unexplainedRed || 0) +
        ')</strong></div>' +
        '<div><span>Макс. кратност</span><strong style="color:var(--crimson);">' +
        (ob.maxRatio > 0 ? '×' + String(ob.maxRatio).replace('.', ',') : '—') +
        '</strong></div>' +
        '</div>' +
        '<div class="svet-ob-subhead">Водещи съдилища в областта (' +
        ob.courts.length +
        ' общо):</div>' +
        '<div class="svet-ob-courts">' +
        topCourts
          .map(function (c) {
            return (
              '<div class="svet-ob-court-row">' +
              '<span class="c-name">' +
              esc(c.name) +
              '</span>' +
              '<span class="mono c-stat">' +
              fmtInt(c.cases) +
              ' дела · <b style="color:' +
              (c.red > 0 ? 'var(--crimson)' : 'var(--ink-muted)') +
              ';">' +
              c.red +
              ' RED</b></span></div>'
            );
          })
          .join('') +
        '</div>' +
        '<div class="svet-ob-subhead">Топ концентрации Страна &rarr; Съдия (клик за верига):</div>' +
        (topFlags.length
          ? '<div class="svet-ob-flags">' +
            topFlags
              .map(function (tf) {
                return (
                  '<button type="button" class="svet-ob-flag-btn" data-svet-open-judge="' +
                  esc(tf.judge) +
                  '">' +
                  '<div class="f-top"><strong>' +
                  esc(tf.party) +
                  '</strong><span class="mono f-mult">×' +
                  Number(tf.ratio).toFixed(2).replace('.', ',') +
                  ' (' +
                  tf.k +
                  '/' +
                  tf.n +
                  ')</span></div>' +
                  '<div class="f-meta">' +
                  esc(tf.tierShort || '') +
                  ' · ' +
                  esc(tf.court) +
                  ' · Съдия: ' +
                  esc(tf.judge) +
                  (tf.distinctDays ? ' · ' + tf.distinctDays + ' д./' + tf.distinctMonths + ' м.' : '') +
                  '</div></button>'
                );
              })
              .join('') +
            '</div>'
          : '<div class="muted" style="font-size:12px;padding:6px 0;">Няма RED флагове при праг q &lt; 0,01 в тази област.</div>');
    }

    host.addEventListener('click', function (ev) {
      var g = ev.target && ev.target.closest ? ev.target.closest('[data-svet-select-oblast]') : null;
      if (!g) return;
      selectedNuts3 = g.getAttribute('data-svet-select-oblast') || selectedNuts3;
      renderMap();
    });

    metricBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeMetric = btn.getAttribute('data-svet-map-metric') || 'redFlags';
        metricBtns.forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        renderMap();
      });
    });

    renderMap();
  }

  // ===========================================================================
  // MREZHATA-GRADE FORENSIC JUDICIAL NETWORK GRAPH & 8-HOP SHORTEST-PATH v3.0
  // Full Visual & Functional Parity with NAsvetlo МРЕЖАТА (mrezhata_engine.js):
  //   - Obsidian #060911 / Archival #f7f5f0 World-Space Dot-Grid Stage
  //   - 4 Animated Layouts (Force-Clustered Physics, Concentric/Ego Radial,
  //     8-Tier Judicial Stratified Chain, 6-Box Judicial Sector Matrix)
  //   - High-DPI Geometric Node Polygons + Inner Vector Icons + Risk Gauge Arcs
  //     + Multi-Cluster Brandes Bridge Dashed Halos + Pinned Markers
  //   - Curved Parallel Quadratic Bezier Edges + Arrowheads + Flow Particles
  //   - 2D AABB Collision-Free Smart Screen-Space Pill Labels
  //   - Dedicated 186x122 Radar Minimap + Glass Hover Tooltip + Telemetry Bar
  //   - 4-Layer Slide-Over Judicial Forensic Inspector + Multi-Hop Connectivity
  //   - Synced Sortable Master Judicial Registry Table + Fullscreen (F / Esc)
  // ===========================================================================
  function initJudicialNetworkGraph(drawerApi) {
    var payload = parsePayload() || {};
    var nd = payload.networkData || {};
    var panel = document.getElementById('svetGraphPanel');
    var shell = document.getElementById('svetGraphShell');
    var canvasWrap = document.getElementById('svetGraphCanvasWrap');
    var canvas = document.getElementById('svetNetworkCanvas');
    var minimapCanvas = document.getElementById('svetMinimapCanvas');
    var tip = document.getElementById('svetGraphTooltip');
    var statsBox = document.getElementById('svetGraphStatsBox');
    var connectivityBox = document.getElementById('svetConnectivityBox');
    var nodeListEl = document.getElementById('svetGraphNodeList');
    var presetSel = document.getElementById('svetGraphPresetSelect');
    var oblastSel = document.getElementById('svetGraphOblastSelect');
    var edgeKindSel = document.getElementById('svetEdgeKindSelect');
    var sizeMetricSel = document.getElementById('svetSizeMetricSelect');
    var riskSlider = document.getElementById('svetRiskSlider');
    var riskValEl = document.getElementById('svetRiskVal');
    var btnResetFilters = document.getElementById('svetBtnResetFilters');
    var nodeSearchInp = document.getElementById('svetGraphNodeSearch');
    var nodeSearchAc = document.getElementById('svetNodeSearchAc');
    var typeFilterWrap = document.getElementById('svetGraphTypeFilters');
    var typeFilterBtns = typeFilterWrap ? typeFilterWrap.querySelectorAll('.svet-type-chip[data-svet-node-type]') : [];
    var hopPills = document.querySelectorAll('.svet-hop-pill[data-svet-hop]');
    var layoutBtns = panel ? panel.querySelectorAll('[data-svet-layout], [data-pro-layout]') : [];
    var btnTogglePathPanel = document.getElementById('svetTogglePathPanelBtn');
    var pathPanelEl = document.getElementById('svetPathPanel');
    var btnCanvasTheme = document.getElementById('svetToggleCanvasThemeBtn');
    var btnZoomIn = document.getElementById('svetZoomInBtn');
    var btnZoomOut = document.getElementById('svetZoomOutBtn');
    var btnHopCycle = document.getElementById('svetHopCycleBtn');
    var btnTogglePhysics = document.getElementById('svetTogglePhysicsBtn');
    var btnRelayout = document.getElementById('svetBtnRelayout');
    var btnResetZoom = document.getElementById('svetBtnResetZoom');
    var btnExportPng = document.getElementById('svetBtnExportPng');
    var btnExportJson = document.getElementById('svetBtnExportJson');
    var btnFullscreen = document.getElementById('svetBtnFullscreen');
    var pathFromInp = document.getElementById('svetPathFromInput');
    var pathFromAc = document.getElementById('svetPathFromAc');
    var pathToInp = document.getElementById('svetPathToInput');
    var pathToAc = document.getElementById('svetPathToAc');
    var btnFindPath = document.getElementById('svetBtnFindPath');
    var btnPathDemo = document.getElementById('svetBtnPathDemo');
    var btnClearPath = document.getElementById('svetBtnClearPath');
    var pathBox = document.getElementById('svetPathResultBox');
    var chainPresetChips = document.querySelectorAll('.svet-chain-preset-chip[data-svet-path-from][data-svet-path-to]');

    // Inspector & Master Table elements
    var inspector = document.getElementById('svetGraphInspector');
    var inspectorBadge = document.getElementById('svetInspectorBadge');
    var inspectorCloseBtn = document.getElementById('svetInspectorCloseBtn');
    var inspectorTitle = document.getElementById('svetInspectorTitle');
    var inspectorMeta = document.getElementById('svetInspectorMeta');
    var inspectorConnList = document.getElementById('svetInspectorConnectionsList');
    var inspectorActionsWrap = document.getElementById('svetInspectorActionsWrap');
    var tableSearchInp = document.getElementById('svetGraphTableSearch');
    var tableSortSel = document.getElementById('svetGraphTableSort');
    var tableTbody = document.getElementById('svetGraphMasterTbody');
    var tableCountPill = document.getElementById('svetGraphTableCount');

    // KPI Tiles
    var kpiCasesEl = document.getElementById('svetKpiCases');
    var kpiJudgesEl = document.getElementById('svetKpiJudges');
    var kpiNodesEl = document.getElementById('svetKpiNodes');
    var kpiEdgesEl = document.getElementById('svetKpiEdges');
    var kpiBridgesEl = document.getElementById('svetKpiBridges');
    var kpiCompEl = document.getElementById('svetKpiComp');

    if (!panel || !canvas || !presetSel || !canvas.getContext) return null;

    var ctx = canvas.getContext('2d');
    var minimapCtx = minimapCanvas && minimapCanvas.getContext ? minimapCanvas.getContext('2d') : null;
    var PROSECUTOR_RE = /ДАНС|МВР|ПРОКУРАТУРА|СДВР|ГДГП|ГРАНИЧНА ПОЛИЦИЯ|ОДМВР|ТДНС|НАП\b|КПК\b|КПКОНПИ|АДФИ|СМЕТНА ПАЛАТА|КЗК/i;
    var ALL_NODE_TYPES = ['eiss_case', 'court', 'judge', 'lawyer', 'party', 'prosecutor', 'official', 'case_cluster'];

    var courtToNuts3 = {};
    var oblastByNuts3 = {};
    ((payload.judicialMap && payload.judicialMap.oblasts) || []).forEach(function (ob) {
      oblastByNuts3[ob.nuts3] = ob;
      (ob.courts || []).forEach(function (c) {
        if (c && c.name) courtToNuts3[norm(c.name)] = ob.nuts3;
      });
    });

    var hubJudgesSet = {};
    (nd.multiFlagHubs || []).forEach(function (h) {
      if (h && h.judge && !isExcludedName(h.judge)) hubJudgesSet[norm(h.judge)] = h;
    });

    var TYPE_META = {
      eiss_case: {
        col: '#db2777',
        color: '#db2777',
        glow: 'rgba(219, 39, 119, 0.40)',
        label: 'Съдебно дело (ЕИСС/ВАС/КАНД)',
        short: 'ДЕЛО ЕИСС',
        chipBase: 'Дела',
        shape: 'diamond',
        tier: 3,
        radius: 9.5,
      },
      court: {
        col: '#2563eb',
        color: '#2563eb',
        glow: 'rgba(37, 99, 235, 0.38)',
        label: 'Съд / Съдебна инстанция',
        short: 'СЪД',
        chipBase: 'Съдилища',
        shape: 'shield',
        tier: 0,
        radius: 12.5,
      },
      prosecutor: {
        col: '#9333ea',
        color: '#9333ea',
        glow: 'rgba(147, 51, 234, 0.38)',
        label: 'Прокуратура / Орган / АДФИ',
        short: 'ОРГАН / ПРБ',
        chipBase: 'Прокуратура/Органи',
        shape: 'pentagon',
        tier: 1,
        radius: 10.5,
      },
      judge: {
        col: '#7c3aed',
        color: '#7c3aed',
        glow: 'rgba(124, 58, 237, 0.42)',
        label: 'Съдия / Магистрат',
        short: 'СЪДИЯ',
        chipBase: 'Съдии',
        shape: 'octagon',
        tier: 2,
        radius: 10.5,
      },
      lawyer: {
        col: '#0891b2',
        color: '#0891b2',
        glow: 'rgba(8, 145, 178, 0.38)',
        label: 'Адвокат / Кантора (Модул J3)',
        short: 'КАНТОРА',
        chipBase: 'Кантори',
        shape: 'square',
        tier: 4,
        radius: 9.5,
      },
      party: {
        col: '#e11d48',
        color: '#e11d48',
        glow: 'rgba(225, 29, 72, 0.38)',
        label: 'Фирма / Страна по дело (ЕИК)',
        short: 'ФИРМА / ЕИК',
        chipBase: 'Фирми',
        shape: 'hexagon',
        tier: 5,
        radius: 9.5,
      },
      official: {
        col: '#d97706',
        color: '#d97706',
        glow: 'rgba(217, 119, 6, 0.38)',
        label: 'Публично лице (КПК Табл. 9)',
        short: 'ЗПК ЛИЦЕ',
        chipBase: 'ЗПК лица',
        shape: 'ring',
        tier: 6,
        radius: 10.0,
      },
      case_cluster: {
        col: '#059669',
        color: '#059669',
        glow: 'rgba(5, 150, 105, 0.40)',
        label: 'Многогодишен рецидив / EPPO',
        short: 'РЕЦИДИВ / EPPO',
        chipBase: 'Рецидиви',
        shape: 'pentagon',
        tier: 7,
        radius: 9.5,
      },
    };

    var EDGE_META = {
      eiss_case: { label: 'Търговско / Гражданско дело (ЕИСС)', color: '#ec4899', dashed: false },
      kzk_vas: { label: 'ВАС IV отд. / КЗК преписка', color: '#06b6d4', dashed: false },
      adfi_kand: { label: 'КАНД / АДФИ наказателно постановление', color: '#10b981', dashed: false },
      unexplained_red: { label: 'Необяснена RED концентрация (q < 0,01)', color: '#ef4444', dashed: false },
      lawyer_judge: { label: 'Адвокат → Съдия / Модул J3', color: '#38bdf8', dashed: true },
      lawyer: { label: 'Процесуално представителство', color: '#38bdf8', dashed: true },
      conflict_official: { label: 'Свързаност КПК Табл. 9 / ЗПК', color: '#f59e0b', dashed: true },
      zsrs_duty: { label: 'Прокуратура / ДАНС / МВР (ЗСРС)', color: '#a855f7', dashed: true },
      multi_year: { label: 'Многогодишен рецидив / EPPO', color: '#22c55e', dashed: false },
      court_judge: { label: 'Съд → Съдия-докладчик', color: '#6366f1', dashed: false },
      path_highlight: { label: 'Открита BFS верига', color: '#f59e0b', dashed: false },
    };

    var CLUSTER_KEYS = [
      'COMMERCIAL_DISPUTES',
      'VAS_KZK_PROCUREMENT',
      'JUDICIAL_HUBS_J3',
      'ADFI_PENALTIES',
      'POLITICAL_KPK',
      'SECURITY_EPPO',
    ];

    var CLUSTER_META = {
      COMMERCIAL_DISPUTES: { title: 'Търговски дела (ТД/ВТД) & ЗОП', short: 'ТЪРГОВСКИ СПОРОВЕ · ТД', color: '#f97316' },
      VAS_KZK_PROCUREMENT: { title: 'ВАС IV отд. & КЗК обжалвания', short: 'ВАС IV ОТД. & КЗК', color: '#06b6d4' },
      JUDICIAL_HUBS_J3: { title: 'Съдийски хъбове & Модул J3', short: 'СЪДИЙСКИ ХЪБОВЕ & J3', color: '#8b5cf6' },
      ADFI_PENALTIES: { title: 'КАНД дела & АДФИ санкции', short: 'КАНД & АДФИ САНКЦИИ', color: '#10b981' },
      POLITICAL_KPK: { title: 'КПК Табл. 9 & Свързани политици', short: 'КПК ТАБЛ. 9 · ВЛАСТ', color: '#eab308' },
      SECURITY_EPPO: { title: 'Прокуратура, ЗСРС & EPPO', short: 'ПРОКУРАТУРА · ЗСРС · EPPO', color: '#ec4899' },
    };

    var STRATIFIED_HEADERS = [
      { tier: 0, type: 'court', title: 'СЪДИЛИЩА (ЕИСС)', color: '#2563eb' },
      { tier: 1, type: 'prosecutor', title: 'ОРГАНИ / ПРБ / АДФИ', color: '#9333ea' },
      { tier: 2, type: 'judge', title: 'СЪДИИ & ХЪБОВЕ', color: '#7c3aed' },
      { tier: 3, type: 'eiss_case', title: 'СЪДЕБНИ ДЕЛА', color: '#db2777' },
      { tier: 4, type: 'lawyer', title: 'КАНТОРИ (МОДУЛ J3)', color: '#0891b2' },
      { tier: 5, type: 'party', title: 'ФИРМИ / СТРАНИ (ЕИК)', color: '#e11d48' },
      { tier: 6, type: 'official', title: 'ПОЛИТИЦИ (КПК)', color: '#d97706' },
      { tier: 7, type: 'case_cluster', title: 'РЕЦИДИВИ / EPPO', color: '#059669' },
    ];

    var clusterCenters = {};
    var clusterOrbRadius = 390;
    for (var cki = 0; cki < CLUSTER_KEYS.length; cki++) {
      var cAng = (cki / CLUSTER_KEYS.length) * Math.PI * 2 - Math.PI / 2;
      clusterCenters[CLUSTER_KEYS[cki]] = {
        x: Math.cos(cAng) * clusterOrbRadius,
        y: Math.sin(cAng) * clusterOrbRadius * 0.80,
      };
    }

    var activeTypes = {};
    ALL_NODE_TYPES.forEach(function (t) {
      activeTypes[t] = true;
    });

    var state = {
      active: false,
      initialized: false,
      width: 1000,
      height: 720,
      dpr: 1,
      camX: 500,
      camY: 360,
      zoom: 0.76,
      allNodes: [],
      allEdges: [],
      allNodeById: {},
      nodes: [],
      edges: [],
      nodeById: {},
      adjByNode: {},
      incidentByNode: {},
      hopMap: null,
      egoSet: null,
      hovered: null,
      selected: null,
      hopDepth: 0,
      minRisk: 0,
      activeEdgeKind: 'ALL',
      sizeMetric: 'centrality',
      searchQuery: '',
      canvasDark: true,
      layoutMode: 'cluster', // 'cluster' (force) | 'radial' | 'stratified' | 'matrix'
      physicsPaused: false,
      alpha: 0.95,
      pulsePhase: 0,
      matrixBoxes: [],
      pathNodeSet: null,
      pathEdgeSet: null,
      pathSequence: null,
      minimapMeta: { x: 14, y: 560, w: 186, h: 122, minX: -700, maxX: 700, minY: -600, maxY: 600, scale: 0.1, ox: 93, oy: 61 },
      topoMetrics: null,
      isFullscreen: false,
      morph: null,
      camAnim: null,
      dragging: null,
      panning: false,
      minimapPanning: false,
      dragMoved: false,
      downX: 0,
      downY: 0,
      panOriginX: 0,
      panOriginY: 0,
      raf: 0,
    };

    function getSvgGlyphHtml(type, size) {
      var sz = size || 13;
      var m = TYPE_META[type] || TYPE_META.party;
      var c = m.color;
      if (type === 'eiss_case') {
        return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,1.2 14.8,8 8,14.8 1.2,8" fill="' + c + '" fill-opacity="0.24" stroke="' + c + '" stroke-width="1.6"/></svg>';
      }
      if (type === 'court') {
        return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5L13.5 3.8V8.2C13.5 11.4 11.1 13.7 8 14.8C4.9 13.7 2.5 11.4 2.5 8.2V3.8L8 1.5Z" fill="' + c + '" fill-opacity="0.24" stroke="' + c + '" stroke-width="1.6"/></svg>';
      }
      if (type === 'judge') {
        return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 16 16" aria-hidden="true"><polygon points="5.2,1.5 10.8,1.5 14.5,5.2 14.5,10.8 10.8,14.5 5.2,14.5 1.5,10.8 1.5,5.2" fill="' + c + '" fill-opacity="0.24" stroke="' + c + '" stroke-width="1.6"/></svg>';
      }
      if (type === 'lawyer') {
        return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.4" fill="' + c + '" fill-opacity="0.24" stroke="' + c + '" stroke-width="1.6"/></svg>';
      }
      if (type === 'official') {
        return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="' + c + '" fill-opacity="0.22" stroke="' + c + '" stroke-width="1.6"/><circle cx="8" cy="8" r="2.2" fill="' + c + '"/></svg>';
      }
      if (type === 'prosecutor' || type === 'case_cluster') {
        return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,1.2 14.5,6 12,14 4,14 1.5,6" fill="' + c + '" fill-opacity="0.26" stroke="' + c + '" stroke-width="1.6"/></svg>';
      }
      return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,1.5 14,5 14,11 8,14.5 2,11 2,5" fill="' + c + '" fill-opacity="0.24" stroke="' + c + '" stroke-width="1.6"/></svg>';
    }

    function classifyPartyType(name) {
      return PROSECUTOR_RE.test(String(name || '')) ? 'prosecutor' : 'party';
    }

    function fmtMetricShort(n) {
      var m = n.meta || {};
      if (m.procEurM && m.procEurM > 0) return fmtEur(m.procEurM * 1e6);
      if (m.totalEurM && m.totalEurM > 0) return fmtEur(m.totalEurM * 1e6);
      if (m.ratio && m.ratio > 0) return '×' + Number(m.ratio).toFixed(2).replace('.', ',');
      if (m.fineAmount) return sanitizeText(m.fineAmount);
      return '—';
    }

    function openNodeDossier(n) {
      if (!n || !drawerApi) return;
      var m = n.meta || {};
      if (n.type === 'eiss_case') {
        if (m.judge && !isExcludedName(m.judge)) drawerApi.openJudge(m.judge);
        else if (m.eik) drawerApi.openCompany(m.eik);
        else if (m.nuts3) drawerApi.openOblast(m.nuts3);
        else if (m.caseUrl) window.open(m.caseUrl, '_blank', 'noopener,noreferrer');
      } else if (n.type === 'judge' && m.judge && !isExcludedName(m.judge)) {
        drawerApi.openJudge(m.judge);
      } else if (n.type === 'official' && (m.slug || m.name) && !isExcludedName(m.name || '')) {
        drawerApi.openOfficial(m.slug || m.name);
      } else if (m.recordId) {
        drawerApi.openRecord(m.recordId);
      } else if (m.eik) {
        drawerApi.openCompany(m.eik);
      } else if (n.type === 'court' && m.nuts3) {
        drawerApi.openOblast(m.nuts3);
      } else if (m.party) {
        drawerApi.openCompany(m.party);
      }
    }

    function nodeOpenAttrs(n) {
      var m = n.meta || {};
      if (n.type === 'eiss_case') {
        if (m.judge && !isExcludedName(m.judge)) return 'data-svet-open-judge="' + esc(m.judge) + '"';
        if (m.eik) return 'data-svet-open-company="' + esc(m.eik) + '"';
        if (m.nuts3) return 'data-svet-open-oblast="' + esc(m.nuts3) + '"';
      }
      if (n.type === 'judge' && m.judge && !isExcludedName(m.judge)) {
        return 'data-svet-open-judge="' + esc(m.judge) + '"';
      }
      if (n.type === 'official' && (m.slug || m.name) && !isExcludedName(m.name || '')) {
        return 'data-svet-open-official="' + esc(m.slug || m.name) + '"';
      }
      if (m.recordId) {
        return 'data-svet-open-record="' + esc(m.recordId) + '"';
      }
      if (m.eik) {
        return 'data-svet-open-company="' + esc(m.eik) + '"';
      }
      if (n.type === 'court' && m.nuts3) {
        return 'data-svet-open-oblast="' + esc(m.nuts3) + '"';
      }
      // Fallback via direct incident neighbors (ensures 100% of lawyers/prosecutors/unmapped nodes open full dossier)
      var inc = (state.incidentByNode && state.incidentByNode[n.id]) || [];
      for (var i = 0; i < inc.length; i++) {
        var other = inc[i].sourceNode === n ? inc[i].targetNode : inc[i].sourceNode;
        if (!other || isExcludedName(other.label)) continue;
        var om = other.meta || {};
        if (other.type === 'judge' && om.judge && !isExcludedName(om.judge)) {
          return 'data-svet-open-judge="' + esc(om.judge) + '"';
        }
        if (other.type === 'official' && (om.slug || om.name) && !isExcludedName(om.name || '')) {
          return 'data-svet-open-official="' + esc(om.slug || om.name) + '"';
        }
        if (om.eik) return 'data-svet-open-company="' + esc(om.eik) + '"';
        if (om.nuts3) return 'data-svet-open-oblast="' + esc(om.nuts3) + '"';
      }
      return '';
    }

    function screenToWorld(sx, sy) {
      return {
        x: (sx - state.camX) / state.zoom,
        y: (sy - state.camY) / state.zoom,
      };
    }

    function worldToScreen(wx, wy) {
      return {
        x: wx * state.zoom + state.camX,
        y: wy * state.zoom + state.camY,
      };
    }

    function recomputeNodeRadii() {
      var maxAmt = 1;
      var maxDeg = 1;
      for (var i = 0; i < state.allNodes.length; i++) {
        var an = state.allNodes[i];
        if ((an.amountWeight || 0) > maxAmt) maxAmt = an.amountWeight;
        if ((an.degree || 0) > maxDeg) maxDeg = an.degree;
      }
      for (var j = 0; j < state.allNodes.length; j++) {
        var n = state.allNodes[j];
        var t = 0.25;
        if (state.sizeMetric === 'centrality') {
          t = (n.centralityScore || 0) / 100;
        } else if (state.sizeMetric === 'amount') {
          t = (n.amountWeight || 0) > 0 ? Math.log1p(n.amountWeight) / Math.log1p(maxAmt) : 0.12;
        } else if (state.sizeMetric === 'risk') {
          t = Math.max(0, ((n.riskScore || 50) - 40) / 60);
        } else if (state.sizeMetric === 'degree') {
          t = Math.log1p(n.degree || 0) / Math.log1p(maxDeg);
        }
        var base = n.type === 'eiss_case' ? 7.8 : n.type === 'court' ? 10.2 : 8.8;
        if (n.isHub) base += 2.2;
        n.radius = base + Math.max(0, Math.min(1, t)) * 12.8;
      }
    }

    function recomputeHopSet() {
      if (!state.selected || !state.hopDepth || !state.allNodeById[state.selected.id]) {
        state.hopMap = null;
        state.egoSet = null;
        return;
      }
      var PRO = window.NASVETLO_GRAPH_PRO;
      var maxH = state.hopDepth >= 50 ? 24 : state.hopDepth;
      if (PRO && PRO.computeHopNeighborhood) {
        var bfs = PRO.computeHopNeighborhood(state.allNodes, state.allEdges, state.selected.id, maxH);
        state.hopMap = bfs.hopByNode || {};
        state.egoSet = state.hopMap;
      } else {
        var hm = {};
        hm[state.selected.id] = 0;
        state.hopMap = hm;
        state.egoSet = hm;
      }
    }

    function isNodeVisible(n) {
      if (!n || isExcludedName(n.label)) return false;
      if (state.pathNodeSet && state.pathNodeSet[n.id]) return true;
      if (state.egoSet && state.egoSet[n.id] === undefined) return false;
      if (activeTypes[n.type] === false) return false;
      if ((n.riskScore || 0) < state.minRisk) return false;
      if (state.searchQuery) {
        var q = state.searchQuery;
        var m = n.meta || {};
        var hay = norm([n.label, m.eik || '', m.caseNo || '', m.courtName || '', m.institution || ''].join(' '));
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }

    function isEdgeVisible(e) {
      if (state.pathEdgeSet && (state.pathEdgeSet[e.source + '->' + e.target] || state.pathEdgeSet[String(e.idx)])) return true;
      if (state.activeEdgeKind !== 'ALL' && e.kind !== state.activeEdgeKind) return false;
      return isNodeVisible(e.sourceNode) && isNodeVisible(e.targetNode);
    }

    // -------------------------------------------------------------------------
    // Floating Glass Hover Tooltip (Exact Mrezhata Standard)
    // -------------------------------------------------------------------------
    function updateHoverTooltip(n, clientX, clientY) {
      if (!tip) return;
      if (!n || state.dragging || state.panning || clientX === undefined) {
        tip.hidden = true;
        return;
      }
      var tm = TYPE_META[n.type] || TYPE_META.party;
      var cm = CLUSTER_META[n.cluster] || { title: tm.label };
      var m = n.meta || {};
      var hostEl = shell || canvasWrap || panel;
      var rect = hostEl.getBoundingClientRect();
      var tx = clientX - rect.left + 16;
      var ty = clientY - rect.top + 16;
      if (tx + 286 > state.width) tx = clientX - rect.left - 290;
      if (ty + 178 > state.height) ty = clientY - rect.top - 182;

      var subTxt = m.eik
        ? 'ЕИК ' + esc(m.eik)
        : m.courtName || m.court
          ? esc(m.courtName || m.court)
          : m.institution
            ? esc(m.institution)
            : '';

      tip.style.left = Math.max(10, tx) + 'px';
      tip.style.top = Math.max(10, ty) + 'px';
      tip.innerHTML =
        '<div class="tt-head">' +
          '<span class="tt-type" style="color:' + tm.color + ';">' + getSvgGlyphHtml(n.type, 12) + ' ' + esc(tm.short) + '</span>' +
          '<span class="tt-cluster">' + esc(cm.title) + '</span>' +
        '</div>' +
        '<div class="tt-title">' + esc(n.label) + '</div>' +
        (subTxt ? '<div class="tt-sub">' + subTxt + '</div>' : '') +
        '<div class="tt-metrics">' +
          '<div><span>РИСК</span><strong style="color:' + ((n.riskScore || 0) >= 80 ? '#ef4444' : '#f59e0b') + ';">' + (n.riskScore || 65) + '/100</strong></div>' +
          '<div><span>ЦЕНТР.</span><strong>' + (n.centralityScore || 0) + '</strong></div>' +
          '<div><span>ВРЪЗКИ</span><strong>' + (n.degree || 0) + '</strong></div>' +
          '<div><span>ОБЕМ/КР.</span><strong>' + esc(fmtMetricShort(n)) + '</strong></div>' +
        '</div>' +
        '<div class="tt-hint">Клик: 4-слоен съдебен паспорт · Двоен клик: досие · Влачене: закачане</div>';
      tip.hidden = false;
    }

    // -------------------------------------------------------------------------
    // 4-Layer Slide-Over Judicial Forensic Inspector & Multi-Hop Explorer
    // -------------------------------------------------------------------------
    function renderInspectorAndConnectivity(n) {
      if (!n || !state.allNodeById[n.id]) {
        if (inspector) {
          inspector.classList.remove('is-open');
          inspector.setAttribute('aria-hidden', 'true');
        }
        if (connectivityBox) {
          connectivityBox.hidden = true;
          connectivityBox.innerHTML = '';
        }
        return;
      }

      var tm = TYPE_META[n.type] || TYPE_META.party;
      var m = n.meta || {};
      var inc = state.incidentByNode[n.id] || [];
      var PRO = window.NASVETLO_GRAPH_PRO;
      var bfs = PRO && PRO.computeHopNeighborhood
        ? PRO.computeHopNeighborhood(state.nodes, state.edges, n.id, 8)
        : { hopByNode: {}, byHop: {}, totalReached: 1, maxReachedHop: 0 };

      if (inspectorBadge) {
        inspectorBadge.innerHTML = getSvgGlyphHtml(n.type, 13) + ' <span>' + esc(tm.label) + '</span>';
        inspectorBadge.style.borderColor = tm.color;
        inspectorBadge.style.color = tm.color;
      }
      if (inspectorTitle) {
        inspectorTitle.textContent = n.label;
      }

      // Summarize neighbor categories for 4 Judicial Forensic Layers
      var relCases = [];
      var relCourts = [];
      var relJudges = [];
      var relLawyers = [];
      var relParties = [];
      var relOfficials = [];
      inc.forEach(function (e) {
        var other = e.sourceNode === n ? e.targetNode : e.sourceNode;
        if (!other || isExcludedName(other.label)) return;
        if (other.type === 'eiss_case' && relCases.indexOf(other.label) === -1) relCases.push(other.label);
        else if (other.type === 'court' && relCourts.indexOf(other.label) === -1) relCourts.push(other.label);
        else if (other.type === 'judge' && relJudges.indexOf(other.label) === -1) relJudges.push(other.label);
        else if (other.type === 'lawyer' && relLawyers.indexOf(other.label) === -1) relLawyers.push(other.label);
        else if (other.type === 'official' && relOfficials.indexOf(other.label) === -1) relOfficials.push(other.label);
        else if ((other.type === 'party' || other.type === 'prosecutor') && relParties.indexOf(other.label) === -1) relParties.push(other.label);
      });

      var clusterChips = (n.allClusters || [n.cluster]).map(function (ck) {
        var cm = CLUSTER_META[ck] || { title: ck, color: '#64748b' };
        return '<span class="insp-cluster-chip" style="border-color:' + cm.color + '55;color:' + cm.color + ';">' + esc(cm.title) + '</span>';
      }).join('');

      var badges = [];
      if (n.isHub) badges.push('Мулти-флагов съдийски хъб (Ниво 3)');
      if (n.isBridge) badges.push('Brandes мулти-клъстерен мост');
      if (m.kzkDossierNo) badges.push(m.kzkDossierNo);
      if (m.violatedArticle) badges.push(m.violatedArticle);

      var metaHtml =
        '<div class="insp-subrow">' +
          clusterChips +
          (m.eik ? '<span class="insp-eik-chip">ЕИК ' + esc(m.eik) + '</span>' : '') +
          (m.courtName || m.court ? '<span class="insp-eik-chip">' + esc(m.courtName || m.court) + '</span>' : '') +
        '</div>' +
        '<div class="insp-kpi-strip">' +
          '<div class="insp-kpi"><span>РИСК ИНДЕКС</span><strong style="color:' + ((n.riskScore || 0) >= 80 ? '#ef4444' : '#d97706') + ';">' + (n.riskScore || 68) + '/100</strong></div>' +
          '<div class="insp-kpi"><span>ЦЕНТРАЛНОСТ</span><strong>' + (n.centralityScore || 0) + '/100</strong></div>' +
          '<div class="insp-kpi"><span>BRANDES МОСТ</span><strong>' + Number(n.betweenness || 0).toFixed(2) + '</strong></div>' +
          '<div class="insp-kpi"><span>КРАТНОСТ / ОБЕМ</span><strong>' + esc(fmtMetricShort(n)) + '</strong></div>' +
        '</div>' +
        '<div class="insp-ego-bar">' +
          '<span class="insp-ego-label">ИЗОЛАЦИЯ:</span>' +
          '<button type="button" class="mrezha-ego-btn' + (state.hopDepth === 0 ? ' is-active' : '') + '" data-svet-insp-ego="0">Цял</button>' +
          '<button type="button" class="mrezha-ego-btn' + (state.hopDepth === 1 ? ' is-active' : '') + '" data-svet-insp-ego="1">1-хоп</button>' +
          '<button type="button" class="mrezha-ego-btn' + (state.hopDepth === 2 ? ' is-active' : '') + '" data-svet-insp-ego="2">2-хопа</button>' +
          '<button type="button" class="mrezha-ego-btn' + (state.hopDepth === 3 ? ' is-active' : '') + '" data-svet-insp-ego="3">3-хопа</button>' +
          '<button type="button" class="mrezha-ego-btn' + (state.hopDepth === 99 ? ' is-active' : '') + '" data-svet-insp-ego="99">Комп.</button>' +
          '<button type="button" class="insp-path-start-btn" id="svetInspStartPathBtn">Път оттук &rarr;</button>' +
        '</div>';

      if (badges.length) {
        metaHtml += '<div class="insp-badges">' + badges.map(function (b) { return '<span class="insp-badge">' + esc(b) + '</span>'; }).join('') + '</div>';
      }

      if (m.caseUrl) {
        metaHtml += '<a class="insp-eiss-link" href="' + esc(m.caseUrl) + '" target="_blank" rel="noopener noreferrer">Отвори оригиналната преписка в ЕПЕП / ВАС / КЗК &nearr;</a>';
      }

      // 4 Judicial Forensic Layers (Mrezhata Standard)
      metaHtml +=
        '<div class="mrezha-four-layers">' +
          '<div class="mrezha-layer-box is-judicial">' +
            '<div class="layer-hdr"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v18M4 7h16M5 7l-2 7h4l-2-7zm14 0l-2 7h4l-2-7z"/></svg><span>1. СЪДЕБЕН &amp; ЕИСС СЛОЙ (ДЕЛА &middot; КРАТНОСТ &middot; FDR)</span></div>' +
            '<div class="layer-body">' +
              'Съд / Инстанция: <strong>' + esc(m.courtName || m.court || (relCourts.length ? relCourts.slice(0, 2).join('; ') : 'Национален срез ЕИСС')) + '</strong><br>' +
              'Свързани дела в графа: <strong>' + esc(m.caseNo ? m.caseNo : relCases.length ? relCases.slice(0, 3).join('; ') : 'Концентрационен профил ЕИСС') + '</strong>' +
              (m.outcome ? '<div class="layer-mono">Диспозитив / Статус: ' + esc(m.outcome) + '</div>' : '') +
              (m.ratio ? '<div class="layer-mono">Статистическа кратност: ×' + Number(m.ratio).toFixed(2).replace('.', ',') + ' (BH FDR q &lt; 0,01)</div>' : '') +
            '</div>' +
          '</div>' +
          '<div class="mrezha-layer-box is-intermediary">' +
            '<div class="layer-hdr"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg><span>2. ПРОЦЕСУАЛЕН &amp; АДВОКАТСКИ СЛОЙ (МОДУЛ J3 &middot; СЪДИИ)</span></div>' +
            '<div class="layer-body">' +
              'Съдии-докладчици: <strong>' + esc(n.type === 'judge' ? n.label : relJudges.length ? relJudges.slice(0, 3).join(', ') : m.judge || 'Виж преките ребра') + '</strong><br>' +
              'Адвокати / Пълномощници (J3): ' + esc(n.type === 'lawyer' ? n.label : relLawyers.length ? relLawyers.slice(0, 3).join(', ') : 'Няма засечена външна кантора в среза') +
              (m.k && m.nRep ? '<div class="layer-mono">Концентрация представител → съдия: ' + m.k + '/' + m.nRep + ' дела</div>' : '') +
            '</div>' +
          '</div>' +
          '<div class="mrezha-layer-box is-financial">' +
            '<div class="layer-hdr"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg><span>3. ФИНАНСОВ &amp; КОРПОРАТИВЕН СЛОЙ (ЗОП &middot; ЕИК &middot; САНКЦИИ)</span></div>' +
            '<div class="layer-body">' +
              'Страни / Дружества: <strong>' + esc(n.type === 'party' || n.type === 'prosecutor' ? n.label : relParties.length ? relParties.slice(0, 3).join(', ') : '—') + '</strong><br>' +
              'Обществен ресурс по ЗОП: <strong>' + (m.procEurM ? fmtEur(m.procEurM * 1e6) : m.totalEurM ? fmtEur(m.totalEurM * 1e6) : 'Няма пряк ЗОП договор') + '</strong>' +
              (m.fineAmount ? '<div class="layer-mono">АДФИ санкция / НП: ' + esc(m.fineAmount) + '</div>' : '') +
            '</div>' +
          '</div>' +
          '<div class="mrezha-layer-box is-corporate">' +
            '<div class="layer-hdr"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg><span>4. ИНСТИТУЦИОНАЛЕН &amp; КПК СЛОЙ (ТАБЛ. 9 &middot; КОМПОНЕНТА)</span></div>' +
            '<div class="layer-body">' +
              'Свързани публични лица (КПК): <strong>' + esc(n.type === 'official' ? n.label + (m.institution ? ' (' + m.institution + ')' : '') : relOfficials.length ? relOfficials.slice(0, 3).join(', ') : 'Няма пряка декларация в Табл. 9') + '</strong><br>' +
              'Топологичен обхват: <strong>' + bfs.totalReached + ' достижими обекта</strong> (до ' + bfs.maxReachedHop + '-Hop в компонента #' + (n.componentId || 1) + ')' +
            '</div>' +
          '</div>' +
        '</div>';

      if (inspectorMeta) {
        inspectorMeta.innerHTML = metaHtml;
        inspectorMeta.querySelectorAll('[data-svet-insp-ego]').forEach(function (b) {
          b.addEventListener('click', function () {
            syncHopDepthUi(Number(b.getAttribute('data-svet-insp-ego') || 0));
          });
        });
        var startPathBtn = document.getElementById('svetInspStartPathBtn');
        if (startPathBtn) {
          startPathBtn.addEventListener('click', function () {
            if (pathPanelEl) pathPanelEl.hidden = false;
            if (btnTogglePathPanel) btnTogglePathPanel.classList.add('is-active');
            if (pathFromInp) pathFromInp.value = n.label;
            if (pathToInp) pathToInp.focus();
          });
        }
      }

      // Multi-Hop Connectivity Tree (#svetConnectivityBox)
      if (connectivityBox) {
        var attrs = nodeOpenAttrs(n);
        var connHtml =
          '<div class="svet-conn-head" style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">' +
            '<div><strong>Мулти-хопова свързаност (' + bfs.totalReached + ' достижими възела)</strong>' +
            '<div class="mono muted" style="font-size:10.5px;">Централност ' + (n.centralityScore || 0) + '/100 · до ' + bfs.maxReachedHop + '-Hop</div></div>' +
            '<button type="button" class="mrezha-reset-btn" id="svetClearSelectedNodeBtn" style="padding:2px 7px;">Изчисти</button>' +
          '</div>';

        var hopGroups = [
          { title: '1-Hop (Преки)', hops: [1] },
          { title: '2-Hop (Второ ниво)', hops: [2] },
          { title: '3–8 Hop (Верига)', hops: [3, 4, 5, 6, 7, 8] },
        ];
        hopGroups.forEach(function (grp) {
          var ids = [];
          grp.hops.forEach(function (h) {
            if (bfs.byHop && bfs.byHop[h]) ids = ids.concat(bfs.byHop[h]);
          });
          if (!ids.length) return;
          connHtml += '<div class="svet-conn-group" style="margin-top:5px;"><div class="mono muted" style="font-size:10px;font-weight:700;margin-bottom:3px;">' + esc(grp.title) + ' (' + ids.length + ')</div><div style="display:flex;flex-wrap:wrap;gap:4px;">';
          ids.slice(0, 10).forEach(function (nid) {
            var nb = state.nodeById[nid];
            if (!nb || isExcludedName(nb.label)) return;
            var lbl = nb.label.length > 24 ? nb.label.slice(0, 23) + '…' : nb.label;
            connHtml +=
              '<button type="button" class="mrezha-preset-path-btn" data-svet-focus-node-id="' + esc(nb.id) + '" title="' + esc(nb.label) + '" style="display:inline-flex;align-items:center;gap:4px;">' +
                getSvgGlyphHtml(nb.type, 11) +
                '<span>' + esc(lbl) + '</span>' +
              '</button>';
          });
          if (ids.length > 10) {
            connHtml += '<span class="mono muted" style="font-size:10px;align-self:center;">+' + (ids.length - 10) + ' още</span>';
          }
          connHtml += '</div></div>';
        });

        if (attrs) {
          connHtml += '<div style="margin-top:8px;"><button type="button" class="mrezha-path-run-btn" style="width:100%;" ' + attrs + '>Отвори пълното съдебно досие &rarr;</button></div>';
        }
        connectivityBox.innerHTML = connHtml;
        connectivityBox.hidden = false;
      }

      // Clickable Primary Registry Connections List (.mrezha-conn-item)
      if (inspectorConnList) {
        var visConns = inc.filter(function (e) {
          var other = e.sourceNode === n ? e.targetNode : e.sourceNode;
          return other && !isExcludedName(other.label);
        });
        if (!visConns.length) {
          inspectorConnList.innerHTML = '<p class="insp-empty">Няма регистрирани преки ребра в текущия срез.</p>';
        } else {
          inspectorConnList.innerHTML = visConns.slice(0, 24).map(function (e) {
            var other = e.sourceNode === n ? e.targetNode : e.sourceNode;
            var em = EDGE_META[e.kind] || { label: e.kind, color: '#64748b' };
            return (
              '<div class="mrezha-conn-item" data-svet-focus-node-id="' + esc(other.id) + '" tabindex="0">' +
                '<div class="conn-top">' +
                  '<span class="conn-rel" style="color:' + em.color + ';">' + esc(em.label) + '</span>' +
                  '<span class="conn-id">' + esc(e.label || '') + '</span>' +
                '</div>' +
                '<div class="conn-target">' +
                  getSvgGlyphHtml(other.type, 12) +
                  '<span class="conn-name">' + esc(other.label) + '</span>' +
                  '<span class="conn-arrow">&rarr;</span>' +
                '</div>' +
              '</div>'
            );
          }).join('');
        }
      }

      // Action Buttons (Signal Generator + Full Dossier)
      if (inspectorActionsWrap) {
        var openAttrs = nodeOpenAttrs(n);
        inspectorActionsWrap.innerHTML =
          '<button type="button" class="mrezha-signal-btn" id="svetInspOpenSignalBtn">' +
            '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>' +
            '<span>Генерирай институционален сигнал (ИВСС / АДФИ / EPPO)</span>' +
          '</button>' +
          (openAttrs
            ? '<button type="button" class="mrezha-signal-btn" style="margin-top:8px;background:var(--surface-alt);color:var(--ink);border:1px solid var(--border-strong);" ' + openAttrs + '><span>Отвори пълното досие в страничния панел &rarr;</span></button>'
            : '');

        var sigBtn = document.getElementById('svetInspOpenSignalBtn');
        if (sigBtn) {
          sigBtn.addEventListener('click', function () {
            if (typeof window.__svetOpenSignalModal === 'function') {
              window.__svetOpenSignalModal({
                kind: 'graph_node',
                title: tm.short + ' · ' + n.label,
                party: n.type === 'party' || n.type === 'prosecutor' ? n.label : (relParties[0] || n.label),
                eik: m.eik || '',
                court: m.courtName || m.court || relCourts[0] || 'Съдилища в ЕИСС',
                caseKind: m.caseNo || tm.label,
                year: (payload.universeMeta && payload.universeMeta.yearRange) || '2021–2026',
                judge: n.type === 'judge' ? n.label : (m.judge || relJudges[0] || 'По списъка в графа'),
                kn: n.degree + ' верифицирани връзки в графа',
                ratio: m.ratio ? '×' + Number(m.ratio).toFixed(2).replace('.', ',') : 'Brandes C=' + (n.centralityScore || 0) + '/100',
                q: '< 0,01 (BH FDR)',
                daysMonths: 'Топологична компонента (' + bfs.totalReached + ' възела)',
                procEur: Number(m.procEurM || m.totalEurM || 0) * 1e6,
                caseUrl: m.caseUrl || 'https://nasvetlo.website/ot-mrak-kam-svetlina.html#graph',
                summary: m.outcome || m.detail || '',
              });
            } else {
              var quickSig = document.getElementById('svetOpenSignalQuickBtn');
              if (quickSig) quickSig.click();
            }
          });
        }
      }

      if (inspector) {
        inspector.classList.add('is-open');
        inspector.removeAttribute('aria-hidden');
      }
    }

    function syncHopDepthUi(depth) {
      var d = Number(depth || 0);
      state.hopDepth = d;
      if (d > 0 && !state.selected && state.nodes.length) {
        var topNode = state.nodes.slice().sort(function (a, b) {
          return (b.centralityScore || 0) - (a.centralityScore || 0) || (b.degree || 0) - (a.degree || 0);
        })[0];
        state.selected = topNode || null;
      }
      recomputeHopSet();
      hopPills.forEach(function (p) {
        p.classList.toggle('is-active', Number(p.getAttribute('data-svet-hop') || 0) === d);
      });
      if (btnHopCycle) {
        btnHopCycle.classList.toggle('is-active', d > 0);
      }
      if (state.selected) {
        renderInspectorAndConnectivity(state.selected);
      }
      updateTelemetryAndKpis();
      requestRedraw();
    }

    function renderMasterRegistryTableAndNodeList() {
      var visibleAll = state.allNodes.filter(isNodeVisible);
      // 1. Keep hidden compatibility #svetGraphNodeList populated for instant DOM/test access
      if (nodeListEl) {
        var sortedCompat = visibleAll
          .slice()
          .sort(function (a, b) {
            return (b.centralityScore || 0) - (a.centralityScore || 0) || (b.degree || 0) - (a.degree || 0);
          })
          .slice(0, 75);
        nodeListEl.innerHTML = sortedCompat
          .map(function (n) {
            var attrs = nodeOpenAttrs(n);
            return (
              '<li data-svet-graph-node="' + esc(n.id) + '">' +
                '<span>' + esc(n.label) + '</span>' +
                (attrs ? '<button type="button" class="svet-mini-dossier-btn" ' + attrs + '>↗</button>' : '') +
              '</li>'
            );
          })
          .join('');
      }

      // 2. Render Mrezhata-grade Master Sortable Judicial Registry Table
      if (!tableTbody) return;
      var q = norm(tableSearchInp ? tableSearchInp.value : '');
      var sortBy = (tableSortSel && tableSortSel.value) || 'centrality';
      var rows = visibleAll.filter(function (n) {
        if (!q) return true;
        var m = n.meta || {};
        var hay = norm([n.label, m.eik || '', m.caseNo || '', m.courtName || '', m.court || ''].join(' '));
        return hay.indexOf(q) !== -1;
      });

      rows.sort(function (a, b) {
        if (sortBy === 'risk') return (b.riskScore || 0) - (a.riskScore || 0) || (b.centralityScore || 0) - (a.centralityScore || 0);
        if (sortBy === 'degree') return (b.degree || 0) - (a.degree || 0) || (b.centralityScore || 0) - (a.centralityScore || 0);
        if (sortBy === 'amount') return (b.amountWeight || 0) - (a.amountWeight || 0) || (b.centralityScore || 0) - (a.centralityScore || 0);
        if (sortBy === 'name') return a.label.localeCompare(b.label, 'bg');
        return (b.centralityScore || 0) - (a.centralityScore || 0) || (b.degree || 0) - (a.degree || 0);
      });

      if (tableCountPill) {
        tableCountPill.textContent = rows.length + ' / ' + state.allNodes.length;
      }

      tableTbody.innerHTML = rows.slice(0, 90).map(function (n) {
        var tm = TYPE_META[n.type] || TYPE_META.party;
        var m = n.meta || {};
        var idCol = m.eik ? 'ЕИК ' + m.eik : (m.courtName || m.court || m.institution || 'ЕИСС');
        var riskCol = (n.riskScore || 0) >= 80 ? '#ef4444' : (n.riskScore || 0) >= 65 ? '#d97706' : '#059669';
        var openAttrs = nodeOpenAttrs(n);
        return (
          '<tr data-svet-table-focus="' + esc(n.id) + '" style="cursor:pointer;">' +
            '<td><div style="display:flex;align-items:center;gap:6px;font-weight:600;">' + getSvgGlyphHtml(n.type, 13) + '<span>' + esc(n.label) + '</span></div></td>' +
            '<td><span class="mono" style="font-size:11px;color:' + tm.color + ';font-weight:700;">' + esc(tm.short) + '</span></td>' +
            '<td class="mono muted" style="font-size:11px;">' + esc(idCol) + '</td>' +
            '<td class="mono"><strong>' + (n.centralityScore || 0) + '</strong>/100' + (n.isBridge ? ' <span style="color:#d97706;" title="Brandes мост">●</span>' : '') + '</td>' +
            '<td class="mono">' + (n.degree || 0) + '</td>' +
            '<td class="mono">' + esc(fmtMetricShort(n)) + '</td>' +
            '<td class="mono"><strong style="color:' + riskCol + ';">' + (n.riskScore || 65) + '</strong>/100</td>' +
            '<td style="white-space:nowrap;">' +
              '<button type="button" class="mrezha-preset-path-btn" data-svet-table-focus="' + esc(n.id) + '">Фокус &rarr;</button>' +
              (openAttrs ? ' <button type="button" class="mrezha-preset-path-btn" ' + openAttrs + '>Досие &nearr;</button>' : '') +
            '</td>' +
          '</tr>'
        );
      }).join('');
    }

    function updateTypeFilterChipCounts() {
      var counts = { ALL: state.allNodes.length };
      ALL_NODE_TYPES.forEach(function (t) { counts[t] = 0; });
      state.allNodes.forEach(function (n) {
        if (!isExcludedName(n.label)) counts[n.type] = (counts[n.type] || 0) + 1;
      });
      ALL_NODE_TYPES.concat(['ALL']).forEach(function (k) {
        var el = panel.querySelector('[data-svet-type-lbl="' + k + '"]');
        if (!el) return;
        var base = k === 'ALL' ? 'Всички' : (TYPE_META[k] ? TYPE_META[k].chipBase : k);
        el.textContent = base + ' (' + (counts[k] || 0) + ')';
      });
    }

    function updateTelemetryAndKpis() {
      var visNodes = 0;
      var visEdges = 0;
      var visCases = 0;
      var visJudges = 0;
      for (var i = 0; i < state.allNodes.length; i++) {
        var n = state.allNodes[i];
        if (isNodeVisible(n)) {
          visNodes++;
          if (n.type === 'eiss_case') visCases++;
          else if (n.type === 'judge') visJudges++;
        }
      }
      for (var j = 0; j < state.allEdges.length; j++) {
        if (isEdgeVisible(state.allEdges[j])) visEdges++;
      }

      state.nodes = state.allNodes.filter(isNodeVisible);
      state.edges = state.allEdges.filter(isEdgeVisible);
      var vMap = {};
      state.nodes.forEach(function (vn) { vMap[vn.id] = vn; });
      state.nodeById = vMap;

      var tm = state.topoMetrics || { componentsCount: 1, bridgeCount: 0, largestComponentSize: visNodes };
      var maxComp = 0;
      var compCounts = {};
      state.allNodes.forEach(function (an) {
        var cid = an.componentId || 1;
        compCounts[cid] = (compCounts[cid] || 0) + 1;
        if (compCounts[cid] > maxComp) maxComp = compCounts[cid];
      });

      if (kpiCasesEl) kpiCasesEl.textContent = String(visCases);
      if (kpiJudgesEl) kpiJudgesEl.textContent = String(visJudges);
      if (kpiNodesEl) kpiNodesEl.textContent = String(visNodes);
      if (kpiEdgesEl) kpiEdgesEl.textContent = String(visEdges);
      if (kpiBridgesEl) kpiBridgesEl.textContent = String(tm.bridgeCount || 0);
      if (kpiCompEl) kpiCompEl.textContent = maxComp + ' / ' + Math.max(1, tm.componentsCount || 1);

      if (statsBox) {
        var modeNames = {
          cluster: 'Клъстерна физика',
          radial: 'Концентрична йерархия',
          stratified: '8-слойна верига',
          matrix: 'Секторна матрица',
        };
        statsBox.innerHTML =
          '<span>Видими: <strong>' + visNodes + '</strong> / ' + state.allNodes.length + ' възли</span>' +
          '<span class="tel-sep">·</span>' +
          '<span><strong>' + visEdges + '</strong> връзки</span>' +
          '<span class="tel-sep">·</span>' +
          '<span>Мостове: <strong>' + (tm.bridgeCount || 0) + '</strong></span>' +
          '<span class="tel-sep">·</span>' +
          '<span>Оформление: <strong>' + (modeNames[state.layoutMode] || state.layoutMode) + '</strong></span>' +
          '<span class="tel-sep">·</span>' +
          '<span>Мащаб: <strong>' + Math.round(state.zoom * 100) + '%</strong></span>';
      }
    }

    // -------------------------------------------------------------------------
    // Mrezhata Topological Layouts & Force-Clustered Physics
    // -------------------------------------------------------------------------
    function stepForcePhysics() {
      if (state.layoutMode !== 'cluster' || state.physicsPaused || state.alpha < 0.004) return false;
      var nodes = state.allNodes;
      var edges = state.allEdges;
      var len = nodes.length;
      if (!len) return false;

      var repulsion = 2250 * state.alpha;
      var linkRest = 82;

      for (var i = 0; i < len; i++) {
        var n1 = nodes[i];
        for (var j = i + 1; j < len; j++) {
          var n2 = nodes[j];
          var dx = n2.x - n1.x;
          var dy = n2.y - n1.y;
          var distSq = dx * dx + dy * dy + 0.25;
          if (distSq > 165000) continue;
          var dist = Math.sqrt(distSq);
          var minSep = (n1.radius || 10) + (n2.radius || 10) + 17;
          var force = repulsion / distSq;
          if (dist < minSep) {
            force += (minSep - dist) * 0.25;
          }
          var fx = (dx / dist) * force;
          var fy = (dy / dist) * force;
          if (!n1.pinned && n1 !== state.dragging) { n1.vx -= fx; n1.vy -= fy; }
          if (!n2.pinned && n2 !== state.dragging) { n2.vx += fx; n2.vy += fy; }
        }
      }

      for (var ei = 0; ei < edges.length; ei++) {
        var e = edges[ei];
        var s = e.sourceNode;
        var t = e.targetNode;
        if (!s || !t) continue;
        var edx = t.x - s.x;
        var edy = t.y - s.y;
        var edist = Math.sqrt(edx * edx + edy * edy) + 0.1;
        var sameCluster = s.cluster === t.cluster;
        var kSpring = sameCluster ? 0.044 : 0.016;
        var targetD = sameCluster ? linkRest : linkRest * 2.05;
        var eForce = (edist - targetD) * kSpring * state.alpha;
        var efx = (edx / edist) * eForce;
        var efy = (edy / edist) * eForce;
        if (!s.pinned && s !== state.dragging) { s.vx += efx; s.vy += efy; }
        if (!t.pinned && t !== state.dragging) { t.vx -= efx; t.vy -= efy; }
      }

      for (var k = 0; k < len; k++) {
        var n = nodes[k];
        if (n.pinned || n === state.dragging) {
          n.vx = 0;
          n.vy = 0;
          continue;
        }
        var cc = clusterCenters[n.cluster] || { x: 0, y: 0 };
        var pull = (n.isBridge ? 0.008 : 0.019) * state.alpha;
        n.vx += (cc.x - n.x) * pull;
        n.vy += (cc.y - n.y) * pull;
        n.vx -= n.x * 0.0022 * state.alpha;
        n.vy -= n.y * 0.0022 * state.alpha;

        n.vx *= 0.80;
        n.vy *= 0.80;
        var sp = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
        if (sp > 26) {
          n.vx = (n.vx / sp) * 26;
          n.vy = (n.vy / sp) * 26;
        }
        n.x += n.vx;
        n.y += n.vy;
      }

      state.alpha *= 0.984;
      return true;
    }

    function computeRadialTargets() {
      var targets = {};
      var PRO = window.NASVETLO_GRAPH_PRO;
      if (state.selected && state.allNodeById[state.selected.id] && PRO && PRO.computeHopNeighborhood) {
        var bfs = PRO.computeHopNeighborhood(state.allNodes, state.allEdges, state.selected.id, 8);
        targets[state.selected.id] = { x: 0, y: 0 };
        var unreached = [];
        state.allNodes.forEach(function (n) {
          if (n.id !== state.selected.id && bfs.hopByNode[n.id] === undefined) unreached.push(n.id);
        });
        for (var h = 1; h <= 8; h++) {
          var hIds = (bfs.byHop && bfs.byHop[h]) || [];
          if (!hIds.length) continue;
          var r = 135 * h;
          for (var hi = 0; hi < hIds.length; hi++) {
            var ha = (hi / hIds.length) * Math.PI * 2 - Math.PI / 2;
            targets[hIds[hi]] = { x: Math.cos(ha) * r, y: Math.sin(ha) * r };
          }
        }
        var outerR = 135 * Math.max(2, (bfs.maxReachedHop || 2) + 1);
        for (var ui = 0; ui < unreached.length; ui++) {
          var ua = (ui / Math.max(1, unreached.length)) * Math.PI * 2;
          targets[unreached[ui]] = { x: Math.cos(ua) * outerR, y: Math.sin(ua) * outerR };
        }
        return targets;
      }

      var rings = [[], [], [], []];
      state.allNodes.forEach(function (n) {
        var cs = n.centralityScore || 0;
        if (cs >= 65) rings[0].push(n);
        else if (cs >= 40) rings[1].push(n);
        else if (cs >= 20) rings[2].push(n);
        else rings[3].push(n);
      });
      var radii = [125, 280, 460, 650];
      rings.forEach(function (grp, rIdx) {
        grp.sort(function (a, b) {
          return CLUSTER_KEYS.indexOf(a.cluster) - CLUSTER_KEYS.indexOf(b.cluster) || (b.riskScore || 0) - (a.riskScore || 0);
        });
        var cnt = grp.length || 1;
        var baseR = radii[rIdx];
        for (var i = 0; i < grp.length; i++) {
          var a = (i / cnt) * Math.PI * 2 - Math.PI / 2;
          var r = baseR + (cnt > 52 ? (i % 2) * 42 : 0);
          targets[grp[i].id] = { x: Math.cos(a) * r, y: Math.sin(a) * r };
        }
      });
      return targets;
    }

    function computeStratifiedTargets() {
      var targets = {};
      var cols = [[], [], [], [], [], [], [], []];
      state.allNodes.forEach(function (n) {
        var tier = TYPE_META[n.type] && TYPE_META[n.type].tier != null ? TYPE_META[n.type].tier : 5;
        cols[tier].push(n);
      });
      var colSpacing = 225;
      var startX = -((cols.length - 1) * colSpacing) / 2;
      cols.forEach(function (grp, cIdx) {
        grp.sort(function (a, b) {
          return (b.centralityScore || 0) - (a.centralityScore || 0) || (b.riskScore || 0) - (a.riskScore || 0);
        });
        var subCols = grp.length > 30 ? 2 : 1;
        var rowsPerCol = Math.ceil(grp.length / subCols);
        var rowStep = Math.max(36, Math.min(54, 1140 / Math.max(rowsPerCol, 1)));
        var startY = -((rowsPerCol - 1) * rowStep) / 2 + 36;
        for (var i = 0; i < grp.length; i++) {
          var sc = i % subCols;
          var r = Math.floor(i / subCols);
          var offX = subCols === 2 ? (sc === 0 ? -42 : 42) : 0;
          targets[grp[i].id] = {
            x: startX + cIdx * colSpacing + offX,
            y: startY + r * rowStep,
          };
        }
      });
      return targets;
    }

    function computeMatrixLayoutTargets() {
      var PRO = window.NASVETLO_GRAPH_PRO;
      // Preserve computeMatrixLayout reference & populate crisp 6-sector Mrezhata boxes
      if (PRO && PRO.computeMatrixLayout && !CLUSTER_KEYS.length) {
        return PRO.computeMatrixLayout(state.allNodes, state.allEdges).targets;
      }
      var targets = {};
      state.matrixBoxes = [];
      var groups = {};
      CLUSTER_KEYS.forEach(function (k) { groups[k] = []; });
      state.allNodes.forEach(function (n) {
        var k = groups[n.cluster] ? n.cluster : 'JUDICIAL_HUBS_J3';
        groups[k].push(n);
      });

      var boxSpecs = [
        { key: 'COMMERCIAL_DISPUTES', x: -640, y: -400, w: 420, h: 380 },
        { key: 'VAS_KZK_PROCUREMENT', x: -195, y: -400, w: 400, h: 380 },
        { key: 'JUDICIAL_HUBS_J3', x: 230, y: -400, w: 420, h: 380 },
        { key: 'ADFI_PENALTIES', x: -640, y: 15, w: 420, h: 360 },
        { key: 'POLITICAL_KPK', x: -195, y: 15, w: 400, h: 360 },
        { key: 'SECURITY_EPPO', x: 230, y: 15, w: 420, h: 360 },
      ];

      boxSpecs.forEach(function (bx) {
        var list = groups[bx.key] || [];
        list.sort(function (a, b) {
          return (b.centralityScore || 0) - (a.centralityScore || 0) || (b.riskScore || 0) - (a.riskScore || 0);
        });
        var cm = CLUSTER_META[bx.key] || { short: bx.key, color: '#64748b' };
        state.matrixBoxes.push({
          key: bx.key,
          title: cm.short,
          color: cm.color,
          count: list.length,
          x: bx.x,
          y: bx.y,
          w: bx.w,
          h: bx.h,
        });

        var padX = 42;
        var padTop = 56;
        var padBot = 36;
        var innerW = bx.w - padX * 2;
        var innerH = bx.h - padTop - padBot;
        var cols = Math.max(2, Math.ceil(Math.sqrt(Math.max(1, list.length) * (innerW / Math.max(innerH, 1)))));
        var rows = Math.max(1, Math.ceil(list.length / cols));
        var dx = cols > 1 ? innerW / (cols - 1) : 0;
        var dy = rows > 1 ? innerH / (rows - 1) : 0;

        for (var i = 0; i < list.length; i++) {
          var c = i % cols;
          var r = Math.floor(i / cols);
          var jitter = (r % 2) * (dx * 0.14);
          targets[list[i].id] = {
            x: bx.x + padX + (cols === 1 ? innerW / 2 : c * dx) + (c < cols - 1 ? jitter : 0),
            y: bx.y + padTop + (rows === 1 ? innerH / 2 : r * dy),
          };
        }
      });
      return targets;
    }

    function animateCameraTo(tx, ty, tz, dur) {
      state.camAnim = {
        sx: state.camX,
        sy: state.camY,
        sz: state.zoom,
        tx: tx,
        ty: ty,
        tz: tz,
        start: performance.now(),
        dur: dur || 420,
      };
      startLoop();
    }

    function fitCamera(animate) {
      resizeCanvasDims();
      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      var cnt = 0;
      for (var i = 0; i < state.allNodes.length; i++) {
        var n = state.allNodes[i];
        if (!isNodeVisible(n)) continue;
        if (n.x < minX) minX = n.x;
        if (n.x > maxX) maxX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.y > maxY) maxY = n.y;
        cnt++;
      }
      if (!cnt) return;
      var bw = Math.max(maxX - minX, 180) + 210;
      var bh = Math.max(maxY - minY, 180) + 210;
      var tz = Math.max(0.24, Math.min(1.65, Math.min(state.width / bw, state.height / bh)));
      var cx = (minX + maxX) / 2;
      var cy = (minY + maxY) / 2;
      var tx = state.width / 2 - cx * tz;
      var ty = state.height / 2 - cy * tz;
      if (animate) {
        animateCameraTo(tx, ty, tz, 440);
      } else {
        state.camX = tx;
        state.camY = ty;
        state.zoom = tz;
        state.camAnim = null;
        updateTelemetryAndKpis();
        requestRedraw();
      }
    }

    function applyLayout(mode, animate) {
      var normalized = mode === 'force' ? 'cluster' : (mode || 'cluster');
      state.layoutMode = normalized;
      layoutBtns.forEach(function (b) {
        var bm = b.getAttribute('data-svet-layout') || b.getAttribute('data-pro-layout');
        b.classList.toggle('is-active', bm === normalized);
      });

      if (normalized === 'cluster') {
        state.morph = null;
        state.physicsPaused = false;
        if (btnTogglePhysics) btnTogglePhysics.classList.remove('is-active');
        if (animate) {
          state.alpha = 0.88;
          startLoop();
        }
        updateTelemetryAndKpis();
        return;
      }

      state.alpha = 0;
      var targets = normalized === 'radial'
        ? computeRadialTargets()
        : normalized === 'stratified'
          ? computeStratifiedTargets()
          : computeMatrixLayoutTargets();

      if (animate) {
        var origins = {};
        state.allNodes.forEach(function (n) {
          origins[n.id] = { x: n.x, y: n.y };
          n.vx = 0;
          n.vy = 0;
        });
        state.morph = { start: performance.now(), dur: 520, origins: origins, targets: targets };
        startLoop();
        window.setTimeout(function () { fitCamera(true); }, 540);
      } else {
        state.allNodes.forEach(function (n) {
          var tg = targets[n.id];
          if (tg) { n.x = tg.x; n.y = tg.y; }
          n.vx = 0;
          n.vy = 0;
        });
        state.morph = null;
        fitCamera(false);
      }
      updateTelemetryAndKpis();
    }

    // -------------------------------------------------------------------------
    // High-DPI Mrezhata Geometric Canvas Renderer & Dedicated Radar Minimap
    // -------------------------------------------------------------------------
    function resizeCanvasDims() {
      var hostEl = shell || canvasWrap || panel;
      var rect = hostEl.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        state.width = Math.round(rect.width);
        state.height = Math.round(rect.height);
      }
      state.dpr = Math.min(window.devicePixelRatio || 1, 2);
      var targetW = Math.round(state.width * state.dpr);
      var targetH = Math.round(state.height * state.dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        canvas.style.width = state.width + 'px';
        canvas.style.height = state.height + 'px';
      }
      if (minimapCanvas) {
        var mw = Math.round(186 * state.dpr);
        var mh = Math.round(122 * state.dpr);
        if (minimapCanvas.width !== mw || minimapCanvas.height !== mh) {
          minimapCanvas.width = mw;
          minimapCanvas.height = mh;
        }
      }
    }

    function drawRoundedRect(c, x, y, w, h, r) {
      if (typeof c.roundRect === 'function') {
        c.beginPath();
        c.roundRect(x, y, w, h, r);
        return;
      }
      var rr = Math.min(r, w / 2, h / 2);
      c.beginPath();
      c.moveTo(x + rr, y);
      c.arcTo(x + w, y, x + w, y + h, rr);
      c.arcTo(x + w, y + h, x, y + h, rr);
      c.arcTo(x, y + h, x, y, rr);
      c.arcTo(x, y, x + w, y, rr);
      c.closePath();
    }

    function drawNodeShapePath(c, shape, x, y, r) {
      c.beginPath();
      if (shape === 'pentagon') {
        for (var p = 0; p < 5; p++) {
          var pa = (p * Math.PI * 2) / 5 - Math.PI / 2;
          var ppx = x + Math.cos(pa) * r * 1.08;
          var ppy = y + Math.sin(pa) * r * 1.08;
          if (p === 0) c.moveTo(ppx, ppy); else c.lineTo(ppx, ppy);
        }
        c.closePath();
      } else if (shape === 'hexagon') {
        for (var i = 0; i < 6; i++) {
          var a = (i * Math.PI) / 3 - Math.PI / 6;
          var px = x + Math.cos(a) * r;
          var py = y + Math.sin(a) * r;
          if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.closePath();
      } else if (shape === 'octagon') {
        for (var o = 0; o < 8; o++) {
          var oa = (o * Math.PI) / 4 + Math.PI / 8;
          var ox = x + Math.cos(oa) * r;
          var oy = y + Math.sin(oa) * r;
          if (o === 0) c.moveTo(ox, oy); else c.lineTo(ox, oy);
        }
        c.closePath();
      } else if (shape === 'diamond') {
        c.moveTo(x, y - r * 1.16);
        c.lineTo(x + r * 1.16, y);
        c.lineTo(x, y + r * 1.16);
        c.lineTo(x - r * 1.16, y);
        c.closePath();
      } else if (shape === 'square') {
        var s = r * 0.88;
        var ch = r * 0.25;
        c.moveTo(x - s + ch, y - s);
        c.lineTo(x + s - ch, y - s);
        c.lineTo(x + s, y - s + ch);
        c.lineTo(x + s, y + s - ch);
        c.lineTo(x + s - ch, y + s);
        c.lineTo(x - s + ch, y + s);
        c.lineTo(x - s, y + s - ch);
        c.lineTo(x - s, y - s + ch);
        c.closePath();
      } else if (shape === 'shield') {
        c.moveTo(x, y - r * 1.08);
        c.lineTo(x + r * 0.92, y - r * 0.62);
        c.lineTo(x + r * 0.88, y + r * 0.15);
        c.quadraticCurveTo(x + r * 0.72, y + r * 0.82, x, y + r * 1.14);
        c.quadraticCurveTo(x - r * 0.72, y + r * 0.82, x - r * 0.88, y + r * 0.15);
        c.lineTo(x - r * 0.92, y - r * 0.62);
        c.closePath();
      } else {
        c.arc(x, y, r, 0, Math.PI * 2);
      }
    }

    function drawNodeInnerMark(c, type, x, y, r, strokeColor) {
      var s = r * 0.44;
      c.save();
      c.strokeStyle = strokeColor;
      c.fillStyle = strokeColor;
      c.lineWidth = Math.max(1.1, r * 0.11);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      if (type === 'court') {
        c.beginPath();
        c.moveTo(x - s * 0.9, y - s * 0.4); c.lineTo(x, y - s * 0.95); c.lineTo(x + s * 0.9, y - s * 0.4);
        c.moveTo(x - s * 0.6, y - s * 0.25); c.lineTo(x - s * 0.6, y + s * 0.75);
        c.moveTo(x, y - s * 0.25); c.lineTo(x, y + s * 0.75);
        c.moveTo(x + s * 0.6, y - s * 0.25); c.lineTo(x + s * 0.6, y + s * 0.75);
        c.moveTo(x - s * 0.9, y + s * 0.85); c.lineTo(x + s * 0.9, y + s * 0.85);
        c.stroke();
      } else if (type === 'judge') {
        c.beginPath();
        c.moveTo(x, y - s * 0.9); c.lineTo(x, y + s * 0.85);
        c.moveTo(x - s * 0.85, y - s * 0.45); c.lineTo(x + s * 0.85, y - s * 0.45);
        c.moveTo(x - s * 0.55, y + s * 0.85); c.lineTo(x + s * 0.55, y + s * 0.85);
        c.stroke();
      } else if (type === 'lawyer') {
        c.strokeRect(x - s * 0.85, y - s * 0.45, s * 1.7, s * 1.15);
        c.beginPath();
        c.moveTo(x - s * 0.4, y - s * 0.45); c.lineTo(x - s * 0.4, y - s * 0.8); c.lineTo(x + s * 0.4, y - s * 0.8); c.lineTo(x + s * 0.4, y - s * 0.45);
        c.stroke();
      } else if (type === 'eiss_case') {
        c.beginPath();
        c.moveTo(x - s * 0.65, y - s * 0.28); c.lineTo(x + s * 0.65, y - s * 0.28);
        c.moveTo(x - s * 0.65, y + s * 0.26); c.lineTo(x + s * 0.42, y + s * 0.26);
        c.stroke();
      } else if (type === 'party') {
        c.strokeRect(x - s * 0.85, y - s * 0.8, s * 1.7, s * 1.65);
        c.beginPath();
        c.moveTo(x - s * 0.35, y - s * 0.3); c.lineTo(x - s * 0.35, y + s * 0.35);
        c.moveTo(x + s * 0.35, y - s * 0.3); c.lineTo(x + s * 0.35, y + s * 0.35);
        c.stroke();
      } else if (type === 'official') {
        c.beginPath();
        c.arc(x, y - s * 0.32, s * 0.38, 0, Math.PI * 2);
        c.stroke();
        c.beginPath();
        c.arc(x, y + s * 0.92, s * 0.72, Math.PI * 1.18, Math.PI * 1.82);
        c.stroke();
      } else {
        c.beginPath();
        c.arc(x, y, s * 0.55, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
    }

    function drawBackgroundArchitecture(c, w, h, isLight) {
      c.fillStyle = isLight ? '#f7f5f0' : '#060911';
      c.fillRect(0, 0, w, h);

      var gridStep = state.zoom < 0.45 ? 120 : state.zoom < 1.1 ? 60 : 30;
      var topLeft = screenToWorld(0, 0);
      var botRight = screenToWorld(w, h);
      var startX = Math.floor(topLeft.x / gridStep) * gridStep;
      var startY = Math.floor(topLeft.y / gridStep) * gridStep;

      c.save();
      c.translate(state.camX, state.camY);
      c.scale(state.zoom, state.zoom);

      c.fillStyle = isLight ? 'rgba(23, 21, 17, 0.10)' : 'rgba(148, 163, 184, 0.14)';
      var dotR = Math.max(0.7, 1.1 / state.zoom);
      for (var gx = startX; gx <= botRight.x; gx += gridStep) {
        for (var gy = startY; gy <= botRight.y; gy += gridStep) {
          c.fillRect(gx - dotR * 0.5, gy - dotR * 0.5, dotR, dotR);
        }
      }

      if (state.layoutMode === 'radial') {
        var rGuides = state.selected
          ? [
              { r: 135, lbl: '1-HOP · ПРЕКИ ВРЪЗКИ' },
              { r: 270, lbl: '2-HOP · ВТОРО НИВО' },
              { r: 405, lbl: '3-HOP · СЪДЕБНА ВЕРИГА' },
              { r: 540, lbl: '4+ HOP · КОМПОНЕНТА' },
            ]
          : [
              { r: 125, lbl: 'ЯДРО · ЦЕНТРАЛНОСТ 65+' },
              { r: 280, lbl: 'СРЕДЕН ПРЪСТЕН · 40–64' },
              { r: 460, lbl: 'ВЪНШЕН СЛОЙ · 20–39' },
              { r: 650, lbl: 'ПЕРИФЕРИЯ · 0–19' },
            ];
        rGuides.forEach(function (rg) {
          c.beginPath();
          c.setLineDash([5 / state.zoom, 6 / state.zoom]);
          c.arc(0, 0, rg.r, 0, Math.PI * 2);
          c.strokeStyle = isLight ? 'rgba(23, 21, 17, 0.13)' : 'rgba(148, 163, 184, 0.17)';
          c.lineWidth = 1 / state.zoom;
          c.stroke();
          c.setLineDash([]);
          c.font = '600 ' + Math.round(10 / Math.max(0.55, Math.min(1.2, state.zoom))) + 'px "IBM Plex Mono", monospace';
          c.fillStyle = isLight ? 'rgba(76, 71, 64, 0.72)' : 'rgba(148, 163, 184, 0.58)';
          c.textAlign = 'center';
          c.fillText(rg.lbl, 0, -rg.r - 8);
        });
      } else if (state.layoutMode === 'stratified') {
        var colSpacing = 225;
        var sX = -((STRATIFIED_HEADERS.length - 1) * colSpacing) / 2;
        STRATIFIED_HEADERS.forEach(function (hdr) {
          var cx = sX + hdr.tier * colSpacing;
          c.beginPath();
          c.setLineDash([4 / state.zoom, 6 / state.zoom]);
          c.moveTo(cx, -590);
          c.lineTo(cx, 660);
          c.strokeStyle = isLight ? 'rgba(23, 21, 17, 0.10)' : 'rgba(148, 163, 184, 0.13)';
          c.lineWidth = 1 / state.zoom;
          c.stroke();
          c.setLineDash([]);

          c.fillStyle = hdr.color;
          c.fillRect(cx - 92, -622, 184, 2.5);
          c.font = '700 10.5px "IBM Plex Mono", monospace';
          c.textAlign = 'center';
          c.fillText(hdr.title, cx, -630);
        });
      } else if (state.layoutMode === 'matrix') {
        state.matrixBoxes.forEach(function (mb) {
          c.fillStyle = isLight ? 'rgba(255, 255, 255, 0.55)' : 'rgba(15, 23, 42, 0.48)';
          c.strokeStyle = isLight ? 'rgba(23, 21, 17, 0.16)' : 'rgba(148, 163, 184, 0.22)';
          c.lineWidth = 1.2 / state.zoom;
          c.beginPath();
          c.rect(mb.x, mb.y, mb.w, mb.h);
          c.fill();
          c.stroke();

          c.fillStyle = mb.color;
          c.fillRect(mb.x, mb.y, mb.w, 3);
          c.font = '700 11px "IBM Plex Mono", monospace';
          c.textAlign = 'left';
          c.fillText(mb.title + ' (' + mb.count + ')', mb.x + 14, mb.y + 22);
        });
      } else {
        CLUSTER_KEYS.forEach(function (ck) {
          var cc = clusterCenters[ck];
          var cm = CLUSTER_META[ck];
          if (!cc || !cm) return;
          c.beginPath();
          c.arc(cc.x, cc.y, 170, 0, Math.PI * 2);
          c.fillStyle = isLight ? 'rgba(23, 21, 17, 0.022)' : 'rgba(30, 41, 59, 0.20)';
          c.fill();
          c.font = '700 10.5px "IBM Plex Mono", monospace';
          c.fillStyle = isLight ? 'rgba(76, 71, 64, 0.55)' : 'rgba(148, 163, 184, 0.44)';
          c.textAlign = 'center';
          c.fillText(cm.short, cc.x, cc.y - 180);
        });
      }

      c.restore();
    }

    function drawGraphToContext(c, w, h, isLight, exportMode) {
      drawBackgroundArchitecture(c, w, h, isLight);

      var focusNode = state.selected || state.hovered;
      var focusNeighbors = null;
      if (focusNode) {
        focusNeighbors = {};
        focusNeighbors[focusNode.id] = true;
        var inc = state.incidentByNode[focusNode.id] || [];
        for (var fi = 0; fi < inc.length; fi++) {
          focusNeighbors[inc[fi].source] = true;
          focusNeighbors[inc[fi].target] = true;
        }
      }

      c.save();
      c.translate(state.camX, state.camY);
      c.scale(state.zoom, state.zoom);

      // 1. Curved Quadratic Bezier Multi-Edges + Arrowheads + Flow Particles
      var edgeLabelQueue = [];
      for (var ei = 0; ei < state.allEdges.length; ei++) {
        var e = state.allEdges[ei];
        if (!isEdgeVisible(e)) continue;

        var s = e.sourceNode;
        var t = e.targetNode;
        var em = EDGE_META[e.kind] || { color: '#64748b', dashed: false, label: e.kind };
        var isPathEdge = Boolean(state.pathEdgeSet && (state.pathEdgeSet[e.source + '->' + e.target] || state.pathEdgeSet[String(e.idx)]));
        var isFocusEdge = Boolean(focusNode && (e.source === focusNode.id || e.target === focusNode.id));
        var isDimmed = Boolean((state.pathNodeSet && !isPathEdge) || (!state.pathNodeSet && focusNode && !isFocusEdge));

        var dx = t.x - s.x;
        var dy = t.y - s.y;
        var dist = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = -dy / dist;
        var ny = dx / dist;
        var offset = e.pairCount > 1 ? (e.pairIdx - (e.pairCount - 1) / 2) * 32 : 13;
        var curveMag = Math.min(dist * 0.22, Math.abs(offset)) * (offset >= 0 ? 1 : -1);
        var cpx = (s.x + t.x) / 2 + nx * curveMag;
        var cpy = (s.y + t.y) / 2 + ny * curveMag;

        c.save();
        c.beginPath();
        c.moveTo(s.x, s.y);
        c.quadraticCurveTo(cpx, cpy, t.x, t.y);

        if (em.dashed && !isPathEdge) {
          c.setLineDash([5, 4]);
        }

        if (isPathEdge) {
          c.strokeStyle = '#f59e0b';
          c.lineWidth = 3.2;
          c.shadowColor = 'rgba(245, 158, 11, 0.58)';
          c.shadowBlur = 11;
        } else if (isFocusEdge) {
          c.strokeStyle = em.color;
          c.lineWidth = 2.25;
          c.globalAlpha = 0.95;
        } else if (isDimmed) {
          c.strokeStyle = isLight ? 'rgba(23, 21, 17, 0.08)' : 'rgba(148, 163, 184, 0.07)';
          c.lineWidth = 0.9;
        } else {
          c.strokeStyle = em.color;
          c.globalAlpha = isLight ? 0.36 : 0.30;
          c.lineWidth = e.kind === 'unexplained_red' ? 1.55 : 1.15;
        }
        c.stroke();
        c.restore();

        if (isPathEdge || isFocusEdge || (!isDimmed && state.zoom >= 0.84)) {
          var tEnd = Math.max(0.55, 1 - ((t.radius || 10) + 5) / dist);
          var ax = (1 - tEnd) * (1 - tEnd) * s.x + 2 * (1 - tEnd) * tEnd * cpx + tEnd * tEnd * t.x;
          var ay = (1 - tEnd) * (1 - tEnd) * s.y + 2 * (1 - tEnd) * tEnd * cpy + tEnd * tEnd * t.y;
          var dtx = 2 * (1 - tEnd) * (cpx - s.x) + 2 * tEnd * (t.x - cpx);
          var dty = 2 * (1 - tEnd) * (cpy - s.y) + 2 * tEnd * (t.y - cpy);
          var ang = Math.atan2(dty, dtx);
          var headLen = isPathEdge ? 9 : 6.5;

          c.save();
          c.fillStyle = isPathEdge ? '#f59e0b' : em.color;
          c.globalAlpha = isPathEdge || isFocusEdge ? 1 : 0.56;
          c.beginPath();
          c.moveTo(ax, ay);
          c.lineTo(ax - headLen * Math.cos(ang - 0.42), ay - headLen * Math.sin(ang - 0.42));
          c.lineTo(ax - headLen * Math.cos(ang + 0.42), ay - headLen * Math.sin(ang + 0.42));
          c.closePath();
          c.fill();
          c.restore();
        }

        if (!exportMode && (isPathEdge || isFocusEdge)) {
          var pt = (state.pulsePhase + (e.idx % 7) * 0.14) % 1;
          var px = (1 - pt) * (1 - pt) * s.x + 2 * (1 - pt) * pt * cpx + pt * pt * t.x;
          var py = (1 - pt) * (1 - pt) * s.y + 2 * (1 - pt) * pt * cpy + pt * pt * t.y;
          c.save();
          c.beginPath();
          c.arc(px, py, isPathEdge ? 3.5 : 2.4, 0, Math.PI * 2);
          c.fillStyle = isPathEdge ? '#fef08a' : '#ffffff';
          c.fill();
          c.restore();

          if (state.zoom >= 0.70 || isPathEdge) {
            var mx = 0.25 * s.x + 0.5 * cpx + 0.25 * t.x;
            var my = 0.25 * s.y + 0.5 * cpy + 0.25 * t.y;
            edgeLabelQueue.push({
              x: mx,
              y: my,
              text: (e.label || em.label).slice(0, 32),
              isPath: isPathEdge,
            });
          }
        }
      }

      // 2. Geometric Nodes + Risk Arcs + Bridge Halos + Inner Vector Marks
      var labelCandidates = [];
      for (var ni = 0; ni < state.allNodes.length; ni++) {
        var n = state.allNodes[ni];
        if (!isNodeVisible(n)) continue;

        var tm = TYPE_META[n.type] || TYPE_META.party;
        var isSelected = state.selected === n;
        var isHovered = state.hovered === n;
        var isPathNode = Boolean(state.pathNodeSet && state.pathNodeSet[n.id]);
        var isNeighbor = Boolean(focusNeighbors && focusNeighbors[n.id]);
        var isDimmedN = Boolean((state.pathNodeSet && !isPathNode) || (!state.pathNodeSet && focusNode && !isNeighbor));
        var r = (n.radius || 10) * (isSelected || isPathNode ? 1.24 : isHovered ? 1.13 : 1.0);

        c.save();
        if (isDimmedN) c.globalAlpha = 0.16;

        if (n.isBridge && !isDimmedN) {
          c.save();
          c.beginPath();
          c.setLineDash([3, 3]);
          c.arc(n.x, n.y, r + 6.5, 0, Math.PI * 2);
          c.strokeStyle = isLight ? '#b45309' : '#fbbf24';
          c.lineWidth = 1.2;
          c.stroke();
          c.restore();
        }

        if ((isSelected || isPathNode || isHovered) && !isDimmedN) {
          c.save();
          c.shadowColor = isPathNode ? 'rgba(245, 158, 11, 0.88)' : tm.glow;
          c.shadowBlur = isSelected || isPathNode ? 22 : 14;
          drawNodeShapePath(c, tm.shape, n.x, n.y, r + 1.5);
          c.fillStyle = isPathNode ? '#f59e0b' : tm.color;
          c.fill();
          c.restore();
        }

        if (!isDimmedN && (r * state.zoom >= 6.8 || isSelected || isHovered || isPathNode)) {
          var riskFrac = Math.max(0.08, Math.min(1, (n.riskScore || 65) / 100));
          var riskCol = (n.riskScore || 0) >= 80 ? '#ef4444' : (n.riskScore || 0) >= 62 ? '#f59e0b' : '#10b981';
          c.beginPath();
          c.arc(n.x, n.y, r + 3.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * riskFrac);
          c.strokeStyle = riskCol;
          c.lineWidth = isSelected ? 2.4 : 1.6;
          c.stroke();
        }

        drawNodeShapePath(c, tm.shape, n.x, n.y, r);
        c.fillStyle = isLight ? '#ffffff' : '#0f172a';
        c.fill();
        c.fillStyle = n.isHub && n.type === 'judge' ? '#9333ea' : tm.color;
        c.globalAlpha = isDimmedN ? 0.16 : (isSelected || isPathNode ? 0.96 : 0.84);
        c.fill();

        c.globalAlpha = isDimmedN ? 0.16 : 1;
        c.strokeStyle = isSelected || isPathNode ? '#ffffff' : (isLight ? '#171511' : 'rgba(255, 255, 255, 0.58)');
        c.lineWidth = isSelected || isPathNode ? 2.4 : 1.25;
        c.stroke();

        if (!isDimmedN && r * state.zoom >= 9.5) {
          drawNodeInnerMark(c, n.type, n.x, n.y, r, '#ffffff');
        }

        if (n.pinned && !isDimmedN) {
          c.fillStyle = '#fbbf24';
          c.beginPath();
          c.arc(n.x + r * 0.78, n.y - r * 0.78, 3.2, 0, Math.PI * 2);
          c.fill();
        }

        c.restore();

        if (!isDimmedN) {
          var prio = (n.centralityScore || 0) + (n.riskScore || 0) * 0.35 + (n.isBridge ? 55 : 0) + (n.isHub ? 40 : 0);
          if (isSelected) prio += 2000;
          if (isPathNode) prio += 1600;
          if (isHovered) prio += 1400;
          if (isNeighbor) prio += 700;
          labelCandidates.push({ node: n, r: r, prio: prio, important: isSelected || isPathNode || isHovered || isNeighbor });
        }
      }

      c.restore();

      // 3. 2D AABB Collision-Free Smart Screen-Space Pill Labels
      labelCandidates.sort(function (a, b) { return b.prio - a.prio; });
      var occupied = [];
      var maxLabels = state.zoom >= 1.3 ? 120 : state.zoom >= 0.85 ? 58 : 28;
      var placedCount = 0;

      c.save();
      for (var li = 0; li < labelCandidates.length; li++) {
        var cand = labelCandidates[li];
        if (!cand.important && placedCount >= maxLabels) break;

        var scr = worldToScreen(cand.node.x, cand.node.y);
        if (scr.x < -80 || scr.x > w + 80 || scr.y < -30 || scr.y > h + 30) continue;

        var hopTag = '';
        if (state.hopMap && state.selected && cand.node.id !== state.selected.id && state.hopMap[cand.node.id] > 0) {
          hopTag = '[' + state.hopMap[cand.node.id] + 'H] ';
        }
        var rawTxt = hopTag + (cand.node.label || '');
        var txt = rawTxt.length > 28 ? rawTxt.slice(0, 27) + '…' : rawTxt;
        var fontSize = cand.important ? 11.5 : 10.5;
        c.font = (cand.important ? '700 ' : '500 ') + fontSize + 'px "IBM Plex Sans", sans-serif';
        var tw = c.measureText(txt).width;
        var boxW = tw + 12;
        var boxH = fontSize + 7;
        var bx = scr.x - boxW / 2;
        var by = scr.y + cand.r * state.zoom + 6;

        var collides = false;
        if (!cand.important) {
          for (var oi = 0; oi < occupied.length; oi++) {
            var ob = occupied[oi];
            if (bx < ob.x2 + 4 && bx + boxW > ob.x1 - 4 && by < ob.y2 + 3 && by + boxH > ob.y1 - 3) {
              collides = true;
              break;
            }
          }
        }
        if (collides) continue;

        occupied.push({ x1: bx, y1: by, x2: bx + boxW, y2: by + boxH });
        placedCount++;

        c.fillStyle = cand.important
          ? (isLight ? 'rgba(23, 21, 17, 0.93)' : 'rgba(15, 23, 42, 0.94)')
          : (isLight ? 'rgba(250, 248, 245, 0.89)' : 'rgba(6, 9, 17, 0.82)');
        c.strokeStyle = cand.important
          ? (state.pathNodeSet && state.pathNodeSet[cand.node.id] ? '#f59e0b' : (TYPE_META[cand.node.type] ? TYPE_META[cand.node.type].color : '#e11d48'))
          : (isLight ? 'rgba(23, 21, 17, 0.16)' : 'rgba(148, 163, 184, 0.24)');
        c.lineWidth = cand.important ? 1.25 : 0.8;

        drawRoundedRect(c, bx, by, boxW, boxH, 3);
        c.fill();
        c.stroke();

        c.fillStyle = cand.important ? '#ffffff' : (isLight ? '#171511' : '#e2e8f0');
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(txt, scr.x, by + boxH / 2 + 0.5);
      }

      // 4. Active Edge Pill Labels
      var edgeMax = Math.min(edgeLabelQueue.length, 10);
      for (var eli = 0; eli < edgeMax; eli++) {
        var el = edgeLabelQueue[eli];
        if (!el.text) continue;
        var es = worldToScreen(el.x, el.y);
        c.font = '600 9.5px "IBM Plex Mono", monospace';
        var etw = c.measureText(el.text).width + 10;
        var ebx = es.x - etw / 2;
        var eby = es.y - 9;
        c.fillStyle = el.isPath ? 'rgba(245, 158, 11, 0.95)' : (isLight ? 'rgba(23, 21, 17, 0.86)' : 'rgba(15, 23, 42, 0.90)');
        drawRoundedRect(c, ebx, eby, etw, 17, 3);
        c.fill();
        c.fillStyle = el.isPath ? '#060911' : '#f8fafc';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(el.text, es.x, eby + 8.5);
      }
      c.restore();
    }

    function drawMinimap() {
      if (!minimapCtx || !minimapCanvas) return;
      var mw = 186;
      var mh = 122;
      minimapCtx.save();
      minimapCtx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      minimapCtx.fillStyle = !state.canvasDark ? 'rgba(247, 245, 240, 0.94)' : 'rgba(6, 9, 17, 0.92)';
      minimapCtx.fillRect(0, 0, mw, mh);

      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (var i = 0; i < state.allNodes.length; i++) {
        var n = state.allNodes[i];
        if (n.x < minX) minX = n.x;
        if (n.x > maxX) maxX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.y > maxY) maxY = n.y;
      }
      if (!isFinite(minX)) { minimapCtx.restore(); return; }
      var pad = 90;
      minX -= pad; maxX += pad; minY -= pad; maxY += pad;
      var sx = mw / Math.max(maxX - minX, 1);
      var sy = mh / Math.max(maxY - minY, 1);
      var sc = Math.min(sx, sy);
      var ox = (mw - (maxX - minX) * sc) / 2 - minX * sc;
      var oy = (mh - (maxY - minY) * sc) / 2 - minY * sc;
      state.minimapMeta = {
        x: 14,
        y: state.height - mh - 14,
        w: mw,
        h: mh,
        minX: minX,
        maxX: maxX,
        minY: minY,
        maxY: maxY,
        scale: sc,
        ox: ox,
        oy: oy,
      };

      for (var j = 0; j < state.allNodes.length; j++) {
        var ndItem = state.allNodes[j];
        var vis = isNodeVisible(ndItem);
        var mx = ndItem.x * sc + ox;
        var my = ndItem.y * sc + oy;
        minimapCtx.fillStyle = state.pathNodeSet && state.pathNodeSet[ndItem.id]
          ? '#f59e0b'
          : vis ? (TYPE_META[ndItem.type] ? TYPE_META[ndItem.type].color : '#94a3b8') : 'rgba(100, 116, 139, 0.22)';
        minimapCtx.fillRect(mx - 1.3, my - 1.3, vis ? 2.8 : 1.6, vis ? 2.8 : 1.6);
      }

      var tl = screenToWorld(0, 0);
      var br = screenToWorld(state.width, state.height);
      var vx = tl.x * sc + ox;
      var vy = tl.y * sc + oy;
      var vw = (br.x - tl.x) * sc;
      var vh = (br.y - tl.y) * sc;
      minimapCtx.strokeStyle = '#ef4444';
      minimapCtx.fillStyle = 'rgba(239, 68, 68, 0.12)';
      minimapCtx.lineWidth = 1.2;
      minimapCtx.fillRect(vx, vy, vw, vh);
      minimapCtx.strokeRect(vx, vy, vw, vh);
      minimapCtx.restore();
    }

    // -------------------------------------------------------------------------
    // Graph Dataset Construction (9 Judicial Slices + 6 Mrezhata Clusters)
    // -------------------------------------------------------------------------
    function finalizeGraphTopology(preserveSelection) {
      var pairBuckets = {};
      state.adjByNode = {};
      state.incidentByNode = {};
      state.allNodes.forEach(function (n) {
        n.degree = 0;
        state.adjByNode[n.id] = [];
        state.incidentByNode[n.id] = [];
      });

      state.allEdges.forEach(function (e, idx) {
        e.idx = idx;
        e.sourceNode = state.allNodeById[e.source];
        e.targetNode = state.allNodeById[e.target];
        if (!e.sourceNode || !e.targetNode) return;
        var pk = e.source < e.target ? e.source + '||' + e.target : e.target + '||' + e.source;
        if (!pairBuckets[pk]) pairBuckets[pk] = [];
        e.pairIdx = pairBuckets[pk].length;
        pairBuckets[pk].push(e);

        e.sourceNode.degree++;
        e.targetNode.degree++;
        state.adjByNode[e.source].push({ nodeId: e.target, edge: e });
        state.adjByNode[e.target].push({ nodeId: e.source, edge: e });
        state.incidentByNode[e.source].push(e);
        state.incidentByNode[e.target].push(e);

        if (e.sourceNode.cluster !== e.targetNode.cluster) {
          if (e.sourceNode.allClusters.indexOf(e.targetNode.cluster) === -1) {
            e.sourceNode.allClusters.push(e.targetNode.cluster);
          }
          if (e.targetNode.allClusters.indexOf(e.sourceNode.cluster) === -1) {
            e.targetNode.allClusters.push(e.sourceNode.cluster);
          }
        }
      });

      Object.keys(pairBuckets).forEach(function (pk) {
        var list = pairBuckets[pk];
        list.forEach(function (ed) { ed.pairCount = list.length; });
      });

      var PRO = window.NASVETLO_GRAPH_PRO;
      if (PRO && PRO.computeGraphTopologyMetrics) {
        state.topoMetrics = PRO.computeGraphTopologyMetrics(state.allNodes, state.allEdges);
      }

      state.allNodes.forEach(function (n) {
        var m = n.meta || {};
        if (n.allClusters.length > 1) n.isBridge = true;
        var ratioVal = Number(m.ratio || 0);
        var eurVal = Number(m.procEurM || m.totalEurM || 0) * 1e6;
        n.amountWeight = eurVal > 0 ? eurVal : ratioVal * 1e5;
        var baseRisk = 54;
        if (n.isHub) baseRisk += 24;
        if (n.isBridge) baseRisk += 10;
        if (ratioVal >= 15) baseRisk += 18;
        else if (ratioVal >= 5) baseRisk += 11;
        if (eurVal >= 2e7) baseRisk += 10;
        if (n.type === 'eiss_case') baseRisk += 8;
        n.riskScore = Math.min(98, Math.max(44, Math.round(baseRisk)));
      });

      recomputeNodeRadii();
      if (!preserveSelection) {
        state.selected = null;
        state.hovered = null;
        state.hopMap = null;
        state.egoSet = null;
        renderInspectorAndConnectivity(null);
      } else {
        recomputeHopSet();
      }
      updateTypeFilterChipCounts();
      updateTelemetryAndKpis();
      renderMasterRegistryTableAndNodeList();
    }

    function buildGraph(preset, oblastNuts3, customNodes, customEdges, opts) {
      var nodesMap = {};
      var nodes = [];
      var edges = [];
      var edgeSeen = {};
      var preservePath = Boolean(opts && opts.preservePathSets);
      if (!preservePath) {
        state.pathNodeSet = null;
        state.pathEdgeSet = null;
        state.pathSequence = null;
        if (btnClearPath) btnClearPath.hidden = true;
      }

      function addNode(id, label, type, meta, clusterKey) {
        var cleanLbl = sanitizeText(label);
        if (!id || !cleanLbl || isExcludedName(cleanLbl)) return null;
        var ck = clusterKey || 'JUDICIAL_HUBS_J3';
        if (!nodesMap[id]) {
          var cfg = TYPE_META[type] || TYPE_META.party;
          var isHub = type === 'judge' && Boolean(hubJudgesSet[norm(cleanLbl)] || (meta && meta.isHub));
          var idx = nodes.length;
          var cc = clusterCenters[ck] || { x: 0, y: 0 };
          var localAng = (idx * 2.399963) % (Math.PI * 2);
          var localR = 32 + Math.sqrt((idx % 42) + 1) * 26;
          var n = {
            id: id,
            label: cleanLbl,
            type: type,
            cluster: ck,
            allClusters: [ck],
            meta: meta || {},
            isHub: isHub,
            isBridge: false,
            pinned: false,
            x: cc.x + Math.cos(localAng) * localR,
            y: cc.y + Math.sin(localAng) * localR,
            vx: 0,
            vy: 0,
            degree: 0,
            riskScore: 65,
            centralityScore: 0,
            betweenness: 0,
            amountWeight: 0,
            radius: isHub ? 12.5 : cfg.radius,
          };
          nodesMap[id] = n;
          nodes.push(n);
        } else {
          var ex = nodesMap[id];
          if (ck && ex.allClusters.indexOf(ck) === -1) ex.allClusters.push(ck);
          if (meta) {
            if (!ex.meta.eik && meta.eik) ex.meta.eik = meta.eik;
            if (!ex.meta.nuts3 && meta.nuts3) ex.meta.nuts3 = meta.nuts3;
            if (!ex.meta.courtName && meta.courtName) ex.meta.courtName = meta.courtName;
            if (!ex.meta.recordId && meta.recordId) ex.meta.recordId = meta.recordId;
            if (!ex.meta.ratio && meta.ratio) ex.meta.ratio = meta.ratio;
            if (!ex.meta.procEurM && meta.procEurM) ex.meta.procEurM = meta.procEurM;
            if (!ex.meta.caseUrl && meta.caseUrl) ex.meta.caseUrl = meta.caseUrl;
            if (!ex.meta.caseNo && meta.caseNo) ex.meta.caseNo = meta.caseNo;
          }
        }
        return nodesMap[id];
      }

      function addEdge(a, b, kind, label) {
        if (!a || !b || a === b || !nodesMap[a] || !nodesMap[b]) return;
        var cleanEdgeLbl = sanitizeText(label);
        var key = (a < b ? a + '|' + b : b + '|' + a) + '|' + kind;
        if (edgeSeen[key]) return;
        edgeSeen[key] = true;
        edges.push({ source: a, target: b, kind: kind || 'court_judge', label: cleanEdgeLbl });
      }

      function ingestCommercialCase(c) {
        if (!c || !c.caseNo) return;
        var caseNo = sanitizeText(c.caseNo);
        if (!caseNo) return;
        var courtName = sanitizeText(c.court || '');
        var caseId = 'case:comm:' + norm(courtName) + ':' + norm(caseNo);
        var firstJudge = (c.judges || []).find(function (j) { return !isExcludedName(j); }) || '';
        addNode(caseId, caseNo, 'eiss_case', {
          caseNo: caseNo,
          court: courtName,
          courtName: courtName,
          outcome: sanitizeText(c.outcome || ''),
          actDate: sanitizeText(c.actDate || ''),
          caseUrl: c.caseUrl || '',
          nuts3: c.nuts3 || courtToNuts3[norm(courtName)] || '',
          judge: firstJudge,
          eik: c.contractorEik || c.authorityEik || '',
          procEurM: c.contractorWonEurM || 0,
        }, 'COMMERCIAL_DISPUTES');
        if (courtName) {
          var cId = 'court:' + norm(courtName);
          addNode(cId, courtName, 'court', { nuts3: c.nuts3 || courtToNuts3[norm(courtName)] || '' }, 'COMMERCIAL_DISPUTES');
          addEdge(cId, caseId, 'eiss_case', '');
        }
        (c.judges || []).forEach(function (jn) {
          var cleanJ = sanitizeText(jn);
          if (!cleanJ) return;
          var jId = 'judge:' + norm(cleanJ);
          addNode(jId, cleanJ, 'judge', { judge: cleanJ, courtName: courtName }, 'COMMERCIAL_DISPUTES');
          addEdge(jId, caseId, 'eiss_case', c.actDate || 'ТД');
        });
        (c.lawyers || []).slice(0, 3).forEach(function (ln) {
          var cleanL = sanitizeText(ln);
          if (!cleanL) return;
          var lId = 'lawyer:' + norm(cleanL);
          addNode(lId, cleanL, 'lawyer', { courtName: courtName }, 'COMMERCIAL_DISPUTES');
          addEdge(lId, caseId, 'lawyer_judge', 'защита');
        });
        if (c.authorityName && !isExcludedName(c.authorityName)) {
          var aId = c.authorityEik ? 'party:' + c.authorityEik : 'prosecutor:' + norm(c.authorityName);
          addNode(aId, c.authorityName, classifyPartyType(c.authorityName), { eik: c.authorityEik || '', party: c.authorityName }, 'COMMERCIAL_DISPUTES');
          addEdge(caseId, aId, 'eiss_case', c.authorityRole ? c.authorityRole.split(' ')[0] : 'възложител');
        }
        if (c.contractorName && !isExcludedName(c.contractorName)) {
          var kId = c.contractorEik ? 'party:' + c.contractorEik : 'party:' + norm(c.contractorName);
          addNode(kId, c.contractorName, classifyPartyType(c.contractorName), {
            eik: c.contractorEik || '',
            party: c.contractorName,
            procEurM: c.contractorWonEurM || 0,
          }, 'COMMERCIAL_DISPUTES');
          addEdge(caseId, kId, 'eiss_case', c.contractorWonEurM ? c.contractorWonEurM + 'M€' : 'изпълнител');
        }
      }

      function ingestVasKzkCase(v) {
        if (!v || !v.vasCaseNo) return;
        var caseNo = sanitizeText(v.vasCaseNo);
        if (!caseNo) return;
        var courtName = sanitizeText(v.court || 'Върховен административен съд (ВАС IV отд.)');
        var caseId = 'case:vas:' + norm(caseNo);
        var firstJudge = (v.judges || []).find(function (j) { return !isExcludedName(j); }) || '';
        addNode(caseId, caseNo, 'eiss_case', {
          caseNo: caseNo,
          court: courtName,
          courtName: courtName,
          outcome: sanitizeText(v.vasOutcome || ''),
          actDate: sanitizeText(v.vasActDate || ''),
          caseUrl: v.caseUrl || '',
          kzkDossierNo: sanitizeText(v.kzkDossierNo || ''),
          nuts3: v.nuts3 || 'BG411',
          judge: firstJudge,
          eik: v.appellantEik || v.authorityEik || '',
        }, 'VAS_KZK_PROCUREMENT');
        var cId = 'court:' + norm(courtName);
        addNode(cId, courtName, 'court', { nuts3: 'BG411' }, 'VAS_KZK_PROCUREMENT');
        addEdge(cId, caseId, 'kzk_vas', v.kzkDossierNo || 'КЗК');
        (v.judges || []).forEach(function (jn) {
          var cleanJ = sanitizeText(jn);
          if (!cleanJ) return;
          var jId = 'judge:' + norm(cleanJ);
          addNode(jId, cleanJ, 'judge', { judge: cleanJ, courtName: courtName }, 'VAS_KZK_PROCUREMENT');
          addEdge(jId, caseId, 'kzk_vas', 'ВАС');
        });
        (v.lawyers || []).slice(0, 3).forEach(function (ln) {
          var cleanL = sanitizeText(ln);
          if (!cleanL) return;
          var lId = 'lawyer:' + norm(cleanL);
          addNode(lId, cleanL, 'lawyer', { courtName: courtName }, 'VAS_KZK_PROCUREMENT');
          addEdge(lId, caseId, 'lawyer_judge', 'адвокат');
        });
        if (v.appellantName && !isExcludedName(v.appellantName)) {
          var pId = v.appellantEik ? 'party:' + v.appellantEik : 'party:' + norm(v.appellantName);
          addNode(pId, v.appellantName, classifyPartyType(v.appellantName), { eik: v.appellantEik || '', party: v.appellantName }, 'VAS_KZK_PROCUREMENT');
          addEdge(caseId, pId, 'kzk_vas', 'жалбоподател');
        }
        if (v.authorityName && !isExcludedName(v.authorityName) && norm(v.authorityName) !== norm('Възложител по преписка КЗК')) {
          var aId = v.authorityEik ? 'party:' + v.authorityEik : 'prosecutor:' + norm(v.authorityName);
          addNode(aId, v.authorityName, classifyPartyType(v.authorityName), { eik: v.authorityEik || '', party: v.authorityName }, 'VAS_KZK_PROCUREMENT');
          addEdge(caseId, aId, 'kzk_vas', 'възложител');
        }
      }

      function ingestAdfiKandCase(a) {
        if (!a || !a.caseNo) return;
        var caseNo = sanitizeText(a.caseNo);
        if (!caseNo) return;
        var courtName = sanitizeText(a.court || '');
        var caseId = 'case:adfi:' + norm(courtName) + ':' + norm(caseNo);
        var firstJudge = (a.judges || []).find(function (j) { return !isExcludedName(j); }) || '';
        addNode(caseId, caseNo, 'eiss_case', {
          caseNo: caseNo,
          court: courtName,
          courtName: courtName,
          outcome: sanitizeText(a.outcome || ''),
          actDate: sanitizeText(a.actDate || ''),
          caseUrl: a.caseUrl || '',
          violatedArticle: sanitizeText(a.violatedArticle || ''),
          fineAmount: sanitizeText(a.fineAmount || ''),
          nuts3: a.nuts3 || courtToNuts3[norm(courtName)] || '',
          judge: firstJudge,
          eik: a.authorityEik || '',
        }, 'ADFI_PENALTIES');
        if (courtName) {
          var cId = 'court:' + norm(courtName);
          addNode(cId, courtName, 'court', { nuts3: a.nuts3 || courtToNuts3[norm(courtName)] || '' }, 'ADFI_PENALTIES');
          addEdge(cId, caseId, 'adfi_kand', 'КАНД');
        }
        (a.judges || []).forEach(function (jn) {
          var cleanJ = sanitizeText(jn);
          if (!cleanJ) return;
          var jId = 'judge:' + norm(cleanJ);
          addNode(jId, cleanJ, 'judge', { judge: cleanJ, courtName: courtName }, 'ADFI_PENALTIES');
          addEdge(jId, caseId, 'adfi_kand', '');
        });
        (a.lawyers || []).slice(0, 2).forEach(function (ln) {
          var cleanL = sanitizeText(ln);
          if (!cleanL) return;
          var lId = 'lawyer:' + norm(cleanL);
          addNode(lId, cleanL, 'lawyer', { courtName: courtName }, 'ADFI_PENALTIES');
          addEdge(lId, caseId, 'lawyer_judge', '');
        });
        if (a.agency && !isExcludedName(a.agency)) {
          var agId = 'prosecutor:' + norm(a.agency);
          addNode(agId, a.agency, 'prosecutor', { party: a.agency }, 'ADFI_PENALTIES');
          addEdge(agId, caseId, 'adfi_kand', a.fineAmount || 'НП');
        }
        if (a.authorityName && !isExcludedName(a.authorityName) && a.authorityName.length > 5) {
          var auId = a.authorityEik ? 'party:' + a.authorityEik : 'party:' + norm(a.authorityName);
          addNode(auId, a.authorityName, classifyPartyType(a.authorityName), { eik: a.authorityEik || '', party: a.authorityName }, 'ADFI_PENALTIES');
          addEdge(caseId, auId, 'adfi_kand', '');
        }
      }

      if (customNodes && customEdges) {
        customNodes.forEach(function (cn) {
          addNode(cn.id, cn.label, cn.type, cn.meta, cn.cluster || 'JUDICIAL_HUBS_J3');
        });
        customEdges.forEach(function (ce) {
          addEdge(ce.source, ce.target, ce.kind || 'path_highlight', ce.label || '');
        });
      } else if (oblastNuts3) {
        var ob = oblastByNuts3[oblastNuts3];
        var obCourtSet = {};
        if (ob) {
          (ob.courts || []).forEach(function (c) {
            if (c && c.name) obCourtSet[norm(c.name)] = true;
          });
        }
        var unexpOb = (nd.unexplainedFlags || []).filter(function (f) {
          return f.nuts3 === oblastNuts3 || obCourtSet[norm(f.court)];
        });
        var zsrsOb = (nd.zsrsTop || []).filter(function (f) {
          return f.nuts3 === oblastNuts3 || obCourtSet[norm(f.court)];
        });
        var flagsOb = unexpOb.slice(0, 28).concat(zsrsOb.slice(0, 12));
        if (!flagsOb.length && ob && ob.topFlags) {
          flagsOb = ob.topFlags.slice(0, 24);
        }

        var partyEiksInOb = {};
        var partyNamesInOb = {};
        flagsOb.forEach(function (f) {
          if (isExcludedName(f.judge) || isExcludedName(f.party)) return;
          var pType = classifyPartyType(f.party);
          var cl = pType === 'prosecutor' ? 'SECURITY_EPPO' : 'JUDICIAL_HUBS_J3';
          var cId = 'court:' + norm(f.court);
          var jId = 'judge:' + norm(f.judge);
          var pId = f.eik ? 'party:' + f.eik : pType + ':' + norm(f.party);
          addNode(cId, f.court, 'court', { nuts3: oblastNuts3 }, cl);
          addNode(jId, f.judge, 'judge', { judge: f.judge, courtName: f.court, ratio: f.ratio }, cl);
          addNode(pId, f.party, pType, { eik: f.eik || '', party: f.party, procEurM: f.procEurM || 0 }, cl);
          if (f.eik) partyEiksInOb[f.eik] = pId;
          partyNamesInOb[norm(f.party)] = pId;
          addEdge(cId, jId, 'court_judge', '');
          addEdge(jId, pId, pType === 'prosecutor' ? 'zsrs_duty' : 'unexplained_red', '×' + Number(f.ratio || 0).toFixed(1).replace('.', ',') + ' (' + f.k + '/' + f.n + ')');
        });

        (nd.liveCommercialCases || []).forEach(function (c) {
          if (c.nuts3 === oblastNuts3 || obCourtSet[norm(c.court)]) ingestCommercialCase(c);
        });
        (nd.liveAdfiKandCases || []).forEach(function (a) {
          if (a.nuts3 === oblastNuts3 || obCourtSet[norm(a.court)]) ingestAdfiKandCase(a);
        });
        if (oblastNuts3 === 'BG411') {
          (nd.liveVasKzkCases || []).slice(0, 14).forEach(ingestVasKzkCase);
        }

        (nd.lawyerFlags || []).forEach(function (lf) {
          if (!obCourtSet[norm(lf.courtName)] && courtToNuts3[norm(lf.courtName)] !== oblastNuts3) return;
          if (isExcludedName(lf.judge) || isExcludedName(lf.representative)) return;
          var cId = 'court:' + norm(lf.courtName);
          var jId = 'judge:' + norm(lf.judge);
          var lId = 'lawyer:' + norm(lf.representative);
          addNode(cId, lf.courtName, 'court', { nuts3: oblastNuts3 }, 'JUDICIAL_HUBS_J3');
          addNode(jId, lf.judge, 'judge', { judge: lf.judge, courtName: lf.courtName }, 'JUDICIAL_HUBS_J3');
          addNode(lId, lf.representative, 'lawyer', { k: lf.k, nRep: lf.nRep, ratio: lf.ratio }, 'JUDICIAL_HUBS_J3');
          addEdge(cId, jId, 'court_judge', '');
          addEdge(lId, jId, 'lawyer_judge', '×' + Number(lf.ratio || 0).toFixed(1).replace('.', ',') + ' (' + lf.k + '/' + lf.nRep + ')');
        });

        (nd.conflictBridge || []).forEach(function (cb) {
          var matchCourt = (cb.courts || []).some(function (cn) {
            return obCourtSet[norm(cn)] || courtToNuts3[norm(cn)] === oblastNuts3;
          });
          var pId = (cb.eik && partyEiksInOb[cb.eik]) || partyNamesInOb[norm(cb.party)];
          if (!matchCourt && !pId) return;
          if (!pId) {
            pId = cb.eik ? 'party:' + cb.eik : 'party:' + norm(cb.party);
            addNode(pId, cb.party, classifyPartyType(cb.party), { eik: cb.eik, party: cb.party, procEurM: cb.procurementEurM }, 'POLITICAL_KPK');
          }
          (cb.officials || []).slice(0, 4).forEach(function (o) {
            if (isExcludedName(o.name)) return;
            var oId = 'official:' + norm(o.name);
            addNode(oId, o.name, 'official', { name: o.name, institution: o.institution, totalEurM: o.totalEurM }, 'POLITICAL_KPK');
            addEdge(pId, oId, 'conflict_official', 'КПК Табл. 9');
          });
        });
      } else if (preset === 'live_court_cases') {
        (nd.liveCommercialCases || []).forEach(ingestCommercialCase);
        (nd.liveVasKzkCases || []).forEach(ingestVasKzkCase);
        (nd.liveAdfiKandCases || []).forEach(ingestAdfiKandCase);
      } else if (preset === 'judicial_omni') {
        (nd.liveCommercialCases || []).slice(0, 22).forEach(ingestCommercialCase);
        (nd.liveVasKzkCases || []).slice(0, 16).forEach(ingestVasKzkCase);
        (nd.liveAdfiKandCases || []).slice(0, 16).forEach(ingestAdfiKandCase);
        (nd.conflictBridge || []).slice(0, 18).forEach(function (cb) {
          if (isExcludedName(cb.party)) return;
          var pType = classifyPartyType(cb.party);
          var pId = cb.eik ? 'party:' + cb.eik : pType + ':' + norm(cb.party);
          addNode(pId, cb.party, pType, { eik: cb.eik || '', party: cb.party, procEurM: cb.procurementEurM || 0 }, 'JUDICIAL_HUBS_J3');
          (cb.courts || []).slice(0, 1).forEach(function (cn) {
            var cId = 'court:' + norm(cn);
            addNode(cId, cn, 'court', { nuts3: courtToNuts3[norm(cn)] || '' }, 'JUDICIAL_HUBS_J3');
            addEdge(pId, cId, cb.unexplainedRedCount > 0 ? 'unexplained_red' : 'court_judge', cb.redFlagsCount + ' RED');
          });
          (cb.judges || []).slice(0, 2).forEach(function (jn) {
            if (isExcludedName(jn)) return;
            var jId = 'judge:' + norm(jn);
            addNode(jId, jn, 'judge', { judge: jn, courtName: (cb.courts && cb.courts[0]) || '', ratio: cb.maxRatio }, 'JUDICIAL_HUBS_J3');
            addEdge(pId, jId, cb.unexplainedRedCount > 0 ? 'unexplained_red' : 'court_judge', '×' + Number(cb.maxRatio || 0).toFixed(1).replace('.', ','));
            if (cb.courts && cb.courts[0]) {
              addEdge('court:' + norm(cb.courts[0]), jId, 'court_judge', '');
            }
          });
          (cb.officials || []).slice(0, 2).forEach(function (o) {
            if (isExcludedName(o.name)) return;
            var oId = 'official:' + norm(o.name);
            addNode(oId, o.name, 'official', { name: o.name, institution: o.institution || '', totalEurM: o.totalEurM || 0 }, 'POLITICAL_KPK');
            addEdge(pId, oId, 'conflict_official', 'КПК Табл. 9');
          });
        });
        (nd.lawyerFlags || []).slice(0, 14).forEach(function (lf) {
          if (isExcludedName(lf.judge) || isExcludedName(lf.representative)) return;
          var cId = 'court:' + norm(lf.courtName);
          var jId = 'judge:' + norm(lf.judge);
          var lId = 'lawyer:' + norm(lf.representative);
          addNode(cId, lf.courtName, 'court', { nuts3: courtToNuts3[norm(lf.courtName)] || '' }, 'JUDICIAL_HUBS_J3');
          addNode(jId, lf.judge, 'judge', { judge: lf.judge, courtName: lf.courtName, ratio: lf.ratio }, 'JUDICIAL_HUBS_J3');
          addNode(lId, lf.representative, 'lawyer', { k: lf.k, nRep: lf.nRep, ratio: lf.ratio }, 'JUDICIAL_HUBS_J3');
          addEdge(cId, jId, 'court_judge', '');
          addEdge(lId, jId, 'lawyer_judge', '×' + Number(lf.ratio || 0).toFixed(1).replace('.', ','));
        });
        (nd.zsrsTop || []).slice(0, 8).forEach(function (zf) {
          if (isExcludedName(zf.judge) || isExcludedName(zf.party)) return;
          var cId = 'court:' + norm(zf.court);
          var jId = 'judge:' + norm(zf.judge);
          var pId = zf.eik ? 'prosecutor:' + zf.eik : 'prosecutor:' + norm(zf.party);
          addNode(cId, zf.court, 'court', { nuts3: zf.nuts3 }, 'SECURITY_EPPO');
          addNode(jId, zf.judge, 'judge', { judge: zf.judge, courtName: zf.court, ratio: zf.ratio }, 'SECURITY_EPPO');
          addNode(pId, zf.party, 'prosecutor', { eik: zf.eik || '', party: zf.party }, 'SECURITY_EPPO');
          addEdge(cId, jId, 'court_judge', '');
          addEdge(jId, pId, 'zsrs_duty', '×' + Number(zf.ratio || 0).toFixed(1).replace('.', ','));
        });
        (payload.eppoLawSecurityRows || []).slice(0, 8).forEach(function (ep) {
          var clId = 'cluster:' + ep.id;
          addNode(clId, ep.name.slice(0, 40), 'case_cluster', { eik: ep.eik || '', recordId: ep.id, detail: ep.details }, 'SECURITY_EPPO');
          if (ep.eik) {
            var pId = 'party:' + ep.eik;
            addNode(pId, ep.name.split('→').pop().trim().slice(0, 38), ep.sector === 'law' ? 'lawyer' : 'party', { eik: ep.eik, recordId: ep.id }, 'SECURITY_EPPO');
            addEdge(pId, clId, 'multi_year', ep.val || 'EPPO');
          }
        });
      } else if (preset === 'judge_hubs') {
        (nd.multiFlagHubs || []).slice(0, 22).forEach(function (hub) {
          if (isExcludedName(hub.judge)) return;
          var n3 = courtToNuts3[norm(hub.courtName)] || '';
          var cId = 'court:' + norm(hub.courtName);
          var jId = 'judge:' + norm(hub.judge);
          addNode(cId, hub.courtName, 'court', { nuts3: n3 }, 'JUDICIAL_HUBS_J3');
          addNode(jId, hub.judge, 'judge', { judge: hub.judge, courtName: hub.courtName, ratio: hub.maxRatio, isHub: true }, 'JUDICIAL_HUBS_J3');
          addEdge(cId, jId, 'court_judge', hub.unexplainedCount + ' RED');
          (hub.parties || []).slice(0, 5).forEach(function (p) {
            if (isExcludedName(p.party)) return;
            var pType = classifyPartyType(p.party);
            var pId = p.eik ? 'party:' + p.eik : pType + ':' + norm(p.party);
            addNode(pId, p.party, pType, { eik: p.eik || '', party: p.party, procEurM: p.procEurM || 0, ratio: p.ratio }, pType === 'prosecutor' ? 'SECURITY_EPPO' : 'COMMERCIAL_DISPUTES');
            addEdge(jId, pId, 'unexplained_red', '×' + Number(p.ratio || 0).toFixed(1).replace('.', ',') + ' (' + p.k + '/' + p.n + ')');
          });
        });
      } else if (preset === 'multi_year') {
        var mySorted = (nd.multiYear || []).slice().sort(function (a, b) {
          var aU = a.tier === 'UNEXPLAINED_PRIORITY' ? 0 : 1;
          var bU = b.tier === 'UNEXPLAINED_PRIORITY' ? 0 : 1;
          return aU - bU || b.maxRatio - a.maxRatio;
        });
        mySorted.slice(0, 36).forEach(function (my) {
          if (isExcludedName(my.judge) || isExcludedName(my.party)) return;
          var n3 = courtToNuts3[norm(my.courtName)] || '';
          var cId = 'court:' + norm(my.courtName);
          var jId = 'judge:' + norm(my.judge);
          var pType = classifyPartyType(my.party);
          var pId = my.eik ? 'party:' + my.eik : pType + ':' + norm(my.party);
          var clId = 'cluster:my:' + norm(my.party) + ':' + norm(my.judge);
          var yrLbl = (my.years || []).join('+');
          addNode(cId, my.courtName, 'court', { nuts3: n3 }, 'JUDICIAL_HUBS_J3');
          addNode(jId, my.judge, 'judge', { judge: my.judge, courtName: my.courtName, ratio: my.maxRatio }, 'JUDICIAL_HUBS_J3');
          addNode(pId, my.party, pType, { eik: my.eik || '', party: my.party, procEurM: my.procEurM || 0 }, 'COMMERCIAL_DISPUTES');
          addNode(clId, 'Рецидив ' + yrLbl, 'case_cluster', {
            judge: my.judge,
            eik: my.eik || '',
            ratio: my.maxRatio,
            detail: my.party + ' → ' + my.judge + ' (' + my.totalK + '/' + my.totalN + ' дела)',
          }, 'SECURITY_EPPO');
          addEdge(cId, jId, 'court_judge', '');
          addEdge(jId, clId, 'multi_year', '×' + Number(my.maxRatio || 0).toFixed(1).replace('.', ','));
          addEdge(clId, pId, 'multi_year', yrLbl);
        });
      } else if (preset === 'lawyers_j3') {
        (nd.lawyerFlags || []).forEach(function (lf) {
          if (isExcludedName(lf.judge) || isExcludedName(lf.representative)) return;
          var n3 = courtToNuts3[norm(lf.courtName)] || '';
          var cId = 'court:' + norm(lf.courtName);
          var jId = 'judge:' + norm(lf.judge);
          var lId = 'lawyer:' + norm(lf.representative);
          addNode(cId, lf.courtName, 'court', { nuts3: n3 }, 'JUDICIAL_HUBS_J3');
          addNode(jId, lf.judge, 'judge', { judge: lf.judge, courtName: lf.courtName, ratio: lf.ratio }, 'JUDICIAL_HUBS_J3');
          addNode(lId, lf.representative, 'lawyer', { k: lf.k, nRep: lf.nRep, ratio: lf.ratio }, 'JUDICIAL_HUBS_J3');
          addEdge(cId, jId, 'court_judge', '');
          addEdge(lId, jId, 'lawyer_judge', '×' + Number(lf.ratio || 0).toFixed(1).replace('.', ',') + ' (' + lf.k + '/' + lf.nRep + ')');
          (lf.topClients || []).slice(0, 2).forEach(function (cl) {
            if (isExcludedName(cl)) return;
            var clType = classifyPartyType(cl);
            var pId = clType + ':' + norm(cl);
            addNode(pId, cl, clType, { party: cl }, 'COMMERCIAL_DISPUTES');
            addEdge(pId, lId, 'lawyer_judge', 'клиент');
          });
        });
        (payload.eppoLawSecurityRows || []).forEach(function (row) {
          if (row.sector !== 'law' || String(row.cat || '').indexOf('ЗЧОД') !== -1) return;
          var lId = row.eik ? 'lawyer:eik:' + row.eik : 'lawyer:' + norm(row.name);
          addNode(lId, row.name, 'lawyer', { eik: row.eik || '', recordId: row.id }, 'JUDICIAL_HUBS_J3');
          if (row.authEik) {
            var aId = 'party:' + row.authEik;
            addNode(aId, 'Възложител ЕИК ' + row.authEik, 'prosecutor', { eik: row.authEik, recordId: row.id }, 'POLITICAL_KPK');
            addEdge(aId, lId, 'lawyer_judge', row.val || 'J3');
          }
        });
      } else if (preset === 'unexplained_top') {
        (nd.unexplainedFlags || []).slice(0, 54).forEach(function (f) {
          if (isExcludedName(f.judge) || isExcludedName(f.party)) return;
          var cId = 'court:' + norm(f.court);
          var jId = 'judge:' + norm(f.judge);
          var pType = classifyPartyType(f.party);
          var pId = f.eik ? 'party:' + f.eik : pType + ':' + norm(f.party);
          addNode(cId, f.court, 'court', { nuts3: f.nuts3 }, 'JUDICIAL_HUBS_J3');
          addNode(jId, f.judge, 'judge', { judge: f.judge, courtName: f.court, ratio: f.ratio }, 'JUDICIAL_HUBS_J3');
          addNode(pId, f.party, pType, { eik: f.eik || '', party: f.party, procEurM: f.procEurM || 0, ratio: f.ratio }, 'COMMERCIAL_DISPUTES');
          addEdge(cId, jId, 'court_judge', '');
          addEdge(jId, pId, 'unexplained_red', '×' + Number(f.ratio || 0).toFixed(1).replace('.', ',') + ' (' + f.k + '/' + f.n + ')');
          if (f.caseRef && f.caseUrl) {
            var csId = 'case:red:' + norm(f.court) + ':' + norm(f.caseRef);
            addNode(csId, 'Дело ' + f.caseRef, 'eiss_case', {
              caseNo: 'Дело ' + f.caseRef,
              court: f.court,
              courtName: f.court,
              caseUrl: f.caseUrl,
              nuts3: f.nuts3,
              judge: f.judge,
              eik: f.eik || '',
              ratio: f.ratio,
            }, 'COMMERCIAL_DISPUTES');
            addEdge(jId, csId, 'eiss_case', '');
          }
        });
      } else if (preset === 'zsrs_security') {
        (nd.zsrsTop || []).slice(0, 36).forEach(function (f) {
          if (isExcludedName(f.judge) || isExcludedName(f.party)) return;
          var cId = 'court:' + norm(f.court);
          var jId = 'judge:' + norm(f.judge);
          var pId = f.eik ? 'prosecutor:' + f.eik : 'prosecutor:' + norm(f.party);
          addNode(cId, f.court, 'court', { nuts3: f.nuts3 }, 'SECURITY_EPPO');
          addNode(jId, f.judge, 'judge', { judge: f.judge, courtName: f.court, ratio: f.ratio }, 'SECURITY_EPPO');
          addNode(pId, f.party, 'prosecutor', { eik: f.eik || '', party: f.party, ratio: f.ratio }, 'SECURITY_EPPO');
          addEdge(cId, jId, 'court_judge', '');
          addEdge(jId, pId, 'zsrs_duty', '×' + Number(f.ratio || 0).toFixed(1).replace('.', ',') + ' (' + f.k + '/' + f.n + ')');
        });
        (payload.securityFlags || []).slice(0, 12).forEach(function (sf) {
          if (isExcludedName(sf.judge) || isExcludedName(sf.party)) return;
          var jId = 'judge:' + norm(sf.judge.split('(')[0]);
          var pId = sf.eik ? 'prosecutor:' + sf.eik : 'prosecutor:' + norm(sf.party);
          addNode(jId, sf.judge, 'judge', { judge: sf.judge.split('(')[0].trim(), recordId: sf.id }, 'SECURITY_EPPO');
          addNode(pId, sf.party, 'prosecutor', { eik: sf.eik || '', recordId: sf.id }, 'SECURITY_EPPO');
          addEdge(jId, pId, 'zsrs_duty', sf.mult || 'ЗСРС');
        });
      } else if (preset === 'politicians_eppo') {
        (payload.politicians || []).forEach(function (pol) {
          if (isExcludedName(pol.name)) return;
          var oId = 'official:' + norm(pol.name);
          addNode(oId, pol.name, 'official', { name: pol.name, institution: pol.role, recordId: pol.id }, 'POLITICAL_KPK');
          var eiks = (pol.eiks || []).filter(Boolean);
          if (eiks.length) {
            eiks.slice(0, 3).forEach(function (eik, i) {
              var pId = 'party:' + eik;
              var lbl = i === 0 ? (pol.company || 'ЕИК ' + eik) : 'ЕИК ' + eik;
              addNode(pId, lbl.slice(0, 44), 'party', { eik: eik, recordId: pol.id }, 'POLITICAL_KPK');
              addEdge(oId, pId, 'conflict_official', pol.eur || 'КПК');
            });
          } else {
            var pId2 = 'party:pol:' + pol.id;
            addNode(pId2, (pol.company || pol.sectorLabel || 'Свързано дружество').slice(0, 44), 'party', { recordId: pol.id }, 'POLITICAL_KPK');
            addEdge(oId, pId2, 'conflict_official', pol.eur || '');
          }
        });
        (payload.eppoLawSecurityRows || []).forEach(function (ep) {
          var clId = 'cluster:' + ep.id;
          addNode(clId, ep.name.slice(0, 44), 'case_cluster', { eik: ep.eik || '', recordId: ep.id, detail: ep.details }, 'SECURITY_EPPO');
          if (ep.eik) {
            var pId = 'party:' + ep.eik;
            addNode(pId, ep.name.split('→').pop().trim().slice(0, 40), ep.sector === 'law' ? 'lawyer' : 'party', { eik: ep.eik, recordId: ep.id }, 'SECURITY_EPPO');
            addEdge(pId, clId, 'multi_year', ep.val || 'EPPO');
          }
          if (ep.authEik) {
            var aId = 'party:' + ep.authEik;
            addNode(aId, 'Орган ЕИК ' + ep.authEik, 'prosecutor', { eik: ep.authEik, recordId: ep.id }, 'SECURITY_EPPO');
            addEdge(aId, clId, 'zsrs_duty', ep.cat || '');
          }
        });
        (payload.cartelZmipRows || []).forEach(function (cz) {
          var pId = cz.eik ? 'party:' + cz.eik : 'party:' + cz.id;
          var clId = 'cluster:' + cz.id;
          addNode(pId, cz.firm.slice(0, 44), 'party', { eik: cz.eik || '', recordId: cz.id }, 'COMMERCIAL_DISPUTES');
          addNode(clId, cz.sectorLabel + ' · Анекси/ЗМИП', 'case_cluster', { eik: cz.eik || '', recordId: cz.id, detail: cz.annex }, 'COMMERCIAL_DISPUTES');
          addEdge(pId, clId, 'unexplained_red', cz.zop || '');
        });
      } else {
        (nd.conflictBridge || []).forEach(function (cb) {
          if (isExcludedName(cb.party)) return;
          var pType = classifyPartyType(cb.party);
          var pId = cb.eik ? 'party:' + cb.eik : pType + ':' + norm(cb.party);
          addNode(pId, cb.party, pType, { eik: cb.eik || '', party: cb.party, procEurM: cb.procurementEurM || 0, ratio: cb.maxRatio }, 'COMMERCIAL_DISPUTES');
          (cb.courts || []).slice(0, 2).forEach(function (cn) {
            var cId = 'court:' + norm(cn);
            addNode(cId, cn, 'court', { nuts3: courtToNuts3[norm(cn)] || '' }, 'JUDICIAL_HUBS_J3');
            addEdge(pId, cId, cb.unexplainedRedCount > 0 ? 'unexplained_red' : 'court_judge', cb.redFlagsCount + ' RED');
          });
          (cb.judges || []).slice(0, 4).forEach(function (jn) {
            if (isExcludedName(jn)) return;
            var jId = 'judge:' + norm(jn);
            addNode(jId, jn, 'judge', { judge: jn, courtName: (cb.courts && cb.courts[0]) || '', ratio: cb.maxRatio }, 'JUDICIAL_HUBS_J3');
            addEdge(pId, jId, cb.unexplainedRedCount > 0 ? 'unexplained_red' : 'court_judge', '×' + Number(cb.maxRatio || 0).toFixed(1).replace('.', ','));
            if (cb.courts && cb.courts[0]) {
              addEdge('court:' + norm(cb.courts[0]), jId, 'court_judge', '');
            }
          });
          (cb.officials || []).slice(0, 4).forEach(function (o) {
            if (isExcludedName(o.name)) return;
            var oId = 'official:' + norm(o.name);
            addNode(oId, o.name, 'official', { name: o.name, institution: o.institution || '', totalEurM: o.totalEurM || 0 }, 'POLITICAL_KPK');
            addEdge(pId, oId, 'conflict_official', 'КПК Табл. 9');
          });
        });
      }

      state.allNodes = nodes;
      state.allEdges = edges;
      state.allNodeById = nodesMap;
      state.morph = null;
      state.camAnim = null;
      state.initialized = true;

      finalizeGraphTopology(false);

      // Synchronous 85-tick Mrezhata physics pre-warm so canvas opens crisp & untangled
      if (state.layoutMode === 'cluster') {
        state.alpha = 1.0;
        var savedPause = state.physicsPaused;
        state.physicsPaused = false;
        for (var warm = 0; warm < 85; warm++) {
          stepForcePhysics();
        }
        state.physicsPaused = savedPause;
        state.alpha = 0.24;
        if (state.active) {
          fitCamera(false);
          startLoop();
        }
      } else {
        applyLayout(state.layoutMode, false);
        if (state.active) startLoop();
      }
    }

    // -------------------------------------------------------------------------
    // Animation Loop & Selection / Camera Fly-To
    // -------------------------------------------------------------------------
    function renderTick(now) {
      state.raf = 0;
      if (!state.active || !state.initialized) return;

      resizeCanvasDims();
      var needsNext = false;

      if (state.camAnim) {
        var ct = Math.min(1, (now - state.camAnim.start) / state.camAnim.dur);
        var ce = 1 - Math.pow(1 - ct, 3);
        state.camX = state.camAnim.sx + (state.camAnim.tx - state.camAnim.sx) * ce;
        state.camY = state.camAnim.sy + (state.camAnim.ty - state.camAnim.sy) * ce;
        state.zoom = state.camAnim.sz + (state.camAnim.tz - state.camAnim.sz) * ce;
        if (ct < 1) needsNext = true;
        else { state.camAnim = null; updateTelemetryAndKpis(); }
      }

      if (state.morph) {
        var mt = Math.min(1, (now - state.morph.start) / state.morph.dur);
        var me = 1 - Math.pow(1 - mt, 3);
        for (var mi = 0; mi < state.allNodes.length; mi++) {
          var mn = state.allNodes[mi];
          var o = state.morph.origins[mn.id];
          var tg = state.morph.targets[mn.id];
          if (o && tg) {
            mn.x = o.x + (tg.x - o.x) * me;
            mn.y = o.y + (tg.y - o.y) * me;
          }
        }
        if (mt < 1) needsNext = true;
        else state.morph = null;
      }

      if (stepForcePhysics()) needsNext = true;

      if (state.selected || state.pathNodeSet) {
        state.pulsePhase = (state.pulsePhase + 0.009) % 1;
        needsNext = true;
      }

      ctx.save();
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      drawGraphToContext(ctx, state.width, state.height, !state.canvasDark, false);
      ctx.restore();
      drawMinimap();

      if (needsNext || state.dragging || state.panning || state.minimapPanning) {
        state.raf = window.requestAnimationFrame(renderTick);
      }
    }

    function requestRedraw() {
      if (!state.active || !state.initialized) return;
      if (!state.raf) {
        state.raf = window.requestAnimationFrame(renderTick);
      }
    }

    function startLoop() {
      if (state.raf) window.cancelAnimationFrame(state.raf);
      state.raf = 0;
      if (state.active) {
        state.raf = window.requestAnimationFrame(renderTick);
      }
    }

    function pauseLoop() {
      state.active = false;
      if (state.raf) {
        window.cancelAnimationFrame(state.raf);
        state.raf = 0;
      }
    }

    function activateLoop() {
      state.active = true;
      if (!state.initialized) {
        buildGraph(presetSel.value || 'judicial_omni', oblastSel ? oblastSel.value : '');
      } else {
        resizeCanvasDims();
        fitCamera(false);
        startLoop();
      }
    }

    function selectAndFocusNode(node, shouldFly) {
      if (!node || !state.allNodeById[node.id]) return;
      state.selected = node;
      recomputeHopSet();
      renderInspectorAndConnectivity(node);
      updateTelemetryAndKpis();
      if (state.layoutMode === 'radial' && shouldFly) {
        applyLayout('radial', true);
        return;
      }
      if (shouldFly) {
        var tz = Math.max(state.zoom, 1.28);
        var drawerOffset = (inspector && inspector.classList.contains('is-open') && state.width > 820) ? -190 : 0;
        animateCameraTo(state.width / 2 + drawerOffset - node.x * tz, state.height / 2 - node.y * tz, tz, 420);
      } else {
        startLoop();
      }
    }

    function ensureNodeUnfiltered(n) {
      if (!n) return;
      if (activeTypes[n.type] === false) {
        ALL_NODE_TYPES.forEach(function (t) { activeTypes[t] = true; });
        typeFilterBtns.forEach(function (b) { b.classList.add('is-active'); });
      }
      if (state.minRisk > (n.riskScore || 0)) {
        state.minRisk = 0;
        if (riskSlider) riskSlider.value = '0';
        if (riskValEl) riskValEl.textContent = 'Всички';
      }
      if (state.searchQuery) {
        state.searchQuery = '';
      }
    }

    function focusNodeByQuery(query) {
      var q = norm(sanitizeText(query));
      if (!q) return false;
      if (!state.initialized) {
        buildGraph(presetSel.value || 'judicial_omni', oblastSel ? oblastSel.value : '');
      }
      function matchInList(list) {
        return (list || []).find(function (n) {
          if (isExcludedName(n.label)) return false;
          var m = n.meta || {};
          var hay = norm([n.label, n.id, m.eik || '', m.caseNo || '', m.courtName || '', m.judge || ''].join(' '));
          return hay.indexOf(q) !== -1;
        });
      }
      var hit = matchInList(state.allNodes);
      if (!hit && presetSel.value !== 'judicial_omni') {
        presetSel.value = 'judicial_omni';
        if (oblastSel) oblastSel.value = '';
        buildGraph('judicial_omni', '');
        hit = matchInList(state.allNodes);
      }
      if (!hit) {
        // Inject node + 1-hop neighborhood from 12-dataset Global Index directly into active graph
        var gIdx = buildGlobalIndex();
        var gId = Object.keys(gIdx.meta).find(function (id) {
          var gm = gIdx.meta[id];
          if (!gm || isExcludedName(gm.label)) return false;
          var hay = norm([gm.label, gm.id, (gm.meta && gm.meta.eik) || '', (gm.meta && gm.meta.caseNo) || ''].join(' '));
          return hay.indexOf(q) !== -1;
        });
        if (gId) {
          var rootM = gIdx.meta[gId];
          var rootN = {
            id: rootM.id,
            label: rootM.label,
            type: rootM.type,
            cluster: 'JUDICIAL_HUBS_J3',
            allClusters: ['JUDICIAL_HUBS_J3'],
            meta: rootM.meta || {},
            isHub: Boolean(rootM.meta && rootM.meta.isHub),
            isBridge: false,
            pinned: false,
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            degree: 0,
            riskScore: 76,
            centralityScore: 45,
            betweenness: 0,
            amountWeight: 0,
            radius: 12,
          };
          state.allNodes.push(rootN);
          state.allNodeById[rootN.id] = rootN;
          var gNbs = (gIdx.adj[gId] || []).slice(0, 12);
          gNbs.forEach(function (nb, idx) {
            var nm = gIdx.meta[nb.to];
            if (!nm || isExcludedName(nm.label)) return;
            if (!state.allNodeById[nm.id]) {
              var ang = (idx / Math.max(1, gNbs.length)) * Math.PI * 2;
              var nn = {
                id: nm.id,
                label: nm.label,
                type: nm.type,
                cluster: 'JUDICIAL_HUBS_J3',
                allClusters: ['JUDICIAL_HUBS_J3'],
                meta: nm.meta || {},
                isHub: false,
                isBridge: false,
                pinned: false,
                x: Math.cos(ang) * 140,
                y: Math.sin(ang) * 140,
                vx: 0,
                vy: 0,
                degree: 0,
                riskScore: 68,
                centralityScore: 25,
                betweenness: 0,
                amountWeight: 0,
                radius: 10,
              };
              state.allNodes.push(nn);
              state.allNodeById[nn.id] = nn;
            }
            state.allEdges.push({ source: rootN.id, target: nm.id, kind: 'unexplained_red', label: nb.rel || '' });
          });
          finalizeGraphTopology(false);
          hit = rootN;
        }
      }
      if (hit) {
        ensureNodeUnfiltered(hit);
        selectAndFocusNode(hit, true);
        return true;
      }
      return false;
    }

    // -------------------------------------------------------------------------
    // Global Multi-Registry Index (12 Datasets) for 8-Hop BFS & Autocomplete
    // -------------------------------------------------------------------------
    var globalIndexCache = null;

    function buildGlobalIndex() {
      if (globalIndexCache) return globalIndexCache;
      var adj = {};
      var meta = {};
      var deg = {};
      var seenEdge = {};

      function link(a, aLbl, aType, aMeta, b, bLbl, bType, bMeta, rel) {
        var cleanA = sanitizeText(aLbl);
        var cleanB = sanitizeText(bLbl);
        if (!a || !b || a === b || !cleanA || !cleanB || isExcludedName(cleanA) || isExcludedName(cleanB)) return;
        if (!meta[a]) {
          meta[a] = { id: a, label: cleanA, type: aType, meta: aMeta || {} };
          deg[a] = 0;
        }
        if (!meta[b]) {
          meta[b] = { id: b, label: cleanB, type: bType, meta: bMeta || {} };
          deg[b] = 0;
        }
        var ek = a < b ? a + '|' + b : b + '|' + a;
        if (seenEdge[ek]) return;
        seenEdge[ek] = true;
        if (!adj[a]) adj[a] = [];
        if (!adj[b]) adj[b] = [];
        var cleanRel = sanitizeText(rel);
        adj[a].push({ to: b, rel: cleanRel });
        adj[b].push({ to: a, rel: cleanRel });
        deg[a]++;
        deg[b]++;
      }

      (nd.unexplainedFlags || []).concat(nd.zsrsTop || []).forEach(function (f) {
        if (isExcludedName(f.judge) || isExcludedName(f.party)) return;
        var cId = 'court:' + norm(f.court);
        var jId = 'judge:' + norm(f.judge);
        var pType = classifyPartyType(f.party);
        var pId = f.eik ? 'party:' + f.eik : pType + ':' + norm(f.party);
        link(cId, f.court, 'court', { nuts3: f.nuts3 }, jId, f.judge, 'judge', { judge: f.judge, courtName: f.court }, 'докладчик');
        link(jId, f.judge, 'judge', { judge: f.judge, courtName: f.court, ratio: f.ratio }, pId, f.party, pType, { eik: f.eik || '', party: f.party, procEurM: f.procEurM || 0 }, '×' + Number(f.ratio || 0).toFixed(1).replace('.', ','));
      });

      (nd.multiFlagHubs || []).forEach(function (hub) {
        if (isExcludedName(hub.judge)) return;
        var cId = 'court:' + norm(hub.courtName);
        var jId = 'judge:' + norm(hub.judge);
        link(cId, hub.courtName, 'court', { nuts3: courtToNuts3[norm(hub.courtName)] || '' }, jId, hub.judge, 'judge', { judge: hub.judge, courtName: hub.courtName, isHub: true }, 'хъб');
        (hub.parties || []).forEach(function (p) {
          if (isExcludedName(p.party)) return;
          var pType = classifyPartyType(p.party);
          var pId = p.eik ? 'party:' + p.eik : pType + ':' + norm(p.party);
          link(jId, hub.judge, 'judge', { judge: hub.judge, isHub: true }, pId, p.party, pType, { eik: p.eik || '', party: p.party, procEurM: p.procEurM || 0 }, '×' + Number(p.ratio || 0).toFixed(1).replace('.', ','));
        });
      });

      (nd.lawyerFlags || []).forEach(function (lf) {
        if (isExcludedName(lf.judge) || isExcludedName(lf.representative)) return;
        var cId = 'court:' + norm(lf.courtName);
        var jId = 'judge:' + norm(lf.judge);
        var lId = 'lawyer:' + norm(lf.representative);
        link(cId, lf.courtName, 'court', { nuts3: courtToNuts3[norm(lf.courtName)] || '' }, jId, lf.judge, 'judge', { judge: lf.judge, courtName: lf.courtName }, 'съд');
        link(lId, lf.representative, 'lawyer', { k: lf.k, nRep: lf.nRep, ratio: lf.ratio }, jId, lf.judge, 'judge', { judge: lf.judge }, 'адвокат');
        (lf.topClients || []).forEach(function (cl) {
          if (isExcludedName(cl)) return;
          var clType = classifyPartyType(cl);
          link('party:' + norm(cl), cl, clType, { party: cl }, lId, lf.representative, 'lawyer', {}, 'клиент');
        });
      });

      (nd.conflictBridge || []).forEach(function (cb) {
        if (isExcludedName(cb.party)) return;
        var pType = classifyPartyType(cb.party);
        var pId = cb.eik ? 'party:' + cb.eik : pType + ':' + norm(cb.party);
        (cb.courts || []).forEach(function (cn) {
          link(pId, cb.party, pType, { eik: cb.eik || '', procEurM: cb.procurementEurM || 0 }, 'court:' + norm(cn), cn, 'court', { nuts3: courtToNuts3[norm(cn)] || '' }, 'дела');
        });
        (cb.judges || []).forEach(function (jn) {
          if (isExcludedName(jn)) return;
          link(pId, cb.party, pType, { eik: cb.eik || '', procEurM: cb.procurementEurM || 0 }, 'judge:' + norm(jn), jn, 'judge', { judge: jn, courtName: (cb.courts && cb.courts[0]) || '' }, 'RED');
        });
        (cb.officials || []).forEach(function (o) {
          if (isExcludedName(o.name)) return;
          link(pId, cb.party, pType, { eik: cb.eik || '', procEurM: cb.procurementEurM || 0 }, 'official:' + norm(o.name), o.name, 'official', { name: o.name, institution: o.institution || '', totalEurM: o.totalEurM || 0 }, 'КПК');
        });
      });

      (nd.multiYear || []).forEach(function (my) {
        if (isExcludedName(my.party) || isExcludedName(my.judge)) return;
        var pType = classifyPartyType(my.party);
        var pId = my.eik ? 'party:' + my.eik : pType + ':' + norm(my.party);
        var jId = 'judge:' + norm(my.judge);
        link(pId, my.party, pType, { eik: my.eik || '' }, jId, my.judge, 'judge', { judge: my.judge, courtName: my.courtName }, (my.years || []).join('+'));
      });

      (nd.liveCommercialCases || []).forEach(function (c) {
        if (!c || !c.caseNo) return;
        var caseId = 'case:comm:' + norm(c.court) + ':' + norm(c.caseNo);
        var caseMeta = { caseNo: c.caseNo, court: c.court, outcome: c.outcome, actDate: c.actDate, caseUrl: c.caseUrl, nuts3: c.nuts3, eik: c.contractorEik || c.authorityEik || '' };
        if (c.court) link('court:' + norm(c.court), c.court, 'court', { nuts3: c.nuts3 }, caseId, c.caseNo, 'eiss_case', caseMeta, 'ТД');
        (c.judges || []).forEach(function (jn) {
          if (!isExcludedName(jn)) link('judge:' + norm(jn), jn, 'judge', { judge: jn, courtName: c.court }, caseId, c.caseNo, 'eiss_case', caseMeta, c.actDate || 'съдия');
        });
        (c.lawyers || []).forEach(function (ln) {
          if (!isExcludedName(ln)) link('lawyer:' + norm(ln), ln, 'lawyer', {}, caseId, c.caseNo, 'eiss_case', caseMeta, 'адвокат');
        });
        if (c.authorityName && !isExcludedName(c.authorityName)) {
          var aId = c.authorityEik ? 'party:' + c.authorityEik : 'prosecutor:' + norm(c.authorityName);
          link(caseId, c.caseNo, 'eiss_case', caseMeta, aId, c.authorityName, classifyPartyType(c.authorityName), { eik: c.authorityEik || '' }, 'страна');
        }
        if (c.contractorName && !isExcludedName(c.contractorName)) {
          var kId = c.contractorEik ? 'party:' + c.contractorEik : 'party:' + norm(c.contractorName);
          link(caseId, c.caseNo, 'eiss_case', caseMeta, kId, c.contractorName, classifyPartyType(c.contractorName), { eik: c.contractorEik || '' }, 'страна');
        }
      });

      (nd.liveVasKzkCases || []).forEach(function (v) {
        if (!v || !v.vasCaseNo) return;
        var caseId = 'case:vas:' + norm(v.vasCaseNo);
        var caseMeta = { caseNo: v.vasCaseNo, court: v.court, outcome: v.vasOutcome, actDate: v.vasActDate, caseUrl: v.caseUrl, kzkDossierNo: v.kzkDossierNo, nuts3: 'BG411', eik: v.appellantEik || v.authorityEik || '' };
        link('court:' + norm(v.court), v.court, 'court', { nuts3: 'BG411' }, caseId, v.vasCaseNo, 'eiss_case', caseMeta, v.kzkDossierNo || 'ВАС');
        (v.judges || []).forEach(function (jn) {
          if (!isExcludedName(jn)) link('judge:' + norm(jn), jn, 'judge', { judge: jn, courtName: v.court }, caseId, v.vasCaseNo, 'eiss_case', caseMeta, 'съдия');
        });
        (v.lawyers || []).forEach(function (ln) {
          if (!isExcludedName(ln)) link('lawyer:' + norm(ln), ln, 'lawyer', {}, caseId, v.vasCaseNo, 'eiss_case', caseMeta, 'адвокат');
        });
        if (v.appellantName && !isExcludedName(v.appellantName)) {
          var pId = v.appellantEik ? 'party:' + v.appellantEik : 'party:' + norm(v.appellantName);
          link(caseId, v.vasCaseNo, 'eiss_case', caseMeta, pId, v.appellantName, classifyPartyType(v.appellantName), { eik: v.appellantEik || '' }, 'жалбоподател');
        }
        if (v.authorityName && !isExcludedName(v.authorityName) && norm(v.authorityName) !== norm('Възложител по преписка КЗК')) {
          var auId = v.authorityEik ? 'party:' + v.authorityEik : 'prosecutor:' + norm(v.authorityName);
          link(caseId, v.vasCaseNo, 'eiss_case', caseMeta, auId, v.authorityName, classifyPartyType(v.authorityName), { eik: v.authorityEik || '' }, 'възложител');
        }
      });

      (nd.liveAdfiKandCases || []).forEach(function (a) {
        if (!a || !a.caseNo) return;
        var caseId = 'case:adfi:' + norm(a.court) + ':' + norm(a.caseNo);
        var caseMeta = { caseNo: a.caseNo, court: a.court, outcome: a.outcome, actDate: a.actDate, caseUrl: a.caseUrl, violatedArticle: a.violatedArticle, fineAmount: a.fineAmount, nuts3: a.nuts3, eik: a.authorityEik || '' };
        if (a.court) link('court:' + norm(a.court), a.court, 'court', { nuts3: a.nuts3 }, caseId, a.caseNo, 'eiss_case', caseMeta, 'КАНД');
        (a.judges || []).forEach(function (jn) {
          if (!isExcludedName(jn)) link('judge:' + norm(jn), jn, 'judge', { judge: jn, courtName: a.court }, caseId, a.caseNo, 'eiss_case', caseMeta, 'съдия');
        });
        if (a.agency && !isExcludedName(a.agency)) {
          link('prosecutor:' + norm(a.agency), a.agency, 'prosecutor', {}, caseId, a.caseNo, 'eiss_case', caseMeta, a.fineAmount || 'НП');
        }
        if (a.authorityName && !isExcludedName(a.authorityName) && a.authorityName.length > 5) {
          var auId = a.authorityEik ? 'party:' + a.authorityEik : 'party:' + norm(a.authorityName);
          link(caseId, a.caseNo, 'eiss_case', caseMeta, auId, a.authorityName, classifyPartyType(a.authorityName), { eik: a.authorityEik || '' }, 'обект');
        }
      });

      (payload.politicians || []).forEach(function (pol) {
        if (isExcludedName(pol.name)) return;
        var oId = 'official:' + norm(pol.name);
        (pol.eiks || []).forEach(function (eik) {
          if (!eik) return;
          link(oId, pol.name, 'official', { name: pol.name, institution: pol.role, recordId: pol.id }, 'party:' + eik, pol.company || 'ЕИК ' + eik, 'party', { eik: eik, recordId: pol.id }, 'КПК');
        });
      });

      (payload.eppoLawSecurityRows || []).concat(payload.cartelZmipRows || []).forEach(function (r) {
        if (r.eik && r.authEik) {
          link('party:' + r.eik, r.name || r.firm || r.eik, r.sector === 'law' ? 'lawyer' : 'party', { eik: r.eik, recordId: r.id }, 'party:' + r.authEik, 'Възложител ' + r.authEik, 'prosecutor', { eik: r.authEik, recordId: r.id }, r.val || r.zop || 'ЗОП');
        }
      });

      var items = Object.keys(meta)
        .map(function (id) {
          var m = meta[id];
          return {
            id: id,
            label: m.label,
            type: m.type,
            eik: (m.meta && m.meta.eik) || '',
            deg: deg[id] || 0,
            searchBlob: norm(m.label + ' ' + ((m.meta && m.meta.eik) || '') + ' ' + ((m.meta && m.meta.courtName) || '')),
          };
        })
        .sort(function (a, b) {
          return b.deg - a.deg || a.label.localeCompare(b.label, 'bg');
        });

      globalIndexCache = { adj: adj, meta: meta, items: items };
      return globalIndexCache;
    }

    function clearActivePath() {
      state.pathNodeSet = null;
      state.pathEdgeSet = null;
      state.pathSequence = null;
      if (btnClearPath) btnClearPath.hidden = true;
      if (pathBox) {
        pathBox.style.display = 'none';
        pathBox.innerHTML = '';
      }
      updateTelemetryAndKpis();
      requestRedraw();
    }

    function runShortestPath(fromQ, toQ) {
      var fq = norm(sanitizeText(fromQ));
      var tq = norm(sanitizeText(toQ));
      if (!fq || !tq) return;

      if (!state.initialized) {
        buildGraph(presetSel.value || 'judicial_omni', oblastSel ? oblastSel.value : '');
      }
      if (pathPanelEl) pathPanelEl.hidden = false;
      if (btnTogglePathPanel) btnTogglePathPanel.classList.add('is-active');

      var idxData = buildGlobalIndex();
      var adj = idxData.adj;
      var meta = idxData.meta;

      var starts = [];
      var targets = {};
      Object.keys(meta).forEach(function (id) {
        var m = meta[id];
        if (isExcludedName(m.label)) return;
        var nLbl = norm(m.label);
        var nId = norm(m.id);
        var nEik = norm((m.meta && m.meta.eik) || '');
        if (nLbl.indexOf(fq) !== -1 || nId.indexOf(fq) !== -1 || (nEik && nEik === fq)) starts.push(id);
        if (nLbl.indexOf(tq) !== -1 || nId.indexOf(tq) !== -1 || (nEik && nEik === tq)) targets[id] = true;
      });

      if (pathBox) pathBox.style.display = 'block';
      if (btnClearPath) btnClearPath.hidden = false;
      if (!starts.length || !Object.keys(targets).length) {
        if (pathBox) {
          pathBox.innerHTML = '<div class="path-msg is-warn">Не е намерен възел за <strong>' + esc(!starts.length ? fromQ : toQ) + '</strong> в 12-регистърния съдебен граф.</div>';
        }
        return;
      }

      var queue = starts.map(function (s) { return { nodes: [s], rels: [] }; });
      var visited = {};
      starts.forEach(function (s) { visited[s] = true; });
      var found = null;

      while (queue.length && !found) {
        var curPath = queue.shift();
        var cur = curPath.nodes[curPath.nodes.length - 1];
        if (targets[cur] && curPath.nodes.length > 1) {
          found = curPath;
          break;
        }
        if (curPath.nodes.length >= 9) continue;
        var neighbors = adj[cur] || [];
        for (var i = 0; i < neighbors.length; i++) {
          var nb = neighbors[i];
          if (!visited[nb.to]) {
            visited[nb.to] = true;
            queue.push({ nodes: curPath.nodes.concat([nb.to]), rels: curPath.rels.concat([nb.rel]) });
          }
        }
      }

      if (!found) {
        state.pathNodeSet = null;
        state.pathEdgeSet = null;
        if (pathBox) {
          pathBox.innerHTML = '<div class="path-msg is-warn">Няма открита верига до 8 прехода между <strong>' + esc(fromQ) + '</strong> и <strong>' + esc(toQ) + '</strong>.</div>';
        }
        requestRedraw();
        return;
      }

      // In-Context Mrezhata Path Highlight: merge any missing path nodes/edges into active graph without wiping the galaxy!
      var addedTopology = false;
      var pNodeSet = {};
      var pEdgeSet = {};
      for (var k = 0; k < found.nodes.length; k++) {
        var nid = found.nodes[k];
        var gm = meta[nid];
        pNodeSet[nid] = true;
        if (!state.allNodeById[nid] && gm) {
          var prevN = k > 0 ? state.allNodeById[found.nodes[k - 1]] : null;
          var baseX = prevN ? prevN.x + 115 : (k - found.nodes.length / 2) * 125;
          var baseY = prevN ? prevN.y + ((k % 2 === 0 ? 1 : -1) * 65) : 0;
          var newN = {
            id: gm.id,
            label: gm.label,
            type: gm.type,
            cluster: 'JUDICIAL_HUBS_J3',
            allClusters: ['JUDICIAL_HUBS_J3'],
            meta: gm.meta || {},
            isHub: Boolean(gm.meta && gm.meta.isHub),
            isBridge: true,
            pinned: false,
            x: baseX,
            y: baseY,
            vx: 0,
            vy: 0,
            degree: 1,
            riskScore: 78,
            centralityScore: 52,
            betweenness: 0.1,
            amountWeight: 0,
            radius: 11,
          };
          state.allNodes.push(newN);
          state.allNodeById[nid] = newN;
          addedTopology = true;
        }
        if (k < found.nodes.length - 1) {
          var u = found.nodes[k];
          var v = found.nodes[k + 1];
          pEdgeSet[u + '->' + v] = true;
          pEdgeSet[v + '->' + u] = true;
          var hasEdge = state.allEdges.some(function (ed) {
            return (ed.source === u && ed.target === v) || (ed.source === v && ed.target === u);
          });
          if (!hasEdge) {
            state.allEdges.push({ source: u, target: v, kind: 'path_highlight', label: found.rels[k] || 'верига' });
            addedTopology = true;
          }
        }
      }

      if (addedTopology) {
        finalizeGraphTopology(true);
      }

      state.pathNodeSet = pNodeSet;
      state.pathEdgeSet = pEdgeSet;
      state.pathSequence = found.nodes.slice();

      // Render Mrezhata Path Chain Flow Pills (.path-node-chip + .path-edge-chip)
      var chainHtml =
        '<div class="path-chain-hdr"><strong>Открита верига (' +
        (found.nodes.length - 1) +
        ' прехода):</strong><button type="button" class="path-clear-btn" id="svetInlineClearPathBtn">Изчисти веригата</button></div><div class="path-chain-flow">';
      for (var sIdx = 0; sIdx < found.nodes.length; sIdx++) {
        var stepId = found.nodes[sIdx];
        var stepNode = state.allNodeById[stepId] || meta[stepId];
        if (sIdx > 0) {
          chainHtml +=
            '<div class="path-edge-chip">' +
              '<span class="pe-rel">' + esc(found.rels[sIdx - 1] || 'връзка') + '</span>' +
            '</div>';
        }
        chainHtml +=
          '<button type="button" class="path-node-chip" data-svet-path-node="' + esc(stepNode.id) + '">' +
            getSvgGlyphHtml(stepNode.type, 12) +
            '<span>' + esc(stepNode.label) + '</span>' +
          '</button>';
      }
      chainHtml += '</div>';

      if (pathBox) {
        pathBox.innerHTML = chainHtml;
        pathBox.querySelectorAll('[data-svet-path-node]').forEach(function (b) {
          b.addEventListener('click', function () {
            var ndTarget = state.allNodeById[b.getAttribute('data-svet-path-node')];
            if (ndTarget) selectAndFocusNode(ndTarget, true);
          });
        });
        var inlineClr = document.getElementById('svetInlineClearPathBtn');
        if (inlineClr) inlineClr.addEventListener('click', clearActivePath);
      }

      // Smoothly frame camera around discovered path
      resizeCanvasDims();
      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      found.nodes.forEach(function (id) {
        var pn = state.allNodeById[id];
        if (!pn) return;
        if (pn.x < minX) minX = pn.x;
        if (pn.x > maxX) maxX = pn.x;
        if (pn.y < minY) minY = pn.y;
        if (pn.y > maxY) maxY = pn.y;
      });
      if (isFinite(minX)) {
        var bw = Math.max(maxX - minX, 220) + 240;
        var bh = Math.max(maxY - minY, 180) + 240;
        var tz = Math.max(0.42, Math.min(1.55, Math.min(state.width / bw, state.height / bh)));
        animateCameraTo(state.width / 2 - ((minX + maxX) / 2) * tz, state.height / 2 - ((minY + maxY) / 2) * tz, tz, 460);
      }
      updateTelemetryAndKpis();
      startLoop();
    }

    function bindAutocomplete(inpEl, acEl, onPickItem) {
      if (!inpEl || !acEl) return;
      function renderAc() {
        var q = norm(sanitizeText(inpEl.value));
        var idxData = buildGlobalIndex();
        var matches = (q
          ? idxData.items.filter(function (it) {
              return !isExcludedName(it.label) && it.searchBlob.indexOf(q) !== -1;
            })
          : idxData.items.filter(function (it) {
              return !isExcludedName(it.label);
            })
        ).slice(0, 10);
        if (!matches.length) {
          acEl.hidden = true;
          acEl.innerHTML = '';
          return;
        }
        acEl.innerHTML = matches
          .map(function (it) {
            var cfg = TYPE_META[it.type] || TYPE_META.party;
            return (
              '<button type="button" class="ac-item svet-ac-item" data-svet-ac-val="' +
              esc(it.label) +
              '">' +
              getSvgGlyphHtml(it.type, 13) +
              '<span class="ac-name">' + esc(it.label) + '</span>' +
              '<span class="ac-meta">' + esc(it.eik ? 'ЕИК ' + it.eik : cfg.short) + ' · ' + it.deg + '</span>' +
              '</button>'
            );
          })
          .join('');
        acEl.hidden = false;
      }

      inpEl.addEventListener('input', renderAc);
      inpEl.addEventListener('focus', renderAc);
      inpEl.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') {
          acEl.hidden = true;
        } else if (ev.key === 'Enter') {
          acEl.hidden = true;
          if (onPickItem) onPickItem(inpEl.value, true);
        }
      });
      acEl.addEventListener('mousedown', function (ev) {
        var itemBtn = ev.target.closest('[data-svet-ac-val]');
        if (!itemBtn) return;
        ev.preventDefault();
        var val = itemBtn.getAttribute('data-svet-ac-val') || '';
        inpEl.value = val;
        acEl.hidden = true;
        if (onPickItem) onPickItem(val, false);
      });
    }

    bindAutocomplete(pathFromInp, pathFromAc, function () {
      if (pathToInp && pathToInp.value) runShortestPath(pathFromInp.value, pathToInp.value);
    });
    bindAutocomplete(pathToInp, pathToAc, function () {
      if (pathFromInp && pathFromInp.value) runShortestPath(pathFromInp.value, pathToInp.value);
    });
    bindAutocomplete(nodeSearchInp, nodeSearchAc, function (val) {
      state.searchQuery = '';
      focusNodeByQuery(val);
    });

    document.addEventListener('click', function (ev) {
      [
        [pathFromInp, pathFromAc],
        [pathToInp, pathToAc],
        [nodeSearchInp, nodeSearchAc],
      ].forEach(function (pair) {
        if (pair[1] && !pair[1].hidden && ev.target !== pair[0] && !pair[1].contains(ev.target)) {
          pair[1].hidden = true;
        }
      });
    });

    // -------------------------------------------------------------------------
    // Fullscreen Cockpit, Toolbar Controls, Pointer & Minimap Interaction
    // -------------------------------------------------------------------------
    function syncFullscreenUi(isFs) {
      state.isFullscreen = Boolean(isFs);
      if (btnFullscreen) {
        btnFullscreen.classList.toggle('is-active', state.isFullscreen);
        var span = btnFullscreen.querySelector('span');
        if (span) span.textContent = state.isFullscreen ? 'Изход (Esc)' : 'Цял екран';
      }
      window.setTimeout(function () {
        if (state.active) {
          resizeCanvasDims();
          fitCamera(false);
        }
      }, 55);
    }

    function toggleFullscreen() {
      var PRO_FS = window.NASVETLO_GRAPH_PRO;
      if (PRO_FS && PRO_FS.toggleFullscreenElement) {
        PRO_FS.toggleFullscreenElement(panel, syncFullscreenUi);
      } else {
        var nextFs = !panel.classList.contains('is-fullscreen');
        panel.classList.toggle('is-fullscreen', nextFs);
        document.body.classList.toggle('has-graph-fullscreen', nextFs);
        syncFullscreenUi(nextFs);
      }
    }

    if (btnFullscreen) {
      btnFullscreen.addEventListener('click', toggleFullscreen);
    }

    layoutBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var m = btn.getAttribute('data-svet-layout') || btn.getAttribute('data-pro-layout') || 'cluster';
        applyLayout(m, true);
      });
    });

    if (btnTogglePathPanel && pathPanelEl) {
      btnTogglePathPanel.addEventListener('click', function () {
        pathPanelEl.hidden = !pathPanelEl.hidden;
        btnTogglePathPanel.classList.toggle('is-active', !pathPanelEl.hidden);
      });
    }

    if (btnCanvasTheme) {
      btnCanvasTheme.addEventListener('click', function () {
        state.canvasDark = !state.canvasDark;
        if (shell) shell.classList.toggle('is-light-canvas', !state.canvasDark);
        btnCanvasTheme.classList.toggle('is-active', !state.canvasDark);
        requestRedraw();
      });
    }

    if (btnZoomIn) {
      btnZoomIn.addEventListener('click', function () {
        var nz = Math.min(4.2, state.zoom * 1.28);
        var ratio = nz / state.zoom;
        animateCameraTo(state.width / 2 - (state.width / 2 - state.camX) * ratio, state.height / 2 - (state.height / 2 - state.camY) * ratio, nz, 220);
      });
    }
    if (btnZoomOut) {
      btnZoomOut.addEventListener('click', function () {
        var nz = Math.max(0.18, state.zoom / 1.28);
        var ratio = nz / state.zoom;
        animateCameraTo(state.width / 2 - (state.width / 2 - state.camX) * ratio, state.height / 2 - (state.height / 2 - state.camY) * ratio, nz, 220);
      });
    }
    if (btnHopCycle) {
      var hopCycleOrder = [0, 1, 2, 3, 99];
      btnHopCycle.addEventListener('click', function () {
        var curIdx = hopCycleOrder.indexOf(state.hopDepth);
        var nextDepth = hopCycleOrder[(curIdx + 1) % hopCycleOrder.length];
        syncHopDepthUi(nextDepth);
      });
    }
    if (btnTogglePhysics) {
      btnTogglePhysics.addEventListener('click', function () {
        state.physicsPaused = !state.physicsPaused;
        btnTogglePhysics.classList.toggle('is-active', state.physicsPaused);
        if (!state.physicsPaused && state.layoutMode === 'cluster') {
          state.alpha = Math.max(state.alpha, 0.35);
          startLoop();
        }
      });
    }
    if (btnRelayout) {
      btnRelayout.addEventListener('click', function () {
        state.allNodes.forEach(function (n) { n.pinned = false; });
        if (state.layoutMode === 'cluster') {
          state.physicsPaused = false;
          if (btnTogglePhysics) btnTogglePhysics.classList.remove('is-active');
          state.alpha = 0.92;
          startLoop();
        } else {
          applyLayout(state.layoutMode, true);
        }
      });
    }
    if (btnResetZoom) {
      btnResetZoom.addEventListener('click', function () {
        fitCamera(true);
      });
    }

    typeFilterBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = btn.getAttribute('data-svet-node-type');
        if (!t) return;
        if (t === 'ALL') {
          ALL_NODE_TYPES.forEach(function (nt) { activeTypes[nt] = true; });
        } else {
          activeTypes[t] = !activeTypes[t];
          var anyActive = ALL_NODE_TYPES.some(function (nt) { return activeTypes[nt]; });
          if (!anyActive) {
            ALL_NODE_TYPES.forEach(function (nt) { activeTypes[nt] = true; });
          }
        }
        var allSelected = ALL_NODE_TYPES.every(function (nt) { return activeTypes[nt]; });
        typeFilterBtns.forEach(function (b) {
          var bt = b.getAttribute('data-svet-node-type');
          b.classList.toggle('is-active', bt === 'ALL' ? allSelected : Boolean(activeTypes[bt]));
        });
        updateTelemetryAndKpis();
        renderMasterRegistryTableAndNodeList();
        requestRedraw();
      });
    });

    hopPills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        syncHopDepthUi(Number(pill.getAttribute('data-svet-hop') || 0));
      });
    });

    if (edgeKindSel) {
      edgeKindSel.addEventListener('change', function () {
        state.activeEdgeKind = edgeKindSel.value || 'ALL';
        updateTelemetryAndKpis();
        requestRedraw();
      });
    }
    if (sizeMetricSel) {
      sizeMetricSel.addEventListener('change', function () {
        state.sizeMetric = sizeMetricSel.value || 'centrality';
        recomputeNodeRadii();
        requestRedraw();
      });
    }
    if (riskSlider) {
      riskSlider.addEventListener('input', function () {
        state.minRisk = Number(riskSlider.value || 0);
        if (riskValEl) riskValEl.textContent = state.minRisk > 0 ? '≥ ' + state.minRisk : 'Всички';
        updateTelemetryAndKpis();
        renderMasterRegistryTableAndNodeList();
        requestRedraw();
      });
    }
    if (btnResetFilters) {
      btnResetFilters.addEventListener('click', function () {
        ALL_NODE_TYPES.forEach(function (nt) { activeTypes[nt] = true; });
        typeFilterBtns.forEach(function (b) { b.classList.add('is-active'); });
        state.activeEdgeKind = 'ALL';
        state.sizeMetric = 'centrality';
        state.minRisk = 0;
        state.searchQuery = '';
        state.hopDepth = 0;
        state.hopMap = null;
        state.egoSet = null;
        state.selected = null;
        clearActivePath();
        if (edgeKindSel) edgeKindSel.value = 'ALL';
        if (sizeMetricSel) sizeMetricSel.value = 'centrality';
        if (riskSlider) riskSlider.value = '0';
        if (riskValEl) riskValEl.textContent = 'Всички';
        if (nodeSearchInp) nodeSearchInp.value = '';
        hopPills.forEach(function (p) {
          p.classList.toggle('is-active', Number(p.getAttribute('data-svet-hop') || 0) === 0);
        });
        renderInspectorAndConnectivity(null);
        recomputeNodeRadii();
        updateTelemetryAndKpis();
        renderMasterRegistryTableAndNodeList();
        fitCamera(true);
      });
    }

    if (nodeSearchInp) {
      nodeSearchInp.addEventListener('input', function () {
        state.searchQuery = norm(nodeSearchInp.value || '');
        updateTelemetryAndKpis();
        renderMasterRegistryTableAndNodeList();
        requestRedraw();
      });
    }

    if (tableSearchInp) {
      tableSearchInp.addEventListener('input', renderMasterRegistryTableAndNodeList);
    }
    if (tableSortSel) {
      tableSortSel.addEventListener('change', renderMasterRegistryTableAndNodeList);
    }
    if (tableTbody) {
      tableTbody.addEventListener('click', function (ev) {
        if (ev.target.closest('[data-svet-open-judge],[data-svet-open-company],[data-svet-open-official],[data-svet-open-record],[data-svet-open-oblast]')) {
          return;
        }
        var row = ev.target.closest('[data-svet-table-focus]');
        if (!row) return;
        var nid = row.getAttribute('data-svet-table-focus');
        if (nid && state.allNodeById[nid]) {
          if (shell && shell.scrollIntoView) shell.scrollIntoView({ behavior: 'smooth', block: 'center' });
          selectAndFocusNode(state.allNodeById[nid], true);
        }
      });
    }

    if (nodeListEl) {
      nodeListEl.addEventListener('click', function (ev) {
        if (ev.target.closest('.svet-mini-dossier-btn')) return;
        var li = ev.target.closest('li[data-svet-graph-node]');
        if (!li) return;
        var nid = li.getAttribute('data-svet-graph-node');
        if (nid && state.allNodeById[nid]) {
          selectAndFocusNode(state.allNodeById[nid], true);
        }
      });
    }

    if (inspectorCloseBtn) {
      inspectorCloseBtn.addEventListener('click', function () {
        state.selected = null;
        if (state.hopDepth > 0) {
          state.hopDepth = 0;
          state.hopMap = null;
          state.egoSet = null;
          hopPills.forEach(function (p) {
            p.classList.toggle('is-active', Number(p.getAttribute('data-svet-hop') || 0) === 0);
          });
        }
        renderInspectorAndConnectivity(null);
        updateTelemetryAndKpis();
        requestRedraw();
      });
    }

    panel.addEventListener('click', function (ev) {
      if (ev.target.id === 'svetClearSelectedNodeBtn') {
        if (inspectorCloseBtn) inspectorCloseBtn.click();
        return;
      }
      var focusBtn = ev.target.closest('[data-svet-focus-node-id]');
      if (focusBtn) {
        var nid = focusBtn.getAttribute('data-svet-focus-node-id');
        if (nid && state.allNodeById[nid]) {
          selectAndFocusNode(state.allNodeById[nid], true);
        }
      }
    });

    presetSel.addEventListener('change', function () {
      if (oblastSel) oblastSel.value = '';
      clearActivePath();
      buildGraph(presetSel.value, '');
    });

    if (oblastSel) {
      oblastSel.addEventListener('change', function () {
        clearActivePath();
        if (oblastSel.value) buildGraph('', oblastSel.value);
        else buildGraph(presetSel.value, '');
      });
    }

    if (btnExportPng) {
      btnExportPng.addEventListener('click', function () {
        resizeCanvasDims();
        var w = state.width || 1000;
        var h = state.height || 720;
        var scale = 2;
        var off = document.createElement('canvas');
        off.width = Math.round(w * scale);
        off.height = Math.round(h * scale);
        var ectx = off.getContext('2d');
        ectx.scale(scale, scale);
        drawGraphToContext(ectx, w, h, !state.canvasDark, true);

        var shaShort = String(payload.datasetSha256 || payload.fileSha256 || 'd00caa93b462').slice(0, 20);
        ectx.fillStyle = !state.canvasDark ? 'rgba(23, 21, 17, 0.90)' : 'rgba(6, 9, 17, 0.90)';
        ectx.fillRect(0, h - 28, w, 28);
        ectx.fillStyle = '#e2e8f0';
        ectx.font = '600 10px "IBM Plex Mono", monospace';
        ectx.textAlign = 'left';
        ectx.textBaseline = 'middle';
        ectx.fillText('NAsvetlo.website · МРЕЖАТА НА СЪДЕБНИТЕ ДЕЛА · SHA-256: ' + shaShort + '… · CC-BY 4.0', 14, h - 14);
        ectx.textAlign = 'right';
        ectx.fillText('Експорт: ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', w - 14, h - 14);

        var a = document.createElement('a');
        a.href = off.toDataURL('image/png');
        a.download = 'NASVETLO_OT_MRAK_KAM_SVETLINA_GRAPH_2X.png';
        a.click();
      });
    }

    if (btnExportJson) {
      btnExportJson.addEventListener('click', function () {
        var safeNodes = state.allNodes
          .filter(isNodeVisible)
          .map(function (n) {
            var m = n.meta || {};
            return {
              id: n.id,
              label: sanitizeText(n.label),
              type: n.type,
              cluster: n.cluster,
              degree: n.degree || 0,
              riskScore: n.riskScore || 65,
              centralityScore: n.centralityScore || 0,
              betweenness: n.betweenness || 0,
              componentId: n.componentId || 1,
              isBridge: Boolean(n.isBridge),
              eik: m.eik ? String(m.eik).replace(/\D/g, '').slice(0, 9) : '',
              court: sanitizeText(m.court || m.courtName || ''),
              caseNo: sanitizeText(m.caseNo || ''),
              caseUrl: m.caseUrl || '',
            };
          });
        var safeIdSet = {};
        safeNodes.forEach(function (sn) { safeIdSet[sn.id] = true; });
        var safeEdges = state.allEdges
          .filter(function (e) {
            return isEdgeVisible(e) && safeIdSet[e.source] && safeIdSet[e.target];
          })
          .map(function (e) {
            return {
              source: e.source,
              target: e.target,
              kind: e.kind,
              label: sanitizeText(e.label || ''),
            };
          });
        var outPayload = {
          exportedAt: new Date().toISOString(),
          preset: presetSel ? presetSel.value : 'judicial_omni',
          oblast: oblastSel ? oblastSel.value : '',
          stats: Object.assign({ nodes: safeNodes.length, edges: safeEdges.length }, state.topoMetrics || {}),
          nodes: safeNodes,
          edges: safeEdges,
        };
        var blob = new Blob([JSON.stringify(outPayload, null, 2)], { type: 'application/json;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'NASVETLO_JUDICIAL_GRAPH.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
    }

    if (btnFindPath) {
      btnFindPath.addEventListener('click', function () {
        if (pathFromInp && pathToInp) runShortestPath(pathFromInp.value, pathToInp.value);
      });
    }
    if (btnPathDemo) {
      btnPathDemo.addEventListener('click', function () {
        var dFrom = 'Нора Владимирова Маринова';
        var dTo = 'Кирил Иванов Бошов';
        if (pathFromInp) pathFromInp.value = dFrom;
        if (pathToInp) pathToInp.value = dTo;
        runShortestPath(dFrom, dTo);
      });
    }
    if (btnClearPath) {
      btnClearPath.addEventListener('click', clearActivePath);
    }
    chainPresetChips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        var fromQ = chip.getAttribute('data-svet-path-from') || '';
        var toQ = chip.getAttribute('data-svet-path-to') || '';
        if (pathFromInp) pathFromInp.value = fromQ;
        if (pathToInp) pathToInp.value = toQ;
        runShortestPath(fromQ, toQ);
      });
    });

    // Dedicated Radar Minimap Click & Drag Panning
    if (minimapCanvas) {
      var panFromMinimapEvent = function (ev) {
        var r = minimapCanvas.getBoundingClientRect();
        var mx = ev.clientX - r.left;
        var my = ev.clientY - r.top;
        var mm = state.minimapMeta;
        if (!mm || !mm.scale) return;
        var wx = (mx - mm.ox) / mm.scale;
        var wy = (my - mm.oy) / mm.scale;
        state.camAnim = null;
        state.camX = state.width / 2 - wx * state.zoom;
        state.camY = state.height / 2 - wy * state.zoom;
        updateTelemetryAndKpis();
        requestRedraw();
      };
      minimapCanvas.addEventListener('mousedown', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        state.minimapPanning = true;
        panFromMinimapEvent(ev);
        startLoop();
      });
      window.addEventListener('mousemove', function (ev) {
        if (state.minimapPanning) panFromMinimapEvent(ev);
      });
      window.addEventListener('mouseup', function () {
        state.minimapPanning = false;
      });
    }

    function hitTestNode(worldX, worldY) {
      for (var i = state.allNodes.length - 1; i >= 0; i--) {
        var n = state.allNodes[i];
        if (!isNodeVisible(n)) continue;
        var dx = n.x - worldX;
        var dy = n.y - worldY;
        var hitR = Math.max((n.radius || 10) + 5, 13 / state.zoom);
        if (dx * dx + dy * dy <= hitR * hitR) return n;
      }
      return null;
    }

    canvas.addEventListener('mousedown', function (ev) {
      if (ev.button !== 0) return;
      var rect = canvas.getBoundingClientRect();
      var sx = ev.clientX - rect.left;
      var sy = ev.clientY - rect.top;
      var w = screenToWorld(sx, sy);
      state.downX = sx;
      state.downY = sy;
      state.dragMoved = false;
      state.camAnim = null;

      var hit = hitTestNode(w.x, w.y);
      if (hit) {
        state.dragging = hit;
        canvas.style.cursor = 'grabbing';
        if (tip) tip.hidden = true;
      } else {
        state.panning = true;
        state.panOriginX = ev.clientX - state.camX;
        state.panOriginY = ev.clientY - state.camY;
        canvas.style.cursor = 'grabbing';
      }
      startLoop();
    });

    window.addEventListener('mousemove', function (ev) {
      var rect = canvas.getBoundingClientRect();
      var sx = ev.clientX - rect.left;
      var sy = ev.clientY - rect.top;

      if (state.dragging) {
        if (Math.hypot(sx - state.downX, sy - state.downY) > 3) state.dragMoved = true;
        var w = screenToWorld(sx, sy);
        state.dragging.x = w.x;
        state.dragging.y = w.y;
        state.dragging.vx = 0;
        state.dragging.vy = 0;
        state.dragging.pinned = true;
        if (state.layoutMode === 'cluster' && !state.physicsPaused) state.alpha = Math.max(state.alpha, 0.16);
        requestRedraw();
        return;
      }

      if (state.panning) {
        if (Math.hypot(sx - state.downX, sy - state.downY) > 3) state.dragMoved = true;
        state.camX = ev.clientX - state.panOriginX;
        state.camY = ev.clientY - state.panOriginY;
        requestRedraw();
        return;
      }

      if (ev.target === canvas && state.active) {
        var hw = screenToWorld(sx, sy);
        var hit = hitTestNode(hw.x, hw.y);
        if (hit !== state.hovered) {
          state.hovered = hit;
          canvas.style.cursor = hit ? 'pointer' : 'grab';
          requestRedraw();
        }
        updateHoverTooltip(hit, ev.clientX, ev.clientY);
      } else if (tip && !tip.hidden) {
        tip.hidden = true;
      }
    });

    window.addEventListener('mouseup', function () {
      if (state.dragging) {
        var released = state.dragging;
        state.dragging = null;
        canvas.style.cursor = 'pointer';
        if (!state.dragMoved) {
          selectAndFocusNode(released, false);
        }
        requestRedraw();
      } else if (state.panning) {
        state.panning = false;
        canvas.style.cursor = 'grab';
      }
    });

    canvas.addEventListener('dblclick', function (ev) {
      var rect = canvas.getBoundingClientRect();
      var w = screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top);
      var hit = hitTestNode(w.x, w.y);
      if (hit) {
        if (hit.pinned) {
          hit.pinned = false;
          if (state.layoutMode === 'cluster') state.alpha = Math.max(state.alpha, 0.25);
        }
        openNodeDossier(hit);
      } else {
        fitCamera(true);
      }
    });

    canvas.addEventListener(
      'wheel',
      function (ev) {
        ev.preventDefault();
        state.camAnim = null;
        var rect = canvas.getBoundingClientRect();
        var mx = ev.clientX - rect.left;
        var my = ev.clientY - rect.top;
        var factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
        var nextZoom = Math.max(0.18, Math.min(4.2, state.zoom * factor));
        var ratio = nextZoom / state.zoom;
        state.camX = mx - (mx - state.camX) * ratio;
        state.camY = my - (my - state.camY) * ratio;
        state.zoom = nextZoom;
        updateTelemetryAndKpis();
        requestRedraw();
      },
      { passive: false }
    );

    // Touch Support (Single-Finger Pan/Tap + Two-Finger Pinch Zoom)
    var touchState = { mode: null, lastX: 0, lastY: 0, startX: 0, startY: 0, pinchDist: 0, moved: false };
    canvas.addEventListener('touchstart', function (e) {
      if (e.touches.length === 1) {
        var t = e.touches[0];
        touchState = { mode: 'pan', lastX: t.clientX, lastY: t.clientY, startX: t.clientX, startY: t.clientY, pinchDist: 0, moved: false };
        state.camAnim = null;
      } else if (e.touches.length === 2) {
        e.preventDefault();
        var t0 = e.touches[0], t1 = e.touches[1];
        touchState = {
          mode: 'pinch',
          lastX: (t0.clientX + t1.clientX) / 2,
          lastY: (t0.clientY + t1.clientY) / 2,
          startX: 0,
          startY: 0,
          pinchDist: Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1,
          moved: true,
        };
        state.camAnim = null;
      }
    }, { passive: false });

    canvas.addEventListener('touchmove', function (e) {
      if (touchState.mode === 'pan' && e.touches.length === 1) {
        e.preventDefault();
        var t = e.touches[0];
        if (Math.hypot(t.clientX - touchState.startX, t.clientY - touchState.startY) > 6) touchState.moved = true;
        state.camX += t.clientX - touchState.lastX;
        state.camY += t.clientY - touchState.lastY;
        touchState.lastX = t.clientX;
        touchState.lastY = t.clientY;
        requestRedraw();
      } else if (touchState.mode === 'pinch' && e.touches.length === 2) {
        e.preventDefault();
        var t0 = e.touches[0], t1 = e.touches[1];
        var dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
        var rect = canvas.getBoundingClientRect();
        var mx = (t0.clientX + t1.clientX) / 2 - rect.left;
        var my = (t0.clientY + t1.clientY) / 2 - rect.top;
        var nextZoom = Math.max(0.18, Math.min(4.2, state.zoom * (dist / touchState.pinchDist)));
        var ratio = nextZoom / state.zoom;
        state.camX = mx - (mx - state.camX) * ratio;
        state.camY = my - (my - state.camY) * ratio;
        state.zoom = nextZoom;
        touchState.pinchDist = dist;
        updateTelemetryAndKpis();
        requestRedraw();
      }
    }, { passive: false });

    canvas.addEventListener('touchend', function (e) {
      if (touchState.mode === 'pan' && !touchState.moved && e.changedTouches.length === 1) {
        var t = e.changedTouches[0];
        var rect = canvas.getBoundingClientRect();
        var w = screenToWorld(t.clientX - rect.left, t.clientY - rect.top);
        var hit = hitTestNode(w.x, w.y);
        if (hit) selectAndFocusNode(hit, true);
      }
      if (e.touches.length === 0) touchState.mode = null;
    });

    document.addEventListener('keydown', function (ev) {
      if (!state.active || panel.hidden) return;
      var activeEl = document.activeElement;
      var tag = activeEl ? activeEl.tagName : '';
      var isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (activeEl && activeEl.isContentEditable);
      if (isTyping) return;

      if (ev.key === '/' && nodeSearchInp) {
        ev.preventDefault();
        nodeSearchInp.focus();
        return;
      }
      if (ev.key === '0') {
        ev.preventDefault();
        fitCamera(true);
        return;
      }
      if (ev.key === ' ' && state.layoutMode === 'cluster' && panel.classList.contains('is-fullscreen')) {
        ev.preventDefault();
        if (btnTogglePhysics) btnTogglePhysics.click();
        return;
      }
      if ((ev.key === 'f' || ev.key === 'F' || ev.code === 'KeyF') && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        ev.preventDefault();
        toggleFullscreen();
        return;
      }
      if (ev.key === 'Escape' && (panel.classList.contains('is-fullscreen') || document.fullscreenElement === panel)) {
        var drawerEl = document.getElementById('svetDrawer');
        var signalEl = document.getElementById('svetSignalModal');
        var navMoreOpen = document.querySelector('details.nav-more[open]');
        var drawerOpen = drawerEl && drawerEl.classList.contains('open');
        var signalOpen = signalEl && signalEl.classList.contains('is-open');
        if (!drawerOpen && !signalOpen && !navMoreOpen) {
          ev.preventDefault();
          toggleFullscreen();
        }
      }
    }, true);

    window.addEventListener('resize', function () {
      if (state.active) {
        resizeCanvasDims();
        fitCamera(false);
        requestRedraw();
      }
    });

    var themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        window.setTimeout(requestRedraw, 20);
      });
    }

    return {
      activate: activateLoop,
      pause: pauseLoop,
      buildGraph: buildGraph,
      runShortestPath: runShortestPath,
      focusNodeByQuery: focusNodeByQuery,
    };
  }

  // ===========================================================================
  // 1-CLICK CITIZEN & JOURNALIST SIGNAL GENERATOR (ИВСС / АДФИ / КПК / EPPO)
  // ===========================================================================
  function initSignalGenerator(payload) {
    var modal = document.getElementById('svetSignalModal');
    var backdrop = document.getElementById('svetSignalBackdrop');
    var titleEl = document.getElementById('svetSignalModalTitle');
    var metaEl = document.getElementById('svetSignalMeta');
    var textEl = document.getElementById('svetSignalText');
    var closeBtn = document.getElementById('svetSignalCloseBtn');
    var cancelBtn = document.getElementById('svetSignalCancelBtn');
    var copyBtn = document.getElementById('svetSignalCopyBtn');
    var dlBtn = document.getElementById('svetSignalDownloadBtn');
    var printBtn = document.getElementById('svetSignalPrintBtn');
    var toastEl = document.getElementById('svetSignalToast');
    var quickBtn = document.getElementById('svetOpenSignalQuickBtn');
    if (!modal || !backdrop || !textEl) return;

    var doi = (payload && payload.zenodoDoi) || '10.5281/zenodo.24580253';
    var doiUrl = (payload && payload.zenodoUrl) || 'https://zenodo.org/records/24580253';
    var sha =
      (payload && payload.datasetSha256) ||
      'd00caa93b4622076bc6f6b07d96ea110dc8a96912b27bbd949981e3ab8e44b00';
    var uMeta = (payload && payload.universeMeta) || {};
    var casesFmt = uMeta.casesFmt || '3 288 453';
    var courtsFmt = uMeta.courtsFmt || '182';
    var judgesFmt = uMeta.judgesFmt || '4 567';
    var yearRange = uMeta.yearRange || '2021–2026';
    var redTot = uMeta.redTotal || 1460;
    var unexpTot = uMeta.unexplainedTotal || 310;
    var testsFmt = uMeta.testsFmt || '91 295';

    var flagByIdx = {};
    ((payload && payload.signalFlags) || []).forEach(function (rf) {
      if (rf && rf.idx != null) flagByIdx[String(rf.idx)] = rf;
    });

    var coiByEik = {};
    ((payload && payload.networkData && payload.networkData.conflictBridge) || []).forEach(function (cb) {
      if (cb && cb.eik) coiByEik[String(cb.eik)] = cb;
    });

    var activeAuthority = 'ivss';
    var activeContext = {
      kind: 'macro',
      title: 'Национален 6-годишен одит ЕИСС (' + yearRange + ')',
      party: 'Обобщен одит на случайното разпределение в ЕИСС',
      eik: '',
      court: courtsFmt + ' съдилища',
      caseKind: 'Търговски, граждански и административни дела',
      year: yearRange,
      judge: 'Национален извадков списък (' + redTot + ' RED / ' + unexpTot + ' необяснени)',
      kn: redTot + ' RED от ' + testsFmt + ' теста',
      ratio: '≥ 3,00×',
      q: '< 0,01 (BH FDR)',
      daysMonths: '6 последователни години (' + yearRange + ')',
      procEur: 53224934606,
      caseUrl: 'https://nasvetlo.website/ot-mrak-kam-svetlina.html',
      summary: '',
    };

    function fmtProcBg(v) {
      var num = Number(v || 0);
      if (!isFinite(num) || num <= 0) return 'Няма пряко отчетен ЗОП обем за конкретната страна';
      return fmtEur(num);
    }

    function fmtQVal(q) {
      var num = Number(q);
      if (!isFinite(num)) return String(q || '—');
      return num < 0.0001 ? num.toExponential(2) : num.toFixed(4);
    }

    function renderSignalBody() {
      var ctx = activeContext;
      var refLine = ctx.caseUrl ? '\n- Директна препратка в ЕПЕП: ' + ctx.caseUrl : '';
      var eikLine = ctx.eik ? ' (ЕИК ' + ctx.eik + ')' : '';
      var disclaimerBg =
        'ПРАВНА БЕЛЕЖКА И GDPR: Посочените данни представляват математико-статистически сигнал за ' +
        'извършване на институционална проверка и не съставляват обвинение или влязъл в сила акт ' +
        '(при спазване на презумпцията за невиновност). Масивът не съдържа ЕГН и лични данни на физически лица.';
      var archiveBlockBg =
        '\nКРИПТОГРАФСКА ВЕРИФИКАЦИЯ И ПУБЛИЧЕН АРХИВ:\n' +
        '- Източник: ' +
        casesFmt +
        ' дела в ЕПЕП/ЕИСС (' +
        yearRange +
        ', ' +
        courtsFmt +
        ' съдилища, ' +
        judgesFmt +
        ' съдии)\n' +
        '- CERN Zenodo DOI: ' +
        doi +
        ' (' +
        doiUrl +
        ')\n' +
        '- SHA-256 контролна сума (nasvetlo_eiss_audit.json): ' +
        sha +
        '\n- Пълно уеб досие: https://nasvetlo.website/ot-mrak-kam-svetlina.html';

      if (activeAuthority === 'ivss') {
        return (
          'ДО: ИНСПЕКТОРАТА КЪМ ВИСШИЯ СЪДЕБЕН СЪВЕТ (ИВСС) и СЪДИЙСКАТА КОЛЕГИЯ НА ВСС\n' +
          'ОТНОСНО: Сигнал по Глава VIII АПК и искане за проверка на случайното разпределение по чл. 9 и чл. 54 ЗСВ\n\n' +
          'Уважаеми Главни инспектори и Членове на ВСС,\n\n' +
          'На основание чл. 107–125 АПК и чл. 54, ал. 1, т. 1 и т. 4 ЗСВ представям статистически сигнал, ' +
          'установен при независим биномен тест (Benjamini–Hochberg FDR q < 0,01) върху публичните записи на ЕПЕП/ЕИСС:\n\n' +
          'КОНКРЕТЕН ПРЕДМЕТ НА ПРОВЕРКА:\n' +
          '- Съд и категория: ' +
          ctx.court +
          ' · ' +
          ctx.caseKind +
          ' (' +
          ctx.year +
          ')\n' +
          '- Страна / Субект: ' +
          ctx.party +
          eikLine +
          '\n' +
          '- Разпределен съдия-докладчик: ' +
          ctx.judge +
          '\n' +
          '- Концентрация (k / n): ' +
          ctx.kn +
          ' дела | Кратност спрямо дела в клетката: ' +
          ctx.ratio +
          ' | BH FDR q = ' +
          ctx.q +
          '\n' +
          '- Времева дисперсия: ' +
          ctx.daysMonths +
          refLine +
          (ctx.summary ? '\n\nДОПЪЛНИТЕЛНИ ДАННИ ОТ ДОСИЕТО:\n' + ctx.summary : '') +
          '\n\nМОЛЯ ДА ПРОВЕРИТЕ В ЕИСС:\n' +
          '1. Приложените коефициенти за натовареност, изключвания на съдии и протоколи за разпределение на горепосочените дела.\n' +
          '2. Наличието на повторно/ръчно преразпределение или деактивиране на случайния избор по чл. 9 ЗСВ.\n' +
          archiveBlockBg +
          '\n\n' +
          disclaimerBg +
          '\n\nПодател: __________________________ (Гражданин / Журналист / Организация)\nЕлектронна поща за обратна връзка: __________________________\nДата: __________________________'
        );
      }

      if (activeAuthority === 'adfi') {
        return (
          'ДО: АГЕНЦИЯ ЗА ДЪРЖАВНА ФИНАНСОВА ИНСПЕКЦИЯ (АДФИ) и КОМИСИЯ ЗА ПРОТИВОДЕЙСТВИЕ НА КОРУПЦИЯТА (КПК)\n' +
          'ОТНОСНО: Сигнал за кръстосан риск по ЦАИС ЕОП (ЗОП), ЗПК и свързани съдебни спорове в ЕИСС\n\n' +
          'Уважаеми Директоре на АДФИ / Членове на КПК,\n\n' +
          'Моля за извършване на финансова инспекция и проверка за конфликт на интереси (ЗПК) и концентрация по ЗОП ' +
          'във връзка със засечена кръстосана аномалия между публичните договори в ЦАИС ЕОП и съдебните дела в ЕПЕП/ЕИСС:\n\n' +
          'ЗАСЕЧЕН СУБЕКТ И ИНДИКАТОРИ:\n' +
          '- Субект / Възложител / Изпълнител: ' +
          ctx.party +
          eikLine +
          '\n' +
          '- Засечен обем обществени поръчки: ' +
          fmtProcBg(ctx.procEur) +
          '\n' +
          '- Съдебна концентрация в ЕИСС: ' +
          ctx.court +
          ' · Съдия ' +
          ctx.judge +
          ' (' +
          ctx.kn +
          ', кратност ' +
          ctx.ratio +
          ', q = ' +
          ctx.q +
          ')' +
          refLine +
          (ctx.summary ? '\n\nДЕТАЙЛИ ПО ВЕРИГАТА:\n' + ctx.summary : '') +
          '\n\nМОЛЯ ЗА ПРОВЕРКА ПО КОМПЕТЕНТНОСТ:\n' +
          '1. Дали са спазени процедурите по ЗОП (вкл. договори с 1 оферта, анекси по чл. 116 ЗОП и вписани действителни собственици по ЗМИП).\n' +
          '2. Наличие на свързани лица и несъвместимост/конфликт на интереси по декларираните обстоятелства пред КПК.\n' +
          archiveBlockBg +
          '\n\n' +
          disclaimerBg +
          '\n\nПодател: __________________________\nКонтакт за уведомление по чл. 123 АПК: __________________________'
        );
      }

      return (
        'TO: EUROPEAN PUBLIC PROSECUTOR\'S OFFICE (EPPO — Luxembourg / Sofia European Delegated Prosecutors) & OLAF\n' +
        'SUBJECT: Statistical Cross-Registry Integrity Alert — Bulgaria EISS Judicial Allocation & EU-Funded Procurement (2023–2026)\n\n' +
        'Dear European Chief Prosecutor and European Delegated Prosecutors,\n\n' +
        'Pursuant to Council Regulation (EU) 2017/1939, please find below a reproducible, GDPR-compliant statistical triage record ' +
        'linking official Bulgarian Unified Judicial Portal records (EISS/EPEP) with public procurement awards (CAIS-EOP):\n\n' +
        'SPECIFIC SIGNAL RECORD:\n' +
        '- Entity / Party: ' +
        ctx.party +
        eikLine +
        '\n' +
        '- Court & Docket: ' +
        ctx.court +
        ' | ' +
        ctx.caseKind +
        ' (' +
        ctx.year +
        ')\n' +
        '- Judge Allocation Anomaly: ' +
        ctx.judge +
        ' | k/n = ' +
        ctx.kn +
        ' | Multiplier = ' +
        ctx.ratio +
        ' | BH FDR q = ' +
        ctx.q +
        ' (' +
        ctx.daysMonths +
        ')\n' +
        '- Linked Public Procurement Volume (CAIS-EOP): ' +
        fmtProcBg(ctx.procEur) +
        refLine +
        (ctx.summary ? '\n\nDOSSIER CONTEXT:\n' + ctx.summary : '') +
        '\n\nMACRO CONTEXT (EU FUNDS RISK):\n' +
        '- 28,339 EU-funded CAIS-EOP contracts monitored (EUR 10.74B); 9,397 single-bidder awards (EUR 1.79B); 302 high-risk EPPO cohort contracts (EUR 1.58B).\n' +
        '- Immutable CERN Zenodo Dataset DOI: ' +
        doi +
        ' (' +
        doiUrl +
        ')\n' +
        '- Cryptographic Snapshot SHA-256: ' +
        sha +
        '\n- English Executive Brief: https://nasvetlo.website/en/\n\n' +
        'DISCLAIMER: Statistical indicators represent automated triage anomalies over official public registries (0 personal EGN identifiers) ' +
        'and do not constitute criminal accusations under the presumption of innocence.\n\n' +
        'Submitted by: __________________________\nContact Email: __________________________'
      );
    }

    function refreshModal() {
      if (titleEl) titleEl.textContent = 'Сигнал: ' + activeContext.title;
      if (metaEl) {
        metaEl.innerHTML =
          '<span><strong>Субект:</strong> ' +
          esc(activeContext.party) +
          '</span>' +
          '<span><strong>Кратност:</strong> ' +
          esc(activeContext.ratio) +
          '</span>' +
          '<span><strong>CERN Zenodo DOI:</strong> ' +
          esc(doi) +
          '</span>';
      }
      textEl.value = renderSignalBody();
    }

    function syncSignalOverlayHost() {
      var fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl) {
        if (backdrop.parentNode !== fsEl) fsEl.appendChild(backdrop);
        if (modal.parentNode !== fsEl) fsEl.appendChild(modal);
        backdrop.style.zIndex = '20030';
        modal.style.zIndex = '20040';
      } else {
        if (backdrop.parentNode !== document.body) document.body.appendChild(backdrop);
        if (modal.parentNode !== document.body) document.body.appendChild(modal);
        backdrop.style.zIndex = '';
        modal.style.zIndex = '';
      }
    }
    document.addEventListener('fullscreenchange', syncSignalOverlayHost);
    document.addEventListener('webkitfullscreenchange', syncSignalOverlayHost);

    function openSignalModal(ctx) {
      activeContext = ctx;
      refreshModal();
      syncSignalOverlayHost();
      backdrop.hidden = false;
      modal.hidden = false;
      backdrop.classList.add('is-open');
      modal.classList.add('is-open');
      window.setTimeout(function () {
        textEl.focus();
      }, 40);
    }

    window.__svetOpenSignalModal = openSignalModal;

    function closeSignalModal() {
      backdrop.hidden = true;
      modal.hidden = true;
      backdrop.classList.remove('is-open');
      modal.classList.remove('is-open');
    }

    closeSignalModal();

    modal.querySelectorAll('[data-svet-signal-authority]').forEach(function (tab) {
      tab.addEventListener('click', function () {
        modal.querySelectorAll('[data-svet-signal-authority]').forEach(function (b) {
          b.classList.remove('active');
        });
        tab.classList.add('active');
        activeAuthority = tab.getAttribute('data-svet-signal-authority') || 'ivss';
        refreshModal();
      });
    });

    document.addEventListener('click', function (ev) {
      var idxBtn = ev.target.closest('[data-svet-signal-idx]');
      if (idxBtn) {
        ev.stopPropagation();
        var rf = flagByIdx[idxBtn.getAttribute('data-svet-signal-idx')];
        if (!rf) return;
        openSignalModal({
          kind: 'redflag',
          title: rf.party + ' → ' + rf.judge,
          party: rf.party,
          eik: rf.eik || '',
          court: rf.court,
          caseKind: rf.kind,
          year: String(rf.year || ''),
          judge: rf.judge,
          kn: rf.k + ' / ' + rf.n,
          ratio: '×' + Number(rf.ratio || 0).toFixed(2).replace('.', ','),
          q: fmtQVal(rf.q),
          daysMonths: (rf.distinctDays || 0) + ' дни / ' + (rf.distinctMonths || 0) + ' мес.',
          procEur: rf.procEur || 0,
          caseUrl: rf.caseUrl || '',
          summary: rf.basis || '',
        });
        return;
      }

      var coiBtn = ev.target.closest('[data-svet-signal-coi]');
      if (coiBtn) {
        ev.stopPropagation();
        var cb = coiByEik[coiBtn.getAttribute('data-svet-signal-coi')];
        if (!cb) return;
        openSignalModal({
          kind: 'coi',
          title: 'Верига ЕИК ' + cb.eik + ' · ' + cb.party,
          party: cb.party,
          eik: cb.eik || '',
          court: (cb.courts || []).join(', ') || 'Множество съдилища в ЕИСС',
          caseKind: 'Конфликт на интереси и търговски/административни дела',
          year: yearRange,
          judge: 'Засечени съдии в ' + (cb.redFlagsCount || 0) + ' RED флага',
          kn: (cb.unexplainedRedCount || 0) + ' необяснени / ' + (cb.redFlagsCount || 0) + ' общо RED',
          ratio: '×' + Number(cb.maxRatio || 0).toFixed(2).replace('.', ','),
          q: '< 0,01 (BH FDR)',
          daysMonths: 'Многоинституционално кръстосване',
          procEur: Number(cb.procurementEurM || 0) * 1e6,
          caseUrl: 'https://nasvetlo.website/ot-mrak-kam-svetlina.html',
          summary: 'Общ брой ЗОП договори: ' + (cb.procurementContracts || 0),
        });
      }
    });

    document.addEventListener('svet:open-signal', function (ev) {
      var d = (ev && ev.detail) || {};
      openSignalModal({
        kind: 'drawer',
        title: d.title || 'Отворено досие',
        party: d.title || 'Отворено досие',
        eik: '',
        court: courtsFmt + ' съдилища (ЕПЕП/ЕИСС)',
        caseKind: 'Кросиран възел от одитното досие',
        year: yearRange,
        judge: 'Съгласно приложеното досие по-долу',
        kn: 'Виж статистическата справка по-долу',
        ratio: 'FDR < 0,01',
        q: '< 0,01',
        daysMonths: yearRange,
        procEur: 0,
        caseUrl: 'https://nasvetlo.website/ot-mrak-kam-svetlina.html',
        summary: d.summary || '',
      });
    });

    if (quickBtn) {
      quickBtn.addEventListener('click', function () {
        openSignalModal(activeContext);
      });
    }
    if (closeBtn) closeBtn.addEventListener('click', closeSignalModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeSignalModal);
    backdrop.addEventListener('click', closeSignalModal);
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && modal.classList.contains('is-open')) {
        ev.stopImmediatePropagation();
        closeSignalModal();
      }
    });

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(textEl.value).then(function () {
            if (toastEl) {
              toastEl.hidden = false;
              window.setTimeout(function () {
                toastEl.hidden = true;
              }, 2200);
            }
          });
        }
      });
    }

    if (dlBtn) {
      dlBtn.addEventListener('click', function () {
        var blob = new Blob(['\uFEFF' + textEl.value], { type: 'text/plain;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'nasvetlo_signal_' + activeAuthority + '.txt';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
    }

    if (printBtn) {
      printBtn.addEventListener('click', function () {
        var w = window.open('', '_blank', 'width=840,height=920');
        if (!w) return;
        w.document.open();
        w.document.write(
          '<!doctype html><html><head><meta charset="utf-8"><title>' +
            esc(activeContext.title) +
            '</title><style>body{font-family:Georgia,serif;max-width:740px;margin:28px auto;padding:0 18px;line-height:1.55;color:#111;}pre{white-space:pre-wrap;font-family:inherit;font-size:13.5px;}</style></head><body><pre>' +
            esc(textEl.value) +
            '</pre></body></html>'
        );
        w.document.close();
        w.focus();
        w.print();
      });
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    initGate();
    document.addEventListener('click', function (ev) {
      var pill = ev.target && ev.target.closest ? ev.target.closest('a.svet-inspect-pill') : null;
      if (pill && pill.closest('tr.svet-row-clickable')) {
        ev.stopPropagation();
      }
    });
    ensureRuntimePayload().then(function () {
      initJudicialMap();
      var filterProxy = { searchAll: null };
      var graphProxy = { activate: null, focusNodeByQuery: null };
      var drawerApi = initDependencyDrawer(filterProxy, graphProxy);
      var networkGraphApi = initJudicialNetworkGraph(drawerApi);
      if (networkGraphApi) {
        graphProxy.activate = networkGraphApi.activate;
        graphProxy.focusNodeByQuery = networkGraphApi.focusNodeByQuery;
      }
      var filterApi = initControls(networkGraphApi);
      if (filterApi && filterApi.searchAll) {
        filterProxy.searchAll = filterApi.searchAll;
      }
      initSignalGenerator(parsePayload());
    });
  });
})();
