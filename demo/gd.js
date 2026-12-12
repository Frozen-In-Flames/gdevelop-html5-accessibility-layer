/*
 * Minimal GDJS-shaped runtime fixture.
 *
 * This file is NOT the GDevelop runtime. It reproduces only the surface
 * of a GDevelop HTML5 export that the accessibility layer and the demo
 * game depend on: the gdjs namespace, gdjs.projectData from data.js,
 * scene code in code0.js, a RuntimeGame exposed as the global `game`,
 * a canvas created in the page, keyboard input bound on the document,
 * and scene variables with getAsNumber/setNumber/getAsString/setString.
 * It exists so the layer can be proven end to end without redistributing
 * the full GDJS runtime. See README.md, "Honest limits".
 */
var gdjs = gdjs || {};

gdjs.Variable = function (value) {
  this._value = typeof value === "number" ? value : 0;
  this._str = typeof value === "string" ? value : "";
  this._type = typeof value === "string" ? "string" : "number";
};
gdjs.Variable.prototype.getAsNumber = function () { return this._value; };
gdjs.Variable.prototype.setNumber = function (value) {
  this._value = value; this._type = "number";
};
gdjs.Variable.prototype.getAsString = function () {
  return this._type === "string" ? this._str : String(this._value);
};
gdjs.Variable.prototype.setString = function (value) {
  this._str = String(value); this._type = "string";
};
gdjs.Variable.prototype.getType = function () { return this._type; };

gdjs.VariablesContainer = function (initial) {
  this._variables = {};
  var self = this;
  Object.keys(initial || {}).forEach(function (name) {
    self._variables[name] = new gdjs.Variable(initial[name]);
  });
};
gdjs.VariablesContainer.prototype.has = function (name) {
  return Object.prototype.hasOwnProperty.call(this._variables, name);
};
gdjs.VariablesContainer.prototype.get = function (name) {
  if (!this.has(name)) this._variables[name] = new gdjs.Variable(0);
  return this._variables[name];
};

gdjs.RuntimeScene = function (name, variables) {
  this._name = name;
  this._variables = new gdjs.VariablesContainer(variables);
};
gdjs.RuntimeScene.prototype.getName = function () { return this._name; };
gdjs.RuntimeScene.prototype.getVariables = function () { return this._variables; };

gdjs.RuntimeGame = function (projectData, options) {
  this._projectData = projectData || {};
  this._options = options || {};
  this._variables = new gdjs.VariablesContainer(
    this._projectData.variables || {});
  var layout = (this._projectData.layouts || [])[0] || {};
  this._scene = new gdjs.RuntimeScene(
    layout.name || "Scene", layout.variables || {});
  this._canvas = null;
};
gdjs.RuntimeGame.prototype.getVariables = function () { return this._variables; };
gdjs.RuntimeGame.prototype.getSceneStack = function () {
  var scene = this._scene;
  return { getCurrentScene: function () { return scene; } };
};
gdjs.RuntimeGame.prototype.getRenderer = function () {
  var game = this;
  return {
    createStandardCanvas: function (parent) {
      var area = document.createElement("div");
      area.id = "canvasArea";
      var canvas = document.createElement("canvas");
      canvas.width = game._projectData.windowWidth || 800;
      canvas.height = game._projectData.windowHeight || 450;
      canvas.style.maxWidth = "100%";
      canvas.style.background = "#101828";
      area.appendChild(canvas);
      parent.appendChild(area);
      game._canvas = canvas;
      return canvas;
    },
    bindStandardEvents: function () {
      /* GDJS binds keyboard input on the document. The demo scene code
         in code0.js registers its document key listeners the same way. */
    }
  };
};
gdjs.RuntimeGame.prototype.loadAllAssets = function (onComplete) {
  if (onComplete) onComplete();
};
gdjs.RuntimeGame.prototype.startGameLoop = function () {
  if (gdjs.MainCode && gdjs.MainCode.start) gdjs.MainCode.start(this);
};
