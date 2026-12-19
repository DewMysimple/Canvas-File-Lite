import { Notice } from "obsidian";
import type { Canvas, CanvasNode, FileNode } from "./canvas";
import { wrap, type Undo } from "./wrap";

// Keep a tiny file record for Canvas and Advanced Canvas's in-board search.
// It has no renderer, document, listeners, or reference to the note body.
class FileTitle {
  data = "";
  unload() {}
}

function markdown(node: CanvasNode) {
  return node.file?.extension === "md" && !node.file.deleted;
}

export function counts(canvas: Canvas) {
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

export class Card {
  private readonly title = new FileTitle();
  private readonly undo: Undo[] = [];
  private pending: object | null = null;
  private disabled = false;
  private saving: Promise<void> | null = null;

  constructor(private readonly node: FileNode) {
    const hook = <K extends "render" | "updateBreakpoint" | "isEditable" | "startEditing" |
      "unloadChild" | "blur" | "showMenu">(key: K, make: (next: FileNode[K]) => FileNode[K]) =>
      wrap(node, key, make, this.undo);

    // The native file render creates its Markdown embed *only* if child is empty.
    // Supply the title record first, retaining native geometry, label and events.
    hook("render", next => (...args) => {
      const light = this.idle();
      if (light) {
        if (node.child && node.child !== this.title) node.unloadChild();
        this.title.data = node.file!.basename;
        node.child = this.title;
      } else if (node.child === this.title) {
        node.child = null;
      }
      node.nodeEl.classList.toggle("cfl-title", light);
      return next.apply(node, args);
    });
    hook("updateBreakpoint", next => (...args) => {
      if (this.idle()) return node.unmountContent();
      return next.apply(node, args);
    });
    hook("isEditable", next => () => markdown(node) || next.call(node));
    hook("startEditing", next => (...args) => {
      if (this.pending) return;
      if (!this.idle()) return next.apply(node, args);
      if (node.canvas.readonly || node.destroyed) return;
      if (!node.initialized) node.render();
      return this.edit(next);
    });
    // Switching the source file or removing the node cancels any in-flight open.
    hook("unloadChild", next => (...args) => {
      this.pending = null;
      return next.apply(node, args);
    });
    hook("blur", next => (...args) => {
      this.pending = null;
      const result = next.apply(node, args); // Native editor commits dirty data here.
      if (markdown(node) && !node.destroyed && node.child !== this.title) {
        const write = node.child?.savePromise;
        if (write) {
          this.saving = write;
          const settled = () => { if (this.saving === write) this.saving = null; };
          write.then(settled, settled);
        }
        node.render();
      }
      return result;
    });
    hook("showMenu", next => (menu, ...args) => {
      const result = next.call(node, menu, ...args);
      if (this.idle() && !node.canvas.readonly) {
        menu.addItem(item => item.setSection("canvas").setTitle("编辑")
          .setIcon("lucide-edit").onClick(() => node.startEditing()));
      }
      return result;
    });
    // Canvas recreates the label when its visibility option changes. Delegate
    // to the node so both existing and newly created labels keep working.
    let labelDown: [number, number] | null = null;
    const rememberPress = (event: MouseEvent) => {
      labelDown = node.labelEl?.contains(event.target as Node) ? [event.clientX, event.clientY] : null;
    };
    const openLabel = (event: MouseEvent) => {
      const start = labelDown;
      labelDown = null;
      if (event.button !== 0 || event.defaultPrevented || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.altKey || !markdown(node) || !node.labelEl?.contains(event.target as Node) ||
          typeof node.openInLeaf !== "function") return;
      // The label doubles as a drag handle. Match Canvas's 5 px drag threshold.
      if (start && Math.hypot(event.clientX - start[0], event.clientY - start[1]) >= 5) return;
      event.preventDefault();
      event.stopPropagation();
      node.openInLeaf(false);
    };
    const onDoubleClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.defaultPrevented || node.canvas.readonly ||
          !node.containerEl?.contains(event.target as Node) || !this.idle()) return;
      event.preventDefault();
      node.startEditing();
    };
    const capture = { capture: true };
    for (const [type, handler] of [["pointerdown", rememberPress], ["click", openLabel], ["dblclick", onDoubleClick]] as const) {
      node.nodeEl.addEventListener(type, handler, capture);
      this.undo.push(() => node.nodeEl.removeEventListener(type, handler, capture));
    }
    if (node.initialized && markdown(node) && !node.isEditing) node.render();
  }

  private idle() {
    const n = this.node;
    return markdown(n) && !n.isEditing && !n.child?.editMode && !this.pending;
  }

  private async edit(nativeStart: FileNode["startEditing"]) {
    const n = this.node, file = n.file!, subpath = n.subpath;
    const ticket = {};
    this.pending = ticket;
    const current = () => this.pending === ticket && !this.disabled && !n.destroyed &&
      n.file === file && n.subpath === subpath && !n.canvas.readonly && n.canvas.selection.has(n);
    try {
      n.canvas.selectOnly(n);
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
        if (!this.disabled && !n.destroyed && !n.isEditing) n.render();
      }
    }
  }

  restore() {
    this.disabled = true;
    this.pending = null;
    this.undo.reverse().forEach(fn => fn());
    const n = this.node;
    n.nodeEl.classList.remove("cfl-title");
    if (n.child === this.title) n.child = null;
    if (n.initialized && !n.destroyed && markdown(n)) n.canvas.markDirty(n);
  }
}
