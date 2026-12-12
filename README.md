# GDevelop HTML5 Accessibility Layer

An injectable accessibility layer for games exported from
[GDevelop](https://gdevelop.io) to HTML5. It adds focus management,
remappable keyboard controls, ARIA live announcements driven by GDJS
scene and game variables, and reduced motion and high contrast
options to an exported game, without modifying the exported game code.

By Aries Drake Hilton (Frozen In Flames). MIT License.

Live demo: https://frozen-in-flames.github.io/gdevelop-html5-accessibility-layer/demo/
Baseline without the layer: https://frozen-in-flames.github.io/gdevelop-html5-accessibility-layer/demo/baseline.html

## Screen-recorded proof

Both clips were recorded from the running demo game in headless
Chromium with burned-in captions reporting measured DOM facts
(active element, canvas accessible name, live region text, score).
Nothing in the captions is staged: each value was read from the page
at that moment. Reproduce them with `npm run record`.

Problem, exported game with no accessibility layer (15 seconds).
Tab never reaches the canvas, the canvas has no accessible name, a
score change produces no announcement, and controls cannot be remapped:

[![Problem clip poster](media/problem-baseline-poster.png)](media/problem-baseline.mp4)

[Watch the problem clip (MP4)](media/problem-baseline.mp4)

Solution, the same game with the layer (31 seconds). Focus game,
keyboard play, orb collection announced, Move right remapped to D in
the settings panel, reduced motion and high contrast enabled, then
play continues with the remapped key:

[![Solution clip poster](media/solution-accessibility-poster.png)](media/solution-accessibility.mp4)

[Watch the solution clip (MP4)](media/solution-accessibility.mp4)

WebM originals are attached to the
[v1.0.0 release](https://github.com/Frozen-In-Flames/gdevelop-html5-accessibility-layer/releases/tag/v1.0.0).

## The problem

A GDevelop HTML5 export renders the whole game, including text and
buttons, into a single canvas. The canvas carries no accessible name,
is not reachable by Tab, and exposes no live region, so a screen
reader player hears nothing about score, health, or scene changes.
Controls are fixed to the keys the developer chose. There is no
reduced motion or contrast option. This gap is documented by GDevelop
users who must meet WCAG AA requirements; see the forum request
"Buttons and Text accessible by Screen Readers, Voiceover software,
and tabbing" (forum.gdevelop.io, March 31, 2022), where the only
available route was patching the exported runtime files by hand.

For players, the result is exclusion from games they could otherwise
play. For the platform, every exported game that fails an
accessibility review is a game that schools, public institutions, and
accessibility-conscious storefronts cannot adopt, which limits the
reach of GDevelop as a creation environment.

## Claims, implications, methods, proofs

### Claims

1. An exported GDevelop HTML5 game can gain a focusable, named,
   described canvas, a skip link, and a settings panel by adding two
   files and one init call, with no change to the exported game code.
2. Keyboard controls can be remapped by the player and translated
   into the key events the GDJS runtime already listens for on the
   document, so existing event sheets keep working unchanged.
3. Changes to named GDJS scene or game variables (for example Score,
   Health, Message) can be announced through ARIA live regions, and
   scene changes can be announced by name.
4. Reduced motion and high contrast preferences can be honored,
   persisted per player, and written back into the game as the GDJS
   variables `AccessibilityReducedMotion` and
   `AccessibilityHighContrast` so event sheets can react to them.

### Implications

If the claims hold, a developer can ship an accessible HTML5 build
from the same export they already produce, and a player who needs
remapped keys, announcements, or reduced motion can play without the
developer rebuilding the game. The layer is engine-adjacent rather
than engine-internal, so it survives re-export: run the injector
again on the new export folder.

### Methods

- `src/gdevelop-accessibility.js` builds a toolbar, instructions,
  settings panel, and polite and assertive live regions, then finds
  the game canvas and gives it `tabindex="0"`, an accessible name
  listing the current controls, and `aria-describedby` pointing at
  the instructions.
- A capture-phase key listener translates a player's remapped key
  into a synthetic `KeyboardEvent` carrying the target key's `code`,
  `key`, `keyCode`, and `which`, dispatched on the document, which is
  where GDJS binds keyboard input. The original target key is blocked
  while it is remapped away, so a remap is a real remap. Keys typed
  into form fields and modifier shortcuts pass through untouched.
- A poller (250 ms by default) reads configured variables through
  the GDJS surface: `game.getSceneStack().getCurrentScene()`,
  `scene.getVariables()`, `game.getVariables()`, and each variable's
  `getAsNumber` / `getAsString`. Changed values are announced;
  identical repeats within 800 ms are suppressed.
- Settings persist in `localStorage` under
  `gdevelop-accessibility-v1`. Reduced motion defaults to the
  operating system `prefers-reduced-motion` setting. High contrast
  applies a canvas filter and a high contrast panel theme, and both
  options write GDJS variables when the game defines them.
- `tools/inject.js` copies the two layer files into an export folder
  and inserts the link, script, and init call into its `index.html`,
  preserving the original as `index.html.gda-backup`. It is
  idempotent and supports `--check`.

### Proofs

- Automated tests: `npm test` runs 11 tests that load the demo game
  and exercise the capability itself: baseline canvas is unfocusable
  and unnamed; with the layer the canvas is focusable, named, and
  described; keyboard input moves the player; collecting an orb
  announces score and message; a remapped key drives the game while
  the original key stops working; remapping through the panel UI
  captures the next key; settings persist to storage and reload in a
  fresh page; reduced motion and high contrast set classes and GDJS
  variables; the announce API respects the off switch; the injector
  is idempotent; public copy contains no em dashes.
- Screen recordings: the two clips above, recorded from the running
  game by `tools/record-proof.js`, show the failure and the fix as a
  user experiences them.
- Live demo: the GitHub Pages demo is the same fixture the tests and
  recordings run against.

## Usage

In an exported game, after the GDJS scripts:

```html
<link rel="stylesheet" href="gdevelop-accessibility.css">
<script src="gdevelop-accessibility.js"></script>
<script>
  window.accessibility = GDevelopAccessibility.init({
    gameName: "My Game",
    variables: [
      { name: "Score", label: "Score" },
      { name: "Health", label: "Health", priority: "assertive" },
      { name: "Message", label: "Game message",
        format: function (value) { return String(value); } }
    ],
    actions: [
      { id: "left", label: "Move left", targetKey: "ArrowLeft" },
      { id: "right", label: "Move right", targetKey: "ArrowRight" },
      { id: "jump", label: "Jump", targetKey: "Space" }
    ]
  });
</script>
```

Or inject into an export folder from the command line:

```sh
node tools/inject.js path/to/export --game-name "My Game" --variables Score,Health
node tools/inject.js path/to/export --check
```

To let event sheets react to player preferences, define scene or game
variables named `AccessibilityReducedMotion` and
`AccessibilityHighContrast` in the GDevelop project. The layer sets
them to 1 or 0 whenever settings change. The demo game uses
`AccessibilityReducedMotion` to stop its orb pulse animation.

The controller returned by `init` exposes `announce(text, priority)`,
`focusGame()`, `remap(actionId, code)`, `setSetting(key, value)`,
`getSettings()`, `resetSettings()`, `pollNow()`, and `destroy()`.
A `gda:settingschange` event is dispatched on the document whenever
settings change.

## Demo game

`demo/` contains "Ice and Fire: Orb Run", a small grid collector:
arrow keys move, Space collects an orb, score and messages live in
GDJS scene variables. `demo/index.html` runs it with the layer;
`demo/baseline.html` runs the identical game without it.

## Honest limits

- The demo fixture is not a byte-for-byte GDevelop export and does
  not redistribute the GDJS runtime. `demo/gd.js` is a minimal
  GDJS-shaped runtime that reproduces the export surface the layer
  depends on: the `gdjs` namespace, `gdjs.projectData` in `data.js`,
  scene code in `code0.js`, a `RuntimeGame` exposed as the global
  `game`, a canvas created in the page, keyboard input bound on the
  document, and scene variables with the GDJS accessor names. The
  layer itself only uses that surface plus standard DOM APIs, and
  the injector targets a real export folder, but the layer has not
  been run against a full GDJS runtime export in this release. That
  verification is the first item for v1.1.0.
- Announcements cover variables and scene names the developer
  configures. The layer cannot infer the meaning of unconfigured
  canvas content, so it does not make arbitrary sprite text readable.
- Reduced motion stops DOM animation through CSS and signals the
  game through a variable. It cannot stop canvas animation inside a
  game that ignores the variable.
- High contrast is a canvas filter. It improves luminance separation;
  it is not a recoloring of game art.
- Keyboard translation covers the keys in the built-in table (arrows,
  Space, Enter, Escape, modifiers, letters, digits). Other keys pass
  through with their `code` as the key value.
- Screen reader behavior was verified through live region content in
  tests and recordings, not with a human screen reader session.
  NVDA, JAWS, and VoiceOver passes remain open verification.

## Development

```sh
npm install
npm test          # 11 tests, jsdom
npm run record    # re-record the proof clips (needs Chromium)
```

## License

MIT. Copyright (c) 2026 Aries Drake Hilton (Frozen In Flames).
GDevelop is a trademark of its respective owners; this project is an
independent accessibility layer and is not affiliated with or
endorsed by the GDevelop project.
