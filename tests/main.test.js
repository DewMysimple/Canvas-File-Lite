const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const vm = require("node:vm");
const path = require("node:path");

// Minimal Canvas contract. Integration on the real desktop build is also required.
const ctx = {
  module: {}, console, queueMicrotask,
  setTimeout: (...args) => setTimeout(...args),
  clearTimeout: timer => clearTimeout(timer),
  require(name) {
    assert.equal(name, "obsidian");
    return { Plugin: class {}, Notice: class {}, Modal: class {}, PluginSettingTab: class {} };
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
function loadModule(entry) {
  const bundle = buildSync({
    absWorkingDir: path.join(__dirname, ".."),
    entryPoints: [entry], bundle: true, external: ["obsidian"],
    format: "cjs", target: "es2020", write: false,
  });
  const core = { ...ctx, module: {} };
  vm.runInNewContext(bundle.outputFiles[0].text, core);
  return core.module.exports;
}
const classes = { add() {}, toggle() {}, remove() {} };

async function setup(data = null) {
  const calls = { embeds: 0, native: 0, unload: 0, writes: 0 };
  const board = {
    nodes: new Map(), selection: new Set(), view: { file: { path: "course/Board.canvas" } }, scale: 1,
    virtualize() {}, setDragging(b) { this.isDragging=b; }, markViewportChanged() { this.viewportChanged=true; },
    removeNode(n) { this.nodes.delete(n); n.destroyed=true; },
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
    vault: { on() {} },
    workspace: { getLeavesOfType: () => leaves, on() {}, onLayoutReady(cb) { cb(); } },
    viewRegistry: { getViewCreatorByType() { return () => ({ canvas:board }); } },
    embedRegistry: { getEmbedCreator: () => create }
  };
  const commands = {};
  const plugin = Object.assign(new Plugin(), {
    app, registerEvent() {}, addCommand(cmd) { commands[cmd.id]=cmd; }, addSettingTab() {},
    async loadData() { return data; }, async saveData(d) { calls.saved=d; }
  });
  await plugin.onload();
  leaves.push({ view: app.viewRegistry.getViewCreatorByType("canvas")() });

  function add(ext="md") {
    const n = {
      id: "file" + board.nodes.size, app, canvas:board, filePath:"test." + ext, file:{ extension:ext, basename:"test" },
      subpath:"", nodeEl:Object.assign(new EventTarget(),{classList:classes}),
      contentEl:{ classList:classes, replaceChildren() {} },
      render() { this.initialized=true; this.updateBreakpoint(true); if (!this.child) { calls.native++; this.child={previewMode:{}, unload(){}}; } },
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
    board.virtualize();
    n.render();
    return n;
  }
  return {board, calls, add, plugin, commands};
}

test("15 Markdown files stay unmounted through repeated zoom and redraw", async () => {
  const { add, calls } = await setup();
  for (let i=0; i<15; ++i) {
    const n=add();
    for (let j=0; j<20; ++j) { n.updateBreakpoint(j%2===0); n.render(); }
    assert.equal(n.mounted, false);
    assert.equal(n.child.data, "test");
    assert.equal(n.child.previewMode, undefined);
  }
  assert.equal(calls.embeds+calls.native, 0);
});
test("text methods are untouched and non-Markdown attachments keep native rendering", async () => {
  const { board, add, calls } = await setup();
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
test("plain label click opens the current file with its subpath, without creating an embed", async () => {
  const { add, calls, board, plugin } = await setup();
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
test("label drag, modifiers, other buttons, card body and attachments retain native behavior", async () => {
  const { add } = await setup();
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
  const { add, calls } = await setup();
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
  const { board, add, calls }=await setup();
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
  const { add, calls }=await setup();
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
  const { add }=await setup();
  const n=add();
  const open=n.startEditing();
  n.unloadChild();
  n.file={extension:"md", basename:"different"};
  n.render();
  await open;
  assert.equal(n.child.data,"different");
  assert.ok(!n.isEditing);
});
test("unloading restores original methods and native rendering", async () => {
  const { add, calls, plugin }=await setup();
  const n=add();
  plugin.onunload();
  assert.equal(n.mounted,true);
  assert.equal(calls.native,1);
  assert.equal(n.isEditable(),false);
  add();
  assert.equal(calls.native,2);
});

const tick = () => new Promise(resolve => setImmediate(resolve));
test("summary strips frontmatter, uses display text and counts Unicode characters", () => {
  const { excerpt } = loadModule("src/title.ts");
  const body = "---\nprivate: hidden\n---\n# [[Section|正文]]\n[链接](path) **Test**";
  assert.equal(excerpt(body,40),"正文 链接 Test");
  assert.equal(excerpt("🙂中文",2),"🙂中…");
});

test("renaming a board or parent folder moves only that board's override keys", () => {
  const { keyFor, renameCards }=loadModule("src/options.ts");
  const keys = { [keyFor("a/B.canvas","x")]:"zoom", [keyFor("ab/B.canvas","x")]:"always" };
  const moved=renameCards(renameCards(keys,"a","new"),"new/B.canvas","new/C.canvas");
  assert.deepEqual(Object.entries(moved),[[keyFor("new/C.canvas","x"),"zoom"],[keyFor("ab/B.canvas","x"),"always"]]);
});
function body(n) {
  n.containerEl = { contains: () => true };
  return mouseEvents(n);
}
test("single and double actions, navigation targets and disabled double-click", async () => {
  const { add, plugin, calls } = await setup({click:"open"});
  const node=add(), fire=body(node), opened=[];
  node.openInLeaf=where=>opened.push(where);
  for (const target of ["current","tab","split","window"]) {
    plugin.change({target});
    fire("pointerdown");
    fire("click",{detail:1});
    fire("click",{detail:2});
    fire("dblclick");
  }
  assert.deepEqual(opened,[false,"tab","split","window"]);
  plugin.change({click:"select",doubleClick:"open",target:"tab"});
  fire("click");fire("click");fire("dblclick");
  assert.equal(opened.length,5);
  plugin.change({doubleClick:"none"});
  assert.equal(fire("dblclick"),false);
  assert.equal(calls.embeds,0);
  assert.equal(opened.length,5);
  plugin.change({click:"edit"});
  fire("click");
  await tick();
  assert.equal(node.isEditing,true);
  assert.equal(fire("click"),true);
  node.blur();
  assert.equal(node.child.data,"test");
});

test("select and edit using a label, and read-only gestures", async () => {
  const {add, plugin, board, calls} = await setup({labelClick:"select"});
  const n=add(),fire=mouseEvents(n);
  n.labelEl={contains:()=>true};
  assert.equal(fire("click"),true);
  assert.equal(fire("dblclick"),false);
  plugin.change({labelClick:"edit"});
  board.readonly=true;
  fire("click");await tick();
  assert.equal(calls.embeds,0);
  board.readonly=false;
  fire("click");await tick();
  assert.equal(n.isEditing,true);
});

test("body gestures skip modifiers, multi-select, other buttons, and drags even back to origin",async()=>{
  const {add,calls}=await setup({click:"edit"});
  const n=add(),fire=body(n);
  for(const extra of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:2},{button:1}]) {
    fire("pointerdown",extra);
    assert.equal(fire("click",extra),true);
    assert.equal(fire("dblclick",extra),true);
  }
  fire("pointerdown");fire("pointermove",{clientX:35});fire("click");
  assert.equal(calls.embeds,0);
});

test("temporary preview on either gesture, and clicking outside releases it",async()=>{
  const {add,plugin,board}=await setup({click:"preview"});
  const n=add(),fire=body(n);
  for(const type of ["click","dblclick"]){
    if(type==="dblclick")plugin.change({click:"select",doubleClick:"preview"});
    fire(type);
    assert.ok(n.child.previewMode);
    board.selection.clear();board.virtualize();
    assert.equal(n.child.data,"test");
  }
});

test("hover delay, delayed release, cancellation and shutdown", async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const {add,plugin}=await setup({hover:true,hoverDelay:200,releaseDelay:400});
  const n=add(),fire=body(n);
  fire("pointerenter");
  t.mock.timers.tick(190);
  assert.equal(n.child.data,"test");
  fire("pointerleave");
  t.mock.timers.tick(350);
  assert.equal(n.child.data,"test");
  fire("pointerenter");t.mock.timers.tick(205);
  assert.ok(n.child.previewMode);
  fire("pointerleave");t.mock.timers.tick(350);
  assert.ok(n.child.previewMode);
  t.mock.timers.tick(60);
  assert.equal(n.child.data,"test");
  fire("pointerenter");plugin.onunload();t.mock.timers.tick(800);
  assert.ok(n.child.previewMode);
});

test("selected, always, zoom and viewport release or preservation",async()=>{
  const {add,board,plugin}=await setup({markdown:"selected"});
  const n=add();
  assert.equal(n.child.data,"test");
  board.selectOnly(n);board.virtualize();
  assert.ok(n.child.previewMode);
  board.selection.clear();board.virtualize();
  assert.equal(n.child.data,"test");
  plugin.change({markdown:"zoom",threshold:120});
  assert.equal(n.child.data,"test");
  board.scale=1.2;board.virtualize();
  assert.ok(n.child.previewMode);
  n.isAttached=false;board.virtualize();
  assert.equal(n.child.data,"test");
  n.isAttached=true;board.virtualize();
  plugin.change({markdown:"always",offscreen:false});
  n.isAttached=false;board.virtualize();
  assert.ok(n.child.previewMode);
});

test("motion pauses new previews and resume delay is debounced", async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const {add,board}=await setup({markdown:"selected",resumeDelay:200});
  const n=add();
  board.setDragging(true);board.selectOnly(n);board.virtualize();
  t.mock.timers.tick(500);
  assert.equal(n.child.data,"test");
  board.setDragging(false);board.virtualize();
  t.mock.timers.tick(110);
  assert.equal(n.child.data,"test");
  board.markViewportChanged();board.virtualize();
  board.viewportChanged=false;board.virtualize();
  t.mock.timers.tick(150);
  assert.equal(n.child.data,"test");
  t.mock.timers.tick(60);
  assert.ok(n.child.previewMode);
});

test("one slot prioritizes active editor then selection and pinned cards",async()=>{
  const {add,board,plugin}=await setup({markdown:"always",limit:1});
  const a=add(),b=add(),c=add();
  const count=()=>[a,b,c].filter(n=>n.child.previewMode||n.child.editMode).length;
  assert.equal(count(),1);
  plugin.change({cards:{'["course/Board.canvas","file1"]':"always"}});
  assert.equal(count(),1);
  assert.ok(b.child.previewMode);
  board.selectOnly(a);board.virtualize();
  assert.ok(a.child.previewMode);
  await c.startEditing();
  assert.ok(c.child.editMode);
  assert.equal(count(),1);
  board.selection.clear();board.virtualize();
  assert.equal(count(),1);
  c.blur();
  assert.equal(count(),1);
  assert.ok(b.child.previewMode);
});

test("retain edited card until explicitly cleared",async()=>{
  const {add,board,plugin}=await setup({hideAfterEdit:false});
  const n=add();
  await n.startEditing();
  board.selection.clear();n.blur();
  assert.equal(n.child.editMode,null);
  assert.notEqual(n.child.data,"test");
  plugin.change({hideAfterEdit:true});
  assert.equal(n.child.data,"test");
});

test("type policies, paths, exclusions and two IDs for one file",async()=>{
  const {add,board,plugin}=await setup({folders:"course\\sub\ncourse",pdf:"title",image:"title",other:"title",
    cards:{'["course/Board.canvas","file1"]':"always"}});
  const a=add(),b=add(),pdf=add("pdf"),image=add("png"),audio=add("mp3");
  assert.equal(a.child.data,"test");
  assert.ok(b.child.previewMode);
  for(const n of [pdf,image,audio])assert.equal(n.child.data,"test");
  plugin.change({excluded:"course/Board"});
  for(const n of [a,b,pdf,image,audio])assert.ok(n.child.previewMode);
  plugin.change({excluded:"",folders:"cours"});
  assert.ok(a.child.previewMode);
  plugin.change({folders:"",cards:{}});
  assert.equal(b.child.data,"test");
  board.view.file.path="outside/B.canvas";
  plugin.change({folders:"course"});
  assert.ok(a.child.previewMode);
});

test("invalid configuration is bounded and preset commands persist in order",async()=>{
  const {plugin,calls,commands}=await setup({labelClick:"__proto__",target:"else",markdown:"constructor",
    hoverDelay:-100,title:"false",length:80000,customColor:"url(data:)",cards:{"invalid":"open"}});
  const p=plugin.prefs;
  assert.deepEqual([p.labelClick,p.target,p.markdown,p.hoverDelay,p.title,p.length,p.customColor],
    ["open","current","title",100,true,1000,"#7c5cbb"]);
  assert.deepEqual(Object.keys(p.cards),[]);
  const cards={'["course/Board.canvas","file0"]':"title"};
  plugin.change({cards,icon:true});
  for(const [id,mode,action,hover] of [
    ["fast","title","open",false],["read","selected","preview",true],["edit","selected","edit",false],
    ["native","always","select",false],["default","title","select",false]]){
    commands["preset-"+id].callback();
    assert.deepEqual([p.markdown,p.click,p.hover],[mode,action,hover]);
  }
  await plugin.saving;
  assert.equal(calls.saved.click,"select");
  assert.equal(calls.saved.icon,true);
  assert.deepEqual(Object.entries(calls.saved.cards),Object.entries(cards));
});
