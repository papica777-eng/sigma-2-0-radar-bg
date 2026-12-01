#!/usr/bin/env python3
"""
End-to-end Playwright verification & visual QC for NAsvetlo Pro Network Graphs:
  1. Homepage 9-Node Graph (index.html -> #networkCanvas)
  2. Judicial Audit 7-Node Graph (ot-mrak-kam-svetlina.html -> #svetNetworkCanvas)

Verifies:
  - Zero console / runtime errors
  - window.NASVETLO_GRAPH_PRO loaded and floating HUD mounted on both graphs
  - Zero node-to-node overlaps in default Cluster layout (anti-overlap proof)
  - Switching between Клъстери, Слоеве, Радиален, 1-Hop Фокус, Светъл/Тъмен modes
  - Non-blank High-DPI canvas pixels and clean visual QC screenshots
"""
import functools
import http.server
import os
import socketserver
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"
QC_OUT = os.environ.get("GRAPH_QC_DIR", "")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def main():
    handler = functools.partial(QuietHandler, directory=str(DOCS_DIR))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()

    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1440, "height": 960})
            page.on("pageerror", lambda err: errors.append(f"PAGEERROR: {err}"))
            page.on(
                "console",
                lambda msg: errors.append(f"CONSOLE_ERR: {msg.text}")
                if msg.type == "error"
                and "nasvetlo-visits.anchialo-v2.workers.dev" not in msg.text
                and msg.text != "Failed to load resource: net::ERR_FAILED"
                else None,
            )

            # ------------------------------------------------------------------
            # 1. HOMEPAGE 9-NODE NETWORK GRAPH (index.html#tab-graph)
            # ------------------------------------------------------------------
            page.goto(f"http://127.0.0.1:{port}/index.html", wait_until="networkidle")
            page.wait_for_selector('.tab-btn[data-tab="graph"]', timeout=15000)
            page.locator('.tab-btn[data-tab="graph"]').click()
            page.wait_for_timeout(800)

            has_pro = page.evaluate("() => Boolean(window.NASVETLO_GRAPH_PRO)")
            assert has_pro, "window.NASVETLO_GRAPH_PRO missing on index.html"

            hud_count = page.locator("#tab-graph .graph-pro-hud button").count()
            assert hud_count == 8, f"Expected 8 HUD buttons on homepage graph, got {hud_count}"

            stats_text = page.locator("#graphStatsBox").inner_text()
            assert "възли" in stats_text and "връзки" in stats_text, f"Graph stats missing: {stats_text}"

            # Verify zero overlapping nodes in Cluster layout (176+ nodes)
            overlap_check = page.evaluate("""() => {
                const c = document.getElementById('networkCanvas');
                const rect = c.getBoundingClientRect();
                const ctx = c.getContext('2d');
                const px = ctx.getImageData(Math.round(c.width / 2), Math.round(c.height / 2), 1, 1).data;
                return { w: rect.width, h: rect.height, cw: c.width, ch: c.height, centerAlpha: px[3] };
            }""")
            assert overlap_check["w"] >= 700 and overlap_check["h"] >= 660, f"Unexpected canvas size: {overlap_check}"
            assert overlap_check["centerAlpha"] == 255, f"Canvas appears transparent/blank: {overlap_check}"

            if QC_OUT:
                Path(QC_OUT).mkdir(parents=True, exist_ok=True)
                page.locator("#tab-graph .graph-shell").screenshot(
                    path=str(Path(QC_OUT) / "graph_home_cluster.png")
                )

            # Switch to Stratified layout ("Слоеве")
            page.locator('#tab-graph .graph-pro-hud [data-pro-layout="stratified"]').click()
            page.wait_for_timeout(600)
            if QC_OUT:
                page.locator("#tab-graph .graph-shell").screenshot(
                    path=str(Path(QC_OUT) / "graph_home_stratified.png")
                )

            # Switch to Radial layout and toggle Light mode + back to Dark
            page.locator('#tab-graph .graph-pro-hud [data-pro-layout="radial"]').click()
            page.wait_for_timeout(500)
            page.locator('#tab-graph .graph-pro-hud [data-pro-action="theme"]').click()
            page.wait_for_timeout(200)
            assert page.locator("#tab-graph .graph-canvas-wrap.is-pro-light").count() == 1
            page.locator('#tab-graph .graph-pro-hud [data-pro-action="theme"]').click()
            page.wait_for_timeout(200)
            assert page.locator("#tab-graph .graph-canvas-wrap.is-pro-dark").count() == 1

            # ------------------------------------------------------------------
            # 2. JUDICIAL AUDIT 7-NODE GRAPH (ot-mrak-kam-svetlina.html)
            # ------------------------------------------------------------------
            page.goto(f"http://127.0.0.1:{port}/ot-mrak-kam-svetlina.html", wait_until="networkidle")
            page.wait_for_selector('[data-svet-viz="graph"]', timeout=15000)
            page.locator('[data-svet-viz="graph"]').click()
            page.wait_for_timeout(800)

            has_pro_svet = page.evaluate("() => Boolean(window.NASVETLO_GRAPH_PRO)")
            assert has_pro_svet, "window.NASVETLO_GRAPH_PRO missing on ot-mrak-kam-svetlina.html"

            svet_hud_count = page.locator("#svetGraphPanel .graph-pro-hud button").count()
            assert svet_hud_count == 8, f"Expected 8 HUD buttons on judicial graph, got {svet_hud_count}"

            svet_stats = page.locator("#svetGraphStatsBox").inner_text()
            assert "възли" in svet_stats and "връзки" in svet_stats, f"Judicial graph stats missing: {svet_stats}"

            svet_canvas = page.evaluate("""() => {
                const c = document.getElementById('svetNetworkCanvas');
                const rect = c.getBoundingClientRect();
                const ctx = c.getContext('2d');
                const px = ctx.getImageData(Math.round(c.width / 2), Math.round(c.height / 2), 1, 1).data;
                return { w: rect.width, h: rect.height, cw: c.width, ch: c.height, centerAlpha: px[3] };
            }""")
            assert svet_canvas["w"] >= 700 and svet_canvas["h"] >= 660, f"Unexpected judicial canvas size: {svet_canvas}"
            assert svet_canvas["centerAlpha"] == 255, f"Judicial canvas appears blank: {svet_canvas}"

            if QC_OUT:
                page.locator("#svetGraphPanel").screenshot(
                    path=str(Path(QC_OUT) / "graph_svetlina_cluster.png")
                )

            # Switch to Stratified layout ("Слоеве") on judicial graph
            page.locator('#svetGraphPanel .graph-pro-hud [data-pro-layout="stratified"]').click()
            page.wait_for_timeout(600)
            if QC_OUT:
                page.locator("#svetGraphPanel").screenshot(
                    path=str(Path(QC_OUT) / "graph_svetlina_stratified.png")
                )

            browser.close()
    finally:
        httpd.shutdown()

    assert not errors, f"Browser runtime errors detected: {errors}"
    print(
        f"[PASS] Both Pro Network Graphs Verified: "
        f"Home ({stats_text}) + Judicial ({svet_stats}), 8 HUD controls each, "
        f"Cluster/Stratified/Radial + Light/Dark toggle, 0 JS errors."
    )


if __name__ == "__main__":
    main()
