/*
 * Scene code for the demo game, in the position code0.js occupies in a
 * GDevelop HTML5 export (one generated file per scene). The game is a
 * small grid collector: arrow keys move the player, Space collects an
 * orb on the player's cell. All state lives in GDJS scene variables,
 * which is what the accessibility layer announces.
 */
gdjs.MainCode = (function () {
  var COLS = 8, ROWS = 5;
  var orbs = [
    { x: 3, y: 2, taken: false },
    { x: 5, y: 1, taken: false },
    { x: 6, y: 3, taken: false }
  ];
  var game = null;
  var startedAt = Date.now();

  function vars() { return game.getSceneStack().getCurrentScene().getVariables(); }
  function num(name) { return vars().get(name).getAsNumber(); }
  function setNum(name, value) { vars().get(name).setNumber(value); }
  function setMessage(text) { vars().get("Message").setString(text); }

  function onKeyDown(event) {
    var x = num("PlayerX"), y = num("PlayerY");
    var code = event.code || event.key;
    if (code === "ArrowLeft") x = Math.max(0, x - 1);
    else if (code === "ArrowRight") x = Math.min(COLS - 1, x + 1);
    else if (code === "ArrowUp") y = Math.max(0, y - 1);
    else if (code === "ArrowDown") y = Math.min(ROWS - 1, y + 1);
    else if (code === "Space" || code === " ") {
      collect(x, y);
      draw();
      return;
    } else {
      return;
    }
    setNum("PlayerX", x);
    setNum("PlayerY", y);
    draw();
  }

  function collect(x, y) {
    for (var i = 0; i < orbs.length; i++) {
      if (!orbs[i].taken && orbs[i].x === x && orbs[i].y === y) {
        orbs[i].taken = true;
        setNum("Score", num("Score") + 10);
        setNum("OrbsLeft", num("OrbsLeft") - 1);
        setMessage(num("OrbsLeft") === 0
          ? "All orbs collected. You win."
          : "Orb collected. " + num("OrbsLeft") + " remaining.");
        return;
      }
    }
    setMessage("No orb on this cell.");
  }

  function draw() {
    if (!game || !game._canvas) return;
    var ctx = null;
    try { ctx = game._canvas.getContext("2d"); } catch (e) {}
    if (!ctx) return;
    var w = game._canvas.width, h = game._canvas.height;
    var cw = w / COLS, ch = (h - 60) / ROWS;
    var reduced = num("AccessibilityReducedMotion") === 1;
    var t = reduced ? 0 : (Date.now() - startedAt) / 1000;
    ctx.fillStyle = "#101828";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#2b3a55";
    for (var gx = 0; gx <= COLS; gx++) {
      ctx.beginPath(); ctx.moveTo(gx * cw, 60); ctx.lineTo(gx * cw, h); ctx.stroke();
    }
    for (var gy = 0; gy <= ROWS; gy++) {
      ctx.beginPath(); ctx.moveTo(0, 60 + gy * ch); ctx.lineTo(w, 60 + gy * ch); ctx.stroke();
    }
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 26px system-ui, sans-serif";
    ctx.fillText("Ice and Fire: Orb Run", 20, 36);
    ctx.font = "20px system-ui, sans-serif";
    ctx.fillText("Score: " + num("Score") + "   Orbs left: " + num("OrbsLeft"), 470, 36);
    orbs.forEach(function (orb, i) {
      if (orb.taken) return;
      var pulse = reduced ? 0 : Math.sin(t * 3 + i) * 4;
      ctx.fillStyle = i % 2 ? "#7dd3fc" : "#fda4af";
      ctx.beginPath();
      ctx.arc(orb.x * cw + cw / 2, 60 + orb.y * ch + ch / 2, 18 + pulse, 0, Math.PI * 2);
      ctx.fill();
    });
    var px = num("PlayerX") * cw, py = 60 + num("PlayerY") * ch;
    ctx.fillStyle = "#facc15";
    ctx.fillRect(px + 14, py + 10, cw - 28, ch - 20);
    ctx.fillStyle = "#111827";
    ctx.font = "bold 18px system-ui, sans-serif";
    ctx.fillText("YOU", px + cw / 2 - 20, py + ch / 2 + 6);
  }

  function loop() {
    draw();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(loop);
  }

  return {
    start: function (runtimeGame) {
      game = runtimeGame;
      document.addEventListener("keydown", onKeyDown);
      draw();
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(loop);
    },
    _state: function () {
      return {
        playerX: num("PlayerX"), playerY: num("PlayerY"),
        score: num("Score"), orbsLeft: num("OrbsLeft"),
        message: vars().get("Message").getAsString()
      };
    }
  };
})();
