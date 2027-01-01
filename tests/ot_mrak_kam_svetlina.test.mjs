import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

test('ot-mrak-kam-svetlina.html has countdown gate, 28-oblast judicial map, 6 judicial-first pillars, right drawer & zero incoming numbers', () => {
  const htmlPath = path.join(root, 'docs', 'ot-mrak-kam-svetlina.html');
  assert.ok(fs.existsSync(htmlPath), 'docs/ot-mrak-kam-svetlina.html must exist');
  const html = fs.readFileSync(htmlPath, 'utf8');
  assert.match(html, /data-unlock-at="2026-11-26T12:00:00\+02:00"/);
  assert.match(html, /От мрак към светлина/);
  assert.match(html, /id="svetlinaVaultContent"/);
  assert.match(html, /ot_mrak_kam_svetlina\.js/);
  assert.match(html, /id="svetNetworkCanvas"/);
  assert.match(html, /id="svetGraphPresetSelect"/);
  assert.match(html, /id="svetGraphOblastSelect"/);
  assert.match(html, /id="svetBtnFindPath"/);
  assert.match(html, /data-svet-viz="graph"/);
  assert.match(html, /svetlina-radar-svg/);
  assert.match(html, /Шестосев криминалистичен радар/);
  assert.match(html, /Мрежов граф/);
  assert.match(html, /data-svet-sector="jud"/);
  assert.match(html, /data-svet-sector="corp_fin"/);
  assert.match(html, /data-svet-sector="law"/);
  assert.match(html, /data-svet-sector="mrrb"/);
  assert.match(html, /data-svet-sector="me_mz"/);
  assert.match(html, /data-svet-sector="mun"/);
  assert.match(html, /data-svet-tab="security"/);
  assert.match(html, /data-svet-tab="eppo"/);
  assert.match(html, /id="svetDrawer"/);
  assert.match(html, /id="svetlinaGraphPayload"/);
  assert.match(html, /id="svetJudicialMapHost"/);
  assert.match(html, /BG411/);
  assert.match(html, /BG341/);
  assert.match(html, /BG421/);
  assert.match(html, /data-svet-tab="allred"/);
  assert.match(html, /data-svet-section="allred"/);
  assert.match(html, /id="svetAllRedOblastFilter"/);
  assert.match(html, /id="svetAllRedTierFilter"/);
  assert.match(html, /data-tier="UNEXPLAINED_PRIORITY"/);
  assert.match(html, /data-tier="STATUTORY_ZSRS_DUTY"/);
  assert.match(html, /data-svet-section="l3l4"/);
  assert.match(html, /СЪДИЙСКИ ХЪБ/);
  assert.match(html, /Мост за конфликт на интереси/);
  assert.match(html, /Ниво 5 · Многогодишна устойчивост/);
  assert.match(html, /SHA-256 \(\d+ RED snapshot\): [a-f0-9]{64}/);
  const redRowCount = (html.match(/data-nuts3="BG\d{3}"/g) || []).length;
  assert.ok(redRowCount >= 45 && redRowCount <= 120, `Expected 45..120 lean SSR RED flag rows in initial HTML, got ${redRowCount}`);
  assert.match(html, /data-svet-open-record="sec-0"/);
  assert.match(html, /презумпцията за невиновност/);
  assert.doesNotMatch(html, /Велкова-Желева/i);
  assert.doesNotMatch(html, /Росица[^<"]{0,30}Велкова/i);
  assert.doesNotMatch(html, /Занева-Димитрова/i);
  assert.doesNotMatch(html, /Поля[^<"]{0,30}Занева/i);
  assert.doesNotMatch(html, /20\.Д-72/);
  assert.doesNotMatch(html, /94-00-322/);
  assert.doesNotMatch(html, /Вх\. №/);
});

test('ot_mrak_kam_svetlina.js handles unlock, 28-oblast judicial map & slide-over dependency chain drawer', () => {
  const jsPath = path.join(root, 'docs', 'sigma3', 'ot_mrak_kam_svetlina.js');
  assert.ok(fs.existsSync(jsPath), 'docs/sigma3/ot_mrak_kam_svetlina.js must exist');
  const js = fs.readFileSync(jsPath, 'utf8');
  assert.match(js, /unlockNow/);
  assert.match(js, /svetlinaSearchInput/);
  assert.match(js, /data-svet-sector/);
  assert.match(js, /initDependencyDrawer/);
  assert.match(js, /initJudicialMap/);
  assert.match(js, /initJudicialNetworkGraph/);
  assert.match(js, /svetNetworkCanvas/);
  assert.match(js, /runShortestPath/);
  assert.match(js, /renderOblast/);
  assert.match(js, /ensureLiveDatasets/);
  assert.match(js, /officials_all\.json/);
  assert.match(js, /companies_index\.json/);
  assert.match(js, /deep_links\.json/);
  assert.match(js, /subtle\.digest/);
  assert.doesNotMatch(js, /aeterna1200/);
});

test('allRedCountEl SSR & client pre-hydration displays "Показани: 50 от 1460 RED флага"', () => {
  const html = fs.readFileSync(path.join(root, 'docs', 'ot-mrak-kam-svetlina.html'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'docs', 'sigma3', 'ot_mrak_kam_svetlina.js'), 'utf8');
  const astro = fs.readFileSync(path.join(root, 'src', 'pages', 'ot-mrak-kam-svetlina.astro'), 'utf8');

  assert.match(astro, /id="svetAllRedCount"[\s\S]*?Показани:\s*\{ssrRedFlagsList\.length\}\s+от\s+\{allRedFlagsList\.length\}\s+RED\s+флага/);
  assert.match(html, /id="svetAllRedCount"[^>]*>Показани:\s*50\s+от\s+1460\s+RED\s+флага</);
  assert.match(js, /universeRedTotal/);
  assert.match(js, /'Показани:\s*'\s*\+\s*secShown\s*\+\s*'\s*от\s*'\s*\+\s*universeRedTotal\s*\+\s*'\s*RED флага'/);
});

test('EXCLUDED_RE privacy filtering is enforced on liveCommercialCases, liveVasKzkCases, and liveAdfiKandCases', () => {
  const astro = fs.readFileSync(path.join(root, 'src', 'pages', 'ot-mrak-kam-svetlina.astro'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'docs', 'sigma3', 'ot_mrak_kam_svetlina.js'), 'utf8');
  const payloadPath = path.join(root, 'docs', 'data', 'svetlina_runtime_payload.json');
  const payloadRaw = fs.readFileSync(payloadPath, 'utf8');
  const payload = JSON.parse(payloadRaw);

  assert.match(astro, /EXCLUDED_RE/);
  assert.match(js, /EXCLUDED_RE/);
  assert.match(js, /isExcludedName/);

  const nd = payload.networkData || {};
  for (const key of ['liveCommercialCases', 'liveVasKzkCases', 'liveAdfiKandCases']) {
    assert.ok(Array.isArray(nd[key]) && nd[key].length > 0, `networkData.${key} must be a non-empty array`);
    const serialized = JSON.stringify(nd[key]);
    assert.doesNotMatch(serialized, /росица.*велкова|велкова-желева|поля.*занева|занева-димитрова/i, `${key} must exclude protected names`);
    assert.doesNotMatch(serialized, /Вх\.\s*№|20\.Д-72|94-00-322/i, `${key} must not leak incoming numbers`);
    assert.equal(/\b\d{10}\b/.test(serialized), false, `${key} must contain 0 standalone 10-digit EGNs`);
  }
});

test('Judicial v3.0 & 9-Node Graph parity DOM/JS/CSS contracts are present', () => {
  const svetHtml = fs.readFileSync(path.join(root, 'docs', 'ot-mrak-kam-svetlina.html'), 'utf8');
  const svetJs = fs.readFileSync(path.join(root, 'docs', 'sigma3', 'ot_mrak_kam_svetlina.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(root, 'docs', 'index.html'), 'utf8');
  const modJs = fs.readFileSync(path.join(root, 'docs', 'sigma3', 'sigma3_modules.js'), 'utf8');
  const proJs = fs.readFileSync(path.join(root, 'docs', 'sigma3', 'nasvetlo_graph_pro.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'docs', 'sigma3', 'styles.css'), 'utf8');

  for (const token of [
    'id="svetGraphPanel"',
    'id="svetGraphShell"',
    'id="svetGraphCanvasWrap"',
    'id="svetMinimapCanvas"',
    'id="svetGraphInspector"',
    'id="svetGraphMasterTable"',
    'id="svetOpenGraphQuickBtn"',
    'id="svetBtnFullscreen"',
    'id="svetBtnExportJson"',
    'id="svetBtnClearPath"',
    'id="svetPathFromAc"',
    'id="svetPathToAc"',
    'id="svetGraphTypeFilters"',
    'id="svetGraphNodeSearch"',
    'id="svetConnectivityBox"',
    'mrezha-command-bar',
    'mrezha-canvas-container',
    'data-svet-node-type="eiss_case"',
    'data-svet-hop="99"',
    'value="judicial_omni"',
    'value="live_court_cases"',
    'nasvetlo_graph_pro.js',
  ]) {
    assert.ok(svetHtml.includes(token), `ot-mrak-kam-svetlina.html missing v3.0 Mrezhata token: ${token}`);
  }

  for (const token of [
    'eiss_case',
    'judicial_omni',
    'live_court_cases',
    'computeMatrixLayout',
    'computeGraphTopologyMetrics',
    'computeHopNeighborhood',
    'toggleFullscreenElement',
    'focusNodeByQuery',
    'data-svet-jump-graph',
    'minimapMeta',
    'NASVETLO_JUDICIAL_GRAPH.json',
    'NASVETLO_OT_MRAK_KAM_SVETLINA_GRAPH_2X.png',
  ]) {
    assert.ok(svetJs.includes(token), `ot_mrak_kam_svetlina.js missing v3.0 token: ${token}`);
  }

  for (const token of [
    'computeMatrixLayout',
    'onHopDepth',
    'toggleFullscreenElement',
    'minimapMeta',
  ]) {
    assert.ok(modJs.includes(token), `sigma3_modules.js missing v3.0 parity token: ${token}`);
  }

  assert.ok(indexHtml.includes('id="graphShell"') && indexHtml.includes('id="networkCanvas"'));
  assert.ok(proJs.includes('computeMatrixLayout') && proJs.includes('toggleFullscreenElement'));
  assert.match(css, /\.is-fullscreen/);
  assert.match(css, /has-graph-fullscreen/);
});
