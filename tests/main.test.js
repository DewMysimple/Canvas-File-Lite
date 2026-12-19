const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const vm = require("node:vm");
const path = require("node:path");

// Minimal Canvas contract. Integration on the real desktop build is also required.
const ctx = {
  module: {}, console, crypto, queueMicrotask,
  setTimeout: (...args) => setTimeout(...args),
  clearTimeout: timer => clearTimeout(timer),
  require(name) {
    if (name === "fs" || name === "path") return require(name);
    assert.equal(name, "obsidian");
    return { Plugin: class {}, Notice: class {}, Modal: class {}, SuggestModal: class {}, PluginSettingTab: class {} };
  }
};
// Bundle the working tree so tests catch changes before dist is regenerated.
const { outputFiles } = buildSync({
  absWorkingDir: path.join(__dirname, ".."),
  entryPoints: ["src/main.ts"], bundle: true, external: ["obsidian", "electron", "fs", "path"],
  format: "cjs", target: "es2020", write: false,
});
vm.runInNewContext(outputFiles[0].text, ctx);
const Plugin = ctx.module.exports;
function loadModule(entry, overrides = {}) {
  const bundle = buildSync({
    absWorkingDir: path.join(__dirname, ".."),
    entryPoints: [entry], bundle: true, external: ["obsidian", "electron", "fs", "path"],
    format: "cjs", target: "es2020", write: false,
  });
  const core = { ...ctx, ...overrides, module: {} };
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

test("1.1 settings and shortcuts survive upgrade, new options have safe defaults", async () => {
  const before={click:"open",labelClick:"select",target:"current",cards:{'["Board.canvas","n"]':"summary"}};
  const {plugin,commands,calls}=await setup(before);
  const p=plugin.prefs;
  assert.equal(p.click,"open");
  assert.equal(p.labelClick,"select");
  assert.equal(p.createAction,"open");
  assert.equal(p.createTarget,"tab");
  assert.equal(p.createLocation,"native");
  assert.equal(p.shiftAction,"text");
  assert.equal(calls.saved,undefined);
  plugin.change({createAction:"only",createWidth:-12,createHeight:8000,createFolder:"course"});
  commands["preset-fast"].callback();
  await plugin.saving;
  assert.equal(p.activePreset,"fast");
  assert.equal(p.createAction,"only");
  assert.equal(p.createWidth,100);
  assert.equal(p.createHeight,2000);
  assert.equal(p.createFolder,"course");
  assert.deepEqual(Object.entries(p.cards),Object.entries(before.cards));
});

test("two vaults share templates but not live settings or card overrides, reject stale updates", t => {
  const {PresetLibrary,snapshot,fromJSON,toJSON}=loadModule("src/presets.ts");
  const {preferences}=loadModule("src/options.ts");
  const fs=require("fs"),dir=fs.mkdtempSync(path.join(require("os").tmpdir(),"dewcanvas-share-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const a=new PresetLibrary(dir),b=new PresetLibrary(dir);
  const ca={'["Board.canvas","a"]':"always"},cb={'["Board.canvas","b"]':"title"};
  const x=preferences({click:"open",cards:ca,activePreset:"fast",createFolder:"书",createAction:"edit"});
  const y=preferences({cards:cb});
  const added=a.save(undefined,{name:" 日常 ",values:snapshot(x)});
  assert.equal(added.name,"日常");
  assert.equal(y.click,"select");
  const remote=b.read()[0];
  const serialized=toJSON(remote);
  assert.equal(serialized.includes("activePreset"),false);
  assert.equal(serialized.includes("cards"),false);
  assert.equal(serialized.includes("Board.canvas"),false);
  Object.assign(y,remote.values,{activePreset:remote.id});
  assert.equal(y.click,"open");
  assert.equal(y.createFolder,"书");
  assert.deepEqual(Object.entries(y.cards),Object.entries(cb));
  const next=a.save(added,{name:"刷题",values:{...added.values,click:"select"}});
  assert.equal(y.click,"open");
  assert.equal(b.read()[0].values.click,"select");
  assert.throws(()=>b.save(remote),/其他仓库/);
  assert.throws(()=>b.save(undefined,{name:"刷题",values:remote.values}),/同名/);
  assert.throws(()=>b.save(undefined,{name:"默认",values:remote.values}),/同名/);
  const copy=b.save(undefined,fromJSON(serialized));
  assert.notEqual(copy.id,remote.id);
  assert.deepEqual(copy.values,remote.values);
  a.save(next);
  assert.equal(b.read().length,1);
  assert.equal(b.read()[0].id,copy.id);
  assert.throws(()=>fromJSON("{}"),/JSON/);
  assert.throws(()=>fromJSON(serialized.replace('"edit"','"bogus"')),/无效/);
  const file=path.join(dir,"dewcanvas-presets.json");
  fs.writeFileSync(file,"broken");
  assert.throws(()=>a.save(undefined,fromJSON(serialized)));
  assert.equal(fs.readFileSync(file,"utf8"),"broken");
});

function creationFixture(patch={}) {
  const {installCreation}=loadModule("src/creation.ts");
  const {preferences}=loadModule("src/options.ts");
  const prefs=preferences({createType:"new",createAction:"only",...patch});
  const wrapperEl=new EventTarget(),notes=[],cards=[],opens=[];
  const folder={path:"course"},root={path:"/"};
  const app={
    vault:{getRoot:()=>root,getFolderByPath:p=>p==="course"?folder:null},
    fileManager:{getNewFileParent:path=>({path:"native/"+path}),async createNewMarkdownFile(parent){
      const file={parent};notes.push(file);return file;
    }},
    workspace:{getLeaf(...where){return {openFile:f=>opens.push({where,f})}}}
  };
  const board={wrapperEl,view:{app,file:{path:"book/A.canvas",parent:{path:"book"}}},
    config:{defaultFileNodeDimensions:{width:420,height:350}},
    posFromEvt:e=>({x:e.clientX*2,y:e.clientY*2}),
    createFileNode(data){const n={...data,render(){},startEditing(){this.edit=true}};cards.push(n);return n;}
  };
  let active=true;
  const stop=installCreation(board,prefs,()=>active);
  function fire(options={}) {
    return wrapperEl.dispatchEvent(Object.assign(new Event("dblclick",{cancelable:true}),{button:0,clientX:11,clientY:36},options));
  }
  return {app,board,prefs,notes,cards,opens,fire,stop,disable:()=>{active=false}};
}

test("double-click respects blank target, read-only, drag, modifiers, Shift text, exclusions and cleanup",async()=>{
  const x=creationFixture();
  for(const opt of [{button:1},{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true}]) assert.equal(x.fire(opt),true);
  x.board.readonly=true;assert.equal(x.fire(),true);
  x.board.readonly=false;x.board.isDragging=true;assert.equal(x.fire(),true);
  x.board.isDragging=false;x.prefs.createEnabled=false;assert.equal(x.fire(),true);
  x.prefs.createEnabled=true;x.prefs.shiftAction="none";assert.equal(x.fire({shiftKey:true}),false);
  x.disable();assert.equal(x.fire(),true);
  x.stop();
  const y=creationFixture();y.stop();assert.equal(y.fire(),true);
  await tick();assert.equal(y.notes.length+x.notes.length,0);
});

test("a double-click inside a card or control must not create files",async()=>{
  const {installCreation}=loadModule("src/creation.ts");
  const x=creationFixture();
  let double;
  const el={addEventListener:(_,fn)=>{double=fn},removeEventListener(){}};
  x.board.wrapperEl=el;
  installCreation(x.board,x.prefs,()=>true);
  double({target:{parentElement:el},button:0});
  await tick();
  assert.equal(x.notes.length,0);
});

test("JSON export and import through the desktop file dialog contract, including cancel",async t=>{
  const fs=require("fs"),dir=fs.mkdtempSync(path.join(require("os").tmpdir(),"dewcanvas-json-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let filename;
  const dialog={
    async showSaveDialog({defaultPath}) {
      filename=path.join(dir,defaultPath);
      return {filePath:filename};
    },
    async showOpenDialog(){return {filePaths:filename?[filename]:[]}}
  };
  const api=loadModule("src/presets.ts",{
    require:n=>n==="electron"?{remote:{dialog}}:ctx.require(n)
  });
  assert.equal(await api.importPreset(),undefined);
  const values=api.snapshot({click:"edit",createAction:"only",cards:{'["private","id"]':"summary"}});
  await api.exportPreset({id:"user-01",name:"阅读/白板",values});
  assert.equal(path.basename(filename),"DewCanvas-阅读_白板.json");
  const imported=await api.importPreset();
  assert.deepEqual(imported.values,values);
  assert.equal(imported.name,"阅读/白板");
  assert.equal(fs.readFileSync(filename,"utf8").includes("private"),false);
});

test("native untitled name, pointer location, independent actions and dimensions", async()=>{
  const x=creationFixture({click:"edit"});
  assert.equal(x.fire(),false);
  x.fire();await tick();
  assert.equal(x.notes.length,1);
  assert.equal(x.notes[0].parent.path,"native/book/A.canvas");
  assert.equal(x.cards[0].edit,undefined);
  assert.equal(x.cards[0].pos.x,22);
  assert.equal(x.cards[0].pos.y,72);
  assert.equal(x.cards[0].size,undefined);
  Object.assign(x.prefs,{createLocation:"board",customWidth:true,createWidth:500,shiftAction:"edit"});
  x.fire({shiftKey:true});await tick();
  assert.equal(x.notes[1].parent.path,"book");
  assert.equal(x.cards[1].edit,true);
  assert.equal(x.cards[1].size.height,350);
  assert.equal(x.cards[1].size.width,500);
  Object.assign(x.prefs,{createLocation:"folder",createFolder:"course",createAction:"open"});
  for(const target of ["current","tab","split","window"]){x.prefs.createTarget=target;x.fire();await tick()}
  assert.equal(x.notes[2].parent.path,"course");
  assert.deepEqual(x.opens.map(o=>o.where),[[false],["tab"],["split","vertical"],["window"]]);
});

test("invalid destinations, closed boards and stale file creations never add a card to another canvas",async()=>{
  const x=creationFixture({createLocation:"folder"});
  for(const folder of ["","..","../other","/absolute","C:/other","missing"]){
    x.prefs.createFolder=folder;x.fire();await tick();
  }
  assert.equal(x.notes.length,0);
  x.prefs.createFolder="/";
  x.fire();x.board.view.file={path:"book/B.canvas"};await tick();
  assert.equal(x.notes[0].parent.path,"/");
  x.fire();x.stop();await tick();
  assert.equal(x.notes.length,2);
  assert.equal(x.cards.length,0);
});

test("2.0 settings upgrade keeps both trigger actions and makes the new chooser the default", async () => {
  const { plugin, calls } = await setup({ createAction: "edit", shiftAction: "open",
    createLocation: "folder", createFolder: "Course", createEnabled: false, click: "open" });
  const p = plugin.prefs;
  assert.equal(p.createEnabled, false);
  assert.equal(p.createType, "ask");
  assert.equal(p.shiftAction, "open");
  assert.equal(p.existingAction, "only");
  assert.equal(p.pathMemory, "board");
  assert.equal(p.markdownOnly, false);
  assert.equal(calls.saved, undefined);
  plugin.change({createType: "existing",shiftAction: "ask",existingAction:"edit",markdownOnly:true});
  await plugin.saving;
  const { snapshot, fromJSON, toJSON } = loadModule("src/presets.ts");
  const {values} = fromJSON(toJSON({ name: "示例", values: snapshot(calls.saved) }));
  assert.deepEqual([values.createType,values.shiftAction,values.existingAction,values.markdownOnly,
    values.createAction,values.createFolder,values.click],["existing","ask","edit",true,"edit","Course","open"]);
});

test("path presets share ordered names only, reject stale writes, and never leak local mappings or history", t => {
  const { PathLibrary, resolvePath } = loadModule("src/paths.ts");
  const { snapshot } = loadModule("src/presets.ts");
  const { preferences } = loadModule("src/options.ts");
  const fs = require("fs"), dir = fs.mkdtempSync(path.join(require("os").tmpdir(),"dewcanvas-paths-"));
  t.after(() => fs.rmSync(dir,{ recursive:true,force:true }));
  const a = new PathLibrary(dir), b = new PathLibrary(dir);
  const list = a.save([], [{id:"path-ab",name:"习题",path:"Secret"}, {id:"path-cd",name:"笔记"}]);
  assert.equal(JSON.stringify(b.read()).includes("Secret"), false);
  const pa = preferences({createLocation:"preset",defaultPath:"path-ab",lastPath:"dir:Secret",
    pathFolders:{"path-ab":"Secret"},boardPaths:{"Secret.canvas":"dir:Secret"}});
  const pb = preferences({pathFolders:{"path-ab":"Other"},...snapshot(pa)});
  assert.equal(JSON.stringify(snapshot(pa)).includes("Secret"), false);
  assert.equal(resolvePath(pa,pa.defaultPath,list),"Secret");
  assert.equal(resolvePath(pb,pb.defaultPath,b.read()),"Other");
  assert.throws(()=>a.save(list,[...list,{id:"path-ef",name:"  习题 "}]),/同名/);
  const ordered = b.save(list,[list[1],{...list[0],name:"习题解析"}]);
  assert.throws(()=>a.save(list,[]),/其他仓库/);
  assert.equal(resolvePath(pb,"path-ab",a.read()),"Other");
  b.save(ordered,[ordered[0]]);
  assert.equal(resolvePath(pa,"path-ab",a.read()),undefined);
});

test("board, last and default memory are separate, follow moves, and reset after default changes", async () => {
  const { remember, initialPath, renamePaths } = loadModule("src/paths.ts");
  const { plugin } = await setup({createLocation:"board",pathFolders:{"path-aa":"A/Notes"}});
  const p = plugin.prefs;
  plugin.change(remember(p,"A/One.canvas","dir:A/Notes"));
  assert.equal(initialPath(p,"A/One.canvas"),"dir:A/Notes");
  assert.equal(initialPath(p,"A/Two.canvas"),"board");
  plugin.change({pathMemory:"last"});
  plugin.change(remember(p,"A/One.canvas","path-aa"));
  assert.equal(initialPath(p,"A/Two.canvas"),"path-aa");
  plugin.change({pathMemory:"default"});
  assert.equal(initialPath(p,"A/One.canvas"),"board");
  plugin.change(renamePaths(p,"A","B"));
  plugin.change({pathMemory:"board"});
  assert.equal(initialPath(p,"B/One.canvas"),"dir:B/Notes");
  assert.equal(p.pathFolders["path-aa"],"B/Notes");
  plugin.change({createLocation:"folder",createFolder:"Out"});
  assert.equal(initialPath(p,"B/One.canvas"),"dir:Out");
  assert.equal(p.lastPath,"");
  assert.equal(Object.keys(p.boardPaths).length,0);
});

test("malformed paths never resolve, even from manually changed storage", () => {
  const { preferences } = loadModule("src/options.ts");
  const { resolvePath } = loadModule("src/paths.ts");
  for (const path of ["../up","../","drive:/x","C:\\dir","//","A//B","./n","/root",".","a/.. /b",""]) {
    const p = preferences({pathFolders:{"path-cc":path},lastPath:"dir:"+path});
    assert.equal(p.pathFolders["path-cc"],undefined);
    assert.equal(p.lastPath,"");
    assert.equal(resolvePath(p,"dir:"+path,[]),undefined);
  }
});

test("place a 10-file grid in one save, keeping order, selection, and custom dimensions", () => {
  const {placeFiles} = loadModule("src/creation.ts");
  const files = Array.from({length:10}, (_,i)=>({path:i+".md"}));
  let saves=0, selections=0;
  const canvas={selection:new Set([{}]),createFileNode:data=>data,requestSave(){saves++},
    updateSelection(fn){selections++;fn()}};
  const group=placeFiles(canvas,{customWidth:true,createWidth:280,customHeight:true,createHeight:160},files,{x:-33,y:17});
  assert.equal(saves,1);
  assert.equal(selections,1);
  assert.equal(group.length,10);
  assert.deepEqual([...canvas.selection].map(n=>n.file),files);
  const xs = [...new Set(group.map(n=>n.pos.x))], ys = [...new Set(group.map(n=>n.pos.y))];
  assert.equal(xs.length,4);
  assert.equal(ys.length,3);
  assert.equal((Math.min(...xs)+Math.max(...xs))/2,-33);
  assert.equal((Math.min(...ys)+Math.max(...ys))/2,17);
  assert.ok(xs[1]-xs[0]>280 && ys[1]-ys[0]>160);
  assert.ok(group.every(n=>!n.save&&!n.focus&&n.position==="center"&&n.size.width===280&&n.size.height===160));
});

test("search on empty input prioritizes recent files, can filter Markdown, and distinguishes identical names", () => {
  const {availableFiles,searchFiles}=loadModule("src/file-picker.ts");
  const files = ["A/a.md","B/a.md","C/a.pdf","d.png"].map((path,mtime)=>({
    path,extension:path.split(".").pop(),stat:{mtime}
  }));
  const matched = availableFiles(files,["Closed.md","B/a.md","A/a.md"],false);
  assert.deepEqual(searchFiles(matched,"  ").map(f=>f.path),["B/a.md","A/a.md","d.png","C/a.pdf"]);
  assert.deepEqual(availableFiles(files,[],true).map(f=>f.path),["B/a.md","A/a.md"]);
});

test("existing file picker: cancel, stale selections, changed boards, multiple vs single and teardown", async () => {
  let modal;
  class Modal {
    open() { modal = this; }
    close() { modal = null; this.onClose(); }
  }
  const {installCreation}=loadModule("src/creation.ts",{
    require:n=>n==="obsidian"?{...ctx.require(n),Modal}:ctx.require(n)
  });
  const x=creationFixture({createType:"existing",existingAction:"open"});
  x.stop();
  const files = ["A.md","B.md"].map(path=>({path,extension:"md",stat:{mtime:10}}));
  x.app.vault.getFiles=()=>files;
  x.app.vault.getFileByPath=path=>files.find(f=>f.path===path);
  x.app.workspace.getLastOpenFiles=()=>[];
  const stop=installCreation(x.board,x.prefs,()=>true);
  x.fire();modal.close();await tick();
  x.fire();modal.take([files[0],{...files[1]}]);await tick();
  x.fire();x.board.view.file={path:"another.canvas"};modal.take(files);await tick();
  assert.equal(x.cards.length,0);
  x.fire();modal.take([...files,files[0]]);await tick();
  assert.equal(x.cards.length,2);
  assert.equal(x.opens.length,0);
  x.fire();modal.take([files[1]]);await tick();
  assert.equal(x.opens[0].f,files[1]);
  x.fire();stop();await tick();
  assert.equal(modal,null);
  assert.equal(x.cards.length,3);
  assert.equal(x.notes.length,0);
});
