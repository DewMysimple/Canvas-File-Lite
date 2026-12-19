import { Notice } from "obsidian";
import type { Canvas, FileNode } from "./canvas";
import type { Board } from "./board";
import { gestures } from "./gestures";
import { FileTitle } from "./title";
import type { Action, Mode } from "./options";
import { wrap, type Undo } from "./wrap";

export function counts(canvas: Canvas) {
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

export function statistics(canvas: Canvas) {
  const s = counts(canvas);
  return "文件 " + s.files + "　轻量 " + s.titles + "　正文视图 " + s.bodies +
    "　编辑中 " + s.editing + "　文本 " + s.texts;
}

export class Card {
  private readonly title = new FileTitle();
  private readonly undo: Undo[] = [];
  private pending: object | null = null;
  private disabled = false;
  private saving: Promise<void> | null = null;
  private full = false;
  private hovered = false;
  private temporary = false;
  private retained = false;
  private release?: ReturnType<typeof setTimeout>;
  private expired = false;
  private canRead = false;
  private lastMode: Mode = "native";

  constructor(readonly node: FileNode, private readonly board: Board) {
    const hook = <K extends "render" | "updateBreakpoint" | "isEditable" | "startEditing" |
      "unloadChild" | "blur" | "showMenu">(key: K, make: (next: FileNode[K]) => FileNode[K]) =>
      wrap(node, key, make, this.undo);

    hook("render", next => (...args) => {
      const mode = board.mode(node);
      const managed = mode !== "native";
      const light = managed && !this.full && !this.busy;
      if (light) {
        if (node.child && node.child !== this.title) node.unloadChild();
        this.title.data = node.file!.basename;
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
    hook("updateBreakpoint", next => (...args) => {
      if (board.mode(node) !== "native" && !this.busy) {
        return this.full ? node.mountContent() : node.unmountContent();
      }
      return next.apply(node, args);
    });
    hook("isEditable", next => () => this.editable() || next.call(node));
    hook("startEditing", next => (...args) => {
      if (this.pending) return;
      if (!this.editable() || this.busy) return next.apply(node, args);
      if (node.canvas.readonly || node.destroyed) return;
      if (!node.initialized) node.render();
      return this.edit(next);
    });
    hook("unloadChild", next => (...args) => {
      if (this.pending) this.full = false;
      this.pending = null;
      return next.apply(node, args);
    });
    hook("blur", next => (...args) => {
      const wasEditing = node.isEditing || !!node.child?.editMode;
      const canceled = !!this.pending;
      this.pending = null;
      this.temporary = false;
      const result = next.apply(node, args);
      if (this.editable() && !node.destroyed && (wasEditing || canceled)) {
        const write = node.child?.savePromise;
        if (write) {
          this.saving = write;
          const settled = () => { if (this.saving === write) this.saving = null; };
          write.then(settled, settled);
        }
        this.retained = wasEditing && !board.prefs.hideAfterEdit;
        this.full = !canceled && wasEditing;
        if (canceled) node.render();
      }
      board.sync();
      return result;
    });
    hook("showMenu", next => (menu, ...args) => {
      const result = next.call(node, menu, ...args);
      if (this.editable() && !this.busy && !node.canvas.readonly && node.child === this.title) {
        menu.addItem(item => item.setSection("canvas").setTitle("编辑")
          .setIcon("lucide-edit").onClick(() => node.startEditing()));
      }
      if (board.enabled && node.file && !node.file.deleted) {
        menu.addItem(item => item.setSection("canvas").setTitle("此卡片的显示方式…")
          .setIcon("lucide-panels-top-left").onClick(() => board.configure(node)));
      }
      return result;
    });
    gestures(node, board.prefs, () => !this.disabled && !node.destroyed && board.mode(node) !== "native",
      action => this.perform(action), value => {
        if (this.hovered === value) return;
        this.hovered = value;
        board.sync();
      }, this.undo);
  }

  get busy() { return !!(this.pending || this.node.isEditing || this.node.child?.editMode); }

  private editable() {
    return this.node.file?.extension === "md" && this.board.mode(this.node) !== "native";
  }

  private perform(action: Action) {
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

  private cancelRelease() {
    clearTimeout(this.release);
    this.release = undefined;
    this.expired = false;
  }

  priority(mode: Mode, visible: boolean, paused: boolean) {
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
    const wanted = this.hovered || this.temporary || this.retained || mode === "always" ||
      (mode === "selected" && selected) ||
      (mode === "zoom" && n.canvas.scale * 100 >= prefs.threshold);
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

  apply(mode: Mode, full: boolean, canRead: boolean, refresh: boolean) {
    const n = this.node;
    if (n.destroyed) return;
    const changed = this.lastMode !== mode || this.full !== full ||
      (mode === "summary" && canRead && !this.canRead);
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

  private async edit(nativeStart: FileNode["startEditing"]) {
    const n = this.node, file = n.file!, subpath = n.subpath;
    if (n.child && n.child !== this.title) n.unloadChild();
    this.temporary = this.hovered = this.retained = false;
    this.cancelRelease();
    const ticket = {};
    this.pending = ticket;
    const current = () => this.pending === ticket && !this.disabled && !n.destroyed &&
      n.file === file && n.subpath === subpath && !n.canvas.readonly && n.canvas.selection.has(n);
    try {
      n.canvas.selectOnly(n);
      this.board.sync();
      if (this.saving) await this.saving;
      if (!current()) return;
      // Use the same embed factory as Canvas. Wait for loadFile before entering
      // edit mode, so a slow read can never start an empty editor.
      const create = n.app.embedRegistry.getEmbedCreator(file);
      if (!create) throw new Error("Markdown embed unavailable");
      n.child = null;
      n.contentEl.replaceChildren();
      const child = create({
        app: n.app, containerEl: n.contentEl, sourcePath: n.canvas.view.file?.path ?? "",
        linktext: n.filePath + subpath, depth: 1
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
      // CodeMirror serializes CRLF as LF. Avoid an unnecessary save on plain
      // open/close while leaving all real edits to Obsidian's normal save path.
      const preview = child.showPreview;
      child.showPreview = function (save, ...args) {
        this.showPreview = preview;
        if (save && this.editMode && !this.dirty && this.text === this.lastSavedData &&
            this.editMode.cm.state.doc.toString() === this.text.replace(/\r\n?/g, "\n")) {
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
        new Notice("无法打开白板笔记，请在标签页中打开文件。");
      }
    } finally {
      if (this.pending === ticket) {
        this.pending = null;
        if (!this.disabled && !n.destroyed) {
          if (!n.isEditing) { this.full = false; n.render(); }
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
    this.undo.reverse().forEach(fn => fn());
    const n = this.node;
    n.nodeEl.classList.remove("cfl-title", "cfl-managed");
    if (n.child === this.title) n.child = null;
    if (n.initialized && !n.destroyed && this.lastMode !== "native") n.canvas.markDirty(n);
  }
}
