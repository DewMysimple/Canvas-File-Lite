"use strict";

// src/main.ts
var import_obsidian4 = require("obsidian");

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

// src/card.ts
var import_obsidian2 = require("obsidian");

// src/gestures.ts
function region(node, event) {
  const target = event.target;
  if (node.labelEl?.contains(target)) return "label";
  if (!node.containerEl?.contains(target) || node.isEditing || node.child?.editMode || target.closest?.("a, button, input, textarea, select, video, audio, iframe, .collapse-indicator, .interactive-child, .pdf-toolbar, [contenteditable=true]")) return null;
  return "body";
}
var modified = (event) => event.button !== 0 || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
function gestures(node, prefs, active, perform, hover, undo) {
  let start;
  let timer;
  let dragged = false;
  const down = (e) => {
    start = { x: e.clientX, y: e.clientY, area: region(node, e) };
    dragged = false;
    clearTimeout(timer);
  };
  const move = (e) => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 5) dragged = true;
  };
  const consume = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const click = (e) => {
    move(e);
    const area = region(node, e);
    const skip = dragged || start && start.area !== area;
    start = void 0;
    if (!active() || !area || skip || modified(e)) return;
    const action = area === "label" ? prefs.labelClick : prefs.click;
    if (action === "select") return;
    if (e.detail > 1 || perform(action)) consume(e);
  };
  const double = (e) => {
    if (!active() || modified(e) || dragged) return;
    const area = region(node, e);
    if (!area) return;
    if (area === "body" && prefs.click === "select") perform(prefs.doubleClick);
    consume(e);
  };
  const enter = (e) => {
    if (!prefs.hover || !active() || e.buttons) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (active() && prefs.hover && !node.canvas.isDragging && !node.isEditing) hover(true);
    }, prefs.hoverDelay);
  };
  const leave = () => {
    clearTimeout(timer);
    hover(false);
  };
  const handlers = {
    pointerdown: down,
    pointermove: move,
    click,
    dblclick: double,
    pointerenter: enter,
    pointerleave: leave,
    pointercancel: leave
  };
  for (const [type, fn] of Object.entries(handlers)) {
    const capture = type !== "pointerenter" && type !== "pointerleave";
    const listener = fn;
    node.nodeEl.addEventListener(type, listener, capture);
    undo.push(() => node.nodeEl.removeEventListener(type, listener, capture));
  }
  undo.push(() => clearTimeout(timer));
}

// src/title.ts
var import_obsidian = require("obsidian");

// src/options.ts
var modes = {
  title: "\u4EC5\u663E\u793A\u6807\u9898",
  summary: "\u6458\u8981\u9884\u89C8",
  selected: "\u9009\u4E2D\u65F6\u663E\u793A\u6B63\u6587",
  zoom: "\u7F29\u653E\u81EA\u9002\u5E94",
  always: "\u59CB\u7EC8\u663E\u793A\u6B63\u6587",
  native: "\u6CBF\u7528\u539F\u751F\u663E\u793A"
};
var actions = { select: "\u4EC5\u9009\u4E2D", open: "\u8DF3\u8F6C\u6587\u4EF6", edit: "\u5728\u5361\u7247\u5185\u7F16\u8F91", preview: "\u4E34\u65F6\u9884\u89C8" };
var doubles = { none: "\u65E0\u64CD\u4F5C", open: actions.open, edit: actions.edit, preview: actions.preview };
var labels = { open: actions.open, edit: actions.edit, select: actions.select };
var targets = { current: "\u5F53\u524D\u6807\u7B7E\u9875", tab: "\u65B0\u6807\u7B7E\u9875", split: "\u5DE6\u53F3\u5206\u5C4F", window: "\u65B0\u7A97\u53E3" };
var alignments = { left: "\u5DE6\u5BF9\u9F50", center: "\u5C45\u4E2D", right: "\u53F3\u5BF9\u9F50" };
var colors = { theme: "\u8DDF\u968F\u4E3B\u9898", card: "\u8DDF\u968F\u5361\u7247", custom: "\u81EA\u5B9A\u4E49" };
var kinds = { markdown: "Markdown", image: "\u56FE\u7247", pdf: "PDF", other: "\u5176\u4ED6\u9644\u4EF6" };
var defaults = {
  markdown: "title",
  image: "native",
  pdf: "native",
  other: "native",
  click: "select",
  doubleClick: "edit",
  labelClick: "open",
  target: "current",
  hover: false,
  hoverDelay: 500,
  length: 120,
  threshold: 80,
  hideAfterEdit: true,
  label: true,
  title: true,
  extension: false,
  autoSize: true,
  fontSize: 24,
  align: "center",
  bold: true,
  color: "theme",
  customColor: "#7c5cbb",
  wrap: true,
  icon: false,
  path: false,
  offscreen: true,
  limit: 0,
  releaseDelay: 0,
  pause: true,
  resumeDelay: 250,
  stats: false,
  folders: "",
  excluded: "",
  cards: {}
};
var ranges = {
  hoverDelay: [100, 2e3, 50],
  length: [20, 1e3, 10],
  threshold: [10, 300, 5],
  fontSize: [10, 72, 1],
  limit: [0, 100, 1],
  releaseDelay: [0, 5e3, 50],
  resumeDelay: [0, 2e3, 50]
};
var choices = {
  click: actions,
  doubleClick: doubles,
  labelClick: labels,
  target: targets,
  align: alignments,
  color: colors,
  markdown: modes,
  image: modes,
  pdf: modes,
  other: modes
};
var has = (object, value) => Object.prototype.hasOwnProperty.call(object, value);
function preferences(raw) {
  const prefs = { ...defaults, cards: {} };
  if (!raw || typeof raw !== "object") return prefs;
  for (const key of Object.keys(defaults)) {
    const value = raw[key];
    if (typeof value === "boolean" && typeof defaults[key] === "boolean") {
      Object.assign(prefs, { [key]: value });
    } else if (typeof value === "number" && Number.isFinite(value) && has(ranges, key)) {
      const [min, max] = ranges[key];
      Object.assign(prefs, { [key]: Math.max(min, Math.min(max, Math.round(value))) });
    } else if (typeof value === "string") {
      if (key === "excluded" || key === "folders" || key === "customColor" && /^#[a-f0-9]{6}$/i.test(value) || has(choices, key) && has(choices[key], value)) {
        Object.assign(prefs, { [key]: value });
      }
    } else if (key === "cards" && value && typeof value === "object") {
      for (const [id, mode] of Object.entries(value)) {
        if (id.startsWith("[") && typeof mode === "string" && has(modes, mode)) prefs.cards[id] = mode;
      }
    }
  }
  return prefs;
}
var presets = {
  default: { name: "\u9ED8\u8BA4", markdown: "title", click: "select", hover: false, hideAfterEdit: true },
  fast: { name: "\u6781\u81F4\u6027\u80FD", markdown: "title", click: "open", hover: false, hideAfterEdit: true },
  read: { name: "\u9605\u8BFB\u6A21\u5F0F", markdown: "selected", click: "preview", hover: true, hideAfterEdit: true },
  edit: { name: "\u7F16\u8F91\u6A21\u5F0F", markdown: "selected", click: "edit", hover: false, hideAfterEdit: true },
  native: { name: "\u539F\u751F\u6A21\u5F0F", markdown: "always", click: "select", hover: false, hideAfterEdit: false }
};
function preset(key) {
  const { name, ...behavior } = presets[key];
  const native = key === "native";
  return {
    ...behavior,
    labelClick: "open",
    doubleClick: "edit",
    offscreen: !native,
    pause: !native,
    limit: key === "fast" ? 1 : 0,
    releaseDelay: 0
  };
}
function kind(extension) {
  if (extension === "md") return "markdown";
  if (extension === "pdf") return "pdf";
  return /^(png|jpe?g|gif|bmp|webp|svg|avif|heic|tiff?)$/i.test(extension) ? "image" : "other";
}
var clean = (line) => line.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
var paths = (text) => text.split(/\r?\n/).map(clean).filter(Boolean);
function inScope(path, prefs) {
  const folders = paths(prefs.folders);
  return !paths(prefs.excluded).some((item) => item === path || item + ".canvas" === path) && (!folders.length || folders.some((dir) => path.startsWith(dir + "/")));
}
var keyFor = (path, id) => JSON.stringify([path, id]);
function renameCards(cards, oldPath, newPath) {
  const updated = {};
  for (const [key, mode] of Object.entries(cards)) {
    try {
      const [path, id] = JSON.parse(key);
      if (typeof path !== "string" || typeof id !== "string") continue;
      const moved = path === oldPath || path.startsWith(oldPath + "/");
      updated[moved ? keyFor(newPath + path.slice(oldPath.length), id) : key] = mode;
    } catch {
    }
  }
  return updated;
}

// src/title.ts
var icons = { markdown: "file-text", image: "image", pdf: "file-type", other: "file" };
function excerpt(text, length) {
  const body = text.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?:\r?\n|$)/, "").slice(0, length * 12 + 2048).replace(/!?\[\[(?:[^\]\n|]+\|)?([^\[\]\n]+)\]\]/g, "$1").replace(/!?\[([^\]\n]+)\]\([^\n)]*\)/g, "$1").replace(/^\s*(?:#+\s+|>\s*|[-*+]\s+|```.*$)/gm, "").replace(/(\*\*|__|`|~~)([^\n]+?)\1/g, "$2").replace(/\s+/g, " ").trim();
  const chars = Array.from(body);
  return chars.slice(0, length).join("") + (chars.length > length ? "\u2026" : "");
}
var FileTitle = class {
  constructor() {
    // Advanced Canvas searches this small record without loading the Markdown view.
    this.data = "";
    this.key = "";
    this.pending = 0;
  }
  unload() {
  }
  clear() {
    this.pending++;
    this.key = "";
    this.output = void 0;
    this.summary = void 0;
  }
  load(node, file, length) {
    const key = JSON.stringify([file.path, file.stat.mtime, length]);
    if (this.key === key) return;
    this.key = key;
    this.summary = void 0;
    const ticket = ++this.pending;
    const show = (value) => {
      if (ticket !== this.pending || node.destroyed || node.file !== file) return;
      this.summary = value;
      if (this.output) this.output.textContent = value;
    };
    void node.app.vault.cachedRead(file).then(
      (text) => show(excerpt(text, length)),
      () => show("\u65E0\u6CD5\u8BFB\u53D6\u6458\u8981")
    );
  }
  paint(node, prefs, mode, canRead) {
    const file = node.file;
    const type = kind(file.extension);
    const label = (prefs.extension ? file.name : file.basename) + (type === "markdown" && node.subpath ? " \u203A " + node.subpath.slice(1) : "");
    if (node.labelEl && node.labelEl.textContent !== label) node.labelEl.textContent = label;
    const box = node.placeholderEl;
    if (!box || node.child !== this) return;
    this.output = void 0;
    box.replaceChildren();
    const create = (cls, text = "") => {
      const el = box.ownerDocument.createElement("span");
      el.className = cls;
      el.textContent = text;
      box.appendChild(el);
      return el;
    };
    if (prefs.icon) (0, import_obsidian.setIcon)(create("cfl-icon"), icons[type]);
    if (prefs.title) create("cfl-name", label);
    if (prefs.path) create("cfl-path", file.path);
    if (mode === "summary") {
      if (type === "markdown") {
        if (canRead) this.load(node, file, prefs.length);
        this.output = create("cfl-summary", this.summary ?? "");
      } else {
        create("cfl-summary", file.extension.toUpperCase() + " \xB7 " + Math.ceil(file.stat.size / 1024) + " KB");
      }
    }
  }
};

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
function counts(canvas) {
  let files = 0, titles = 0, bodies = 0, editing = 0, texts = 0;
  for (const n of canvas.nodes.values()) {
    if (n.file && !n.file.deleted && "setFilePath" in n) {
      files++;
      if (n.child instanceof FileTitle) titles++;
      else if (n.child) bodies++;
      if (n.child?.editMode) editing++;
    } else if (typeof n.setText === "function" && n.getData().type === "text") texts++;
  }
  return { files, titles, bodies, editing, texts };
}
function statistics(canvas) {
  const s = counts(canvas);
  return "\u6587\u4EF6 " + s.files + "\u3000\u8F7B\u91CF " + s.titles + "\u3000\u6B63\u6587\u89C6\u56FE " + s.bodies + "\u3000\u7F16\u8F91\u4E2D " + s.editing + "\u3000\u6587\u672C " + s.texts;
}
var Card = class {
  constructor(node, board) {
    this.node = node;
    this.board = board;
    this.title = new FileTitle();
    this.undo = [];
    this.pending = null;
    this.disabled = false;
    this.saving = null;
    this.full = false;
    this.hovered = false;
    this.temporary = false;
    this.retained = false;
    this.expired = false;
    this.canRead = false;
    this.lastMode = "native";
    const hook = (key, make) => wrap(node, key, make, this.undo);
    hook("render", (next) => (...args) => {
      const mode = board.mode(node);
      const managed = mode !== "native";
      const light = managed && !this.full && !this.busy;
      if (light) {
        if (node.child && node.child !== this.title) node.unloadChild();
        this.title.data = node.file.basename;
        node.child = this.title;
      } else if (node.child === this.title && !this.pending) {
        node.child = null;
      }
      this.lastMode = mode;
      node.nodeEl.classList.toggle("cfl-managed", managed);
      node.nodeEl.classList.toggle("cfl-title", light);
      const result = next.apply(node, args);
      if (managed) this.title.paint(node, board.prefs, mode, this.canRead);
      board.changed();
      return result;
    });
    hook("updateBreakpoint", (next) => (...args) => {
      if (board.mode(node) !== "native" && !this.busy) {
        return this.full ? node.mountContent() : node.unmountContent();
      }
      return next.apply(node, args);
    });
    hook("isEditable", (next) => () => this.editable() || next.call(node));
    hook("startEditing", (next) => (...args) => {
      if (this.pending) return;
      if (!this.editable() || this.busy) return next.apply(node, args);
      if (node.canvas.readonly || node.destroyed) return;
      if (!node.initialized) node.render();
      return this.edit(next);
    });
    hook("unloadChild", (next) => (...args) => {
      if (this.pending) this.full = false;
      this.pending = null;
      return next.apply(node, args);
    });
    hook("blur", (next) => (...args) => {
      const wasEditing = node.isEditing || !!node.child?.editMode;
      const canceled = !!this.pending;
      this.pending = null;
      this.temporary = false;
      const result = next.apply(node, args);
      if (this.editable() && !node.destroyed && (wasEditing || canceled)) {
        const write = node.child?.savePromise;
        if (write) {
          this.saving = write;
          const settled = () => {
            if (this.saving === write) this.saving = null;
          };
          write.then(settled, settled);
        }
        this.retained = wasEditing && !board.prefs.hideAfterEdit;
        this.full = !canceled && wasEditing;
        if (canceled) node.render();
      }
      board.sync();
      return result;
    });
    hook("showMenu", (next) => (menu, ...args) => {
      const result = next.call(node, menu, ...args);
      if (this.editable() && !this.busy && !node.canvas.readonly && node.child === this.title) {
        menu.addItem((item) => item.setSection("canvas").setTitle("\u7F16\u8F91").setIcon("lucide-edit").onClick(() => node.startEditing()));
      }
      if (board.enabled && node.file && !node.file.deleted) {
        menu.addItem((item) => item.setSection("canvas").setTitle("\u6B64\u5361\u7247\u7684\u663E\u793A\u65B9\u5F0F\u2026").setIcon("lucide-panels-top-left").onClick(() => board.configure(node)));
      }
      return result;
    });
    gestures(
      node,
      board.prefs,
      () => !this.disabled && !node.destroyed && board.mode(node) !== "native",
      (action) => this.perform(action),
      (value) => {
        if (this.hovered === value) return;
        this.hovered = value;
        board.sync();
      },
      this.undo
    );
  }
  get busy() {
    return !!(this.pending || this.node.isEditing || this.node.child?.editMode);
  }
  editable() {
    return this.node.file?.extension === "md" && this.board.mode(this.node) !== "native";
  }
  perform(action) {
    const n = this.node;
    if (action === "open" && n.openInLeaf) {
      const target = this.board.prefs.target;
      void n.openInLeaf(target === "current" ? false : target);
    } else if (action === "edit" && this.editable() && !n.canvas.readonly) {
      if (!this.busy) n.startEditing();
    } else if (action === "preview") {
      n.canvas.selectOnly(n);
      this.temporary = true;
      this.board.sync();
    } else return false;
    return true;
  }
  cancelRelease() {
    clearTimeout(this.release);
    this.release = void 0;
    this.expired = false;
  }
  priority(mode, visible, paused) {
    const n = this.node, prefs = this.board.prefs;
    const selected = n.canvas.selection.has(n);
    if (!selected || prefs.click !== "preview" && prefs.doubleClick !== "preview") this.temporary = false;
    if (!prefs.hover) this.hovered = false;
    if (prefs.hideAfterEdit || mode !== this.lastMode) this.retained = false;
    if (!visible || mode !== this.lastMode) this.hovered = false;
    if (mode === "native") return 0;
    if (this.busy) return 100;
    if (!visible && (prefs.offscreen || !this.full)) {
      this.retained = false;
      return 0;
    }
    const wanted = this.hovered || this.temporary || this.retained || mode === "always" || mode === "selected" && selected || mode === "zoom" && n.canvas.scale * 100 >= prefs.threshold;
    if (wanted) {
      this.cancelRelease();
      if (!this.full && paused) return 0;
      if (!visible) return 1;
      if (this.hovered || this.temporary) return 6;
      if (selected) return 5;
      if (this.board.override(n)) return 4;
      return this.retained ? 3 : 2;
    }
    if (this.full && !this.expired && prefs.releaseDelay && mode === this.lastMode) {
      if (!this.release) this.release = setTimeout(() => {
        this.expired = true;
        this.board.sync();
      }, prefs.releaseDelay);
      return 1;
    }
    return 0;
  }
  apply(mode, full, canRead, refresh) {
    const n = this.node;
    if (n.destroyed) return;
    const changed = this.lastMode !== mode || this.full !== full || mode === "summary" && canRead && !this.canRead;
    if (!full) this.cancelRelease();
    if (mode !== this.lastMode) {
      this.title.clear();
      this.temporary = false;
    }
    this.full = full;
    this.canRead = canRead;
    if (n.initialized && (changed || refresh && mode !== "native") && !this.busy) n.render();
  }
  refreshSummary() {
    if (this.lastMode === "summary" && this.node.child === this.title) {
      this.title.clear();
      this.title.paint(this.node, this.board.prefs, "summary", this.canRead);
    }
  }
  async edit(nativeStart) {
    const n = this.node, file = n.file, subpath = n.subpath;
    if (n.child && n.child !== this.title) n.unloadChild();
    this.temporary = this.hovered = this.retained = false;
    this.cancelRelease();
    const ticket = {};
    this.pending = ticket;
    const current = () => this.pending === ticket && !this.disabled && !n.destroyed && n.file === file && n.subpath === subpath && !n.canvas.readonly && n.canvas.selection.has(n);
    try {
      n.canvas.selectOnly(n);
      this.board.sync();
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
        new import_obsidian2.Notice("\u65E0\u6CD5\u6253\u5F00\u767D\u677F\u7B14\u8BB0\uFF0C\u8BF7\u5728\u6807\u7B7E\u9875\u4E2D\u6253\u5F00\u6587\u4EF6\u3002");
      }
    } finally {
      if (this.pending === ticket) {
        this.pending = null;
        if (!this.disabled && !n.destroyed) {
          if (!n.isEditing) {
            this.full = false;
            n.render();
          }
          this.board.sync();
        }
      }
    }
  }
  restore() {
    this.disabled = true;
    this.pending = null;
    this.cancelRelease();
    this.title.clear();
    this.undo.reverse().forEach((fn) => fn());
    const n = this.node;
    n.nodeEl.classList.remove("cfl-title", "cfl-managed");
    if (n.child === this.title) n.child = null;
    if (n.initialized && !n.destroyed && this.lastMode !== "native") n.canvas.markDirty(n);
  }
};

// src/settings.ts
var import_obsidian3 = require("obsidian");
var CardModeModal = class extends import_obsidian3.Modal {
  constructor(app, filename, inherited, current, apply) {
    super(app);
    this.filename = filename;
    this.inherited = inherited;
    this.current = current;
    this.apply = apply;
  }
  onOpen() {
    this.setTitle("\u6B64\u5361\u7247\u7684\u663E\u793A\u65B9\u5F0F");
    this.contentEl.createEl("p", { text: this.filename, cls: "cfl-filename" });
    const row = (text, mode) => {
      const button = this.contentEl.createEl("button", { text, cls: "cfl-mode" });
      if (this.current === mode) button.addClass("mod-cta");
      button.onclick = () => {
        this.apply(mode);
        this.close();
      };
    };
    row("\u8DDF\u968F\u6587\u4EF6\u7C7B\u578B \xB7 " + modes[this.inherited]);
    for (const mode of Object.keys(modes)) row(modes[mode], mode);
  }
};
var pages = ["\u4EA4\u4E92", "\u663E\u793A", "\u5916\u89C2", "\u6027\u80FD", "\u8303\u56F4"];
var CardSettingsTab = class extends import_obsidian3.PluginSettingTab {
  constructor(plugin, values, change) {
    super(plugin.app, plugin);
    this.values = values;
    this.change = change;
    this.page = "\u4EA4\u4E92";
  }
  display() {
    const { containerEl: root, values: v } = this;
    root.empty();
    const patch = (values, refresh = false) => {
      this.change(values);
      if (refresh) this.display();
    };
    const row = (name, desc = "") => new import_obsidian3.Setting(root).setName(name).setDesc(desc);
    const dropdown = (key, name, options, desc = "", refresh = false) => row(name, desc).addDropdown((d) => {
      d.addOptions(options).setValue(String(v[key])).onChange((value) => patch({ [key]: key === "wrap" ? value === "true" : value }, refresh));
    });
    const toggle = (key, name, desc = "", refresh = false) => row(name, desc).addToggle((t) => t.setValue(v[key]).onChange((value) => patch({ [key]: value }, refresh)));
    const slider = (key, name, unit = "", desc = "") => {
      const label = (number) => name + " \xB7 " + (key === "limit" && !number ? "\u4E0D\u9650" : number + unit);
      const setting = row(label(v[key]), desc);
      const [min, max, step] = ranges[key];
      setting.addSlider((s) => s.setLimits(min, max, step).setValue(v[key]).setDynamicTooltip().onChange((value) => {
        setting.setName(label(value));
        patch({ [key]: value });
      }));
    };
    const presetRow = row("\u5FEB\u901F\u5207\u6362", "\u9884\u8BBE\u8C03\u6574 Markdown \u5361\u7247\u7684\u4EA4\u4E92\u548C\u52A0\u8F7D\u7B56\u7565\uFF0C\u4FDD\u7559\u5916\u89C2\u3001\u8303\u56F4\u53CA\u5355\u5361\u8BBE\u7F6E\u3002");
    presetRow.addDropdown((d) => {
      d.addOption("", "\u5E94\u7528\u9884\u8BBE\u2026");
      for (const [id, item] of Object.entries(presets)) d.addOption(id, item.name);
      d.setValue("").onChange((key) => {
        if (key) patch(preset(key), true);
      });
    });
    const nav = root.createDiv("cfl-tabs");
    for (const page of pages) {
      const button = nav.createEl("button", { text: page });
      button.setAttribute("aria-pressed", String(this.page === page));
      button.onclick = () => {
        this.page = page;
        this.display();
      };
    }
    switch (this.page) {
      case "\u4EA4\u4E92":
        dropdown("click", "\u5355\u51FB\u5361\u7247\u5185\u90E8", actions, "\u62D6\u52A8\u4ECD\u53EF\u79FB\u52A8\u5361\u7247\uFF0C\u4E34\u65F6\u9884\u89C8\u5728\u53D6\u6D88\u9009\u4E2D\u540E\u7ED3\u675F\u3002", true);
        dropdown("doubleClick", "\u53CC\u51FB\u5361\u7247\u5185\u90E8", doubles, v.click === "select" ? "\u5FEB\u901F\u53CC\u51FB\u5361\u7247\u53EF\u6267\u884C\u6B64\u64CD\u4F5C\u3002" : "\u5355\u51FB\u4F1A\u7ACB\u5373\u6267\u884C\u3002\u6539\u4E3A\u300C\u4EC5\u9009\u4E2D\u300D\u540E\u53EF\u542F\u7528\u53CC\u51FB\u3002").setDisabled(v.click !== "select");
        dropdown("labelClick", "\u5355\u51FB\u4E0A\u65B9\u6587\u4EF6\u540D", labels, "\u4EC5 Markdown \u652F\u6301\u5361\u5185\u7F16\u8F91\u3002");
        dropdown("target", "\u8DF3\u8F6C\u4F4D\u7F6E", targets, "\u7528\u4E8E\u6240\u6709\u300C\u8DF3\u8F6C\u6587\u4EF6\u300D\u64CD\u4F5C\u3002");
        toggle("hover", "\u60AC\u505C\u9884\u89C8", "\u79FB\u5F00\u6307\u9488\u540E\u81EA\u52A8\u7ED3\u675F\u9884\u89C8\u3002", true);
        if (v.hover) slider("hoverDelay", "\u60AC\u505C\u89E6\u53D1\u5EF6\u8FDF", " \u6BEB\u79D2");
        break;
      case "\u663E\u793A":
        dropdown("markdown", "Markdown \u6587\u4EF6\u5361", modes, "\u53F3\u952E\u6587\u4EF6\u5361\u53EF\u5355\u72EC\u6307\u5B9A\u663E\u793A\u65B9\u5F0F\u3002");
        slider("length", "\u6458\u8981\u5B57\u6570", " \u5B57", "\u6458\u8981\u4EC5\u63D0\u53D6\u7B14\u8BB0\u7EAF\u6587\u672C\uFF0C\u4E0D\u521B\u5EFA\u6B63\u6587\u89C6\u56FE\u3002\u5176\u4ED6\u6587\u4EF6\u663E\u793A\u6587\u4EF6\u4FE1\u606F\u3002");
        slider("threshold", "\u6B63\u6587\u52A0\u8F7D\u9608\u503C", "%", "\u4EC5\u5728\u7F29\u653E\u81EA\u9002\u5E94\u6A21\u5F0F\u4E0B\u4F7F\u7528\uFF0C100% \u4E3A\u539F\u59CB\u5927\u5C0F\u3002");
        toggle("hideAfterEdit", "\u9000\u51FA\u7F16\u8F91\u540E\u81EA\u52A8\u6536\u8D77", "\u5173\u95ED\u540E\u4FDD\u7559\u521A\u7F16\u8F91\u7684\u6B63\u6587\uFF0C\u4ECD\u53D7\u89C6\u53E3\u548C\u6570\u91CF\u9650\u5236\u3002");
        toggle("label", "\u663E\u793A\u4E0A\u65B9\u6587\u4EF6\u540D", "\u6CBF\u7528\u767D\u677F\u7684\u6807\u7B7E\u53EF\u89C1\u6027\u8BBE\u7F6E\u3002");
        toggle("title", "\u663E\u793A\u4E2D\u592E\u6587\u4EF6\u540D");
        toggle("extension", "\u663E\u793A\u6587\u4EF6\u6269\u5C55\u540D", "\u540C\u65F6\u5E94\u7528\u5230\u4E0A\u65B9\u548C\u4E2D\u592E\u6587\u4EF6\u540D\u3002");
        break;
      case "\u5916\u89C2":
        toggle("autoSize", "\u81EA\u52A8\u8C03\u6574\u5B57\u53F7", "\u6309\u5361\u7247\u5BBD\u5EA6\u8C03\u6574\u4E2D\u592E\u6807\u9898\u3002", true);
        if (!v.autoSize) slider("fontSize", "\u6807\u9898\u5B57\u53F7", " px");
        dropdown("align", "\u6807\u9898\u5BF9\u9F50", alignments);
        toggle("bold", "\u52A0\u7C97\u6807\u9898");
        dropdown("color", "\u6807\u9898\u989C\u8272", colors, "", true);
        if (v.color === "custom") row("\u81EA\u5B9A\u4E49\u989C\u8272").addColorPicker((c) => c.setValue(v.customColor).onChange((customColor) => patch({ customColor })));
        dropdown("wrap", "\u957F\u6807\u9898\u5904\u7406", { true: "\u81EA\u52A8\u6362\u884C", false: "\u7701\u7565\u53F7" });
        toggle("icon", "\u663E\u793A\u6587\u4EF6\u56FE\u6807");
        toggle("path", "\u663E\u793A\u6587\u4EF6\u8DEF\u5F84", "\u5728\u6807\u9898\u4E0B\u65B9\u663E\u793A\u4ED3\u5E93\u5185\u7684\u76F8\u5BF9\u8DEF\u5F84\u3002");
        break;
      case "\u6027\u80FD":
        toggle("offscreen", "\u5378\u8F7D\u89C6\u53E3\u5916\u7684\u6B63\u6587", "\u7F16\u8F91\u4E2D\u7684\u5361\u7247\u59CB\u7EC8\u4FDD\u7559\u3002");
        slider("limit", "\u540C\u65F6\u52A0\u8F7D\u7684\u6B63\u6587\u4E0A\u9650", " \u5F20", "\u6BCF\u5F20\u767D\u677F\u5206\u522B\u8BA1\u6570\u3002\u4F18\u5148\u4FDD\u7559\u7F16\u8F91\u5668\u3001\u4E34\u65F6\u9884\u89C8\u548C\u9009\u4E2D\u5361\u7247\u30020 \u8868\u793A\u4E0D\u9650\u3002");
        slider("releaseDelay", "\u9000\u51FA\u9884\u89C8\u540E\u5EF6\u8FDF\u91CA\u653E", " \u6BEB\u79D2");
        toggle("pause", "\u62D6\u52A8\u6216\u7F29\u653E\u65F6\u6682\u505C\u52A0\u8F7D", "\u79FB\u52A8\u671F\u95F4\u4EC5\u6682\u505C\u65B0\u9884\u89C8\u3002", true);
        if (v.pause) slider("resumeDelay", "\u505C\u6B62\u79FB\u52A8\u540E\u5EF6\u8FDF\u6062\u590D", " \u6BEB\u79D2");
        toggle("stats", "\u663E\u793A\u5B9E\u65F6\u6E32\u67D3\u7EDF\u8BA1", "\u5728\u767D\u677F\u5DE6\u4E0B\u89D2\u663E\u793A\u6587\u4EF6\u5361\u3001\u6B63\u6587\u548C\u7F16\u8F91\u5668\u6570\u91CF\u3002");
        break;
      case "\u8303\u56F4":
        for (const key of ["folders", "excluded"]) {
          const folders = key === "folders";
          row(folders ? "\u4EC5\u542F\u7528\u8FD9\u4E9B\u6587\u4EF6\u5939" : "\u6392\u9664\u8FD9\u4E9B\u767D\u677F", folders ? "\u6BCF\u884C\u4E00\u4E2A\u76F8\u5BF9\u8DEF\u5F84\uFF0C\u5305\u542B\u5B50\u6587\u4EF6\u5939\u3002\u7559\u7A7A\u65F6\u5E94\u7528\u5230\u5168\u90E8\u767D\u677F\u3002" : "\u6BCF\u884C\u4E00\u5F20\u767D\u677F\u7684\u76F8\u5BF9\u8DEF\u5F84\u3002\u6392\u9664\u89C4\u5219\u4F18\u5148\u4E8E\u5355\u5361\u8BBE\u7F6E\u3002").addTextArea((t) => t.setPlaceholder(folders ? "\u8BFE\u7A0B/\u7AE0\u8282\u68B3\u7406" : "\u8BFE\u7A0B/\u8349\u7A3F.canvas").setValue(v[key]).onChange((value) => patch({ [key]: value })));
        }
        for (const key of Object.keys(kinds)) {
          dropdown(key, kinds[key], modes, key === "image" ? "\u6CBF\u7528\u539F\u751F\u663E\u793A\u65F6\uFF0C\u63D2\u4EF6\u4E0D\u63A5\u7BA1\u8BE5\u7C7B\u578B\u7684\u4EA4\u4E92\u548C\u52A0\u8F7D\u3002" : "");
        }
        row("\u5355\u5361\u8BBE\u7F6E", "\u5DF2\u6709 " + Object.keys(v.cards).length + " \u5F20\u5361\u7247\u5355\u72EC\u8BBE\u7F6E\u3002\u53F3\u952E\u5361\u7247\u53EF\u6062\u590D\u8DDF\u968F\u6587\u4EF6\u7C7B\u578B\u3002");
        break;
    }
    row("\u6062\u590D\u9ED8\u8BA4\u8BBE\u7F6E", "\u91CD\u7F6E\u6240\u6709\u9009\u9879\uFF0C\u5305\u62EC\u5355\u5F20\u5361\u7247\u7684\u8BBE\u7F6E\u3002").addButton((button) => button.setButtonText("\u6062\u590D\u9ED8\u8BA4").onClick(() => {
      const modal = new import_obsidian3.Modal(this.app);
      modal.setTitle("\u6062\u590D Canvas File Lite \u9ED8\u8BA4\u8BBE\u7F6E\uFF1F");
      modal.contentEl.createEl("p", { text: "\u5C06\u6E05\u9664\u81EA\u5B9A\u4E49\u9009\u9879\u548C\u5355\u5361\u8BBE\u7F6E\u3002\u7B14\u8BB0\u53CA\u767D\u677F\u6587\u4EF6\u4E0D\u53D7\u5F71\u54CD\u3002" });
      new import_obsidian3.Setting(modal.contentEl).addButton((b) => b.setButtonText("\u53D6\u6D88").onClick(() => modal.close())).addButton((b) => b.setButtonText("\u6062\u590D\u9ED8\u8BA4").setWarning().onClick(() => {
        modal.close();
        patch({ ...defaults, cards: {} }, true);
      }));
      modal.open();
    }));
  }
};

// src/board.ts
var Board = class {
  constructor(canvas, prefs, change, detach) {
    this.canvas = canvas;
    this.prefs = prefs;
    this.change = change;
    this.cards = /* @__PURE__ */ new Map();
    this.undo = [];
    this.path = "";
    this.enabled = false;
    this.paused = false;
    this.stopped = false;
    this.queued = false;
    this.syncing = false;
    this.dynamic = false;
    this.hasOverrides = false;
    this.moved = false;
    this.scope();
    const attach = (node) => {
      if (!this.cards.has(node) && isFileNode(node)) {
        this.cards.set(node, new Card(node, this));
        this.changed();
      }
    };
    wrap(canvas, "addNode", (next) => (node, ...args) => {
      const result = next.call(canvas, node, ...args);
      attach(node);
      return result;
    }, this.undo);
    if (typeof canvas.removeNode === "function") wrap(canvas, "removeNode", (next) => (node) => {
      const result = next.call(canvas, node);
      this.cards.get(node)?.restore();
      this.cards.delete(node);
      this.changed();
      return result;
    }, this.undo);
    if (typeof canvas.unload === "function") wrap(canvas, "unload", (next) => () => {
      try {
        return next.call(canvas);
      } finally {
        detach();
      }
    }, this.undo);
    if (typeof canvas.virtualize === "function") wrap(canvas, "virtualize", (next) => () => {
      const result = next.call(canvas);
      if (this.path !== (canvas.view.file?.path ?? "")) this.configureBoard();
      else if (this.dynamic) {
        if (canvas.viewportChanged || canvas.isDragging || this.moved) this.motion();
        this.moved = !!(canvas.viewportChanged || canvas.isDragging);
        this.sync();
      }
      return result;
    }, this.undo);
    if (typeof canvas.markViewportChanged === "function") wrap(canvas, "markViewportChanged", (next) => () => {
      this.moved = true;
      return next.call(canvas);
    }, this.undo);
    if (typeof canvas.setDragging === "function") wrap(canvas, "setDragging", (next) => (dragging) => {
      this.moved = true;
      return next.call(canvas, dragging);
    }, this.undo);
    for (const node of canvas.nodes.values()) attach(node);
    this.configureBoard();
  }
  scope() {
    this.path = this.canvas.view.file?.path ?? "";
    this.enabled = inScope(this.path, this.prefs);
    const prefix = "[" + JSON.stringify(this.path) + ",";
    this.hasOverrides = Object.keys(this.prefs.cards).some((key) => key.startsWith(prefix));
    this.dynamic = this.enabled && (this.prefs.stats || this.prefs.hover || this.prefs.click === "preview" || this.prefs.doubleClick === "preview" || !this.prefs.hideAfterEdit || !!this.prefs.releaseDelay || [this.prefs.markdown, this.prefs.pdf, this.prefs.image, this.prefs.other].some((mode) => mode !== "title" && mode !== "native") || this.hasOverrides);
  }
  override(node) {
    if (!this.hasOverrides || !this.path || !node.id) return;
    return this.prefs.cards[keyFor(this.path, node.id)];
  }
  mode(node) {
    if (!this.enabled || !node.file || node.file.deleted) return "native";
    return this.override(node) ?? this.prefs[kind(node.file.extension)];
  }
  configure(node) {
    if (!node.file || !this.path || !node.id) return;
    const type = kind(node.file.extension);
    new CardModeModal(node.app, node.file.name, this.prefs[type], this.override(node), (mode) => {
      if (node.destroyed || !this.path || this.stopped) return;
      const key = keyFor(this.path, node.id);
      const cards = { ...this.prefs.cards };
      if (mode) cards[key] = mode;
      else delete cards[key];
      this.change({ cards });
    }).open();
  }
  motion() {
    if (!this.prefs.pause) return;
    this.paused = true;
    clearTimeout(this.resume);
    this.resume = setTimeout(() => {
      if (this.canvas.isDragging || this.canvas.viewportChanged) return;
      this.paused = false;
      this.sync();
    }, this.prefs.resumeDelay);
  }
  configureBoard() {
    this.scope();
    clearTimeout(this.resume);
    this.paused = false;
    const el = this.canvas.wrapperEl, p = this.prefs;
    if (el) {
      this.clearStyle(el);
      if (this.enabled) {
        const style = (key, value) => el.style.setProperty("--cfl-" + key, value);
        if (!p.autoSize) style("font-size", p.fontSize + "px");
        style("weight", p.bold ? "var(--font-semibold)" : "normal");
        style("align", p.align);
        if (p.color === "custom") style("color", p.customColor);
        if (p.color === "card") el.dataset.cflCardColor = "true";
        el.dataset.cflLabel = p.label ? p.labelClick : "hidden";
        el.dataset.cflClick = p.click;
        if (!p.wrap) el.dataset.cflEllipsis = "true";
      }
      if (p.stats && this.enabled) this.badge = el.createDiv("cfl-stats");
    }
    this.sync(true);
  }
  clearStyle(el) {
    this.badge?.remove();
    this.badge = void 0;
    for (const key of ["font-size", "weight", "align", "color"]) el.style.removeProperty("--cfl-" + key);
    delete el.dataset.cflLabel;
    delete el.dataset.cflClick;
    delete el.dataset.cflEllipsis;
    delete el.dataset.cflCardColor;
  }
  modified(file) {
    for (const [n, card] of this.cards) if (n.file === file) card.refreshSummary();
  }
  changed() {
    if (this.stopped || this.queued || this.syncing || !this.dynamic) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      this.sync();
    });
  }
  sync(refresh = false) {
    if (this.stopped || this.syncing) return;
    this.syncing = true;
    try {
      const c = this.canvas;
      const visible = this.dynamic && c.getViewportNodes && c.wrapperEl?.isConnected && c.nodes.size ? new Set(c.getViewportNodes()) : null;
      const rows = [];
      let slots = this.prefs.limit || Infinity;
      for (const [node, card] of this.cards) {
        const mode = this.mode(card.node);
        const inside = visible ? visible.has(node) : card.node.isAttached !== false;
        const rank = card.priority(mode, inside, this.paused);
        if (rank === 100) slots--;
        rows.push({ card, mode, rank, inside });
      }
      if (slots < rows.length) rows.sort((a, b) => b.rank - a.rank);
      const kept = [];
      for (const row of rows) {
        if (row.rank === 100 || row.rank > 0 && slots > 0) {
          if (row.rank !== 100) slots--;
          kept.push(row);
        } else row.card.apply(row.mode, false, row.inside && !this.paused, refresh);
      }
      for (const row of kept) row.card.apply(row.mode, true, row.inside && !this.paused, refresh);
      if (this.badge) {
        const text = statistics(c);
        if (this.badge.textContent !== text) this.badge.textContent = text;
      }
    } finally {
      this.syncing = false;
    }
  }
  restore() {
    this.stopped = true;
    clearTimeout(this.resume);
    this.undo.reverse().forEach((fn) => fn());
    if (this.canvas.wrapperEl) this.clearStyle(this.canvas.wrapperEl);
    for (const card of this.cards.values()) card.restore();
    this.cards.clear();
  }
};

// src/main.ts
var CanvasFileLite = class extends import_obsidian4.Plugin {
  constructor() {
    super(...arguments);
    this.stopped = false;
    this.boards = /* @__PURE__ */ new Map();
    this.undo = [];
    this.prefs = preferences();
    this.saving = Promise.resolve();
    this.change = (patch) => {
      if (this.stopped) return;
      const snapshot = preferences({ ...this.prefs, ...patch });
      Object.assign(this.prefs, snapshot);
      this.saving = this.saving.then(() => this.saveData(snapshot)).catch((error) => {
        console.error("Canvas File Lite", error);
        new import_obsidian4.Notice("Canvas File Lite \u8BBE\u7F6E\u672A\u4FDD\u5B58\uFF0C\u8BF7\u68C0\u67E5\u4ED3\u5E93\u5199\u5165\u6743\u9650\u3002");
      });
      for (const board of this.boards.values()) board.configureBoard();
    };
  }
  async onload() {
    this.stopped = false;
    const data = await this.loadData();
    if (this.stopped) return;
    Object.assign(this.prefs, preferences(data));
    this.addSettingTab(new CardSettingsTab(this, this.prefs, this.change));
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
    this.registerEvent(this.app.vault.on("modify", (file) => {
      for (const board of this.boards.values()) board.modified(file);
    }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      const cards = renameCards(this.prefs.cards, oldPath, file.path);
      if (JSON.stringify(cards) !== JSON.stringify(this.prefs.cards)) this.change({ cards });
      else for (const board of this.boards.values()) {
        if (board.canvas.view.file === file) board.configureBoard();
      }
    }));
    this.addCommand({
      id: "inspect",
      name: "\u67E5\u770B\u5F53\u524D\u767D\u677F\u52A0\u8F7D\u7EDF\u8BA1",
      checkCallback: (checking) => {
        const canvas = this.app.workspace.activeLeaf?.view?.canvas;
        if (!canvas?.nodes) return false;
        if (!checking) new import_obsidian4.Notice(statistics(canvas), 7500);
        return true;
      }
    });
    for (const key of Object.keys(presets)) {
      this.addCommand({
        id: "preset-" + key,
        name: "\u5207\u6362\u9884\u8BBE \xB7 " + presets[key].name,
        callback: () => {
          this.change(preset(key));
          new import_obsidian4.Notice("Canvas File Lite \xB7 " + presets[key].name);
        }
      });
    }
  }
  attach(canvas) {
    if (this.stopped || !canvas?.nodes || this.boards.has(canvas) || typeof canvas.addNode !== "function") return;
    this.boards.set(canvas, new Board(canvas, this.prefs, this.change, () => {
      this.boards.get(canvas)?.restore();
      this.boards.delete(canvas);
    }));
  }
  onunload() {
    this.stopped = true;
    this.undo.reverse().forEach((fn) => fn());
    this.undo.length = 0;
    for (const board of this.boards.values()) board.restore();
    this.boards.clear();
  }
};
module.exports = CanvasFileLite;
