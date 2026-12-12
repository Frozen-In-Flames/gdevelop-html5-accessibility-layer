"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { JSDOM, ResourceLoader } = require("jsdom");

class LocalLoader extends ResourceLoader {
  fetch(url) {
    const file = path.join(ROOT, decodeURIComponent(new URL(url).pathname));
    if (fs.existsSync(file)) return Promise.resolve(fs.readFileSync(file));
    return Promise.resolve(Buffer.from(""));
  }
}
const { inject } = require("../tools/inject.js");

const ROOT = path.join(__dirname, "..");

async function loadDemo(page) {
  const html = fs.readFileSync(path.join(ROOT, "demo", page || "index.html"), "utf8");
  const dom = new JSDOM(html, {
    resources: new LocalLoader(),
    runScripts: "dangerously",
    pretendToBeVisual: true,
    url: "https://example.test/demo/" + (page || "index.html")
  });
  await new Promise((resolve) => {
    if (dom.window.document.readyState === "complete") resolve();
    else dom.window.addEventListener("load", resolve);
  });
  return dom;
}

function key(window, code, type) {
  const event = new window.KeyboardEvent(type || "keydown", {
    code, key: code === "Space" ? " " : code, bubbles: true, cancelable: true
  });
  window.document.activeElement.dispatchEvent(event);
  return event;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("baseline export has no focusable canvas, name, or live region", async () => {
  const dom = await loadDemo("baseline.html");
  const doc = dom.window.document;
  const canvas = doc.querySelector("canvas");
  assert.ok(canvas, "canvas exists");
  assert.strictEqual(canvas.hasAttribute("tabindex"), false);
  assert.strictEqual(canvas.getAttribute("aria-label"), null);
  assert.strictEqual(doc.querySelector("[aria-live]"), null);
  dom.window.close();
});

test("layer makes canvas focusable, named, and described", async () => {
  const dom = await loadDemo();
  const doc = dom.window.document;
  const canvas = doc.querySelector("canvas");
  assert.strictEqual(canvas.tabIndex, 0);
  assert.match(canvas.getAttribute("aria-label"), /Orb Run/);
  assert.match(canvas.getAttribute("aria-label"), /Move left/);
  assert.ok(doc.getElementById("gda-instructions"));
  assert.ok(doc.querySelector("[aria-live='polite']"));
  assert.ok(doc.querySelector("[aria-live='assertive']"));
  dom.window.accessibility.focusGame();
  assert.strictEqual(doc.activeElement, canvas);
  dom.window.close();
});

test("keyboard input reaches the game and moves the player", async () => {
  const dom = await loadDemo();
  const w = dom.window;
  w.accessibility.focusGame();
  const before = w.gdjs.MainCode._state();
  key(w, "ArrowRight");
  key(w, "ArrowRight");
  const after = w.gdjs.MainCode._state();
  assert.strictEqual(after.playerX, before.playerX + 2);
  dom.window.close();
});

test("collecting an orb announces score and message to the live region", async () => {
  const dom = await loadDemo();
  const w = dom.window;
  w.accessibility.focusGame();
  key(w, "ArrowRight"); // player 1,2 -> 2,2
  key(w, "ArrowRight"); // -> 3,2, first orb cell
  key(w, "Space");
  assert.strictEqual(w.gdjs.MainCode._state().score, 10);
  w.accessibility.pollNow();
  await sleep(80);
  const live = w.document.querySelector("[data-gda-live='polite']").textContent;
  assert.match(live, /Score: 10|Orb collected/);
  dom.window.close();
});

test("remapped key drives the game and the original key stops working", async () => {
  const dom = await loadDemo();
  const w = dom.window;
  w.accessibility.focusGame();
  assert.strictEqual(w.accessibility.remap("left", "KeyA"), true);
  const startX = w.gdjs.MainCode._state().playerX;
  key(w, "ArrowLeft"); // original binding, now blocked
  assert.strictEqual(w.gdjs.MainCode._state().playerX, startX);
  key(w, "KeyA"); // remapped binding, translated to ArrowLeft for GDJS
  assert.strictEqual(w.gdjs.MainCode._state().playerX, startX - 1);
  dom.window.close();
});

test("remap through the settings panel UI captures the next key", async () => {
  const dom = await loadDemo();
  const w = dom.window;
  const button = w.document.querySelector("[data-gda-remap='right']");
  button.click();
  assert.match(button.textContent, /Press a key/);
  key(w, "KeyD");
  assert.strictEqual(w.accessibility.getSettings().bindings.right, "KeyD");
  w.accessibility.focusGame();
  const startX = w.gdjs.MainCode._state().playerX;
  key(w, "KeyD");
  assert.strictEqual(w.gdjs.MainCode._state().playerX, startX + 1);
  dom.window.close();
});

test("settings persist to storage and reload in a fresh page", async () => {
  const dom = await loadDemo();
  const w = dom.window;
  w.accessibility.setSetting("reducedMotion", true);
  w.accessibility.setSetting("highContrast", true);
  w.accessibility.remap("collect", "Enter");
  const raw = w.localStorage.getItem("gdevelop-accessibility-v1");
  assert.ok(raw, "settings written to localStorage");
  const saved = JSON.parse(raw);
  assert.strictEqual(saved.reducedMotion, true);
  assert.strictEqual(saved.bindings.collect, "Enter");
  dom.window.close();

  // Fresh page seeded with the saved settings before init runs again.
  const dom2 = await loadDemo("baseline.html");
  const w2 = dom2.window;
  w2.localStorage.setItem("gdevelop-accessibility-v1", raw);
  const layer = fs.readFileSync(path.join(ROOT, "src", "gdevelop-accessibility.js"), "utf8");
  w2.eval(layer);
  const controller = w2.GDevelopAccessibility.init({ announceDelayMs: 0 });
  const settings = controller.getSettings();
  assert.strictEqual(settings.reducedMotion, true);
  assert.strictEqual(settings.highContrast, true);
  dom2.window.close();
});

test("reduced motion and high contrast apply classes and GDJS variables", async () => {
  const dom = await loadDemo();
  const w = dom.window;
  w.accessibility.setSetting("reducedMotion", true);
  w.accessibility.setSetting("highContrast", true);
  assert.ok(w.document.documentElement.classList.contains("gda-reduced-motion"));
  assert.ok(w.document.documentElement.classList.contains("gda-high-contrast"));
  const vars = w.game.getSceneStack().getCurrentScene().getVariables();
  assert.strictEqual(vars.get("AccessibilityReducedMotion").getAsNumber(), 1);
  assert.strictEqual(vars.get("AccessibilityHighContrast").getAsNumber(), 1);
  dom.window.close();
});

test("announce API writes assertive messages and respects the off switch", async () => {
  const dom = await loadDemo();
  const w = dom.window;
  assert.strictEqual(w.accessibility.announce("Boss incoming", "assertive"), true);
  await sleep(80);
  assert.strictEqual(
    w.document.querySelector("[data-gda-live='assertive']").textContent,
    "Boss incoming");
  w.accessibility.setSetting("announcements", false);
  assert.strictEqual(w.accessibility.announce("Should not appear"), false);
  dom.window.close();
});

test("injector adds the layer to an export folder, idempotently", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gda-export-"));
  fs.writeFileSync(path.join(dir, "index.html"),
    "<!DOCTYPE html><html><body><script src='gd.js'></script></body></html>");
  assert.strictEqual(inject(dir, { check: true }).alreadyInjected, false);
  const first = inject(dir, { gameName: "Test Game", variables: ["Score", "Health"] });
  assert.strictEqual(first.changed, true);
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  assert.match(html, /gdevelop-accessibility\.js/);
  assert.match(html, /Test Game/);
  assert.match(html, /Health/);
  assert.ok(fs.existsSync(path.join(dir, "gdevelop-accessibility.css")));
  assert.ok(fs.existsSync(path.join(dir, "index.html.gda-backup")));
  const second = inject(dir, {});
  assert.strictEqual(second.changed, false);
  assert.strictEqual(inject(dir, { check: true }).alreadyInjected, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("public copy contains no em dashes", () => {
  const files = [
    "README.md", "index.html", "src/gdevelop-accessibility.js",
    "src/gdevelop-accessibility.css", "demo/index.html", "demo/baseline.html",
    "tools/inject.js"
  ];
  for (const file of files) {
    const full = path.join(ROOT, file);
    if (!fs.existsSync(full)) continue;
    assert.ok(!fs.readFileSync(full, "utf8").includes("\u2014"),
      file + " contains an em dash");
  }
});
