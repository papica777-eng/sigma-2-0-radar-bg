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

    function openDrawerShell() {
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
  // INTERACTIVE FORCE-DIRECTED JUDICIAL NETWORK GRAPH & SHORTEST-PATH BFS v3.0
  // ===========================================================================
  function initJudicialNetworkGraph(drawerApi) {
    var payload = parsePayload() || {};
    var nd = payload.networkData || {};
    var panel = document.getElementById('svetGraphPanel');
    var shell = document.getElementById('svetGraphShell');
    var canvasWrap = document.getElementById('svetGraphCanvasWrap');
    var canvas = document.getElementById('svetNetworkCanvas');
    var tip = document.getElementById('svetGraphTooltip');
    var statsBox = document.getElementById('svetGraphStatsBox');
    var connectivityBox = document.getElementById('svetConnectivityBox');
    var nodeListEl = document.getElementById('svetGraphNodeList');
    var presetSel = document.getElementById('svetGraphPresetSelect');
    var oblastSel = document.getElementById('svetGraphOblastSelect');
    var nodeSearchInp = document.getElementById('svetGraphNodeSearch');
    var typeFilterWrap = document.getElementById('svetGraphTypeFilters');
    var typeFilterBtns = typeFilterWrap ? typeFilterWrap.querySelectorAll('.svet-type-chip[data-svet-node-type]') : [];
    var hopPills = document.querySelectorAll('.svet-hop-pill[data-svet-hop]');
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

    if (!panel || !canvas || !presetSel || !canvas.getContext) return null;

    var ctx = canvas.getContext('2d');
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

    var activeTypes = {};
    ALL_NODE_TYPES.forEach(function (t) {
      activeTypes[t] = true;
    });

    var state = {
      active: false,
      initialized: false,
      allNodes: [],
      allEdges: [],
      allNodeById: {},
      nodes: [],
      edges: [],
      nodeById: {},
      panX: 0,
      panY: 0,
      scale: 0.92,
      simSteps: 0,
      hovered: null,
      selected: null,
      hopDepth: 0,
      egoOnly: false,
      canvasDark: true,
      layoutMode: 'cluster',
      columnsMeta: [],
      matrixBoxes: [],
      pathNodeSet: null,
      pathEdgeSet: null,
      minimapMeta: null,
      topoMetrics: null,
      hudApi: null,
      isFullscreen: false,
      morph: null,
      camAnim: null,
      dragging: null,
      panning: false,
      minimapPanning: false,
      dragMoved: false,
      downX: 0,
      downY: 0,
      lastX: 0,
      lastY: 0,
      raf: 0,
    };

    var TYPE_META = {
      eiss_case: { col: '#ec4899', label: 'Дело (ЕИСС/ВАС/КЗК)', radius: 10.5 },
      court: { col: '#3b82f6', label: 'Съд', radius: 13 },
      judge: { col: '#818cf8', label: 'Съдия', radius: 10.5 },
      lawyer: { col: '#38bdf8', label: 'Адвокат / Кантора', radius: 9.5 },
      party: { col: '#f59e0b', label: 'Корпорация', radius: 9 },
      prosecutor: { col: '#c084fc', label: 'Прокуратура / Силов', radius: 9.5 },
      official: { col: '#f43f5e', label: 'Политик / КПК', radius: 10 },
      case_cluster: { col: '#fb923c', label: 'Рецидив / EPPO / ДЗЗД', radius: 9.5 },
    };

    function classifyPartyType(name) {
      return PROSECUTOR_RE.test(String(name || '')) ? 'prosecutor' : 'party';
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
        return '';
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
      return '';
    }

    function updateTooltip(n) {
      if (!tip) return;
      if (!n) {
        tip.innerHTML =
          '<strong>Граф на съдебните дела (8 типа възли)</strong><br/>' +
          '<span class="muted">Посочете възел за осветяване. Клик: проследи N-Hop свързаност · Двоен клик: пълно досие · F: Цял екран.</span>';
        return;
      }
      var m = n.meta || {};
      var cfg = TYPE_META[n.type] || TYPE_META.party;
      var attrs = nodeOpenAttrs(n);
      var btnHtml = attrs
        ? '<br/><button type="button" class="btn" style="margin-top:6px;padding:3px 9px;font-size:11px;" ' + attrs + '>Досие &rarr;</button>'
        : '';
      var metricLine =
        n.centralityScore !== undefined
          ? '<br/><span class="mono muted" style="font-size:10.5px;">Централност: <strong>' +
            n.centralityScore +
            '/100</strong> · Компонента: ' +
            (n.componentSize || 1) +
            (n.isBridge ? ' · <strong style="color:#f59e0b;">★ Мост</strong>' : '') +
            '</span>'
          : '';

      if (n.type === 'eiss_case') {
        var caseUrlHtml = m.caseUrl
          ? ' <a class="svet-inspect-pill" style="margin-left:4px;font-size:10.5px;" href="' +
            esc(m.caseUrl) +
            '" target="_blank" rel="noopener noreferrer">ЕПЕП / ВАС ↗</a>'
          : '';
        tip.innerHTML =
          '<strong style="color:#ec4899;">' +
          esc(m.caseNo || n.label) +
          '</strong><br/><span class="muted">' +
          esc(m.court || m.courtName || 'Съд в ЕИСС') +
          (m.actDate ? ' · ' + esc(m.actDate) : '') +
          '</span>' +
          (m.outcome ? '<br/><span style="font-size:11.5px;">' + esc(m.outcome) + '</span>' : '') +
          (m.kzkDossierNo ? '<br/><span class="mono muted">' + esc(m.kzkDossierNo) + '</span>' : '') +
          (m.violatedArticle ? '<br/><span class="mono muted">' + esc(m.violatedArticle) + (m.fineAmount ? ' · ' + esc(m.fineAmount) : '') + '</span>' : '') +
          metricLine +
          btnHtml +
          caseUrlHtml;
      } else if (n.type === 'judge') {
        tip.innerHTML =
          '<strong style="color:' + (n.isHub ? '#ef4444' : '#818cf8') + ';">' +
          (n.isHub ? '★ Съдийски хъб: ' : 'Съдия: ') +
          esc(n.label) +
          '</strong><br/><span class="muted">' +
          esc(m.courtName || 'Съд в ЕИСС') +
          ' · ' +
          n.degree +
          ' връзки</span>' +
          (m.ratio ? '<br/><span class="mono">Макс. кратност: <strong>×' + Number(m.ratio).toFixed(2).replace('.', ',') + '</strong></span>' : '') +
          metricLine +
          btnHtml;
      } else if (n.type === 'official') {
        tip.innerHTML =
          '<strong style="color:#f43f5e;">' +
          esc(n.label) +
          '</strong><br/><span class="muted">' +
          esc(m.institution || 'Публична длъжност · КПК / СИГМА') +
          '</span>' +
          (m.totalEurM ? '<br/><span class="mono">ЗОП обем: <strong>' + fmtEur(m.totalEurM * 1e6) + '</strong></span>' : '') +
          metricLine +
          btnHtml;
      } else if (n.type === 'court') {
        tip.innerHTML =
          '<strong style="color:#3b82f6;">' +
          esc(n.label) +
          '</strong><br/><span class="muted">' +
          n.degree +
          ' връзки в текущия срез</span>' +
          metricLine +
          btnHtml;
      } else if (n.type === 'lawyer') {
        tip.innerHTML =
          '<strong style="color:#38bdf8;">Адвокат / Кантора: ' +
          esc(n.label) +
          '</strong><br/><span class="muted">' +
          (m.eik ? 'ЕИК ' + esc(m.eik) + ' · ' : '') +
          n.degree +
          ' връзки</span>' +
          (m.k ? '<br/><span class="mono">' + m.k + '/' + m.nRep + ' дела (×' + Number(m.ratio || 0).toFixed(2).replace('.', ',') + ')</span>' : '') +
          metricLine +
          btnHtml;
      } else if (n.type === 'case_cluster') {
        tip.innerHTML =
          '<strong style="color:#fb923c;">' +
          esc(n.label) +
          '</strong><br/><span class="muted">' +
          esc(m.detail || (cfg.label + ' · ' + n.degree + ' връзки')) +
          '</span>' +
          metricLine +
          btnHtml;
      } else {
        tip.innerHTML =
          '<strong style="color:' + cfg.col + ';">' +
          esc(n.label) +
          '</strong><br/><span class="mono muted">' +
          (m.eik ? 'ЕИК ' + esc(m.eik) + ' · ' : '') +
          n.degree +
          ' връзки</span>' +
          (m.procEurM ? '<br/><span class="mono">ЗОП: <strong>' + fmtEur(m.procEurM * 1e6) + '</strong></span>' : '') +
          metricLine +
          btnHtml;
      }
    }

    function renderConnectivityExplorer(n) {
      if (!connectivityBox) return;
      if (!n || !state.nodeById[n.id]) {
        connectivityBox.hidden = true;
        connectivityBox.innerHTML = '';
        return;
      }
      var PRO = window.NASVETLO_GRAPH_PRO;
      var bfs = PRO
        ? PRO.computeHopNeighborhood(state.nodes, state.edges, n.id, 8)
        : { hopByNode: {}, byHop: {}, totalReached: 1, maxReachedHop: 0 };

      var html =
        '<div class="svet-conn-head">' +
        '<div><strong>Свързаност на: ' +
        esc(n.label.length > 34 ? n.label.slice(0, 33) + '…' : n.label) +
        '</strong>' +
        '<div class="mono muted" style="font-size:10.5px;">Централност ' +
        (n.centralityScore || 0) +
        '/100 · Достижими: ' +
        bfs.totalReached +
        ' възела (до ' +
        bfs.maxReachedHop +
        '-Hop)</div></div>' +
        '<button type="button" class="btn" id="svetClearSelectedNodeBtn" style="padding:2px 7px;font-size:11px;">✕</button>' +
        '</div>';

      var hopGroups = [
        { title: '1-Hop (Преки връзки)', hops: [1] },
        { title: '2-Hop (Второ ниво)', hops: [2] },
        { title: '3-Hop (Верига)', hops: [3] },
        { title: '4–8 Hop (Далечна компонента)', hops: [4, 5, 6, 7, 8] },
      ];

      hopGroups.forEach(function (grp) {
        var ids = [];
        grp.hops.forEach(function (h) {
          if (bfs.byHop && bfs.byHop[h]) ids = ids.concat(bfs.byHop[h]);
        });
        if (!ids.length) return;
        html += '<div class="svet-conn-group"><div class="svet-conn-lbl">' + esc(grp.title) + ' (' + ids.length + ')</div><div class="svet-conn-pills">';
        ids.slice(0, 14).forEach(function (nid) {
          var nb = state.nodeById[nid];
          if (!nb || isExcludedName(nb.label)) return;
          var cfg = TYPE_META[nb.type] || TYPE_META.party;
          var lbl = nb.label.length > 26 ? nb.label.slice(0, 25) + '…' : nb.label;
          html +=
            '<button type="button" class="svet-conn-pill" data-svet-focus-node-id="' +
            esc(nb.id) +
            '" title="' +
            esc(nb.label) +
            '"><i class="dot" style="background:' +
            cfg.col +
            ';"></i>' +
            esc(lbl) +
            '</button>';
        });
        if (ids.length > 14) {
          html += '<span class="mono muted" style="font-size:10px;">+' + (ids.length - 14) + ' още</span>';
        }
        html += '</div></div>';
      });

      var attrs = nodeOpenAttrs(n);
      if (attrs) {
        html += '<div style="margin-top:8px;"><button type="button" class="btn btn-dark" style="width:100%;justify-content:center;font-size:11.5px;padding:5px 8px;" ' + attrs + '>Отвори пълното досие &rarr;</button></div>';
      }

      connectivityBox.innerHTML = html;
      connectivityBox.hidden = false;
    }

    function syncHopDepthUi(depth) {
      var d = Number(depth || 0);
      state.hopDepth = d;
      state.egoOnly = d > 0;
      hopPills.forEach(function (p) {
        p.classList.toggle('is-active', Number(p.getAttribute('data-svet-hop') || 0) === d);
      });
      if (state.hudApi && state.hudApi.setHopDepth) {
        state.hudApi.setHopDepth(d);
      }
      requestRedraw();
    }

    function renderNodeList() {
      if (!nodeListEl) return;
      var q = norm(nodeSearchInp ? nodeSearchInp.value : '');
      var filtered = state.nodes.filter(function (n) {
        if (isExcludedName(n.label)) return false;
        if (!q) return true;
        var m = n.meta || {};
        var hay = norm([n.label, m.eik || '', m.caseNo || '', m.courtName || '', m.institution || ''].join(' '));
        return hay.indexOf(q) !== -1;
      });
      var sortedList = filtered
        .slice()
        .sort(function (a, b) {
          return (
            (b.centralityScore || 0) - (a.centralityScore || 0) ||
            (b.degree || 0) - (a.degree || 0) ||
            (b.isHub ? 1 : 0) - (a.isHub ? 1 : 0)
          );
        })
        .slice(0, 75);
      nodeListEl.innerHTML = sortedList
        .map(function (n) {
          var cfg = TYPE_META[n.type] || TYPE_META.party;
          var isSel = state.selected && state.selected.id === n.id;
          var attrs = nodeOpenAttrs(n);
          var centTxt = n.centralityScore !== undefined ? 'C' + n.centralityScore + ' · ' : '';
          return (
            '<li class="' +
            (isSel ? 'is-selected' : '') +
            '" data-svet-graph-node="' +
            esc(n.id) +
            '" title="' +
            esc(n.label) +
            '"><span><i class="dot" style="background:' +
            (n.isHub ? '#ef4444' : cfg.col) +
            ';margin-right:6px;"></i>' +
            (n.isBridge ? '★ ' : '') +
            esc(n.label.length > 28 ? n.label.slice(0, 27) + '…' : n.label) +
            '</span><span class="mono muted" style="font-size:10.5px;display:flex;align-items:center;gap:4px;">' +
            esc(centTxt + n.degree) +
            (attrs ? ' <button type="button" class="svet-mini-dossier-btn" ' + attrs + ' title="Отвори досие">↗</button>' : '') +
            '</span></li>'
          );
        })
        .join('');
    }

    function updateStatsBox() {
      if (!statsBox) return;
      var tm = state.topoMetrics || { componentsCount: 0, bridgeCount: 0, densityPct: 0 };
      statsBox.innerHTML =
        '<strong>' +
        state.nodes.length +
        ' възли</strong> · <strong>' +
        state.edges.length +
        ' връзки</strong>' +
        '<div class="mono muted" style="font-size:10.5px;margin-top:3px;">Компоненти: ' +
        tm.componentsCount +
        ' · Мостове: ' +
        tm.bridgeCount +
        ' · Плътност: ' +
        tm.densityPct +
        '%</div>';
    }

    function applyTypeFiltersAndMetrics(reapplyLayout) {
      var visibleNodes = [];
      var visibleMap = {};
      state.allNodes.forEach(function (n) {
        if (isExcludedName(n.label)) return;
        if (activeTypes[n.type] !== false) {
          visibleNodes.push(n);
          visibleMap[n.id] = n;
        }
      });
      var visibleEdges = [];
      visibleNodes.forEach(function (n) {
        n.degree = 0;
      });
      state.allEdges.forEach(function (e) {
        if (visibleMap[e.source] && visibleMap[e.target]) {
          visibleEdges.push(e);
          visibleMap[e.source].degree++;
          visibleMap[e.target].degree++;
        }
      });

      state.nodes = visibleNodes;
      state.edges = visibleEdges;
      state.nodeById = visibleMap;

      var PRO = window.NASVETLO_GRAPH_PRO;
      if (PRO && PRO.computeGraphTopologyMetrics) {
        state.topoMetrics = PRO.computeGraphTopologyMetrics(state.nodes, state.edges);
      }

      if (state.selected && !visibleMap[state.selected.id]) {
        state.selected = null;
      }
      if (state.hovered && !visibleMap[state.hovered.id]) {
        state.hovered = null;
      }

      if (reapplyLayout !== false) {
        applyLayout(state.layoutMode || 'cluster', false);
      }
      updateStatsBox();
      renderNodeList();
      renderConnectivityExplorer(state.selected);
      updateTooltip(state.selected || state.hovered || null);
      if (state.active) {
        fitCamera(false);
        startLoop();
      }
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
        if (btnClearPath) btnClearPath.hidden = true;
      }

      function addNode(id, label, type, meta) {
        var cleanLbl = sanitizeText(label);
        if (!id || !cleanLbl) return null;
        if (!nodesMap[id]) {
          var cfg = TYPE_META[type] || TYPE_META.party;
          var isHub = type === 'judge' && Boolean(hubJudgesSet[norm(cleanLbl)] || (meta && meta.isHub));
          var n = {
            id: id,
            label: cleanLbl,
            type: type,
            meta: meta || {},
            isHub: isHub,
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            degree: 0,
            radius: isHub ? 12.5 : cfg.radius,
          };
          nodesMap[id] = n;
          nodes.push(n);
        } else if (meta) {
          var ex = nodesMap[id];
          if (!ex.meta.eik && meta.eik) ex.meta.eik = meta.eik;
          if (!ex.meta.nuts3 && meta.nuts3) ex.meta.nuts3 = meta.nuts3;
          if (!ex.meta.courtName && meta.courtName) ex.meta.courtName = meta.courtName;
          if (!ex.meta.recordId && meta.recordId) ex.meta.recordId = meta.recordId;
          if (!ex.meta.ratio && meta.ratio) ex.meta.ratio = meta.ratio;
          if (!ex.meta.procEurM && meta.procEurM) ex.meta.procEurM = meta.procEurM;
          if (!ex.meta.caseUrl && meta.caseUrl) ex.meta.caseUrl = meta.caseUrl;
          if (!ex.meta.caseNo && meta.caseNo) ex.meta.caseNo = meta.caseNo;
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
        nodesMap[a].degree++;
        nodesMap[b].degree++;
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
        });
        if (courtName) {
          var cId = 'court:' + norm(courtName);
          addNode(cId, courtName, 'court', { nuts3: c.nuts3 || courtToNuts3[norm(courtName)] || '' });
          addEdge(cId, caseId, 'eiss_case', '');
        }
        (c.judges || []).forEach(function (jn) {
          var cleanJ = sanitizeText(jn);
          if (!cleanJ) return;
          var jId = 'judge:' + norm(cleanJ);
          addNode(jId, cleanJ, 'judge', { judge: cleanJ, courtName: courtName });
          addEdge(jId, caseId, 'eiss_case', c.actDate || 'ТД');
        });
        (c.lawyers || []).slice(0, 3).forEach(function (ln) {
          var cleanL = sanitizeText(ln);
          if (!cleanL) return;
          var lId = 'lawyer:' + norm(cleanL);
          addNode(lId, cleanL, 'lawyer', { courtName: courtName });
          addEdge(lId, caseId, 'lawyer', '');
        });
        if (c.authorityName && !isExcludedName(c.authorityName)) {
          var aId = c.authorityEik ? 'party:' + c.authorityEik : 'prosecutor:' + norm(c.authorityName);
          addNode(aId, c.authorityName, classifyPartyType(c.authorityName), { eik: c.authorityEik || '', party: c.authorityName });
          addEdge(caseId, aId, 'eiss_case', c.authorityRole ? c.authorityRole.split(' ')[0] : '');
        }
        if (c.contractorName && !isExcludedName(c.contractorName)) {
          var kId = c.contractorEik ? 'party:' + c.contractorEik : 'party:' + norm(c.contractorName);
          addNode(kId, c.contractorName, classifyPartyType(c.contractorName), {
            eik: c.contractorEik || '',
            party: c.contractorName,
            procEurM: c.contractorWonEurM || 0,
          });
          addEdge(caseId, kId, 'eiss_case', c.contractorWonEurM ? c.contractorWonEurM + 'M€' : '');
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
        });
        var cId = 'court:' + norm(courtName);
        addNode(cId, courtName, 'court', { nuts3: 'BG411' });
        addEdge(cId, caseId, 'kzk_vas', v.kzkDossierNo || '');
        (v.judges || []).forEach(function (jn) {
          var cleanJ = sanitizeText(jn);
          if (!cleanJ) return;
          var jId = 'judge:' + norm(cleanJ);
          addNode(jId, cleanJ, 'judge', { judge: cleanJ, courtName: courtName });
          addEdge(jId, caseId, 'kzk_vas', '');
        });
        (v.lawyers || []).slice(0, 3).forEach(function (ln) {
          var cleanL = sanitizeText(ln);
          if (!cleanL) return;
          var lId = 'lawyer:' + norm(cleanL);
          addNode(lId, cleanL, 'lawyer', { courtName: courtName });
          addEdge(lId, caseId, 'lawyer', '');
        });
        if (v.appellantName && !isExcludedName(v.appellantName)) {
          var pId = v.appellantEik ? 'party:' + v.appellantEik : 'party:' + norm(v.appellantName);
          addNode(pId, v.appellantName, classifyPartyType(v.appellantName), { eik: v.appellantEik || '', party: v.appellantName });
          addEdge(caseId, pId, 'kzk_vas', 'жалбоподател');
        }
        if (v.authorityName && !isExcludedName(v.authorityName) && norm(v.authorityName) !== norm('Възложител по преписка КЗК')) {
          var aId = v.authorityEik ? 'party:' + v.authorityEik : 'prosecutor:' + norm(v.authorityName);
          addNode(aId, v.authorityName, classifyPartyType(v.authorityName), { eik: v.authorityEik || '', party: v.authorityName });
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
        });
        if (courtName) {
          var cId = 'court:' + norm(courtName);
          addNode(cId, courtName, 'court', { nuts3: a.nuts3 || courtToNuts3[norm(courtName)] || '' });
          addEdge(cId, caseId, 'adfi_kand', '');
        }
        (a.judges || []).forEach(function (jn) {
          var cleanJ = sanitizeText(jn);
          if (!cleanJ) return;
          var jId = 'judge:' + norm(cleanJ);
          addNode(jId, cleanJ, 'judge', { judge: cleanJ, courtName: courtName });
          addEdge(jId, caseId, 'adfi_kand', '');
        });
        (a.lawyers || []).slice(0, 2).forEach(function (ln) {
          var cleanL = sanitizeText(ln);
          if (!cleanL) return;
          var lId = 'lawyer:' + norm(cleanL);
          addNode(lId, cleanL, 'lawyer', { courtName: courtName });
          addEdge(lId, caseId, 'lawyer', '');
        });
        if (a.agency && !isExcludedName(a.agency)) {
          var agId = 'prosecutor:' + norm(a.agency);
          addNode(agId, a.agency, 'prosecutor', { party: a.agency });
          addEdge(agId, caseId, 'adfi_kand', a.fineAmount || 'НП');
        }
        if (a.authorityName && !isExcludedName(a.authorityName) && a.authorityName.length > 5) {
          var auId = a.authorityEik ? 'party:' + a.authorityEik : 'party:' + norm(a.authorityName);
          addNode(auId, a.authorityName, classifyPartyType(a.authorityName), { eik: a.authorityEik || '', party: a.authorityName });
          addEdge(caseId, auId, 'adfi_kand', '');
        }
      }

      if (customNodes && customEdges) {
        customNodes.forEach(function (cn) {
          addNode(cn.id, cn.label, cn.type, cn.meta);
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
        var flagsOb = unexpOb.slice(0, 26).concat(zsrsOb.slice(0, 10));
        if (!flagsOb.length && ob && ob.topFlags) {
          flagsOb = ob.topFlags.slice(0, 24);
        }

        var partyEiksInOb = {};
        var partyNamesInOb = {};
        flagsOb.forEach(function (f) {
          if (isExcludedName(f.judge) || isExcludedName(f.party)) return;
          var cId = 'court:' + norm(f.court);
          var jId = 'judge:' + norm(f.judge);
          var pType = classifyPartyType(f.party);
          var pId = f.eik ? 'party:' + f.eik : pType + ':' + norm(f.party);
          addNode(cId, f.court, 'court', { nuts3: oblastNuts3 });
          addNode(jId, f.judge, 'judge', { judge: f.judge, courtName: f.court, ratio: f.ratio });
          addNode(pId, f.party, pType, { eik: f.eik || '', party: f.party, procEurM: f.procEurM || 0 });
          if (f.eik) partyEiksInOb[f.eik] = pId;
          partyNamesInOb[norm(f.party)] = pId;
          addEdge(cId, jId, 'court_judge', '');
          addEdge(
            jId,
            pId,
            pType === 'prosecutor' ? 'zsrs_duty' : 'unexplained_red',
            '×' + Number(f.ratio || 0).toFixed(1).replace('.', ',') + ' (' + f.k + '/' + f.n + ')'
          );
        });

        (nd.liveCommercialCases || []).forEach(function (c) {
          if (c.nuts3 === oblastNuts3 || obCourtSet[norm(c.court)]) ingestCommercialCase(c);
        });
        (nd.liveAdfiKandCases || []).forEach(function (a) {
          if (a.nuts3 === oblastNuts3 || obCourtSet[norm(a.court)]) ingestAdfiKandCase(a);
        });
        if (oblastNuts3 === 'BG411') {
          (nd.liveVasKzkCases || []).slice(0, 10).forEach(ingestVasKzkCase);
        }

        (nd.lawyerFlags || []).forEach(function (lf) {
          if (!obCourtSet[norm(lf.courtName)] && courtToNuts3[norm(lf.courtName)] !== oblastNuts3) return;
          if (isExcludedName(lf.judge) || isExcludedName(lf.representative)) return;
          var cId = 'court:' + norm(lf.courtName);
          var jId = 'judge:' + norm(lf.judge);
          var lId = 'lawyer:' + norm(lf.representative);
          addNode(cId, lf.courtName, 'court', { nuts3: oblastNuts3 });
          addNode(jId, lf.judge, 'judge', { judge: lf.judge, courtName: lf.courtName });
          addNode(lId, lf.representative, 'lawyer', { k: lf.k, nRep: lf.nRep, ratio: lf.ratio });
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
            addNode(pId, cb.party, classifyPartyType(cb.party), { eik: cb.eik, party: cb.party, procEurM: cb.procurementEurM });
          }
          (cb.officials || []).slice(0, 4).forEach(function (o) {
            if (isExcludedName(o.name)) return;
            var oId = 'official:' + norm(o.name);
            addNode(oId, o.name, 'official', { name: o.name, institution: o.institution, totalEurM: o.totalEurM });
            addEdge(pId, oId, 'conflict_official', 'КПК Табл. 9');
          });
        });
      } else if (preset === 'live_court_cases') {
        (nd.liveCommercialCases || []).forEach(ingestCommercialCase);
        (nd.liveVasKzkCases || []).forEach(ingestVasKzkCase);
        (nd.liveAdfiKandCases || []).forEach(ingestAdfiKandCase);
      } else if (preset === 'judicial_omni') {
        (nd.liveCommercialCases || []).slice(0, 14).forEach(ingestCommercialCase);
        (nd.liveVasKzkCases || []).slice(0, 12).forEach(ingestVasKzkCase);
        (nd.liveAdfiKandCases || []).slice(0, 12).forEach(ingestAdfiKandCase);
        (nd.conflictBridge || []).slice(0, 14).forEach(function (cb) {
          if (isExcludedName(cb.party)) return;
          var pType = classifyPartyType(cb.party);
          var pId = cb.eik ? 'party:' + cb.eik : pType + ':' + norm(cb.party);
          addNode(pId, cb.party, pType, { eik: cb.eik || '', party: cb.party, procEurM: cb.procurementEurM || 0 });
          (cb.courts || []).slice(0, 1).forEach(function (cn) {
            var cId = 'court:' + norm(cn);
            addNode(cId, cn, 'court', { nuts3: courtToNuts3[norm(cn)] || '' });
            addEdge(pId, cId, cb.unexplainedRedCount > 0 ? 'unexplained_red' : 'court_judge', cb.redFlagsCount + ' RED');
          });
          (cb.judges || []).slice(0, 2).forEach(function (jn) {
            if (isExcludedName(jn)) return;
            var jId = 'judge:' + norm(jn);
            addNode(jId, jn, 'judge', { judge: jn, courtName: (cb.courts && cb.courts[0]) || '' });
            addEdge(pId, jId, cb.unexplainedRedCount > 0 ? 'unexplained_red' : 'court_judge', '×' + Number(cb.maxRatio || 0).toFixed(1).replace('.', ','));
          });
          (cb.officials || []).slice(0, 2).forEach(function (o) {
            if (isExcludedName(o.name)) return;
            var oId = 'official:' + norm(o.name);
            addNode(oId, o.name, 'official', { name: o.name, institution: o.institution || '', totalEurM: o.totalEurM || 0 });
            addEdge(pId, oId, 'conflict_official', 'КПК Табл. 9');
          });
        });
        (nd.lawyerFlags || []).slice(0, 10).forEach(function (lf) {
          if (isExcludedName(lf.judge) || isExcludedName(lf.representative)) return;
          var cId = 'court:' + norm(lf.courtName);
          var jId = 'judge:' + norm(lf.judge);
          var lId = 'lawyer:' + norm(lf.representative);
          addNode(cId, lf.courtName, 'court', { nuts3: courtToNuts3[norm(lf.courtName)] || '' });
          addNode(jId, lf.judge, 'judge', { judge: lf.judge, courtName: lf.courtName, ratio: lf.ratio });
          addNode(lId, lf.representative, 'lawyer', { k: lf.k, nRep: lf.nRep, ratio: lf.ratio });
          addEdge(cId, jId, 'court_judge', '');
          addEdge(lId, jId, 'lawyer_judge', '×' + Number(lf.ratio || 0).toFixed(1).replace('.', ','));
        });
        (payload.eppoLawSecurityRows || []).slice(0, 6).forEach(function (ep) {
          var clId = 'cluster:' + ep.id;
          addNode(clId, ep.name.slice(0, 40), 'case_cluster', { eik: ep.eik || '', recordId: ep.id, detail: ep.details });
          if (ep.eik) {
            var pId = 'party:' + ep.eik;
            addNode(pId, ep.name.split('→').pop().trim().slice(0, 38), ep.sector === 'law' ? 'lawyer' : 'party', { eik: ep.eik, recordId: ep.id });
            addEdge(pId, clId, 'multi_year', ep.val || 'EPPO');
          }
        });
      } else if (preset === 'judge_hubs') {
        (nd.multiFlagHubs || []).slice(0, 18).forEach(function (hub) {
          if (isExcludedName(hub.judge)) return;
          var n3 = courtToNuts3[norm(hub.courtName)] || '';
          var cId = 'court:' + norm(hub.courtName);
          var jId = 'judge:' + norm(hub.judge);
          addNode(cId, hub.courtName, 'court', { nuts3: n3 });
          addNode(jId, hub.judge, 'judge', { judge: hub.judge, courtName: hub.courtName, ratio: hub.maxRatio, isHub: true });
          addEdge(cId, jId, 'court_judge', hub.unexplainedCount + ' RED');
          (hub.parties || []).slice(0, 5).forEach(function (p) {
            if (isExcludedName(p.party)) return;
            var pType = classifyPartyType(p.party);
            var pId = p.eik ? 'party:' + p.eik : pType + ':' + norm(p.party);
            addNode(pId, p.party, pType, { eik: p.eik || '', party: p.party, procEurM: p.procEurM || 0 });
            addEdge(jId, pId, 'unexplained_red', '×' + Number(p.ratio || 0).toFixed(1).replace('.', ',') + ' (' + p.k + '/' + p.n + ')');
          });
        });
      } else if (preset === 'multi_year') {
        var mySorted = (nd.multiYear || []).slice().sort(function (a, b) {
          var aU = a.tier === 'UNEXPLAINED_PRIORITY' ? 0 : 1;
          var bU = b.tier === 'UNEXPLAINED_PRIORITY' ? 0 : 1;
          return aU - bU || b.maxRatio - a.maxRatio;
        });
        mySorted.slice(0, 32).forEach(function (my) {
          if (isExcludedName(my.judge) || isExcludedName(my.party)) return;
          var n3 = courtToNuts3[norm(my.courtName)] || '';
          var cId = 'court:' + norm(my.courtName);
          var jId = 'judge:' + norm(my.judge);
          var pType = classifyPartyType(my.party);
          var pId = my.eik ? 'party:' + my.eik : pType + ':' + norm(my.party);
          var clId = 'cluster:my:' + norm(my.party) + ':' + norm(my.judge);
          var yrLbl = (my.years || []).join('+');
          addNode(cId, my.courtName, 'court', { nuts3: n3 });
          addNode(jId, my.judge, 'judge', { judge: my.judge, courtName: my.courtName, ratio: my.maxRatio });
          addNode(pId, my.party, pType, { eik: my.eik || '', party: my.party, procEurM: my.procEurM || 0 });
          addNode(clId, 'Рецидив ' + yrLbl, 'case_cluster', {
            judge: my.judge,
            eik: my.eik || '',
            detail: my.party + ' → ' + my.judge + ' (' + my.totalK + '/' + my.totalN + ' дела)',
          });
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
          addNode(cId, lf.courtName, 'court', { nuts3: n3 });
          addNode(jId, lf.judge, 'judge', { judge: lf.judge, courtName: lf.courtName, ratio: lf.ratio });
          addNode(lId, lf.representative, 'lawyer', { k: lf.k, nRep: lf.nRep, ratio: lf.ratio });
          addEdge(cId, jId, 'court_judge', '');
          addEdge(lId, jId, 'lawyer_judge', '×' + Number(lf.ratio || 0).toFixed(1).replace('.', ',') + ' (' + lf.k + '/' + lf.nRep + ')');
          (lf.topClients || []).slice(0, 2).forEach(function (cl) {
            if (isExcludedName(cl)) return;
            var clType = classifyPartyType(cl);
            var pId = clType + ':' + norm(cl);
            addNode(pId, cl, clType, { party: cl });
            addEdge(pId, lId, 'lawyer_judge', 'клиент');
          });
        });
        (payload.eppoLawSecurityRows || []).forEach(function (row) {
          if (row.sector !== 'law' || String(row.cat || '').indexOf('ЗЧОД') !== -1) return;
          var lId = row.eik ? 'lawyer:eik:' + row.eik : 'lawyer:' + norm(row.name);
          addNode(lId, row.name, 'lawyer', { eik: row.eik || '', recordId: row.id });
          if (row.authEik) {
            var aId = 'party:' + row.authEik;
            addNode(aId, 'Възложител ЕИК ' + row.authEik, 'prosecutor', { eik: row.authEik, recordId: row.id });
            addEdge(aId, lId, 'lawyer_judge', row.val || 'J3');
          }
        });
      } else if (preset === 'unexplained_top') {
        (nd.unexplainedFlags || []).slice(0, 46).forEach(function (f) {
          if (isExcludedName(f.judge) || isExcludedName(f.party)) return;
          var cId = 'court:' + norm(f.court);
          var jId = 'judge:' + norm(f.judge);
          var pType = classifyPartyType(f.party);
          var pId = f.eik ? 'party:' + f.eik : pType + ':' + norm(f.party);
          addNode(cId, f.court, 'court', { nuts3: f.nuts3 });
          addNode(jId, f.judge, 'judge', { judge: f.judge, courtName: f.court, ratio: f.ratio });
          addNode(pId, f.party, pType, { eik: f.eik || '', party: f.party, procEurM: f.procEurM || 0 });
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
            });
            addEdge(jId, csId, 'eiss_case', '');
          }
        });
      } else if (preset === 'zsrs_security') {
        (nd.zsrsTop || []).slice(0, 32).forEach(function (f) {
          if (isExcludedName(f.judge) || isExcludedName(f.party)) return;
          var cId = 'court:' + norm(f.court);
          var jId = 'judge:' + norm(f.judge);
          var pId = f.eik ? 'prosecutor:' + f.eik : 'prosecutor:' + norm(f.party);
          addNode(cId, f.court, 'court', { nuts3: f.nuts3 });
          addNode(jId, f.judge, 'judge', { judge: f.judge, courtName: f.court, ratio: f.ratio });
          addNode(pId, f.party, 'prosecutor', { eik: f.eik || '', party: f.party });
          addEdge(cId, jId, 'court_judge', '');
          addEdge(jId, pId, 'zsrs_duty', '×' + Number(f.ratio || 0).toFixed(1).replace('.', ',') + ' (' + f.k + '/' + f.n + ')');
        });
        (payload.securityFlags || []).slice(0, 10).forEach(function (sf) {
          if (isExcludedName(sf.judge) || isExcludedName(sf.party)) return;
          var jId = 'judge:' + norm(sf.judge.split('(')[0]);
          var pId = sf.eik ? 'prosecutor:' + sf.eik : 'prosecutor:' + norm(sf.party);
          addNode(jId, sf.judge, 'judge', { judge: sf.judge.split('(')[0].trim(), recordId: sf.id });
          addNode(pId, sf.party, 'prosecutor', { eik: sf.eik || '', recordId: sf.id });
          addEdge(jId, pId, 'zsrs_duty', sf.mult || 'ЗСРС');
        });
      } else if (preset === 'politicians_eppo') {
        (payload.politicians || []).forEach(function (pol) {
          if (isExcludedName(pol.name)) return;
          var oId = 'official:' + norm(pol.name);
          addNode(oId, pol.name, 'official', { name: pol.name, institution: pol.role, recordId: pol.id });
          var eiks = (pol.eiks || []).filter(Boolean);
          if (eiks.length) {
            eiks.slice(0, 3).forEach(function (eik, i) {
              var pId = 'party:' + eik;
              var lbl = i === 0 ? (pol.company || 'ЕИК ' + eik) : 'ЕИК ' + eik;
              addNode(pId, lbl.slice(0, 44), 'party', { eik: eik, recordId: pol.id });
              addEdge(oId, pId, 'conflict_official', pol.eur || 'КПК');
            });
          } else {
            var pId = 'party:pol:' + pol.id;
            addNode(pId, (pol.company || pol.sectorLabel || 'Свързано дружество').slice(0, 44), 'party', { recordId: pol.id });
            addEdge(oId, pId, 'conflict_official', pol.eur || '');
          }
        });
        (payload.eppoLawSecurityRows || []).forEach(function (ep) {
          var clId = 'cluster:' + ep.id;
          addNode(clId, ep.name.slice(0, 44), 'case_cluster', { eik: ep.eik || '', recordId: ep.id, detail: ep.details });
          if (ep.eik) {
            var pId = 'party:' + ep.eik;
            addNode(pId, ep.name.split('→').pop().trim().slice(0, 40), ep.sector === 'law' ? 'lawyer' : 'party', { eik: ep.eik, recordId: ep.id });
            addEdge(pId, clId, 'multi_year', ep.val || 'EPPO');
          }
          if (ep.authEik) {
            var aId = 'party:' + ep.authEik;
            addNode(aId, 'Орган ЕИК ' + ep.authEik, 'prosecutor', { eik: ep.authEik, recordId: ep.id });
            addEdge(aId, clId, 'zsrs_duty', ep.cat || '');
          }
        });
        (payload.cartelZmipRows || []).forEach(function (cz) {
          var pId = cz.eik ? 'party:' + cz.eik : 'party:' + cz.id;
          var clId = 'cluster:' + cz.id;
          addNode(pId, cz.firm.slice(0, 44), 'party', { eik: cz.eik || '', recordId: cz.id });
          addNode(clId, cz.sectorLabel + ' · Анекси/ЗМИП', 'case_cluster', { eik: cz.eik || '', recordId: cz.id, detail: cz.annex });
          addEdge(pId, clId, 'unexplained_red', cz.zop || '');
        });
      } else {
        // conflict_full (Level 4 Cross-Registry Bridge: Courts <-> Judges <-> Parties <-> Officials)
        (nd.conflictBridge || []).forEach(function (cb) {
          if (isExcludedName(cb.party)) return;
          var pType = classifyPartyType(cb.party);
          var pId = cb.eik ? 'party:' + cb.eik : pType + ':' + norm(cb.party);
          addNode(pId, cb.party, pType, { eik: cb.eik || '', party: cb.party, procEurM: cb.procurementEurM || 0 });
          (cb.courts || []).slice(0, 2).forEach(function (cn) {
            var cId = 'court:' + norm(cn);
            addNode(cId, cn, 'court', { nuts3: courtToNuts3[norm(cn)] || '' });
            addEdge(pId, cId, cb.unexplainedRedCount > 0 ? 'unexplained_red' : 'court_judge', cb.redFlagsCount + ' RED');
          });
          (cb.judges || []).slice(0, 4).forEach(function (jn) {
            if (isExcludedName(jn)) return;
            var jId = 'judge:' + norm(jn);
            addNode(jId, jn, 'judge', { judge: jn, courtName: (cb.courts && cb.courts[0]) || '' });
            addEdge(pId, jId, cb.unexplainedRedCount > 0 ? 'unexplained_red' : 'court_judge', '×' + Number(cb.maxRatio || 0).toFixed(1).replace('.', ','));
            if (cb.courts && cb.courts[0]) {
              addEdge('court:' + norm(cb.courts[0]), jId, 'court_judge', '');
            }
          });
          (cb.officials || []).slice(0, 4).forEach(function (o) {
            if (isExcludedName(o.name)) return;
            var oId = 'official:' + norm(o.name);
            addNode(oId, o.name, 'official', { name: o.name, institution: o.institution || '', totalEurM: o.totalEurM || 0 });
            addEdge(pId, oId, 'conflict_official', 'КПК Табл. 9');
          });
        });
      }

      state.allNodes = nodes;
      state.allEdges = edges;
      state.allNodeById = nodesMap;
      state.hovered = null;
      state.selected = null;
      state.morph = null;
      state.camAnim = null;
      state.simSteps = 0;
      state.initialized = true;

      applyTypeFiltersAndMetrics(true);
    }

    function judicialTierFn(n) {
      if (n.type === 'court') return { col: 0, title: 'СЪДИЛИЩА' };
      if (n.type === 'judge') return { col: 1, title: 'СЪДИИ / ХЪБОВЕ' };
      if (n.type === 'eiss_case') return { col: 2, title: 'ДЕЛА (ЕИСС/ВАС/КЗК)' };
      if (n.type === 'lawyer') return { col: 3, title: 'АДВОКАТИ / КАНТОРИ' };
      if (n.type === 'party' || n.type === 'prosecutor') return { col: 4, title: 'СТРАНИ / КОРПОРАЦИИ' };
      return { col: 5, title: 'ПОЛИТИЦИ / КПК / РЕЦИДИВ' };
    }

    function applyLayout(mode, animate) {
      var PRO = window.NASVETLO_GRAPH_PRO;
      var rect = canvas.getBoundingClientRect();
      var w = rect.width || 900;
      var h = rect.height || 680;
      var nodes = state.nodes || [];
      var edges = state.edges || [];
      state.layoutMode = mode || 'cluster';
      state.columnsMeta = [];
      state.matrixBoxes = [];
      if (state.hudApi && state.hudApi.setActiveLayout) {
        state.hudApi.setActiveLayout(state.layoutMode);
      }
      if (!nodes.length) return;

      var targets;
      if (PRO) {
        if (mode === 'stratified') {
          var res = PRO.computeStratifiedLayout(nodes, edges, judicialTierFn);
          targets = res.targets;
          state.columnsMeta = res.columns || [];
        } else if (mode === 'radial') {
          targets = PRO.computeRadialLayout(nodes, edges, state.selected ? state.selected.id : null);
        } else if (mode === 'matrix' && PRO.computeMatrixLayout) {
          var mRes = PRO.computeMatrixLayout(nodes, edges);
          targets = mRes.targets;
          state.matrixBoxes = mRes.boxes || [];
        } else {
          targets = PRO.computeClusterLayout(nodes, edges);
        }
      } else {
        targets = {};
        nodes.forEach(function (n, idx) {
          var ang = (idx / Math.max(1, nodes.length)) * Math.PI * 2;
          var ring = n.type === 'court' ? 110 : n.type === 'judge' ? 200 : 285;
          targets[n.id] = { x: w / 2 + Math.cos(ang) * ring, y: h / 2 + Math.sin(ang) * ring };
        });
      }

      if (animate) {
        var origins = {};
        nodes.forEach(function (n) {
          origins[n.id] = { x: n.x || 0, y: n.y || 0 };
        });
        state.morph = { start: performance.now(), dur: 380, origins: origins, targets: targets };
        if (PRO) {
          var ghostNodes = nodes.map(function (n) {
            var t = targets[n.id] || origins[n.id];
            return { x: t.x, y: t.y, radius: n.radius || 9 };
          });
          var fit = PRO.computeFitCamera(ghostNodes, w, h, 72);
          state.camAnim = {
            start: performance.now(),
            dur: 380,
            sx: state.panX,
            sy: state.panY,
            ss: state.scale,
            tx: fit.panX,
            ty: fit.panY,
            ts: fit.scale,
          };
        }
        startLoop();
      } else {
        nodes.forEach(function (n) {
          var t = targets[n.id];
          if (t) {
            n.x = t.x;
            n.y = t.y;
          }
          n.vx = 0;
          n.vy = 0;
        });
        state.morph = null;
        state.camAnim = null;
        if (PRO) {
          var fitNow = PRO.computeFitCamera(nodes, w, h, 72);
          state.panX = fitNow.panX;
          state.panY = fitNow.panY;
          state.scale = fitNow.scale;
        }
        requestRedraw();
      }
    }

    function fitCamera(animate) {
      var PRO = window.NASVETLO_GRAPH_PRO;
      if (!PRO || !state.nodes.length) return;
      var rect = canvas.getBoundingClientRect();
      var w = rect.width || 900;
      var h = rect.height || 680;
      var fit = PRO.computeFitCamera(state.nodes, w, h, 72);
      if (animate === false) {
        state.panX = fit.panX;
        state.panY = fit.panY;
        state.scale = fit.scale;
        state.camAnim = null;
        requestRedraw();
      } else {
        state.camAnim = {
          start: performance.now(),
          dur: 280,
          sx: state.panX,
          sy: state.panY,
          ss: state.scale,
          tx: fit.panX,
          ty: fit.panY,
          ts: fit.scale,
        };
        startLoop();
      }
    }

    function selectAndFocusNode(node, recenter) {
      if (!node || !state.nodeById[node.id]) return;
      state.selected = node;
      updateTooltip(node);
      renderConnectivityExplorer(node);
      renderNodeList();
      if (state.layoutMode === 'radial') {
        applyLayout('radial', true);
      } else if (recenter) {
        var rect = canvas.getBoundingClientRect();
        var w = rect.width || 900;
        var h = rect.height || 680;
        var targetScale = Math.max(state.scale, 1.05);
        state.camAnim = {
          start: performance.now(),
          dur: 260,
          sx: state.panX,
          sy: state.panY,
          ss: state.scale,
          tx: (w / 2 - node.x) * targetScale,
          ty: (h / 2 - node.y) * targetScale,
          ts: targetScale,
        };
        startLoop();
      } else {
        startLoop();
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
      var hit = matchInList(state.nodes);
      if (!hit && matchInList(state.allNodes)) {
        ALL_NODE_TYPES.forEach(function (t) {
          activeTypes[t] = true;
        });
        typeFilterBtns.forEach(function (b) {
          b.classList.add('is-active');
        });
        applyTypeFiltersAndMetrics(true);
        hit = matchInList(state.nodes);
      }
      if (!hit && presetSel.value !== 'judicial_omni') {
        presetSel.value = 'judicial_omni';
        if (oblastSel) oblastSel.value = '';
        buildGraph('judicial_omni', '');
        hit = matchInList(state.nodes);
      }
      if (hit) {
        selectAndFocusNode(hit, true);
        return true;
      }
      return false;
    }

    function renderFrame(targetCtx, w, h, dpr) {
      var PRO = window.NASVETLO_GRAPH_PRO;
      if (PRO) {
        return PRO.renderProFrame(targetCtx, {
          w: w,
          h: h,
          dpr: dpr,
          nodes: state.nodes,
          edges: state.edges,
          nodeById: state.nodeById,
          panX: state.panX,
          panY: state.panY,
          scale: state.scale,
          hovered: state.hovered,
          selected: state.selected,
          hopDepth: state.hopDepth || 0,
          egoIsolate: (state.hopDepth || 0) > 0 || Boolean(state.egoOnly),
          canvasDark: state.canvasDark !== false,
          layoutMode: state.layoutMode || 'cluster',
          columnsMeta: state.columnsMeta || [],
          matrixBoxes: state.matrixBoxes || [],
          pathNodeSet: state.pathNodeSet || null,
          pathEdgeSet: state.pathEdgeSet || null,
          pulsePhase: (performance.now() % 2000) / 2000,
        });
      }
      return null;
    }

    function stepSimulation() {
      var rect = canvas.getBoundingClientRect();
      var w = rect.width || 900;
      var h = rect.height || 680;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (rect.width > 0) {
        var targetW = Math.round(w * dpr);
        var targetH = Math.round(h * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
      }

      if (state.morph) {
        var m = state.morph;
        var mp = Math.min(1, (performance.now() - m.start) / m.dur);
        var mEase = 1 - Math.pow(1 - mp, 3);
        for (var mi = 0; mi < state.nodes.length; mi++) {
          var mn = state.nodes[mi];
          var o = m.origins[mn.id];
          var t = m.targets[mn.id];
          if (o && t) {
            mn.x = o.x + (t.x - o.x) * mEase;
            mn.y = o.y + (t.y - o.y) * mEase;
          }
        }
        if (mp >= 1) state.morph = null;
      }

      if (state.camAnim) {
        var ca = state.camAnim;
        var cp = Math.min(1, (performance.now() - ca.start) / ca.dur);
        var cEase = 1 - Math.pow(1 - cp, 3);
        state.panX = ca.sx + (ca.tx - ca.sx) * cEase;
        state.panY = ca.sy + (ca.ty - ca.sy) * cEase;
        state.scale = ca.ss + (ca.ts - ca.ss) * cEase;
        if (cp >= 1) state.camAnim = null;
      }

      state.minimapMeta = renderFrame(ctx, w, h, dpr);

      if (
        state.active &&
        (state.morph || state.camAnim || state.dragging || state.panning || state.minimapPanning || state.selected || state.pathNodeSet)
      ) {
        state.raf = window.requestAnimationFrame(stepSimulation);
      } else {
        state.raf = 0;
      }
    }

    function requestRedraw() {
      if (!state.active || !state.initialized) return;
      if (!state.raf) {
        state.raf = window.requestAnimationFrame(stepSimulation);
      }
    }

    function startLoop() {
      if (state.raf) window.cancelAnimationFrame(state.raf);
      state.raf = 0;
      if (state.active) {
        state.raf = window.requestAnimationFrame(stepSimulation);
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
        fitCamera(false);
        startLoop();
      }
    }

    // -------------------------------------------------------------------------
    // GLOBAL MULTI-REGISTRY INDEX (12 DATASETS) FOR 8-HOP BFS & AUTOCOMPLETE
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
        if (!a || !b || a === b || !cleanA || !cleanB) return;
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
        link(jId, f.judge, 'judge', { judge: f.judge, courtName: f.court }, pId, f.party, pType, { eik: f.eik || '', party: f.party, procEurM: f.procEurM || 0 }, '×' + Number(f.ratio || 0).toFixed(1).replace('.', ','));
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

    function runShortestPath(fromQ, toQ) {
      var fq = norm(sanitizeText(fromQ));
      var tq = norm(sanitizeText(toQ));
      if (!fq || !tq) return;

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
          pathBox.innerHTML = 'Не е намерен възел за <strong>' + esc(!starts.length ? fromQ : toQ) + '</strong> в съдебно-институционалния граф.';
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
        if (pathBox) {
          pathBox.innerHTML = 'Няма открита верига до 8 прехода между <strong>' + esc(fromQ) + '</strong> и <strong>' + esc(toQ) + '</strong>.';
        }
        return;
      }

      var cNodes = found.nodes.map(function (id) { return meta[id]; });
      var cEdges = [];
      var pNodeSet = {};
      var pEdgeSet = {};
      for (var k = 0; k < found.nodes.length; k++) {
        pNodeSet[found.nodes[k]] = true;
        if (k < found.nodes.length - 1) {
          var u = found.nodes[k];
          var v = found.nodes[k + 1];
          cEdges.push({ source: u, target: v, kind: 'path_highlight', label: found.rels[k] || '' });
          pEdgeSet[u + '->' + v] = true;
          pEdgeSet[v + '->' + u] = true;
        }
      }
      state.pathNodeSet = pNodeSet;
      state.pathEdgeSet = pEdgeSet;
      if (pathBox) {
        pathBox.innerHTML =
          '<strong>Открита верига (' +
          (found.nodes.length - 1) +
          ' прехода):</strong> ' +
          cNodes
            .map(function (cn) {
              return '<span class="tag tag-plum">' + esc(cn.label) + '</span>';
            })
            .join(' &rarr; ');
      }
      ALL_NODE_TYPES.forEach(function (t) {
        activeTypes[t] = true;
      });
      typeFilterBtns.forEach(function (b) {
        b.classList.add('is-active');
      });
      buildGraph('', '', cNodes, cEdges, { preservePathSets: true });
    }

    function bindAutocomplete(inpEl, acEl, otherInpEl) {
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
        ).slice(0, 12);
        if (!matches.length) {
          acEl.hidden = true;
          acEl.innerHTML = '';
          return;
        }
        acEl.innerHTML = matches
          .map(function (it) {
            var cfg = TYPE_META[it.type] || TYPE_META.party;
            return (
              '<button type="button" class="svet-ac-item" data-svet-ac-val="' +
              esc(it.label) +
              '">' +
              '<span><i class="dot" style="background:' +
              cfg.col +
              ';margin-right:6px;"></i>' +
              esc(it.label) +
              '</span>' +
              '<span class="mono muted" style="font-size:10.5px;">' +
              esc(cfg.label) +
              ' · ' +
              it.deg +
              '</span></button>'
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
          if (otherInpEl && inpEl.value && otherInpEl.value) {
            runShortestPath(pathFromInp.value, pathToInp.value);
          }
        }
      });
      acEl.addEventListener('mousedown', function (ev) {
        var itemBtn = ev.target.closest('[data-svet-ac-val]');
        if (!itemBtn) return;
        ev.preventDefault();
        inpEl.value = itemBtn.getAttribute('data-svet-ac-val') || '';
        acEl.hidden = true;
        if (otherInpEl && otherInpEl.value) {
          runShortestPath(pathFromInp.value, pathToInp.value);
        }
      });
    }

    bindAutocomplete(pathFromInp, pathFromAc, pathToInp);
    bindAutocomplete(pathToInp, pathToAc, pathFromInp);

    document.addEventListener('click', function (ev) {
      if (pathFromAc && !pathFromAc.hidden && ev.target !== pathFromInp && !pathFromAc.contains(ev.target)) {
        pathFromAc.hidden = true;
      }
      if (pathToAc && !pathToAc.hidden && ev.target !== pathToInp && !pathToAc.contains(ev.target)) {
        pathToAc.hidden = true;
      }
    });

    function toWorld(cx, cy) {
      var rect = canvas.getBoundingClientRect();
      return {
        x: (cx - rect.left - rect.width / 2 - state.panX) / state.scale + rect.width / 2,
        y: (cy - rect.top - rect.height / 2 - state.panY) / state.scale + rect.height / 2,
      };
    }

    function hitAt(x, y) {
      var tol = Math.max(6, 7 / Math.max(0.45, state.scale));
      for (var i = state.nodes.length - 1; i >= 0; i--) {
        var n = state.nodes[i];
        var dx = n.x - x;
        var dy = n.y - y;
        if (dx * dx + dy * dy <= (n.radius + tol) * (n.radius + tol)) return n;
      }
      return null;
    }

    function syncFullscreenUi(isFs) {
      state.isFullscreen = Boolean(isFs);
      if (btnFullscreen) {
        btnFullscreen.classList.toggle('is-active', state.isFullscreen);
        btnFullscreen.textContent = state.isFullscreen ? '✕ Изход (Esc)' : '⛶ Цял екран';
      }
      if (state.hudApi && state.hudApi.setFullscreenActive) {
        state.hudApi.setFullscreenActive(state.isFullscreen);
      }
      window.setTimeout(function () {
        if (state.active) fitCamera(false);
      }, 45);
    }

    function toggleFullscreen() {
      var PRO_FS = window.NASVETLO_GRAPH_PRO;
      if (PRO_FS && PRO_FS.toggleFullscreenElement) {
        PRO_FS.toggleFullscreenElement(panel, syncFullscreenUi);
      }
    }

    var PRO_HUD = window.NASVETLO_GRAPH_PRO;
    if (PRO_HUD && (canvasWrap || canvas.parentElement)) {
      state.hudApi = PRO_HUD.mountHud(canvasWrap || canvas.parentElement, {
        getFullscreenTarget: function () {
          return panel;
        },
        onLayout: function (mode) {
          applyLayout(mode, true);
        },
        onHopDepth: function (depth) {
          syncHopDepthUi(depth);
        },
        onToggleEgo: function (active, depth) {
          syncHopDepthUi(depth !== undefined ? depth : active ? 1 : 0);
        },
        onZoom: function (factor) {
          var nextScale = Math.max(0.22, Math.min(3.8, state.scale * factor));
          var ratio = nextScale / state.scale;
          state.camAnim = {
            start: performance.now(),
            dur: 180,
            sx: state.panX,
            sy: state.panY,
            ss: state.scale,
            tx: state.panX * ratio,
            ty: state.panY * ratio,
            ts: nextScale,
          };
          startLoop();
        },
        onFit: function () {
          fitCamera(true);
        },
        onCanvasTheme: function (isDark) {
          state.canvasDark = isDark;
          requestRedraw();
        },
        onFullscreen: function () {
          toggleFullscreen();
        },
        onFullscreenStateChange: function (isFs) {
          syncFullscreenUi(isFs);
        },
      });
    }

    if (btnFullscreen) {
      btnFullscreen.addEventListener('click', toggleFullscreen);
    }

    typeFilterBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = btn.getAttribute('data-svet-node-type');
        if (!t) return;
        if (t === 'ALL') {
          ALL_NODE_TYPES.forEach(function (nt) {
            activeTypes[nt] = true;
          });
        } else {
          activeTypes[t] = !activeTypes[t];
          var anyActive = ALL_NODE_TYPES.some(function (nt) {
            return activeTypes[nt];
          });
          if (!anyActive) {
            ALL_NODE_TYPES.forEach(function (nt) {
              activeTypes[nt] = true;
            });
          }
        }
        var allSelected = ALL_NODE_TYPES.every(function (nt) {
          return activeTypes[nt];
        });
        typeFilterBtns.forEach(function (b) {
          var bt = b.getAttribute('data-svet-node-type');
          b.classList.toggle('is-active', bt === 'ALL' ? allSelected : Boolean(activeTypes[bt]));
        });
        applyTypeFiltersAndMetrics(true);
      });
    });

    hopPills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        syncHopDepthUi(Number(pill.getAttribute('data-svet-hop') || 0));
      });
    });

    if (nodeSearchInp) {
      nodeSearchInp.addEventListener('input', function () {
        renderNodeList();
      });
      nodeSearchInp.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' && nodeSearchInp.value) {
          ev.preventDefault();
          focusNodeByQuery(nodeSearchInp.value);
        }
      });
    }

    if (nodeListEl) {
      nodeListEl.addEventListener('click', function (ev) {
        if (ev.target.closest('.svet-mini-dossier-btn')) return;
        var li = ev.target.closest('li[data-svet-graph-node]');
        if (!li) return;
        var nid = li.getAttribute('data-svet-graph-node');
        if (nid && state.nodeById[nid]) {
          selectAndFocusNode(state.nodeById[nid], true);
        }
      });
      nodeListEl.addEventListener('dblclick', function (ev) {
        var li = ev.target.closest('li[data-svet-graph-node]');
        if (!li) return;
        var nid = li.getAttribute('data-svet-graph-node');
        if (nid && state.nodeById[nid]) {
          openNodeDossier(state.nodeById[nid]);
        }
      });
    }

    if (connectivityBox) {
      connectivityBox.addEventListener('click', function (ev) {
        if (ev.target.id === 'svetClearSelectedNodeBtn') {
          state.selected = null;
          updateTooltip(null);
          renderConnectivityExplorer(null);
          renderNodeList();
          requestRedraw();
          return;
        }
        var focusBtn = ev.target.closest('[data-svet-focus-node-id]');
        if (focusBtn) {
          var nid = focusBtn.getAttribute('data-svet-focus-node-id');
          if (nid && state.nodeById[nid]) {
            selectAndFocusNode(state.nodeById[nid], true);
          }
        }
      });
    }

    presetSel.addEventListener('change', function () {
      if (oblastSel) oblastSel.value = '';
      if (pathBox) pathBox.style.display = 'none';
      buildGraph(presetSel.value, '');
    });

    if (oblastSel) {
      oblastSel.addEventListener('change', function () {
        if (pathBox) pathBox.style.display = 'none';
        if (oblastSel.value) buildGraph('', oblastSel.value);
        else buildGraph(presetSel.value, '');
      });
    }

    if (btnRelayout) {
      btnRelayout.addEventListener('click', function () {
        applyLayout(state.layoutMode || 'cluster', true);
      });
    }

    if (btnResetZoom) {
      btnResetZoom.addEventListener('click', function () {
        fitCamera(true);
      });
    }

    if (btnExportPng) {
      btnExportPng.addEventListener('click', function () {
        var rect = canvas.getBoundingClientRect();
        var w = rect.width || 900;
        var h = rect.height || 680;
        var dpr = 2;
        var off = document.createElement('canvas');
        off.width = Math.round(w * dpr);
        off.height = Math.round(h * dpr);
        var oCtx = off.getContext('2d');
        renderFrame(oCtx, w, h, dpr);
        var shaShort = String(payload.datasetSha256 || payload.fileSha256 || 'd00caa93b462').slice(0, 12);
        oCtx.save();
        oCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        var wmText = 'NAsvetlo · ЕИСС/ЕПЕП · SHA-256: ' + shaShort + ' · CC-BY 4.0';
        oCtx.font = '600 10.5px "IBM Plex Mono", monospace';
        var wmW = oCtx.measureText(wmText).width + 16;
        oCtx.fillStyle = state.canvasDark ? 'rgba(4,9,18,0.82)' : 'rgba(255,255,255,0.88)';
        oCtx.fillRect(10, h - 28, wmW, 20);
        oCtx.fillStyle = state.canvasDark ? '#cbd5e1' : '#0f172a';
        oCtx.textAlign = 'left';
        oCtx.textBaseline = 'middle';
        oCtx.fillText(wmText, 18, h - 18);
        oCtx.restore();
        var a = document.createElement('a');
        a.href = off.toDataURL('image/png');
        a.download = 'NASVETLO_OT_MRAK_KAM_SVETLINA_GRAPH_2X.png';
        a.click();
      });
    }

    if (btnExportJson) {
      btnExportJson.addEventListener('click', function () {
        var safeNodes = state.nodes
          .filter(function (n) {
            return !isExcludedName(n.label);
          })
          .map(function (n) {
            var m = n.meta || {};
            return {
              id: n.id,
              label: sanitizeText(n.label),
              type: n.type,
              degree: n.degree || 0,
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
        safeNodes.forEach(function (sn) {
          safeIdSet[sn.id] = true;
        });
        var safeEdges = state.edges
          .filter(function (e) {
            return safeIdSet[e.source] && safeIdSet[e.target];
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
          stats: Object.assign(
            { nodes: safeNodes.length, edges: safeEdges.length },
            state.topoMetrics || {}
          ),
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
      btnClearPath.addEventListener('click', function () {
        state.pathNodeSet = null;
        state.pathEdgeSet = null;
        btnClearPath.hidden = true;
        if (pathBox) pathBox.style.display = 'none';
        buildGraph(presetSel.value, oblastSel ? oblastSel.value : '');
      });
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

    function panToMinimapPoint(lx, ly) {
      var mm = state.minimapMeta;
      if (!mm || !mm.scale) return;
      var rect = canvas.getBoundingClientRect();
      var w = rect.width || 900;
      var h = rect.height || 680;
      var wx = (lx - mm.offX) / mm.scale;
      var wy = (ly - mm.offY) / mm.scale;
      state.panX = (w / 2 - wx) * state.scale;
      state.panY = (h / 2 - wy) * state.scale;
      requestRedraw();
    }

    canvas.addEventListener('mousedown', function (ev) {
      var rect = canvas.getBoundingClientRect();
      var lx = ev.clientX - rect.left;
      var ly = ev.clientY - rect.top;
      var mm = state.minimapMeta;
      state.downX = ev.clientX;
      state.downY = ev.clientY;
      state.dragMoved = false;
      state.camAnim = null;
      if (mm && lx >= mm.x && lx <= mm.x + mm.w && ly >= mm.y && ly <= mm.y + mm.h) {
        state.minimapPanning = true;
        state.dragMoved = true;
        panToMinimapPoint(lx, ly);
        startLoop();
        return;
      }
      var p = toWorld(ev.clientX, ev.clientY);
      var hit = hitAt(p.x, p.y);
      if (hit) {
        state.dragging = hit;
      } else {
        state.panning = true;
        state.lastX = ev.clientX;
        state.lastY = ev.clientY;
      }
      startLoop();
    });

    window.addEventListener('mousemove', function (ev) {
      if (state.minimapPanning && state.minimapMeta) {
        var rect = canvas.getBoundingClientRect();
        panToMinimapPoint(ev.clientX - rect.left, ev.clientY - rect.top);
      } else if (state.dragging) {
        if (Math.hypot(ev.clientX - state.downX, ev.clientY - state.downY) >= 5) {
          state.dragMoved = true;
        }
        var p = toWorld(ev.clientX, ev.clientY);
        state.dragging.x = p.x;
        state.dragging.y = p.y;
        requestRedraw();
      } else if (state.panning) {
        if (Math.hypot(ev.clientX - state.downX, ev.clientY - state.downY) >= 5) {
          state.dragMoved = true;
        }
        state.panX += ev.clientX - state.lastX;
        state.panY += ev.clientY - state.lastY;
        state.lastX = ev.clientX;
        state.lastY = ev.clientY;
        requestRedraw();
      } else if (ev.target === canvas && state.active) {
        var rectH = canvas.getBoundingClientRect();
        var lxh = ev.clientX - rectH.left;
        var lyh = ev.clientY - rectH.top;
        var mm = state.minimapMeta;
        if (mm && lxh >= mm.x && lxh <= mm.x + mm.w && lyh >= mm.y && lyh <= mm.y + mm.h) {
          canvas.style.cursor = 'crosshair';
          return;
        }
        var hp = toWorld(ev.clientX, ev.clientY);
        var hit = hitAt(hp.x, hp.y);
        if (state.hovered !== hit) {
          state.hovered = hit;
          canvas.style.cursor = hit ? 'pointer' : 'grab';
          if (hit) updateTooltip(hit);
          else if (!state.selected) updateTooltip(null);
          requestRedraw();
        }
      }
    });

    window.addEventListener('mouseup', function () {
      state.dragging = null;
      state.panning = false;
      state.minimapPanning = false;
    });

    canvas.addEventListener('click', function (ev) {
      if (state.dragMoved) return;
      var p = toWorld(ev.clientX, ev.clientY);
      var hit = hitAt(p.x, p.y);
      if (hit) {
        selectAndFocusNode(hit, false);
      } else {
        state.selected = null;
        updateTooltip(null);
        renderConnectivityExplorer(null);
        renderNodeList();
        requestRedraw();
      }
    });

    canvas.addEventListener('dblclick', function (ev) {
      var p = toWorld(ev.clientX, ev.clientY);
      var hit = hitAt(p.x, p.y);
      if (hit) {
        openNodeDossier(hit);
      }
    });

    canvas.addEventListener(
      'wheel',
      function (ev) {
        ev.preventDefault();
        state.camAnim = null;
        var rect = canvas.getBoundingClientRect();
        var mx = ev.clientX - rect.left - rect.width / 2;
        var my = ev.clientY - rect.top - rect.height / 2;
        var prevScale = state.scale;
        var nextScale = Math.max(0.22, Math.min(3.8, prevScale * (ev.deltaY < 0 ? 1.14 : 0.87)));
        var k = nextScale / prevScale;
        state.panX = mx - (mx - state.panX) * k;
        state.panY = my - (my - state.panY) * k;
        state.scale = nextScale;
        requestRedraw();
      },
      { passive: false }
    );

    document.addEventListener('keydown', function (ev) {
      if (!state.active) return;
      var activeEl = document.activeElement;
      var tag = activeEl ? activeEl.tagName : '';
      var isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (activeEl && activeEl.isContentEditable);
      if ((ev.key === 'f' || ev.key === 'F' || ev.code === 'KeyF') && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !isTyping) {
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

    function openSignalModal(ctx) {
      activeContext = ctx;
      refreshModal();
      backdrop.hidden = false;
      modal.hidden = false;
      backdrop.classList.add('is-open');
      modal.classList.add('is-open');
      window.setTimeout(function () {
        textEl.focus();
      }, 40);
    }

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
