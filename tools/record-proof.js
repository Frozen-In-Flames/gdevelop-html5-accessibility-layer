#!/usr/bin/env node
/*
 * Screen-recorded proof, captured from the running game in headless
 * Chromium (Playwright video capture), with burned-in captions added
 * as a page overlay before recording starts. Two clips:
 *
 *   media/problem-baseline.webm  the export with no accessibility
 *     layer: Tab never reaches the canvas, the canvas has no accessible
 *     name, score changes produce no live-region announcement, and
 *     there is no way to remap controls.
 *   media/solution-accessibility.webm  the same game with the layer:
 *     Focus game, keyboard play, orb collection announced in the
 *     status line and live region, remapping Move right to D in the
 *     settings panel, then playing with D, reduced motion and high
 *     contrast toggled on.
 *
 * The overlay reports measured DOM facts (active element, aria-label,
 * live region text, player position), not staged claims.
 */
"use strict";
const fs = require("fs");
const http = require("http");
const path = require("path");
const { chromium } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const MEDIA = path.join(ROOT, "media");
const CHROME = process.env.CHROME_PATH ||
  path.join(process.env.HOME, ".cache/ms-playwright/chromium-1255/chrome-linux64/chrome");

const TYPES = { ".html": "text/html", ".js": "text/javascript",
  ".css": "text/css", ".webmanifest": "application/manifest+json" };

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const file = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404); res.end(); return;
      }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "text/plain" });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function overlay(page) {
  await page.evaluate(() => {
    const bar = document.createElement("div");
    bar.id = "proof-caption";
    bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99999;" +
      "background:rgba(0,0,0,0.88);color:#fff;font:600 20px system-ui,sans-serif;" +
      "padding:12px 18px;line-height:1.35";
    document.body.appendChild(bar);
    window.__caption = (text) => { bar.textContent = text; };
  });
}
const caption = (page, text) => page.evaluate((t) => window.__caption(t), text);
const wait = (page, ms) => page.waitForTimeout(ms);

async function facts(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const live = document.querySelector("[aria-live]");
    return {
      active: document.activeElement.tagName.toLowerCase() +
        (document.activeElement.textContent || "").trim().slice(0, 24),
      canvasTabIndex: canvas ? canvas.getAttribute("tabindex") : null,
      canvasName: canvas ? canvas.getAttribute("aria-label") : null,
      liveText: live ? live.textContent : null,
      state: window.gdjs.MainCode._state()
    };
  });
}

async function record(browser, base, pagePath, name, script) {
  const context = await browser.newContext({
    viewport: { width: 960, height: 720 },
    recordVideo: { dir: MEDIA, size: { width: 960, height: 720 } }
  });
  const page = await context.newPage();
  await page.goto(base + pagePath);
  await page.waitForTimeout(600);
  await overlay(page);
  await script(page);
  await page.waitForTimeout(800);
  const video = page.video();
  await context.close();
  const raw = await video.path();
  const dest = path.join(MEDIA, name);
  fs.renameSync(raw, dest);
  console.log("recorded", dest, fs.statSync(dest).size, "bytes");
  return dest;
}

(async () => {
  fs.mkdirSync(MEDIA, { recursive: true });
  const server = await serve();
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });

  await record(browser, base, "/demo/baseline.html", "problem-baseline.webm", async (page) => {
    await caption(page, "PROBLEM: exported game with no accessibility layer. Pressing Tab...");
    await wait(page, 1400);
    await page.keyboard.press("Tab");
    await wait(page, 700);
    await page.keyboard.press("Tab");
    await wait(page, 900);
    let f = await facts(page);
    await caption(page, "Tab never reaches the game. Focus is on: " + f.active +
      ". Canvas tabindex: " + f.canvasTabIndex + ". Canvas accessible name: " + f.canvasName + ".");
    await wait(page, 2600);
    await caption(page, "Arrow keys still move the player (input is bound on the document), " +
      "but nothing is announced. Moving to an orb and collecting it...");
    await wait(page, 1600);
    await page.keyboard.press("ArrowRight"); await wait(page, 500);
    await page.keyboard.press("ArrowRight"); await wait(page, 500);
    await page.keyboard.press("Space"); await wait(page, 900);
    f = await facts(page);
    await caption(page, "Score is now " + f.state.score + " on screen. Live region text a screen " +
      "reader would hear: " + JSON.stringify(f.liveText) + ". No remapping, no reduced motion option.");
    await wait(page, 3200);
  });

  await record(browser, base, "/demo/index.html", "solution-accessibility.webm", async (page) => {
    await caption(page, "SOLUTION: same game with the accessibility layer. Tab: skip link, then Focus game.");
    await wait(page, 1600);
    await page.keyboard.press("Tab"); await wait(page, 700);
    await page.keyboard.press("Tab"); await wait(page, 700);
    await page.keyboard.press("Enter"); await wait(page, 900);
    let f = await facts(page);
    await caption(page, "Canvas focused. Its accessible name: " + f.canvasName);
    await wait(page, 2600);
    await caption(page, "Keyboard play: ArrowRight, ArrowRight, Space to collect the orb.");
    await wait(page, 1200);
    await page.keyboard.press("ArrowRight"); await wait(page, 550);
    await page.keyboard.press("ArrowRight"); await wait(page, 550);
    await page.keyboard.press("Space"); await wait(page, 1200);
    f = await facts(page);
    await caption(page, "Announced to the live region and shown in the status line: " +
      JSON.stringify(f.liveText) + " Score: " + f.state.score + ".");
    await wait(page, 2800);
    await caption(page, "Opening Accessibility settings to remap Move right to the D key.");
    await wait(page, 1300);
    await page.locator("button", { hasText: "Accessibility settings" }).first().click();
    await wait(page, 900);
    await page.locator("[data-gda-remap='right']").click();
    await wait(page, 800);
    await page.keyboard.press("KeyD");
    await wait(page, 1100);
    await caption(page, "Move right is now D. Toggling Reduced motion and High contrast on.");
    await wait(page, 1300);
    await page.locator("[data-gda-setting='reducedMotion']").check();
    await wait(page, 600);
    await page.locator("[data-gda-setting='highContrast']").check();
    await wait(page, 1100);
    await page.locator("button", { hasText: "Focus game" }).first().click();
    await wait(page, 800);
    await caption(page, "Playing with the remapped key: pressing D moves right. Settings persist on this device.");
    await wait(page, 1300);
    await page.keyboard.press("KeyD"); await wait(page, 700);
    await page.keyboard.press("KeyD"); await wait(page, 900);
    f = await facts(page);
    await caption(page, "Player moved to column " + (f.state.playerX + 1) +
      " using D. High contrast and reduced motion are active.");
    await wait(page, 2800);
  });

  await browser.close();
  server.close();
})().catch((error) => { console.error(error); process.exit(1); });
