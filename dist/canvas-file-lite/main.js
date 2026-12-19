"use strict";

// src/main.ts
var import_obsidian2 = require("obsidian");

// src/card.ts
var import_obsidian = require("obsidian");

// src/wrap.ts
function wrap(target, key, make, undo) {
  const own = Object.prototype.hasOwnProperty.call(target, key);
  const original = target[key];
  let invoke = make(original);
  const wrapper = function(...args) {
    return invoke.apply(this, args);
  };
  target[key] = wrapper;
  undo.push(() => {
    invoke = original;
    if (target[key] !== wrapper) return;
    if (own) target[key] = original;
    else Reflect.deleteProperty(target, key);
  });
}

// src/card.ts
var FileTitle = class {
  constructor() {
    this.data = "";
  }
  unload() {
  }
};
function markdown(node) {
  return node.file?.extension === "md" && !node.file.deleted;
}
function counts(canvas) {
  let files = 0, titles = 0, bodies = 0, editing = 0, texts = 0;
  for (const n of canvas.nodes.values()) {
    if (markdown(n)) {
      files++;
      if (n.child instanceof FileTitle) titles++;
      if (n.child?.previewMode || n.child?.editMode) bodies++;
      if (n.child?.editMode) editing++;
    } else if (typeof n.setText === "function" && n.getData().type === "text") texts++;
  }
  return { files, titles, bodies, editing, texts };
}
var Card = class {
  constructor(node) {
    this.node = node;
    this.title = new FileTitle();
    this.undo = [];
    this.pending = null;
    this.disabled = false;
    this.saving = null;
    const hook = (key, make) => wrap(node, key, make, this.undo);
    hook("render", (next) => (...args) => {
      const light = this.idle();
      if (light) {
        if (node.child && node.child !== this.title) node.unloadChild();
        this.title.data = node.file.basename;
        node.child = this.title;
      } else if (node.child === this.title) {
        node.child = null;
      }
      node.nodeEl.classList.toggle("cfl-title", light);
      return next.apply(node, args);
    });
    hook("updateBreakpoint", (next) => (...args) => {
      if (this.idle()) return node.unmountContent();
      return next.apply(node, args);
    });
    hook("isEditable", (next) => () => markdown(node) || next.call(node));
    hook("startEditing", (next) => (...args) => {
      if (this.pending) return;
      if (!this.idle()) return next.apply(node, args);
      if (node.canvas.readonly || node.destroyed) return;
      if (!node.initialized) node.render();
      return this.edit(next);
    });
    hook("unloadChild", (next) => (...args) => {
      this.pending = null;
      return next.apply(node, args);
    });
    hook("blur", (next) => (...args) => {
      this.pending = null;
      const result = next.apply(node, args);
      if (markdown(node) && !node.destroyed && node.child !== this.title) {
        const write = node.child?.savePromise;
        if (write) {
          this.saving = write;
          const settled = () => {
            if (this.saving === write) this.saving = null;
          };
          write.then(settled, settled);
        }
        node.render();
      }
      return result;
    });
    hook("showMenu", (next) => (menu, ...args) => {
      const result = next.call(node, menu, ...args);
      if (this.idle() && !node.canvas.readonly) {
        menu.addItem((item) => item.setSection("canvas").setTitle("\u7F16\u8F91").setIcon("lucide-edit").onClick(() => node.startEditing()));
      }
      return result;
    });
    let labelDown = null;
    const rememberPress = (event) => {
      labelDown = node.labelEl?.contains(event.target) ? [event.clientX, event.clientY] : null;
    };
    const openLabel = (event) => {
      const start = labelDown;
      labelDown = null;
      if (event.button !== 0 || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !markdown(node) || !node.labelEl?.contains(event.target) || typeof node.openInLeaf !== "function") return;
      if (start && Math.hypot(event.clientX - start[0], event.clientY - start[1]) >= 5) return;
      event.preventDefault();
      event.stopPropagation();
      node.openInLeaf(false);
    };
    const onDoubleClick = (event) => {
      if (event.button !== 0 || event.defaultPrevented || node.canvas.readonly || !node.containerEl?.contains(event.target) || !this.idle()) return;
      event.preventDefault();
      node.startEditing();
    };
    const capture = { capture: true };
    for (const [type, handler] of [["pointerdown", rememberPress], ["click", openLabel], ["dblclick", onDoubleClick]]) {
      node.nodeEl.addEventListener(type, handler, capture);
      this.undo.push(() => node.nodeEl.removeEventListener(type, handler, capture));
    }
    if (node.initialized && markdown(node) && !node.isEditing) node.render();
  }
  idle() {
    const n = this.node;
    return markdown(n) && !n.isEditing && !n.child?.editMode && !this.pending;
  }
  async edit(nativeStart) {
    const n = this.node, file = n.file, subpath = n.subpath;
    const ticket = {};
    this.pending = ticket;
    const current = () => this.pending === ticket && !this.disabled && !n.destroyed && n.file === file && n.subpath === subpath && !n.canvas.readonly && n.canvas.selection.has(n);
    try {
      n.canvas.selectOnly(n);
      if (this.saving) await this.saving;
      if (!current()) return;
      const create = n.app.embedRegistry.getEmbedCreator(file);
      if (!create) throw new Error("Markdown embed unavailable");
      n.child = null;
      n.contentEl.replaceChildren();
      const child = create({
        app: n.app,
        containerEl: n.contentEl,
        sourcePath: n.canvas.view.file?.path ?? "",
        linktext: n.filePath + subpath,
        depth: 1
      }, file, subpath);
      n.child = child;
      child.useLocalPropertiesFoldState = true;
      child.editable = true;
      child.useIframe = true;
      child.requestEdit = () => n.startEditing();
      n.contentEl.classList.add("is-loaded");
      child.load();
      await child.loadFile();
      if (!current() || n.child !== child) return;
      const preview = child.showPreview;
      child.showPreview = function(save, ...args) {
        this.showPreview = preview;
        if (save && this.editMode && !this.dirty && this.text === this.lastSavedData && this.editMode.cm.state.doc.toString() === this.text.replace(/\r\n?/g, "\n")) {
          save = false;
        }
        return preview.call(this, save, ...args);
      };
      n.nodeEl.classList.remove("cfl-title");
      n.mountContent();
      n.onFileFocus();
      nativeStart.call(n);
    } catch (error) {
      if (this.pending === ticket && !n.destroyed) {
        console.error("Canvas File Lite", error);
        new import_obsidian.Notice("\u65E0\u6CD5\u6253\u5F00\u767D\u677F\u7B14\u8BB0\uFF0C\u8BF7\u5728\u6807\u7B7E\u9875\u4E2D\u6253\u5F00\u6587\u4EF6\u3002");
      }
    } finally {
      if (this.pending === ticket) {
        this.pending = null;
        if (!this.disabled && !n.destroyed && !n.isEditing) n.render();
      }
    }
  }
  restore() {
    this.disabled = true;
    this.pending = null;
    this.undo.reverse().forEach((fn) => fn());
    const n = this.node;
    n.nodeEl.classList.remove("cfl-title");
    if (n.child === this.title) n.child = null;
    if (n.initialized && !n.destroyed && markdown(n)) n.canvas.markDirty(n);
  }
};

// src/canvas.ts
function isFileNode(node) {
  const candidate = node;
  if (!candidate.nodeEl || typeof candidate.setFilePath !== "function") return false;
  const methods = [
    "render",
    "unmountContent",
    "mountContent",
    "updateBreakpoint",
    "isEditable",
    "startEditing",
    "blur",
    "showMenu",
    "unloadChild",
    "onFileFocus"
  ];
  return methods.every((key) => typeof candidate[key] === "function");
}

// src/main.ts
var CanvasFileLite = class extends import_obsidian2.Plugin {
  constructor() {
    super(...arguments);
    this.stopped = false;
  }
  onload() {
    this.stopped = false;
    this.boards = /* @__PURE__ */ new WeakMap();
    this.undo = [];
    const registry = this.app.viewRegistry;
    const plugin = this;
    if (typeof registry?.getViewCreatorByType === "function") {
      wrap(registry, "getViewCreatorByType", (next) => function(type, ...args) {
        const create = next.call(this, type, ...args);
        if (type !== "canvas" || !create) return create;
        return function(...params) {
          const view = create.apply(this, params);
          plugin.attach(view.canvas);
          return view;
        };
      }, this.undo);
    }
    const scan = () => {
      for (const leaf of this.app.workspace.getLeavesOfType("canvas")) this.attach(leaf.view.canvas);
    };
    scan();
    this.registerEvent(this.app.workspace.on("layout-change", scan));
    this.app.workspace.onLayoutReady(scan);
    this.addCommand({
      id: "inspect",
      name: "\u67E5\u770B\u5F53\u524D\u767D\u677F\u52A0\u8F7D\u7EDF\u8BA1",
      checkCallback: (checking) => {
        const canvas = this.app.workspace.activeLeaf?.view?.canvas;
        if (!canvas?.nodes) return false;
        if (!checking) {
          const s = counts(canvas);
          new import_obsidian2.Notice("\u6587\u4EF6 " + s.files + "\u3000\u4EC5\u6807\u9898 " + s.titles + "\u3000\u6B63\u6587\u89C6\u56FE " + s.bodies + "\u3000\u7F16\u8F91\u4E2D " + s.editing + "\u3000\u6587\u672C " + s.texts, 7500);
        }
        return true;
      }
    });
  }
  attach(canvas) {
    if (this.stopped || !canvas?.nodes || this.boards.has(canvas) || typeof canvas.addNode !== "function") return;
    const cards = /* @__PURE__ */ new WeakMap(), undo = [];
    this.boards.set(canvas, { cards, undo });
    const attachNode = (node) => {
      if (!cards.has(node) && isFileNode(node)) cards.set(node, new Card(node));
    };
    wrap(canvas, "addNode", (next) => function(node, ...args) {
      const result = next.call(this, node, ...args);
      attachNode(node);
      return result;
    }, undo);
    for (const node of canvas.nodes.values()) attachNode(node);
  }
  onunload() {
    this.stopped = true;
    this.undo.reverse().forEach((fn) => fn());
    for (const leaf of this.app.workspace.getLeavesOfType("canvas")) {
      const canvas = leaf.view.canvas;
      if (!canvas) continue;
      const state = this.boards.get(canvas);
      if (!state) continue;
      state.undo.reverse().forEach((fn) => fn());
      for (const node of canvas.nodes.values()) state.cards.get(node)?.restore();
    }
  }
};
module.exports = CanvasFileLite;
