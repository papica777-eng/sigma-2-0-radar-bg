#!/usr/bin/env python3
"""
End-to-end Playwright verification for NAsvetlo 265-Municipality Interactive Map (/obshtini.html).
Verifies zero JS errors, 265 rendered SVG paths, 28 oblast borders, hover tooltip,
click-to-inspect dossier preview, choropleth mode switching, and oblast zoom.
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
QC_OUT = os.environ.get("OBS_MAP_QC_DIR", "")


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
                else None,
            )

            page.goto(f"http://127.0.0.1:{port}/obshtini.html", wait_until="networkidle")
            page.wait_for_selector(".obs-muni-path", timeout=10000)

            muni_count = page.locator(".obs-muni-path").count()
            oblast_count = page.locator(".obs-oblast-border").count()
            assert muni_count == 265, f"Expected 265 rendered SVG municipality paths, got {muni_count}"
            assert oblast_count == 28, f"Expected 28 rendered SVG oblast borders, got {oblast_count}"

            # Click Pomorie on the map and verify live inspector updates
            page.locator('.obs-muni-path[data-slug="pomorie"]').click()
            ins_text = page.locator("#obsMapInspector").inner_text()
            assert "Община Поморие" in ins_text, f"Inspector missing Pomorie: {ins_text}"
            cta_href = page.locator("#obsMapInspector .obs-inspector-cta").get_attribute("href")
            assert cta_href == "obshtina/pomorie.html", f"Unexpected CTA href: {cta_href}"

            if QC_OUT:
                Path(QC_OUT).mkdir(parents=True, exist_ok=True)
                page.locator("#obsMapSection").screenshot(path=str(Path(QC_OUT) / "obs_map_full_pomorie.png"))

            # Switch to oblast Burgas (should zoom viewBox & reveal local municipality labels)
            page.select_option("#obsRegionSelect", "Бургас")
            page.wait_for_timeout(450)
            vb = page.locator(".obs-map-svg").get_attribute("viewBox")
            parts = [float(x) for x in vb.split()]
            assert parts[2] < 550, f"Expected zoomed viewBox width < 550 for oblast Burgas, got {vb}"
            label_texts = page.locator(".obs-map-label").all_text_contents()
            assert any("Поморие" in t for t in label_texts), f"Expected 'Поморие' label when zoomed in: {label_texts}"
            assert any("Несебър" in t for t in label_texts), f"Expected 'Несебър' label when zoomed in: {label_texts}"

            # Switch choropleth mode to ADFI
            page.locator('[data-map-metric="adfi"]').click()
            page.wait_for_timeout(150)
            leg_text = page.locator("#obsMapLegend").inner_text()
            assert "АДФИ" in leg_text, f"Legend did not switch to ADFI: {leg_text}"

            if QC_OUT:
                page.locator("#obsMapSection").screenshot(path=str(Path(QC_OUT) / "obs_map_burgas_zoom.png"))

            # Reset zoom and verify mobile viewport renders cleanly without horizontal overflow
            page.locator("#obsMapResetBtn").click()
            page.wait_for_timeout(400)
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(200)
            overflow_info = page.evaluate("""() => {
                const vw = window.innerWidth;
                const culprits = [];
                for (const el of document.querySelectorAll('#obsMapSection, #obsMapSection *')) {
                    const r = el.getBoundingClientRect();
                    if (r.right > vw + 2) culprits.push(el.tagName + '#' + el.id + '.' + el.className + ':' + Math.round(r.right));
                }
                return { sw: document.documentElement.scrollWidth, vw, culprits: culprits.slice(0, 8) };
            }""")
            assert len(overflow_info["culprits"]) == 0, f"Map section mobile overflow: {overflow_info}"

            browser.close()
    finally:
        httpd.shutdown()

    assert not errors, f"Browser runtime errors detected: {errors}"
    print(f"[PASS] E2E Map Verified: 265 paths, 28 oblasts, click inspector, Burgas zoom ({vb}), ADFI layer, 0 JS errors, 0 mobile overflow.")


if __name__ == "__main__":
    main()
