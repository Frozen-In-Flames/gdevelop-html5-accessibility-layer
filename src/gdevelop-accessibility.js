/*
 * GDevelop HTML5 Accessibility Layer
 * Copyright (c) 2026 Aries Drake Hilton (Frozen In Flames)
 * MIT License. See LICENSE.
 *
 * An injectable accessibility layer for games exported from GDevelop
 * to HTML5. It adds, without modifying the exported game code:
 *   - focus management for the game canvas,
 *   - remappable keyboard controls, translated into the key events
 *     the GDJS runtime already listens for,
 *   - ARIA live announcements driven by GDJS scene and game variables,
 *   - reduced motion and high contrast options, persisted per player.
 *
 * Usage in an exported game, after the GDJS scripts:
 *   <link rel="stylesheet" href="gdevelop-accessibility.css">
 *   <script src="gdevelop-accessibility.js"></script>
 *   <script>
 *     GDevelopAccessibility.init({
 *       gameName: "My Game",
 *       variables: [{ name: "Score", label: "Score" }],
 *       actions: [
 *         { id: "left", label: "Move left", targetKey: "ArrowLeft" },
 *         { id: "jump", label: "Jump", targetKey: "Space" }
 *       ]
 *     });
 *   </script>
 */
(function (global) {
  "use strict";

  var KEY_INFO = {
    ArrowLeft: { key: "ArrowLeft", keyCode: 37 },
    ArrowUp: { key: "ArrowUp", keyCode: 38 },
    ArrowRight: { key: "ArrowRight", keyCode: 39 },
    ArrowDown: { key: "ArrowDown", keyCode: 40 },
    Space: { key: " ", keyCode: 32 },
    Enter: { key: "Enter", keyCode: 13 },
    Escape: { key: "Escape", keyCode: 27 },
    ShiftLeft: { key: "Shift", keyCode: 16 },
    ShiftRight: { key: "Shift", keyCode: 16 },
    ControlLeft: { key: "Control", keyCode: 17 },
    AltLeft: { key: "Alt", keyCode: 18 },
    Tab: { key: "Tab", keyCode: 9 },
    Backspace: { key: "Backspace", keyCode: 8 }
  };
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").forEach(function (ch) {
    KEY_INFO["Key" + ch] = { key: ch.toLowerCase(), keyCode: ch.charCodeAt(0) };
  });
  "0123456789".split("").forEach(function (ch) {
    KEY_INFO["Digit" + ch] = { key: ch, keyCode: ch.charCodeAt(0) };
  });

  var DEFAULT_ACTIONS = [
    { id: "left", label: "Move left", targetKey: "ArrowLeft" },
    { id: "right", label: "Move right", targetKey: "ArrowRight" },
    { id: "up", label: "Move up", targetKey: "ArrowUp" },
    { id: "down", label: "Move down", targetKey: "ArrowDown" },
    { id: "action", label: "Action", targetKey: "Space" }
  ];

  function keyLabel(code) {
    if (!code) return "unbound";
    if (code.indexOf("Key") === 0) return code.slice(3);
    if (code.indexOf("Digit") === 0) return code.slice(5);
    return code.replace(/([a-z])([A-Z])/g, "$1 $2");
  }

  function eventCode(event) {
    if (event.code) return event.code;
    if (event.key === " ") return "Space";
    if (event.key && event.key.length === 1) {
      var ch = event.key.toUpperCase();
      if (/[A-Z]/.test(ch)) return "Key" + ch;
      if (/[0-9]/.test(ch)) return "Digit" + ch;
    }
    return event.key || "";
  }

  function init(options) {
    options = options || {};
    var doc = options.document || global.document;
    var win = options.window || doc.defaultView || global;
    var actions = (options.actions || DEFAULT_ACTIONS).slice();
    var variables = (options.variables || []).slice();
    var storageKey = options.storageKey || "gdevelop-accessibility-v1";
    var storage = options.storage || safeStorage(win);
    var pollMs = options.pollMs == null ? 250 : options.pollMs;

    var settings = loadSettings();
    var destroyed = false;
    var remappingActionId = null;
    var lastAnnouncement = { text: "", at: 0 };
    var lastVariableValues = {};
    var lastSceneName = null;
    var pollTimer = null;
    var announceTimer = null;

    function safeStorage(w) {
      try {
        var s = w.localStorage;
        var probe = "__gda_probe__";
        s.setItem(probe, "1");
        s.removeItem(probe);
        return s;
      } catch (e) {
        var memory = {};
        return {
          getItem: function (k) { return k in memory ? memory[k] : null; },
          setItem: function (k, v) { memory[k] = String(v); },
          removeItem: function (k) { delete memory[k]; }
        };
      }
    }

    function prefersReducedMotion() {
      try {
        return !!(win.matchMedia &&
          win.matchMedia("(prefers-reduced-motion: reduce)").matches);
      } catch (e) { return false; }
    }

    function defaultSettings() {
      var bindings = {};
      actions.forEach(function (a) { bindings[a.id] = a.targetKey; });
      return {
        bindings: bindings,
        reducedMotion: prefersReducedMotion(),
        highContrast: false,
        announcements: true
      };
    }

    function loadSettings() {
      var base = defaultSettings();
      try {
        var raw = storage.getItem(storageKey);
        if (!raw) return base;
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          if (parsed.bindings && typeof parsed.bindings === "object") {
            actions.forEach(function (a) {
              if (typeof parsed.bindings[a.id] === "string" && parsed.bindings[a.id]) {
                base.bindings[a.id] = parsed.bindings[a.id];
              }
            });
          }
          ["reducedMotion", "highContrast", "announcements"].forEach(function (k) {
            if (typeof parsed[k] === "boolean") base[k] = parsed[k];
          });
        }
      } catch (e) { /* corrupted settings fall back to defaults */ }
      return base;
    }

    function saveSettings() {
      try { storage.setItem(storageKey, JSON.stringify(settings)); } catch (e) {}
    }

    /* ---------- DOM construction ---------- */

    function el(tag, className, text) {
      var node = doc.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      return node;
    }

    var root = el("div", "gda-root");
    root.setAttribute("data-gda-root", "");

    var skip = el("a", "gda-skip", "Skip to accessibility settings");
    skip.href = "#gda-panel";
    root.appendChild(skip);

    var toolbar = el("div", "gda-toolbar");
    toolbar.setAttribute("role", "toolbar");
    toolbar.setAttribute("aria-label", "Game accessibility toolbar");
    var focusButton = el("button", "gda-button", "Focus game");
    focusButton.type = "button";
    var settingsButton = el("button", "gda-button", "Accessibility settings");
    settingsButton.type = "button";
    settingsButton.setAttribute("aria-expanded", "false");
    settingsButton.setAttribute("aria-controls", "gda-panel");
    var status = el("span", "gda-status");
    status.setAttribute("aria-hidden", "true");
    toolbar.appendChild(focusButton);
    toolbar.appendChild(settingsButton);
    toolbar.appendChild(status);
    root.appendChild(toolbar);

    var instructions = el("p", "gda-instructions");
    instructions.id = "gda-instructions";
    root.appendChild(instructions);

    var panel = el("section", "gda-panel");
    panel.id = "gda-panel";
    panel.hidden = true;
    panel.setAttribute("aria-label", "Accessibility settings");
    var panelHeading = el("h2", "gda-panel-heading", "Accessibility settings");
    panelHeading.tabIndex = -1;
    panel.appendChild(panelHeading);

    var toggles = {};
    [
      ["reducedMotion", "Reduced motion"],
      ["highContrast", "High contrast"],
      ["announcements", "Screen reader announcements"]
    ].forEach(function (pair) {
      var label = el("label", "gda-toggle");
      var input = doc.createElement("input");
      input.type = "checkbox";
      input.setAttribute("data-gda-setting", pair[0]);
      label.appendChild(input);
      label.appendChild(doc.createTextNode(" " + pair[1]));
      panel.appendChild(label);
      toggles[pair[0]] = input;
      input.addEventListener("change", function () {
        setSetting(pair[0], input.checked);
      });
    });

    var remapHeading = el("h3", "gda-remap-heading", "Keyboard controls");
    panel.appendChild(remapHeading);
    var remapHelp = el("p", "gda-remap-help",
      "Choose a control, then press the key you want to use for it. " +
      "Press Escape to cancel. Settings are saved on this device.");
    panel.appendChild(remapHelp);
    var remapList = el("ul", "gda-remap-list");
    panel.appendChild(remapList);
    var remapButtons = {};
    actions.forEach(function (action) {
      var item = el("li", "gda-remap-item");
      var name = el("span", "gda-remap-name", action.label);
      var button = el("button", "gda-button gda-remap-button");
      button.type = "button";
      button.setAttribute("data-gda-remap", action.id);
      button.addEventListener("click", function () { beginRemap(action.id); });
      item.appendChild(name);
      item.appendChild(button);
      remapList.appendChild(item);
      remapButtons[action.id] = button;
    });

    var resetButton = el("button", "gda-button", "Reset accessibility settings");
    resetButton.type = "button";
    resetButton.addEventListener("click", function () { resetSettings(); });
    panel.appendChild(resetButton);
    root.appendChild(panel);

    var livePolite = el("div", "gda-visually-hidden");
    livePolite.setAttribute("aria-live", "polite");
    livePolite.setAttribute("aria-atomic", "true");
    livePolite.setAttribute("data-gda-live", "polite");
    var liveAssertive = el("div", "gda-visually-hidden");
    liveAssertive.setAttribute("aria-live", "assertive");
    liveAssertive.setAttribute("aria-atomic", "true");
    liveAssertive.setAttribute("data-gda-live", "assertive");
    root.appendChild(livePolite);
    root.appendChild(liveAssertive);

    var mount = options.mount || doc.body;
    if (mount.firstChild) mount.insertBefore(root, mount.firstChild);
    else mount.appendChild(root);

    /* ---------- Canvas discovery and focus ---------- */

    function findCanvas() {
      if (options.canvas) return options.canvas;
      var selector = options.canvasSelector || "canvas";
      return doc.querySelector(selector);
    }

    function describeControls() {
      return actions.map(function (a) {
        return a.label + ": " + keyLabel(settings.bindings[a.id]);
      }).join(". ") + ".";
    }

    function prepareCanvas() {
      var canvas = findCanvas();
      if (!canvas) return null;
      if (!canvas.hasAttribute("tabindex")) canvas.tabIndex = 0;
      var name = options.gameName || doc.title || "Game";
      canvas.setAttribute("aria-label", name + " game canvas. " + describeControls());
      canvas.setAttribute("aria-describedby", "gda-instructions");
      if (!canvas.getAttribute("role")) canvas.setAttribute("role", "application");
      instructions.textContent =
        "Keyboard play: press the Focus game button, then use these controls. " +
        describeControls() +
        " Game progress is announced to screen readers when announcements are on.";
      return canvas;
    }

    function focusGame() {
      var canvas = prepareCanvas();
      if (canvas && canvas.focus) canvas.focus();
      return canvas;
    }

    focusButton.addEventListener("click", function () {
      focusGame();
      announce("Game focused. " + describeControls());
    });
    settingsButton.addEventListener("click", function () {
      var open = panel.hidden;
      panel.hidden = !open;
      settingsButton.setAttribute("aria-expanded", String(open));
      if (open) panelHeading.focus();
    });
    skip.addEventListener("click", function (event) {
      event.preventDefault();
      panel.hidden = false;
      settingsButton.setAttribute("aria-expanded", "true");
      panelHeading.focus();
    });

    /* ---------- Announcements ---------- */

    function announce(text, priority) {
      if (!settings.announcements && !options.announceWhenOff) return false;
      var message = String(text == null ? "" : text).trim();
      if (!message) return false;
      var now = Date.now();
      if (message === lastAnnouncement.text && now - lastAnnouncement.at < 800) {
        return false;
      }
      lastAnnouncement = { text: message, at: now };
      var region = priority === "assertive" ? liveAssertive : livePolite;
      var other = priority === "assertive" ? livePolite : liveAssertive;
      other.textContent = "";
      region.textContent = "";
      if (announceTimer) clearTimeout(announceTimer);
      var delay = options.announceDelayMs == null ? 30 : options.announceDelayMs;
      if (delay <= 0) {
        region.textContent = message;
      } else {
        announceTimer = setTimeout(function () { region.textContent = message; }, delay);
      }
      status.textContent = message;
      return true;
    }

    /* ---------- GDJS game state bridge ---------- */

    function resolveGame() {
      if (options.game) return options.game;
      var name = options.gameGlobal || "game";
      return win[name] || null;
    }

    function currentScene(game) {
      try {
        if (game.getSceneStack) {
          var stack = game.getSceneStack();
          if (stack && stack.getCurrentScene) return stack.getCurrentScene();
        }
        if (game.getCurrentScene) return game.getCurrentScene();
      } catch (e) {}
      return null;
    }

    function variableValue(container, name) {
      if (!container) return undefined;
      try {
        if (container.has && !container.has(name)) return undefined;
        var variable = container.get(name);
        if (variable == null) return undefined;
        if (typeof variable === "number" || typeof variable === "string") return variable;
        if (variable.getAsString && variable.getType && variable.getType() === "string") {
          return variable.getAsString();
        }
        if (variable.getAsNumber) {
          var n = variable.getAsNumber();
          if (n !== 0 || !variable.getAsString) return n;
          var s = variable.getAsString();
          return s === "" || s === "0" ? n : s;
        }
        if (variable.getAsString) return variable.getAsString();
        if ("_value" in variable) return variable._value;
        if ("_str" in variable) return variable._str;
      } catch (e) {}
      return undefined;
    }

    function readVariable(name) {
      var game = resolveGame();
      if (!game) return undefined;
      var scene = currentScene(game);
      var value;
      if (scene && scene.getVariables) value = variableValue(scene.getVariables(), name);
      if (value === undefined && game.getVariables) {
        value = variableValue(game.getVariables(), name);
      }
      return value;
    }

    function writeVariable(name, value) {
      var game = resolveGame();
      if (!game) return false;
      var scene = currentScene(game);
      var containers = [];
      if (scene && scene.getVariables) containers.push(scene.getVariables());
      if (game.getVariables) containers.push(game.getVariables());
      for (var i = 0; i < containers.length; i++) {
        try {
          var container = containers[i];
          if (container.has && !container.has(name)) continue;
          var variable = container.get(name);
          if (variable && variable.setNumber && typeof value === "number") {
            variable.setNumber(value);
            return true;
          }
          if (variable && variable.setString) {
            variable.setString(String(value));
            return true;
          }
        } catch (e) {}
      }
      return false;
    }

    function pollNow() {
      var game = resolveGame();
      if (!game) return;
      var scene = currentScene(game);
      var sceneName = null;
      try {
        if (scene && scene.getName) sceneName = scene.getName();
        else if (scene && scene._name) sceneName = scene._name;
      } catch (e) {}
      if (sceneName && sceneName !== lastSceneName) {
        var first = lastSceneName === null;
        lastSceneName = sceneName;
        if (!first) announce("Scene: " + sceneName);
      }
      variables.forEach(function (spec) {
        var value = readVariable(spec.name);
        if (value === undefined) return;
        var previous = lastVariableValues[spec.name];
        lastVariableValues[spec.name] = value;
        if (previous === undefined || previous === value) return;
        var label = spec.label || spec.name;
        var text = spec.format
          ? spec.format(value, previous)
          : label + ": " + value;
        announce(text, spec.priority);
      });
    }

    /* ---------- Settings application ---------- */

    function applySettings() {
      doc.documentElement.classList.toggle("gda-reduced-motion", !!settings.reducedMotion);
      doc.documentElement.classList.toggle("gda-high-contrast", !!settings.highContrast);
      Object.keys(toggles).forEach(function (k) { toggles[k].checked = !!settings[k]; });
      actions.forEach(function (a) {
        var button = remapButtons[a.id];
        if (button) {
          button.textContent = remappingActionId === a.id
            ? "Press a key"
            : keyLabel(settings.bindings[a.id]);
          button.setAttribute("aria-label",
            "Remap " + a.label + ", currently " + keyLabel(settings.bindings[a.id]));
        }
      });
      writeVariable("AccessibilityReducedMotion", settings.reducedMotion ? 1 : 0);
      writeVariable("AccessibilityHighContrast", settings.highContrast ? 1 : 0);
      prepareCanvas();
      try {
        doc.dispatchEvent(new win.CustomEvent("gda:settingschange", {
          detail: JSON.parse(JSON.stringify(settings))
        }));
      } catch (e) {}
    }

    function setSetting(key, value) {
      if (!(key in settings)) return false;
      settings[key] = !!value;
      saveSettings();
      applySettings();
      return true;
    }

    function remap(actionId, code) {
      var action = null;
      actions.forEach(function (a) { if (a.id === actionId) action = a; });
      if (!action || !code) return false;
      actions.forEach(function (a) {
        if (a.id !== actionId && settings.bindings[a.id] === code) {
          settings.bindings[a.id] = settings.bindings[actionId];
        }
      });
      settings.bindings[actionId] = code;
      saveSettings();
      applySettings();
      return true;
    }

    function beginRemap(actionId) {
      remappingActionId = actionId;
      applySettings();
      var action = actions.filter(function (a) { return a.id === actionId; })[0];
      announce("Press a key for " + (action ? action.label : actionId) +
        ". Press Escape to cancel.", "assertive");
    }

    function resetSettings() {
      settings = defaultSettings();
      remappingActionId = null;
      saveSettings();
      applySettings();
      announce("Accessibility settings reset.");
    }

    /* ---------- Keyboard translation ---------- */

    function isFormTarget(event) {
      var t = event.target;
      if (!t || !t.tagName) return false;
      if (t.isContentEditable) return true;
      return /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName);
    }

    function dispatchTranslated(type, targetCode, original) {
      var info = KEY_INFO[targetCode] || { key: targetCode, keyCode: 0 };
      var event;
      try {
        event = new win.KeyboardEvent(type, {
          key: info.key,
          code: targetCode,
          bubbles: true,
          cancelable: true,
          repeat: !!original.repeat,
          shiftKey: !!original.shiftKey,
          ctrlKey: !!original.ctrlKey,
          altKey: !!original.altKey,
          metaKey: !!original.metaKey
        });
      } catch (e) {
        event = doc.createEvent("Event");
        event.initEvent(type, true, true);
        event.key = info.key;
        event.code = targetCode;
      }
      try {
        Object.defineProperty(event, "keyCode", { value: info.keyCode });
        Object.defineProperty(event, "which", { value: info.keyCode });
      } catch (e) {}
      event.__gdaSynthetic = true;
      doc.dispatchEvent(event);
      return event;
    }

    function onKey(event) {
      if (destroyed || event.__gdaSynthetic) return;
      var code = eventCode(event);

      if (remappingActionId) {
        if (event.type !== "keydown") return;
        event.preventDefault();
        event.stopPropagation();
        var actionId = remappingActionId;
        remappingActionId = null;
        if (code === "Escape") {
          applySettings();
          announce("Remapping cancelled.");
          return;
        }
        remap(actionId, code);
        var action = actions.filter(function (a) { return a.id === actionId; })[0];
        announce((action ? action.label : actionId) + " is now " + keyLabel(code) + ".");
        if (remapButtons[actionId]) remapButtons[actionId].focus();
        return;
      }

      if (isFormTarget(event)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      var boundAction = null;
      var targetAction = null;
      actions.forEach(function (a) {
        if (settings.bindings[a.id] === code) boundAction = a;
        if (a.targetKey === code) targetAction = a;
      });

      if (boundAction && boundAction.targetKey !== code) {
        event.preventDefault();
        event.stopPropagation();
        dispatchTranslated(event.type, boundAction.targetKey, event);
        return;
      }
      if (!boundAction && targetAction) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (boundAction && /^(Arrow|Space)/.test(code)) {
        var canvas = findCanvas();
        if (doc.activeElement === canvas) event.preventDefault();
      }
    }

    win.addEventListener("keydown", onKey, true);
    win.addEventListener("keyup", onKey, true);

    /* ---------- Lifecycle ---------- */

    prepareCanvas();
    applySettings();
    pollNow();
    if (pollMs > 0 && (variables.length || options.announceScenes)) {
      pollTimer = setInterval(pollNow, pollMs);
    }
    if (options.autoFocus) focusGame();

    var controller = {
      announce: announce,
      focusGame: focusGame,
      pollNow: pollNow,
      remap: remap,
      setSetting: setSetting,
      resetSettings: resetSettings,
      getSettings: function () { return JSON.parse(JSON.stringify(settings)); },
      getCanvas: findCanvas,
      root: root,
      destroy: function () {
        destroyed = true;
        win.removeEventListener("keydown", onKey, true);
        win.removeEventListener("keyup", onKey, true);
        if (pollTimer) clearInterval(pollTimer);
        if (announceTimer) clearTimeout(announceTimer);
        if (root.parentNode) root.parentNode.removeChild(root);
        doc.documentElement.classList.remove("gda-reduced-motion");
        doc.documentElement.classList.remove("gda-high-contrast");
      }
    };
    return controller;
  }

  var api = { init: init, keyLabel: keyLabel, DEFAULT_ACTIONS: DEFAULT_ACTIONS };
  global.GDevelopAccessibility = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
