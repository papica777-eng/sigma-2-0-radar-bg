#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Black-box Acceptance & Regression Test Suite for NAsvetlo Pillar 9
(End-to-End Bulgarian Healthcare & Pharmaceutical Public Spending Chain).

Covers SPEC.md §4, §5, §7 and ORIGINAL_REQUEST.md using native AETERNA / Python / Node checks:
  1. Native Mojo accelerator binary (.cache_nasvetlo_wave3/nhif_mojo_accel) execution,
     determinism, and unconditional mojo_totals.tsv invariant cross-checks via WSL.
  2. Data & chain integrity contracts on docs/data/nasvetlo_wave3_symbiosis.json and
     docs/data/nasvetlo_nhif_symbiosis.json (provenance, 51+ registers, 150+ EEOF Q4,
     private hospital EIKs, strict unmatched separation, pharma distributors & UBOs,
     ADFI/EISS/NZIS/12-month drugs, KP 6/7/39/136 regression invariants,
     0 EGNs in EIK slots, 0 PII/Anti-SLAPP/medical hits).
  3. Built /simbioza.html static/CSS theme & mobile checks, 8-gate verifier + HTTP 200
     smoke, and deterministic Node vm mock-DOM execution of docs/sigma3/simbioza_engine.js
     (hospital + pharma search, Inspector, "Верига НЗОК" SVG graph, zero duplicate
     listeners on repeated activateTab, and #pillar-nhif_hospitals_drugs hash routing).
  4. Master PDF & mirror SHA-256 parity, >= 10 pages, Pillar 9 + Diagnoza attribution,
     1200x630 OG JPEG, and synchronized sitemap.xml / llms.txt / feed.xml with 0 leaks.

Usage:
  pytest tests/test_pillar9_acceptance.py
  python -m unittest tests/test_pillar9_acceptance.py
"""

from __future__ import annotations

import functools
import hashlib
import http.server
import json
import re
import socketserver
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.request
from pathlib import Path
from typing import Any

from PIL import Image
from pypdf import PdfReader

REPO = Path(__file__).resolve().parent.parent
DOCS_DIR = REPO / "docs"
DATA_DIR = DOCS_DIR / "data"
WAVE3_JSON = DATA_DIR / "nasvetlo_wave3_symbiosis.json"
NHIF_JSON = DATA_DIR / "nasvetlo_nhif_symbiosis.json"
SIMBIOZA_HTML = DOCS_DIR / "simbioza.html"
INDEX_HTML = DOCS_DIR / "index.html"
SIMBIOZA_JS = DOCS_DIR / "sigma3" / "simbioza_engine.js"
STYLES_CSS = DOCS_DIR / "sigma3" / "styles.css"
OG_IMAGE = DOCS_DIR / "sigma3" / "og-simbioza.jpg"
SITEMAP_XML = DOCS_DIR / "sitemap.xml"
LLMS_TXT = DOCS_DIR / "llms.txt"
FEED_XML = DOCS_DIR / "feed.xml"
VERIFY_SCRIPT = REPO / "scripts" / "verify_wave3_symbiosis.py"

PDF_NAME = "NASVETLO_SIMBIOZATA_46_REGISTARA_DOKLAD_MS_I_MEDII_2026.pdf"
PDF_DOCS = DOCS_DIR / "reports" / PDF_NAME
PDF_MIRROR = (
    Path(r"C:\Users\papic\Desktop\LEGAL_AND_CIVIL_DOSSIERS\ПАКЕТ_МС_И_НЕЗАВИСИМИ_МЕДИИ_СИМБИОЗАТА_2026")
    / PDF_NAME
)

MOJO_SRC = REPO / "scripts" / "nhif_mojo_accel.mojo"
MOJO_BIN = REPO / ".cache_nasvetlo_wave3" / "nhif_mojo_accel"
MOJO_IN_DIR = REPO / ".cache_nasvetlo_wave3" / "mojo_in"

ATTRIBUTION_TEXT = (
    "Отворени данни на НЗОК, МЗ (ЕЕОФ) и НЗИС чрез Диагноза България "
    "(diagnozabulgaria.com/about/open-data)"
)
UNMATCHED_STATUS = "без потвърден ЕИК / само по наименование"
VERIFIED_STATUS = "ПОТВЪРДЕН ЕИК"

BANNED_SLAPP = [
    "престъпна",
    "престъпници",
    "крадци",
    "мафия",
    "корумпирани",
    "измамници",
    "бандити",
    "мошеници",
]
BANNED_MEDICAL = [
    "онкологично заболяване",
    "тумор",
    "карцином",
    "противотуморни",
]
PERSONAL_PII_TOKENS = [
    "димитър ставрев продромов",
    "9601070443",
    "0009-0004-8070-1348",
    "0896849882",
    "papica777@gmail.com",
    "aa7300920",
]

EGN_RE = re.compile(
    r"(?<![.\d])(?:[0-9]{2}(?:0[1-9]|1[0-2]|2[1-9]|3[0-2]|4[1-9]|5[0-2])(?:0[1-9]|[12]\d|3[01])\d{4})(?![.\d])"
)
PHONE_RE = re.compile(r"(?<!\d)(?:08[789]\d{7}|\+3598[789]\d{7})(?!\d)")
SHA256_RE = re.compile(r"^[0-9A-Fa-f]{64}$")
EIK9_RE = re.compile(r"^\d{9}$")


def is_valid_bg_egn(s: str) -> bool:
    if len(s) != 10 or not s.isdigit():
        return False
    weights = (2, 4, 8, 5, 10, 9, 7, 3, 6)
    chk = sum(int(s[i]) * weights[i] for i in range(9)) % 11
    if chk == 10:
        chk = 0
    return chk == int(s[9])


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest().upper()


def to_wsl_path(p: Path) -> str:
    resolved = str(p.resolve())
    drive = resolved[0].lower()
    rest = resolved[2:].replace("\\", "/")
    return f"/mnt/{drive}{rest}"


def collect_compliance_violations(label: str, text: str, mask_rcz: bool = False) -> list[str]:
    violations: list[str] = []
    low = text.lower()

    for tok in PERSONAL_PII_TOKENS:
        if tok in low:
            violations.append(f"{label}: personal PII token '{tok}'")
    for term in BANNED_SLAPP:
        if term in low:
            violations.append(f"{label}: Anti-SLAPP banned term '{term}'")
    for term in BANNED_MEDICAL:
        if term in low:
            violations.append(f"{label}: banned medical substring '{term}'")

    cleaned = re.sub(r"[0-9a-fA-F]{16,}", "", text)
    if mask_rcz:
        cleaned = re.sub(r'"rcz"\s*:\s*"\d{8,10}"', '"rcz": ""', cleaned)
        cleaned = re.sub(r'"rcz"\s*:\s*"[^"]*"', '"rcz": ""', cleaned)
        cleaned = re.sub(r'"rczCodes"\s*:\s*\[[^\]]*\]', '"rczCodes": []', cleaned)
        cleaned = re.sub(r"(?:РЦЗ|RCZ)[:\s№#]*\d{8,10}", "", cleaned, flags=re.IGNORECASE)

    for m in EGN_RE.findall(cleaned):
        if is_valid_bg_egn(m):
            violations.append(f"{label}: valid 10-digit EGN '{m}'")
    for m in PHONE_RE.findall(cleaned):
        violations.append(f"{label}: Bulgarian mobile phone '{m}'")

    return violations


def iter_eik_values(obj: Any, path: str = "root"):
    if isinstance(obj, dict):
        for k, v in obj.items():
            kl = str(k).lower()
            if kl in {"eik", "partyeik", "suppliereik", "hospitaleik"}:
                yield f"{path}.{k}", v
            else:
                yield from iter_eik_values(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            yield from iter_eik_values(item, f"{path}[{idx}]")


def parse_tsv_kv(path: Path) -> dict[str, float]:
    out: dict[str, float] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        parts = line.split("\t")
        if len(parts) >= 2:
            out[parts[0].strip()] = float(parts[1].strip())
    return out


class _QuietHttpHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        pass


NODE_VM_HARNESS_JS = r"""
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = process.argv[2];
const engineCode = fs.readFileSync(path.join(repo, 'docs', 'sigma3', 'simbioza_engine.js'), 'utf8');
const wave3Text = fs.readFileSync(path.join(repo, 'docs', 'data', 'nasvetlo_wave3_symbiosis.json'), 'utf8');
const nhifText = fs.readFileSync(path.join(repo, 'docs', 'data', 'nasvetlo_nhif_symbiosis.json'), 'utf8');

function decodeEntities(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function parseAttrs(str) {
  const attrs = {};
  const re = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    attrs[m[1]] = m[2] !== undefined ? decodeEntities(m[2]) : (m[3] !== undefined ? decodeEntities(m[3]) : (m[4] !== undefined ? decodeEntities(m[4]) : ''));
  }
  return attrs;
}

class MockClassList {
  constructor(el) { this.el = el; }
  _arr() { return String(this.el.attrs['class'] || '').trim().split(/\s+/).filter(Boolean); }
  _set(arr) { this.el.attrs['class'] = arr.join(' '); }
  add(...names) { const s = new Set(this._arr()); names.forEach(n => s.add(n)); this._set([...s]); }
  remove(...names) { const rm = new Set(names); this._set(this._arr().filter(n => !rm.has(n))); }
  toggle(name, force) {
    const has = this.contains(name);
    const want = force === undefined ? !has : Boolean(force);
    if (want) this.add(name); else this.remove(name);
    return want;
  }
  contains(name) { return this._arr().includes(name); }
}

class MockElement {
  constructor(tagName, attrs = {}) {
    this.tagName = String(tagName || 'div').toUpperCase();
    this.attrs = Object.assign({}, attrs);
    this.children = [];
    this.parentNode = null;
    this.listeners = Object.create(null);
    this.value = attrs.value || '';
    this.style = { setProperty() {} };
    this._innerHTML = '';
    this._text = '';
    this.options = [];
    this.classList = new MockClassList(this);
  }
  get id() { return this.attrs.id || ''; }
  set id(v) { this.attrs.id = String(v); }
  get className() { return this.attrs['class'] || ''; }
  set className(v) { this.attrs['class'] = String(v); }
  get hidden() { return Object.prototype.hasOwnProperty.call(this.attrs, 'hidden'); }
  set hidden(v) { if (v) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  setAttribute(k, v) {
    this.attrs[String(k)] = String(v);
    if (k === 'value') this.value = String(v);
  }
  getAttribute(k) {
    return Object.prototype.hasOwnProperty.call(this.attrs, String(k)) ? this.attrs[String(k)] : null;
  }
  hasAttribute(k) {
    return Object.prototype.hasOwnProperty.call(this.attrs, String(k));
  }
  removeAttribute(k) { delete this.attrs[String(k)]; }
  addEventListener(type, fn) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(fn);
  }
  dispatchEvent(ev) {
    ev.target = ev.target || this;
    ev.currentTarget = this;
    ev.preventDefault = ev.preventDefault || (() => {});
    ev.stopPropagation = ev.stopPropagation || (() => {});
    const list = this.listeners[ev.type] || [];
    for (const fn of list) fn.call(this, ev);
  }
  click() { this.dispatchEvent({ type: 'click' }); }
  focus() {}
  scrollIntoView() {}
  getBoundingClientRect() { return { width: 1060, height: 560, top: 0, left: 0, right: 1060, bottom: 560 }; }
  set innerHTML(html) {
    this._innerHTML = String(html || '');
    this._text = '';
    this.children = parseFragment(this._innerHTML, this);
  }
  get innerHTML() { return this._innerHTML; }
  set textContent(t) {
    this._text = String(t || '');
    this._innerHTML = '';
    this.children = [];
  }
  get textContent() {
    if (this._text && !this.children.length) return this._text;
    const raw = this._innerHTML ? this._innerHTML.replace(/<[^>]+>/g, ' ') : '';
    const childTxt = this.children.map(c => c.textContent).join(' ');
    return decodeEntities((this._text + ' ' + childTxt + ' ' + raw).replace(/\s+/g, ' ').trim());
  }
  querySelectorAll(sel) {
    const parts = sel.split(',').map(s => s.trim()).filter(Boolean);
    const out = [];
    const seen = new Set();
    for (const part of parts) {
      const tokens = part.split(/\s+/).filter(Boolean);
      walkMatch(this, tokens, 0, out, seen);
    }
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) {
    let cur = this;
    while (cur) {
      if (matchesSimple(cur, sel)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }
}

function matchesSimple(el, simple) {
  if (!el || !simple) return false;
  let rest = simple.trim();
  const tagMatch = rest.match(/^[a-zA-Z0-9_-]+/);
  if (tagMatch) {
    if (el.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }
  while (rest.length > 0) {
    if (rest[0] === '#') {
      const m = rest.match(/^#([a-zA-Z0-9_-]+)/);
      if (!m || el.id !== m[1]) return false;
      rest = rest.slice(m[0].length);
    } else if (rest[0] === '.') {
      const m = rest.match(/^\.([a-zA-Z0-9_-]+)/);
      if (!m || !el.classList.contains(m[1])) return false;
      rest = rest.slice(m[0].length);
    } else if (rest[0] === '[') {
      const m = rest.match(/^\[([a-zA-Z0-9_-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/);
      if (!m) return false;
      const key = m[1];
      const expected = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : m[4]);
      if (!el.hasAttribute(key)) return false;
      if (expected !== undefined && el.getAttribute(key) !== expected) return false;
      rest = rest.slice(m[0].length);
    } else {
      return false;
    }
  }
  return true;
}

function walkMatch(root, tokens, idx, out, seen) {
  for (const child of root.children) {
    if (matchesSimple(child, tokens[idx])) {
      if (idx === tokens.length - 1) {
        if (!seen.has(child)) { seen.add(child); out.push(child); }
      } else {
        walkMatch(child, tokens, idx + 1, out, seen);
      }
    }
    walkMatch(child, tokens, idx, out, seen);
  }
}

const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'wbr']);
function parseFragment(html, parent) {
  const rootChildren = [];
  const stack = [{ children: rootChildren, el: parent }];
  const tagRe = /<(\/?)([a-zA-Z0-9_-]+)([^>]*?)(\/?)>/g;
  let lastIdx = 0;
  let m;
  while ((m = tagRe.exec(html)) !== null) {
    if (m.index > lastIdx) {
      const txt = html.slice(lastIdx, m.index);
      if (txt.trim()) {
        const cur = stack[stack.length - 1].el;
        if (cur && cur !== parent) cur._text += decodeEntities(txt);
      }
    }
    lastIdx = tagRe.lastIndex;
    const isClose = m[1] === '/';
    const tag = m[2].toLowerCase();
    const selfClose = m[4] === '/' || VOID_TAGS.has(tag);
    if (isClose) {
      while (stack.length > 1 && stack[stack.length - 1].tag !== tag) stack.pop();
      if (stack.length > 1) stack.pop();
    } else {
      const el = new MockElement(tag, parseAttrs(m[3]));
      const curParent = stack[stack.length - 1];
      el.parentNode = curParent.el;
      curParent.children.push(el);
      if (!selfClose) stack.push({ tag, el, children: el.children });
    }
  }
  return rootChildren;
}

const root = new MockElement('html');
const body = new MockElement('body');
root.appendChild(body);
function mk(tag, attrs = {}, parent = body) {
  const el = new MockElement(tag, attrs);
  parent.appendChild(el);
  return el;
}

const topbar = mk('header', { class: 'topbar' });
const themeBtn = mk('button', { id: 'themeToggleBtn' }, topbar);
const shell = mk('div', { class: 'simb-shell' });

mk('input', { id: 'simbSearchInput', type: 'search' }, shell);
mk('button', { id: 'simbSearchClear' }, shell);
mk('div', { id: 'simbSearchHits', hidden: '' }, shell);
mk('span', { id: 'simbSearchCount' }, shell);

const mainTabs = mk('div', { id: 'simbMainTabs', role: 'tablist' }, shell);
const tabNames = ['graph', 'charts', 'corps', 'people', 'pillars', 'mechanism', 'catalog'];
for (const t of tabNames) {
  mk('button', { id: 'tab-' + t, role: 'tab', 'data-tab': t, 'aria-selected': t === 'graph' ? 'true' : 'false' }, mainTabs);
  mk('div', { id: 'panel-' + t, role: 'tabpanel', 'data-tab-panel': t, ...(t === 'graph' ? {} : { hidden: 'until-found' }) }, shell);
}

const panelGraph = shell.querySelector('#panel-graph');
for (const gm of ['flow', 'radial', 'matrix', 'healthcare']) {
  mk('button', { class: 'simb-seg-btn' + (gm === 'flow' ? ' is-active' : ''), 'data-graph-mode': gm, 'aria-pressed': gm === 'flow' ? 'true' : 'false' }, panelGraph);
}
const topNSel = mk('select', { id: 'simbGraphTopN' }, panelGraph);
topNSel.value = '16';
mk('span', { id: 'simbZoomLbl' }, panelGraph);
mk('button', { id: 'simbZoomIn' }, panelGraph);
mk('button', { id: 'simbZoomOut' }, panelGraph);
mk('button', { id: 'simbZoomReset' }, panelGraph);
const stage = mk('div', { id: 'simbGraphStage' }, panelGraph);
mk('svg', { class: 'simb-svg', viewBox: '0 0 1060 560' }, stage);
mk('div', { id: 'simbGraphStats' }, panelGraph);

const panelPillars = shell.querySelector('#panel-pillars');
const pillarTabs = mk('div', { id: 'simbPillarTabs', role: 'tablist' }, panelPillars);
const pillarDefs = [
  ['isun', 'isun_eu_subcontractors'], ['appk', 'appk_state_boards'], ['ksb', 'ksb_deregistered_builders'],
  ['kpk', 'kpk_full_and_nonfilers'], ['ivss', 'ivss_eiss_judges'], ['cem', 'cem_media_shield'],
  ['cpc', 'cpc_antitrust'], ['trvies', 'tr_vies_corporate_xray'], ['nhif', 'nhif_hospitals_drugs']
];
for (const [pk, pid] of pillarDefs) {
  mk('button', { id: 'ptab-' + pk, role: 'tab', 'data-pillar': pk, class: 'simb-chip' + (pk === 'isun' ? ' is-active' : '') }, pillarTabs);
  const pane = mk('div', { id: 'pillar-' + pid, role: 'tabpanel', 'data-pane': pk, ...(pk === 'isun' ? {} : { hidden: 'until-found' }) }, panelPillars);
  if (pk === 'nhif') {
    const subTabs = mk('div', { id: 'simbNhifSubTabs', role: 'tablist' }, pane);
    for (const sk of ['verified', 'pharma', 'anomalies', 'unmatched']) {
      mk('button', { role: 'tab', 'data-nhif-subtab': sk }, subTabs);
      mk('div', { role: 'tabpanel', 'data-nhif-pane': sk }, pane);
    }
    mk('div', { id: 'simbNhifSummaryBar' }, pane);
    mk('input', { id: 'simbNhifInlineFilter' }, pane);
    mk('span', { id: 'simbNhifFilterHint' }, pane);
    mk('span', { id: 'simbNhifHospCnt' }, pane);
    mk('tbody', { id: 'simbNhifHospitalsBody' }, pane);
    mk('span', { id: 'simbNhifPharmaCnt' }, pane);
    mk('tbody', { id: 'simbNhifPharmaBody' }, pane);
    mk('span', { id: 'simbNhifAnomCnt' }, pane);
    mk('tbody', { id: 'simbNhifDrugAnomBody' }, pane);
    mk('tbody', { id: 'simbNhifPathwayAnomBody' }, pane);
    mk('span', { id: 'simbNhifUnmatchedCnt' }, pane);
    mk('tbody', { id: 'simbNhifUnmatchedBody' }, pane);
  }
}

mk('div', { id: 'simbChartNhifHospitals' }, shell);
mk('div', { id: 'simbChartNhifSuppliers' }, shell);
mk('tbody', { id: 'simbCorpsBody' }, shell);
mk('span', { id: 'simbCorpsCount' }, shell);
mk('span', { id: 'simbTabCorpsCnt' }, shell);
mk('span', { id: 'simbRailCorpsCnt' }, shell);
mk('tbody', { id: 'simbPeopleBody' }, shell);
mk('span', { id: 'simbPeopleCount' }, shell);
mk('span', { id: 'simbTabPeopleCnt' }, shell);
mk('span', { id: 'simbRailPeopleCnt' }, shell);
mk('tbody', { id: 'simbCatalogBody' }, shell);
mk('span', { id: 'simbCatalogCount' }, shell);
const radarSel = mk('select', { id: 'simbRadarSelect' }, shell);
radarSel.options = [{ value: '', textContent: 'Всички' }, { value: 'НЗОК', textContent: 'НЗОК' }, { value: 'МЗ ЕЕОФ', textContent: 'МЗ ЕЕОФ' }];
mk('button', { id: 'simbResetFilters' }, shell);
mk('div', { id: 'simbInspector' }, shell);

const docListeners = Object.create(null);
const winListeners = Object.create(null);
const mockDocument = {
  readyState: 'complete',
  documentElement: root,
  body,
  createElement: (t) => new MockElement(t),
  getElementById: (id) => root.querySelector('#' + id),
  querySelector: (s) => root.querySelector(s),
  querySelectorAll: (s) => root.querySelectorAll(s),
  addEventListener: (t, fn) => { (docListeners[t] = docListeners[t] || []).push(fn); }
};
const mockWindow = {
  location: { hash: '' },
  document: mockDocument,
  addEventListener: (t, fn) => { (winListeners[t] = winListeners[t] || []).push(fn); },
  dispatchEvent: (ev) => { (winListeners[ev.type] || []).forEach(fn => fn.call(mockWindow, ev)); },
  localStorage: { _m: {}, getItem(k) { return this._m[k] || null; }, setItem(k, v) { this._m[k] = String(v); } },
  fetch: async (url) => {
    if (String(url).includes('nasvetlo_wave3_symbiosis.json')) return { ok: true, status: 200, json: async () => JSON.parse(wave3Text) };
    if (String(url).includes('nasvetlo_nhif_symbiosis.json')) return { ok: true, status: 200, json: async () => JSON.parse(nhifText) };
    return { ok: false, status: 404, json: async () => ({}) };
  }
};
mockWindow.window = mockWindow;
mockWindow.document = mockDocument;
mockWindow.setTimeout = setTimeout;
mockWindow.clearTimeout = clearTimeout;
mockWindow.Promise = Promise;
mockWindow.URLSearchParams = URLSearchParams;
mockWindow.console = console;

vm.runInNewContext(engineCode, mockWindow, { filename: 'simbioza_engine.js' });

(async () => {
  for (let i = 0; i < 6; i++) await new Promise(r => setTimeout(r, 20));

  const searchInput = mockDocument.getElementById('simbSearchInput');
  const hitsBox = mockDocument.getElementById('simbSearchHits');
  const inspector = mockDocument.getElementById('simbInspector');

  // 1. Hospital search -> Inspector
  searchInput.value = 'Дева Мария';
  searchInput.dispatchEvent({ type: 'input' });
  assert.equal(hitsBox.hidden, false, 'Search hits should become visible for hospital query');
  const hospHits = hitsBox.querySelectorAll('[data-hit-kind="hospital"]');
  assert.ok(hospHits.length >= 1, 'Expected hospital search hits for Дева Мария');
  hospHits[0].click();
  const hospInspText = inspector.textContent.toLowerCase();
  assert.ok(hospInspText.includes('дева мария'), 'Inspector must contain Дева Мария');
  assert.ok(hospInspText.includes('еик') && (hospInspText.includes('нзок') || hospInspText.includes('зоп')), 'Hospital inspector missing EIK/NHIF/ZOP');

  // 2. Pharma search -> Inspector (case-insensitive)
  searchInput.value = 'Софарма';
  searchInput.dispatchEvent({ type: 'input' });
  const pharmaHits = hitsBox.querySelectorAll('[data-hit-kind="pharma"]');
  assert.ok(pharmaHits.length >= 1, 'Expected pharma search hits for Софарма');
  pharmaHits[0].click();
  const pharmaInspText = inspector.textContent.toLowerCase();
  assert.ok(pharmaInspText.includes('софарма'), 'Inspector must contain софарма case-insensitively');
  assert.ok(pharmaInspText.includes('еик') && pharmaInspText.includes('зоп'), 'Pharma inspector missing EIK/ZOP');

  // 3. Верига НЗОК graph mode renders SVG nodes & edges
  const hcBtn = mockDocument.querySelector('.simb-seg-btn[data-graph-mode="healthcare"]');
  assert.ok(hcBtn, 'Missing healthcare graph mode button');
  hcBtn.click();
  const stageHtml = mockDocument.getElementById('simbGraphStage').innerHTML;
  assert.ok(stageHtml.includes('<svg') && stageHtml.includes('simb-g-node') && stageHtml.includes('simb-g-edge'), 'Верига НЗОК graph did not render SVG nodes and edges');
  assert.equal(hcBtn.getAttribute('aria-pressed'), 'true');

  // 4. Zero duplicate listeners on repeated activateTab calls
  const countListeners = () => {
    let total = 0;
    const stack = [root];
    while (stack.length) {
      const n = stack.pop();
      for (const k of Object.keys(n.listeners)) total += n.listeners[k].length;
      for (const c of n.children) stack.push(c);
    }
    return total;
  };
  const tabPillars = mockDocument.getElementById('tab-pillars');
  const tabGraph = mockDocument.getElementById('tab-graph');
  const tabCharts = mockDocument.getElementById('tab-charts');
  tabPillars.click();
  const baselineListeners = countListeners();
  for (let i = 0; i < 6; i++) {
    tabGraph.click();
    tabPillars.click();
    tabCharts.click();
  }
  assert.equal(countListeners(), baselineListeners, 'Repeated activateTab calls attached duplicate listeners');

  // 5. Hash #pillar-nhif_hospitals_drugs activates nhif sub-tab cleanly
  mockWindow.location.hash = '#pillar-nhif_hospitals_drugs';
  mockWindow.dispatchEvent({ type: 'hashchange' });
  assert.equal(mockDocument.getElementById('tab-pillars').getAttribute('aria-selected'), 'true');
  const ptabNhif = mockDocument.getElementById('ptab-nhif');
  const paneNhif = mockDocument.getElementById('pillar-nhif_hospitals_drugs');
  assert.equal(ptabNhif.getAttribute('aria-selected'), 'true');
  assert.equal(paneNhif.hasAttribute('hidden'), false, 'pillar-nhif_hospitals_drugs pane must be visible');

  console.log('NODE_VM_UI_PASS');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""


class TestMojoAccelerator(unittest.TestCase):
    def test_mojo_binary_runs_deterministically_via_wsl(self) -> None:
        self.assertTrue(MOJO_SRC.exists(), f"Missing Mojo source: {MOJO_SRC}")
        self.assertTrue(MOJO_BIN.exists(), f"Missing compiled Mojo binary: {MOJO_BIN}")
        self.assertTrue(MOJO_IN_DIR.exists(), f"Missing Mojo input dir: {MOJO_IN_DIR}")

        mojo_ver = subprocess.run(
            ["wsl", "bash", "-lc", "/home/user/.pixi/bin/mojo --version"],
            capture_output=True,
            text=True,
            timeout=30,
        )
        self.assertEqual(
            mojo_ver.returncode,
            0,
            f"WSL /home/user/.pixi/bin/mojo failed: {mojo_ver.stderr}",
        )

        expected_tsvs = [
            "drugs_summary.tsv",
            "drug_anomalies.tsv",
            "pathways_summary.tsv",
            "zop_hospital_edges.tsv",
            "nzis_outpatient.tsv",
            "pediatric_summary.tsv",
            "mojo_totals.tsv",
        ]

        wsl_bin = to_wsl_path(MOJO_BIN)
        wsl_in = to_wsl_path(MOJO_IN_DIR)

        with tempfile.TemporaryDirectory(prefix="nhif_mojo_out_1_") as out1_str, tempfile.TemporaryDirectory(
            prefix="nhif_mojo_out_2_"
        ) as out2_str:
            out1 = Path(out1_str)
            out2 = Path(out2_str)

            for idx, out_dir in enumerate((out1, out2), start=1):
                wsl_out = to_wsl_path(out_dir)
                res = subprocess.run(
                    ["wsl", "bash", "-lc", f'"{wsl_bin}" "{wsl_in}" "{wsl_out}"'],
                    capture_output=True,
                    text=True,
                    timeout=120,
                )
                self.assertEqual(
                    res.returncode,
                    0,
                    f"Mojo run #{idx} exited {res.returncode}: {res.stderr}\n{res.stdout}",
                )

            for name in expected_tsvs:
                f1 = out1 / name
                f2 = out2 / name
                self.assertTrue(f1.exists(), f"Missing Mojo TSV output: {name}")
                self.assertGreater(f1.stat().st_size, 0, f"Empty Mojo TSV output: {name}")
                lines1 = f1.read_text(encoding="utf-8").splitlines()
                lines2 = f2.read_text(encoding="utf-8").splitlines()
                self.assertGreater(len(lines1), 1, f"TSV {name} has no data rows")
                self.assertEqual(lines1, lines2, f"Non-deterministic Mojo output in {name}")

            # Unconditional cross-check of mojo_totals.tsv against nasvetlo_nhif_symbiosis.json
            self.assertTrue(NHIF_JSON.exists(), f"Missing {NHIF_JSON}")
            nhif = json.loads(NHIF_JSON.read_text(encoding="utf-8"))
            summary = nhif.get("summary") or {}

            totals = parse_tsv_kv(out1 / "mojo_totals.tsv")
            for req_key in ("drug_spend_eur", "kp_cases", "nzis_exams", "ped_cases"):
                self.assertIn(req_key, totals, f"Missing '{req_key}' in mojo_totals.tsv")

            cached_totals_path = REPO / ".cache_nasvetlo_wave3" / "mojo_out" / "mojo_totals.tsv"
            if cached_totals_path.exists():
                self.assertEqual(parse_tsv_kv(cached_totals_path), totals, "Cached mojo_totals.tsv out of sync")

            self.assertAlmostEqual(
                totals["drug_spend_eur"],
                float(summary["nhifDrugSpendEur2025"]),
                delta=0.01,
                msg=f"Mojo drug_spend_eur ({totals['drug_spend_eur']}) != JSON ({summary['nhifDrugSpendEur2025']})",
            )
            self.assertEqual(
                int(round(totals["kp_cases"])),
                int(summary["nhifPathwayCases2025"]),
                "Mojo kp_cases != JSON nhifPathwayCases2025",
            )
            self.assertEqual(
                int(round(totals["nzis_exams"])),
                int(summary["nzisOutpatientExams2026"]),
                "Mojo nzis_exams != JSON nzisOutpatientExams2026",
            )
            self.assertEqual(
                int(round(totals["ped_cases"])),
                int(summary["nhifPediatricCases2026H1"]),
                "Mojo ped_cases != JSON nhifPediatricCases2026H1",
            )


class TestDataAndChainContracts(unittest.TestCase):
    def test_wave3_symbiosis_json_contract(self) -> None:
        self.assertTrue(WAVE3_JSON.exists(), f"Missing {WAVE3_JSON}")
        raw_text = WAVE3_JSON.read_text(encoding="utf-8")
        data = json.loads(raw_text)

        provenance = data.get("provenance") or []
        self.assertGreaterEqual(len(provenance), 9, f"Expected >= 9 provenance entries, got {len(provenance)}")
        required_keys = {"key", "title", "agency", "url", "sha256", "records"}
        for idx, entry in enumerate(provenance):
            self.assertTrue(
                required_keys.issubset(entry.keys()),
                f"provenance[{idx}] missing keys {required_keys - set(entry.keys())}",
            )
            for str_key in ("key", "title", "agency", "url"):
                self.assertTrue(str(entry.get(str_key, "")).strip(), f"provenance[{idx}].{str_key} empty")
            self.assertRegex(str(entry.get("sha256", "")), SHA256_RE, f"provenance[{idx}].sha256 invalid")
            self.assertIsInstance(entry.get("records"), int)
            self.assertGreaterEqual(entry["records"], 0)

        nhif_prov = next((p for p in provenance if p.get("key") == "nhif_hospitals_drugs"), None)
        self.assertIsNotNone(nhif_prov, "Missing 'nhif_hospitals_drugs' entry in provenance")
        if NHIF_JSON.exists():
            self.assertEqual(
                nhif_prov["sha256"].upper(),
                sha256_file(NHIF_JSON),
                "provenance['nhif_hospitals_drugs'].sha256 does not match nasvetlo_nhif_symbiosis.json",
            )

        pillars = data.get("pillars") or {}
        self.assertGreaterEqual(len(pillars), 9, f"Expected >= 9 pillars, got {len(pillars)}")
        self.assertIn("nhif_hospitals_drugs", pillars)

        catalog = data.get("masterRegistryCatalog") or []
        self.assertGreaterEqual(len(catalog), 51, f"Expected >= 51 catalog registers, got {len(catalog)}")

        self.assertIn(ATTRIBUTION_TEXT, raw_text, "Missing exact Diagnoza Bulgaria attribution in wave3 JSON")

        violations = collect_compliance_violations("nasvetlo_wave3_symbiosis.json", raw_text, mask_rcz=True)
        self.assertEqual(violations, [], f"Compliance violations in wave3 JSON: {violations}")

    def test_nhif_symbiosis_json_chain_and_separation(self) -> None:
        self.assertTrue(NHIF_JSON.exists(), f"Missing {NHIF_JSON}")
        raw_text = NHIF_JSON.read_text(encoding="utf-8")
        data = json.loads(raw_text)

        self.assertIn(ATTRIBUTION_TEXT, raw_text, "Missing exact Diagnoza Bulgaria attribution in NHIF JSON")

        summary = data.get("summary") or {}
        self.assertGreaterEqual(summary.get("eeofQ4HospitalsParsed", 0), 150)
        self.assertGreater(summary.get("matchedEissRedHospitals", 0), 0)
        self.assertGreater(summary.get("matchedAdfiHospitals", 0), 0)
        self.assertGreater(summary.get("nzisOutpatientExams2026", 0), 0)

        # 12-month drugs completeness (prior 11-month baseline was 197,646 rows / EUR 750.00M)
        self.assertGreater(summary.get("nhifDrugRows2025", 0), 205000, "12-month drugs rows look incomplete (missing Jan 2025?)")
        self.assertGreater(summary.get("nhifDrugSpendEur2025", 0), 760_000_000, "12-month drug spend EUR looks incomplete")

        verified = data.get("eikVerifiedHospitals") or data.get("topCrossMatchedHospitals") or []
        self.assertGreaterEqual(len(verified), 150)

        eeof_valid_count = 0
        for h in verified:
            eik = str(h.get("eik", ""))
            self.assertRegex(eik, EIK9_RE, f"Verified hospital '{h.get('name')}' has invalid EIK '{eik}'")
            self.assertFalse(is_valid_bg_egn(eik), f"EGN leaked into hospital EIK: {eik}")
            self.assertEqual(h.get("eikStatus"), VERIFIED_STATUS)
            eeof = h.get("eeofQ4")
            if isinstance(eeof, dict):
                exp = eeof.get("expensesEur")
                rev = eeof.get("revenueEur")
                pl = eeof.get("profitLossEur")
                ovd = eeof.get("overdueLiabilitiesEur")
                if (
                    isinstance(exp, (int, float))
                    and exp > 0
                    and isinstance(rev, (int, float))
                    and rev > 0
                    and isinstance(pl, (int, float))
                    and isinstance(ovd, (int, float))
                    and ovd >= 0
                ):
                    eeof_valid_count += 1

        self.assertGreaterEqual(
            eeof_valid_count,
            150,
            f"Expected >= 150 hospitals with positive EEOF Q4 revenue/expenses & parsed P&L/overdue, got {eeof_valid_count}",
        )

        # Major private hospitals must be resolved with valid 9-digit EIKs
        verified_names = [str(h.get("name", "")).lower() for h in verified]
        for expected_private in ("дева мария", "уни хоспитал", "токуда", "софиямед"):
            self.assertTrue(
                any(expected_private in n for n in verified_names),
                f"Major private hospital '{expected_private}' not resolved in eikVerifiedHospitals",
            )

        # Unmatched facilities strictly separated with exact status
        unmatched = data.get("unmatchedFacilities") or []
        self.assertGreater(len(unmatched), 0, "Expected non-empty unmatchedFacilities list")
        for u in unmatched:
            self.assertEqual(u.get("eik"), "", f"Unmatched facility '{u.get('name')}' unexpectedly has EIK '{u.get('eik')}'")
            self.assertEqual(u.get("eikStatus"), UNMATCHED_STATUS)

        # KP 6/7/39/136 non-zero regression assertions across all facilities
        all_facilities = list(verified) + list(unmatched)
        self.assertGreater(sum(1 for f in all_facilities if (f.get("kp6") or 0) > 0), 0, "No facilities with kp6 > 0")
        self.assertGreater(sum(1 for f in all_facilities if (f.get("kp7") or 0) > 0), 0, "No facilities with kp7 > 0")
        self.assertGreater(
            sum(1 for f in all_facilities if (f.get("kp39SummerVsWinter") or 0) > 0),
            0,
            "No facilities with kp39SummerVsWinter > 0",
        )
        self.assertGreater(sum(1 for f in all_facilities if (f.get("kp136Cases") or 0) > 0), 0, "No facilities with kp136Cases > 0")
        for f in all_facilities:
            kp6 = f.get("kp6") or 0
            kp7 = f.get("kp7") or 0
            if (kp6 + kp7) > 0:
                share = f.get("kp7SharePct")
                self.assertIsNotNone(
                    share,
                    f"Facility '{f.get('name')}' has kp6+kp7={kp6 + kp7} > 0 but kp7SharePct is None",
                )
                expected_share = round(kp7 / (kp6 + kp7) * 100.0, 1)
                self.assertLessEqual(
                    abs(float(share) - expected_share),
                    0.1,
                    f"Facility '{f.get('name')}' kp7SharePct={share} != expected {expected_share} (kp6={kp6}, kp7={kp7})",
                )

        # Pharma distributors with EIKs + CR owners/managers/UBOs
        suppliers = data.get("topHospitalZopSuppliers") or []
        self.assertGreater(len(suppliers), 0, "Expected non-empty topHospitalZopSuppliers")
        cr_populated = 0
        for s in suppliers:
            seik = str(s.get("eik", ""))
            self.assertRegex(seik, EIK9_RE, f"Supplier '{s.get('name')}' missing 9-digit EIK")
            self.assertFalse(is_valid_bg_egn(seik), f"EGN leaked into supplier EIK: {seik}")
            self.assertEqual(s.get("eikStatus"), VERIFIED_STATUS)
            if s.get("trOwners") or s.get("trManagers") or s.get("zmipUbos"):
                cr_populated += 1
        self.assertGreater(cr_populated, 0, "Expected CR owners/managers/UBOs on topHospitalZopSuppliers")

        # End-to-end 4-hop healthcareChains
        chains = data.get("healthcareChains") or []
        self.assertGreater(len(chains), 0, "Expected non-empty healthcareChains")

        # Zero valid 10-digit EGNs anywhere in any EIK slot
        for slot_path, val in iter_eik_values(data):
            sval = str(val or "").strip()
            if sval:
                self.assertFalse(is_valid_bg_egn(sval), f"Valid 10-digit EGN '{sval}' found in EIK slot {slot_path}")
                self.assertRegex(sval, EIK9_RE, f"Non-9-digit value '{sval}' found in EIK slot {slot_path}")

        violations = collect_compliance_violations("nasvetlo_nhif_symbiosis.json", raw_text, mask_rcz=True)
        self.assertEqual(violations, [], f"Compliance violations in NHIF JSON: {violations}")


class TestSimbiozaUIAndCompliance(unittest.TestCase):
    def test_html_css_static_compliance(self) -> None:
        self.assertTrue(SIMBIOZA_HTML.exists(), f"Missing {SIMBIOZA_HTML}")
        self.assertTrue(INDEX_HTML.exists(), f"Missing {INDEX_HTML}")
        self.assertTrue(STYLES_CSS.exists(), f"Missing {STYLES_CSS}")

        css_txt = STYLES_CSS.read_text(encoding="utf-8")
        self.assertIn(".simb-hero", css_txt)
        self.assertTrue(
            ("[data-theme=dark] .simb-hero" in css_txt) or ('[data-theme="dark"] .simb-hero' in css_txt),
            "Compiled styles.css missing dark theme .simb-hero rule",
        )
        self.assertTrue(
            re.search(r"@media\s*\(\s*max-width\s*:\s*(?:640|760|768)px\s*\)", css_txt) is not None,
            "Compiled styles.css missing mobile breakpoint media query",
        )
        self.assertTrue(
            ("overflow-x:clip" in css_txt or "overflow-x:hidden" in css_txt) and "overflow-x:auto" in css_txt,
            "Compiled styles.css missing overflow-x mobile containment rules",
        )

        simb_txt = SIMBIOZA_HTML.read_text(encoding="utf-8")
        idx_txt = INDEX_HTML.read_text(encoding="utf-8")

        self.assertNotIn("46 официални регистъра", simb_txt, "Stale '46 официални регистъра' label remains in simbioza.html")
        self.assertNotIn("8 Пробива", simb_txt, "Stale '8 Пробива' label remains in simbioza.html")
        self.assertIn('id="simbSearchInput"', simb_txt)
        self.assertIn('id="simbInspector"', simb_txt)
        self.assertIn('id="simbGraphStage"', simb_txt)
        self.assertIn('data-graph-mode="healthcare"', simb_txt)
        self.assertIn('id="ptab-nhif"', simb_txt)
        self.assertIn("Верига НЗОК", simb_txt)

        violations = []
        violations.extend(collect_compliance_violations("simbioza.html", simb_txt, mask_rcz=True))
        violations.extend(collect_compliance_violations("index.html", idx_txt, mask_rcz=True))
        self.assertEqual(violations, [], f"HTML compliance violations: {violations}")

    def test_simbioza_native_verifier_and_node_vm_ui(self) -> None:
        # 1. Native 8-gate verifier must exit 0
        self.assertTrue(VERIFY_SCRIPT.exists(), f"Missing {VERIFY_SCRIPT}")
        v_res = subprocess.run(
            [sys.executable, str(VERIFY_SCRIPT)],
            cwd=str(REPO),
            capture_output=True,
            text=True,
            timeout=60,
        )
        self.assertEqual(v_res.returncode, 0, f"verify_wave3_symbiosis.py failed:\n{v_res.stdout}\n{v_res.stderr}")
        self.assertIn("ALL 8/8 GATES PASSED", v_res.stdout)

        # 2. Live HTTP 200 across core routes
        handler = functools.partial(_QuietHttpHandler, directory=str(DOCS_DIR))
        httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
        port = httpd.server_address[1]
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            for route in (
                "/",
                "/simbioza.html",
                "/rentgen-registri.html",
                "/mrezhata.html",
                "/firmi.html",
                "/data/nasvetlo_wave3_symbiosis.json",
                "/data/nasvetlo_nhif_symbiosis.json",
            ):
                with urllib.request.urlopen(f"http://127.0.0.1:{port}{route}", timeout=5) as resp:
                    self.assertEqual(resp.status, 200, f"HTTP {resp.status} on {route}")
        finally:
            httpd.shutdown()

        # 3. Deterministic Node vm mock-DOM check of docs/sigma3/simbioza_engine.js
        self.assertTrue(SIMBIOZA_JS.exists(), f"Missing {SIMBIOZA_JS}")
        with tempfile.NamedTemporaryFile("w", suffix=".cjs", encoding="utf-8", delete=False) as tf:
            tf.write(NODE_VM_HARNESS_JS)
            harness_path = Path(tf.name)
        try:
            node_res = subprocess.run(
                ["node", str(harness_path), str(REPO)],
                cwd=str(REPO),
                capture_output=True,
                text=True,
                timeout=30,
            )
            self.assertEqual(
                node_res.returncode,
                0,
                f"Node vm UI check failed:\nSTDOUT: {node_res.stdout}\nSTDERR: {node_res.stderr}",
            )
            self.assertIn("NODE_VM_UI_PASS", node_res.stdout)
        finally:
            harness_path.unlink(missing_ok=True)


class TestReportsAndSEO(unittest.TestCase):
    def test_master_pdf_and_mirror(self) -> None:
        self.assertTrue(PDF_DOCS.exists(), f"Missing Master PDF: {PDF_DOCS}")
        self.assertTrue(PDF_MIRROR.exists(), f"Missing Mirror PDF: {PDF_MIRROR}")
        self.assertEqual(
            sha256_file(PDF_DOCS),
            sha256_file(PDF_MIRROR),
            "Master PDF SHA-256 does not match mirror copy",
        )

        reader = PdfReader(str(PDF_DOCS))
        self.assertGreaterEqual(len(reader.pages), 10, f"Expected >= 10 PDF pages, got {len(reader.pages)}")

        full_text = "\n".join((page.extract_text() or "") for page in reader.pages)
        self.assertIn("diagnozabulgaria.com/about/open-data", full_text, "PDF missing Diagnoza Bulgaria attribution")
        self.assertIn("НЗОК", full_text, "PDF missing Pillar 9 NHIF content")
        self.assertIn("ЕЕОФ", full_text, "PDF missing EEOF content")
        self.assertIn(UNMATCHED_STATUS, full_text, "PDF missing unmatched EIK status disclaimer")

        violations = collect_compliance_violations("Master PDF", full_text, mask_rcz=True)
        self.assertEqual(violations, [], f"PDF compliance violations: {violations}")

    def test_og_image_and_seo_feeds_synchronized(self) -> None:
        self.assertTrue(OG_IMAGE.exists(), f"Missing OG image: {OG_IMAGE}")
        with Image.open(OG_IMAGE) as img:
            self.assertEqual(img.format, "JPEG", f"Expected JPEG OG image, got {img.format}")
            self.assertEqual(img.size, (1200, 630), f"Expected 1200x630 OG image, got {img.size}")

        for path in (SITEMAP_XML, LLMS_TXT, FEED_XML):
            self.assertTrue(path.exists(), f"Missing SEO file: {path}")
            txt = path.read_text(encoding="utf-8")
            self.assertGreater(len(txt.strip()), 100, f"SEO file appears empty: {path}")
            self.assertIn("simbioza.html", txt, f"{path.name} missing simbioza.html reference")
            violations = collect_compliance_violations(path.name, txt, mask_rcz=True)
            self.assertEqual(violations, [], f"Compliance violations in {path.name}: {violations}")

        llms_txt = LLMS_TXT.read_text(encoding="utf-8")
        feed_txt = FEED_XML.read_text(encoding="utf-8")
        self.assertIn("diagnozabulgaria.com/about/open-data", llms_txt, "llms.txt missing Diagnoza attribution")
        self.assertIn("НЗОК", feed_txt, "feed.xml missing Pillar 9 NHIF sync")


if __name__ == "__main__":
    unittest.main()
