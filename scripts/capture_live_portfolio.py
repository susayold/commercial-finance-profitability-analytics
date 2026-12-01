#!/usr/bin/env python3
"""Capture the deployed public site, not a local approximation."""
import json, os, time
from pathlib import Path
from playwright.sync_api import sync_playwright
out = Path("live-site-check")
out.mkdir(exist_ok=True)
url = os.environ["PAGE_URL"].rstrip("/") + "/"
revision = os.environ["GITHUB_SHA"]
routes = [
    ("01-executive", "#executive", "executive"), ("02-performance", "#performance", "performance"),
    ("03-commercial", "#commercial", "commercial"), ("04-profitability", "#profitability", "profitability"),
    ("05-costing", "#costing", "costing"), ("06-resources", "#resources", "resources"),
    ("07-cash", "#cash", "cash"), ("08-forecast", "#forecast", "forecast"),
    ("09-controls", "#evidence", "controls"), ("10-dashboard", "dashboard/", "dashboard"),
    ("11-excel", "excel/", "excel"),
]
audit = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
    def address(route, attempt=0):
        if route.startswith("#"):
            return url + "?verify=" + revision + "-" + str(attempt) + route
        return url + route + "?verify=" + revision + "-" + str(attempt)
    # Verify the new revision is live before taking any screenshots.
    last = None
    for attempt in range(18):
        try:
            page.goto(address("#executive", attempt), wait_until="domcontentloaded", timeout=30000)
            page.locator('[data-conclusion="executive"]').wait_for(timeout=5000)
            last = None
            break
        except Exception as exc:
            last = exc
            time.sleep(6)
    if last is not None: raise last
    for name, route, key in routes:
        page.goto(address(route, 99), wait_until="domcontentloaded", timeout=45000)
        if key == "excel":
            viewer = page.locator(".excel-live-viewer")
            cards = page.locator(".excel-model-card")
            viewer.wait_for(timeout=20000)
            cards.first.wait_for(timeout=20000)
            assert page.get_by_role("heading", name="Detailed conclusions").count() == 0, name + ": retired conclusion remains"
            assert page.locator('[data-conclusion="excel"]').count() == 0, name
            assert cards.count() == 6, name + ": workbook selector incomplete"
            assert page.locator(".excel-live-filebar").evaluate("(el) => el.getBoundingClientRect().top") < viewer.evaluate("(el) => el.getBoundingClientRect().top") < cards.first.evaluate("(el) => el.getBoundingClientRect().top"), name + ": preview must be above workbook selection"
            assert "Evidence Boundary" not in page.locator("body").inner_text(), name
            assert "\ufffd" not in page.locator("body").inner_text(), name
            initial_src = viewer.locator("iframe").get_attribute("src")
            cards.nth(1).click()
            page.wait_for_function("(src) => document.querySelector('.excel-live-viewer iframe')?.getAttribute('src') !== src", arg=initial_src)
            assert cards.nth(1).get_attribute("aria-pressed") == "true", name
            cards.first.click()
            page.wait_for_function("(src) => document.querySelector('.excel-live-viewer iframe')?.getAttribute('src') === src", arg=initial_src)
            page.evaluate("document.fonts.ready")
            page.wait_for_timeout(700)
            page.evaluate("window.scrollTo(0,0)")
            page.screenshot(path=str(out / (name + "-full.png")), full_page=True, animations="disabled", timeout=45000)
            page.screenshot(path=str(out / (name + "-top.png")), animations="disabled", timeout=45000)
            audit.append({"page":name,"url":page.url,"result":"PASS","workbooks":6,"preview_above_selector":True,"detailed_conclusions":False,"switching":"PASS"})
            print("PASS:", name, page.url, flush=True)
            continue
        panel = page.locator('[data-conclusion="' + key + '"]')
        panel.wait_for(timeout=20000)
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(700)
        text = page.locator("body").inner_text()
        assert "Evidence Boundary" not in text, name + ": retired panel remains"
        assert "\ufffd" not in text, name + ": replacement character found"
        assert panel.get_by_role("heading", name="Detailed conclusions").count() == 1, name
        assert panel.locator(".fincon-card").count() == 5, name
        assert panel.locator(".fincon-action").count() == 3, name
        font = panel.locator("h2").evaluate("(el)=>getComputedStyle(el).fontFamily")
        assert "Arial" in font, name + ": wrong conclusion font"
        page.evaluate("window.scrollTo(0,0)")
        page.screenshot(path=str(out / (name + "-full.png")), full_page=True, animations="disabled", timeout=45000)
        panel.screenshot(path=str(out / (name + "-conclusion.png")), animations="disabled", timeout=45000)
        metrics = page.evaluate("""() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, fonts: getComputedStyle(document.querySelector('[data-conclusion] h2')).fontFamily, sectionWidth: document.querySelector('[data-conclusion]').getBoundingClientRect().width, sectionScroll: document.querySelector('[data-conclusion]').scrollWidth })""")
        assert metrics["sectionScroll"] <= metrics["sectionWidth"] + 4, name + ": conclusion overflows"
        audit.append({"page":name,"url":page.url,"result":"PASS","findings":5,"actions":3,"metrics":metrics})
        print("PASS:", name, page.url, flush=True)
    browser.close()
(out / "visual-audit.json").write_text(json.dumps({"revision":revision,"pages":audit}, indent=2), encoding="utf-8")
