const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const vm = require("node:vm");
const path = require("node:path");

// Minimal Canvas contract. Integration on the real desktop build is also required.
const ctx = {
  module: {}, console,
  require(name) {
    assert.equal(name, "obsidian");
    return { Plugin: class {}, Notice: class {} };
  }
};
// Bundle the working tree so tests catch changes before dist is regenerated.
const { outputFiles } = buildSync({
  absWorkingDir: path.join(__dirname, ".."),
  entryPoints: ["src/main.ts"], bundle: true, external: ["obsidian"],
  format: "cjs", target: "es2020", write: false,
});
vm.runInNewContext(outputFiles[0].text, ctx);
const Plugin = ctx.module.exports;
const classes = { add() {}, toggle() {}, remove() {} };

function setup() {
  const calls = { embeds: 0, native: 0, unload: 0, writes: 0 };
  const board = {
    nodes: new Map(), selection: new Set(), view: {},
    selectOnly(n) { this.selection = new Set([n]); },
    addNode(n) { this.nodes.set(n, n); },
    markDirty(n) { n.render(); }
  };
  const leaves = [];
  const create = () => {
    calls.embeds++;
    return {
      lastSavedData: "A\r\nB", text: "A\r\nB",
      load() {}, async loadFile() { await calls.gate; },
      showPreview(save) {
        if (save && this.editMode) calls.writes++;
        this.editMode = null;
      },
      unload() { calls.unload++; }
    };
  };
  const app = {
    workspace: { getLeavesOfType: () => leaves, on() {}, onLayoutReady(cb) { cb(); } },
    viewRegistry: { getViewCreatorByType() { return () => ({ canvas:board }); } },
    embedRegistry: { getEmbedCreator: () => create }
  };
  const plugin = Object.assign(new Plugin(), { app, registerEvent() {}, addCommand() {} });
  plugin.onload();
  leaves.push({ view: app.viewRegistry.getViewCreatorByType("canvas")() });

  function add(ext="md") {
    const n = {
      app, canvas:board, filePath:"test." + ext, file:{ extension:ext, basename:"test" },
      subpath:"", nodeEl:Object.assign(new EventTarget(),{classList:classes}),
      contentEl:{ classList:classes, replaceChildren() {} },
      render() { this.initialized=true; this.updateBreakpoint(true); if (!this.child) calls.native++; },
      updateBreakpoint(value) { this.mounted=value; },
      mountContent() { this.mounted=true; }, unmountContent() { this.mounted=false; },
      setFilePath() {}, isEditable() { return false; }, showMenu() {}, onFileFocus() {},
      startEditing() {
        this.isEditing = true;
        this.child.editMode = { cm:{ state:{ doc:{ toString:()=>"A\nB" } } } };
      },
      blur() { this.isEditing=false; this.child?.showPreview?.(true); },
      unloadChild() { this.child?.unload(); this.child=null; }
    };
    board.addNode(n);
    n.render();
    return n;
  }
  return {board, calls, add, plugin};
}

test("15 Markdown files stay unmounted through repeated zoom and redraw", () => {
  const { add, calls } = setup();
  for (let i=0; i<15; ++i) {
    const n=add();
    for (let j=0; j<20; ++j) { n.updateBreakpoint(j%2===0); n.render(); }
    assert.equal(n.mounted, false);
    assert.equal(n.child.data, "test");
    assert.equal(n.child.previewMode, undefined);
  }
  assert.equal(calls.embeds+calls.native, 0);
});
test("text methods are untouched and non-Markdown attachments keep native rendering", () => {
  const { board, add, calls } = setup();
  const text = Object.freeze({render() {}, updateBreakpoint() {}});
  board.addNode(text);
  const pdf=add("pdf");
  assert.equal(calls.native,1);
  assert.equal(pdf.mounted,true);
});
function mouseEvents(n) {
  return (type, options = {}) => n.nodeEl.dispatchEvent(Object.assign(
    new Event(type, { cancelable: true }), { button: 0, clientX: 25, clientY: 20 }, options));
}
test("plain label click opens the current file with its subpath, without creating an embed", () => {
  const { add, calls, board, plugin } = setup();
  const n = add(), opened = [];
  n.openInLeaf = function (where) { opened.push([where, this.file.basename, this.subpath]); };
  const fire = mouseEvents(n);
  n.labelEl = { contains: () => true };
  fire("pointerdown");
  assert.equal(fire("click"), false);
  board.readonly = true;
  n.file = { extension: "md", basename: "连续型随机变量" };
  n.subpath = "#定义";
  n.render();
  n.labelEl = { contains: () => true };
  fire("click");
  assert.deepEqual(opened, [[false, "test", ""], [false, "连续型随机变量", "#定义"]]);
  assert.equal(calls.embeds + calls.native, 0);
  plugin.onunload();
  assert.equal(fire("click"), true);
  assert.equal(opened.length, 2);
});
test("label drag, modifiers, other buttons, card body and attachments retain native behavior", () => {
  const { add } = setup();
  const n = add();
  let opened = 0;
  n.openInLeaf = () => { opened++; };
  const fire = mouseEvents(n);
  n.labelEl = { contains: () => true };
  fire("pointerdown");
  assert.equal(fire("click", {clientX: 30}), true);
  for (const opt of [{ctrlKey:true}, {metaKey:true}, {altKey:true}, {shiftKey:true}, {button:1}, {button:2}]) {
    assert.equal(fire("click", opt), true);
  }
  n.labelEl = { contains: () => false };
  fire("click");
  n.labelEl = { contains: () => true };
  n.file.extension = "pdf";
  fire("click");
  assert.equal(opened, 0);
});
test("double-clicking a card body loads one editor and leaving it restores the title", async () => {
  const { add, calls } = setup();
  const n = add();
  const fire = mouseEvents(n);
  n.containerEl = { contains: () => true };
  assert.equal(fire("dblclick"), false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(n.isEditing, true);
  assert.equal(calls.embeds, 1);
  n.blur();
  assert.equal(n.child.data, "test");
  assert.equal(calls.unload, 1);
});
test("read only and canceled asynchronous edit never start an editor", async () => {
  const { board, add, calls }=setup();
  const n=add();
  board.readonly=true;
  await n.startEditing();
  assert.equal(calls.embeds,0);
  board.readonly=false;
  const gate=Promise.withResolvers();
  calls.gate=gate.promise;
  const opening=n.startEditing();
  n.startEditing();
  n.blur();
  gate.resolve();
  await opening;
  assert.equal(calls.embeds,1);
  assert.equal(calls.unload,1);
  assert.equal(n.isEditing,false);
  assert.equal(n.mounted,false);
});
test("unchanged CRLF note skips write, modified note saves before unloading", async () => {
  const { add, calls }=setup();
  const n=add();
  await n.startEditing();
  assert.equal(n.isEditing,true);
  n.blur();
  assert.equal(calls.writes,0);
  assert.equal(n.mounted,false);
  await n.startEditing();
  n.child.editMode.cm.state.doc.toString=()=>"C";
  n.blur();
  assert.equal(calls.writes,1);
  assert.equal(calls.unload,2);
  assert.equal(n.child.data,"test");
});
test("source replacement cancels the pending load", async () => {
  const { add }=setup();
  const n=add();
  const open=n.startEditing();
  n.unloadChild();
  n.file={extension:"md", basename:"different"};
  n.render();
  await open;
  assert.equal(n.child.data,"different");
  assert.ok(!n.isEditing);
});
test("unloading restores original methods and native rendering", () => {
  const { add, calls, plugin }=setup();
  const n=add();
  plugin.onunload();
  assert.equal(n.mounted,true);
  assert.equal(calls.native,1);
  assert.equal(n.isEditable(),false);
  add();
  assert.equal(calls.native,2);
});
