#!/usr/bin/env node
/*
 * Inject the accessibility layer into a GDevelop HTML5 export folder.
 *
 * Usage:
 *   node tools/inject.js <export-folder> [--game-name "My Game"]
 *                        [--variables Score,Health] [--check]
 *
 * Copies gdevelop-accessibility.js and .css next to the export's
 * index.html and inserts the stylesheet link, script tag, and an init
 * call before </body>. Idempotent: a second run changes nothing.
 * The original index.html is preserved as index.html.gda-backup on
 * first injection. With --check, nothing is written; the exit code is
 * 0 when the layer is present and 1 when it is not.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const MARKER = "gdevelop-accessibility.js";

function inject(exportDir, opts) {
  opts = opts || {};
  const indexPath = path.join(exportDir, "index.html");
  if (!fs.existsSync(indexPath)) {
    throw new Error("No index.html in " + exportDir +
      ". Point this at a GDevelop HTML5 export folder.");
  }
  let html = fs.readFileSync(indexPath, "utf8");
  const already = html.includes(MARKER);
  if (opts.check) return { alreadyInjected: already, changed: false };
  if (already) return { alreadyInjected: true, changed: false };

  const srcDir = path.join(__dirname, "..", "src");
  for (const file of ["gdevelop-accessibility.js", "gdevelop-accessibility.css"]) {
    fs.copyFileSync(path.join(srcDir, file), path.join(exportDir, file));
  }
  const backupPath = indexPath + ".gda-backup";
  if (!fs.existsSync(backupPath)) fs.copyFileSync(indexPath, backupPath);

  const variables = (opts.variables || ["Score"]).map((name) =>
    '      { name: ' + JSON.stringify(name) +
    ', label: ' + JSON.stringify(name) + " }").join(",\n");
  const initScript = [
    '<link rel="stylesheet" href="gdevelop-accessibility.css">',
    '<script src="gdevelop-accessibility.js"></script>',
    "<script>",
    "  window.accessibility = GDevelopAccessibility.init({",
    "    gameName: " + JSON.stringify(opts.gameName || "Game") + ",",
    "    variables: [",
    variables,
    "    ]",
    "  });",
    "</script>"
  ].join("\n");

  if (/<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, initScript + "\n</body>");
  } else {
    html += "\n" + initScript + "\n";
  }
  fs.writeFileSync(indexPath, html);
  return { alreadyInjected: false, changed: true, backup: backupPath };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith("--") &&
    a !== (args[args.indexOf("--game-name") + 1]) &&
    a !== (args[args.indexOf("--variables") + 1]));
  const valueOf = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  if (!dir) {
    console.error("Usage: node tools/inject.js <export-folder> " +
      '[--game-name "My Game"] [--variables Score,Health] [--check]');
    process.exit(2);
  }
  const result = inject(dir, {
    check: args.includes("--check"),
    gameName: valueOf("--game-name"),
    variables: (valueOf("--variables") || "Score").split(",").map((s) => s.trim()).filter(Boolean)
  });
  console.log(JSON.stringify(result));
  if (args.includes("--check") && !result.alreadyInjected) process.exit(1);
}

module.exports = { inject };
