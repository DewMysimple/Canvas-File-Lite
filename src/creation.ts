import { Notice, type App, type TFile, type TFolder } from "obsidian";
import type { Canvas } from "./canvas";
import type { Preferences } from "./options";

// The desktop file manager picks the localized untitled name and collision suffix.
type Manager = App["fileManager"] & {
  createNewMarkdownFile(parent: TFolder): Promise<TFile>;
};

function destination(app: App, board: TFile, p: Preferences) {
  if (p.createLocation === "native") return app.fileManager.getNewFileParent(board.path);
  if (p.createLocation === "board") return board.parent ?? app.vault.getRoot();
  if (p.createFolder === "/") return app.vault.getRoot();
  const path = p.createFolder;
  if (!path || /[\\:]/.test(path) || path.split("/").some(x => !x || x === "." || x === "..")) return null;
  return app.vault.getFolderByPath(path);
}

export function installCreation(canvas: Canvas, prefs: Preferences, active: () => boolean) {
  const el = canvas.wrapperEl;
  if (!el || !canvas.posFromEvt || !canvas.createFileNode) return () => {};
  let disposed = false;
  let creating = false;

  async function create(event: MouseEvent, board: TFile, action: Preferences["createAction"]) {
    const app = canvas.view.app;
    const manager = app.fileManager as Manager;
    const folder = destination(app, board, prefs);
    if (!folder) {
      new Notice("DewCanvas · 未找到指定文件夹，请在「新建」中重新选择。");
      return;
    }
    // Capture coordinates and settings before disk I/O. A leaf can change files
    // while the note is being created, especially in a synced vault.
    const pos = canvas.posFromEvt!(event);
    const target = prefs.createTarget;
    const base = canvas.config?.defaultFileNodeDimensions;
    const size = prefs.customWidth || prefs.customHeight ? {
      width: prefs.customWidth ? prefs.createWidth : base?.width ?? 400,
      height: prefs.customHeight ? prefs.createHeight : base?.height ?? 200
    } : undefined;
    const file = await manager.createNewMarkdownFile(folder);
    if (disposed || !active() || canvas.readonly || canvas.view.file !== board) {
      new Notice("白板已切换或关闭，笔记已保存到 " + file.path);
      return;
    }
    try {
      const node = canvas.createFileNode!({ file, pos, position: "center", size });
      if (action === "edit") {
        node.attach?.();
        if (!node.initialized) node.render();
        await node.startEditing();
      } else if (action === "open") {
        const ws = app.workspace;
        const leaf = target === "split" ? ws.getLeaf("split", "vertical")
          : ws.getLeaf(target === "current" ? false : target);
        await leaf.openFile(file, { active: true, state: { mode: "source" } });
      }
    } catch (error) {
      console.error("DewCanvas", error);
      new Notice("已创建 " + file.path + "，请检查白板上的卡片和打开方式。");
    }
  }

  const double = (e: MouseEvent) => {
    const board = canvas.view.file;
    if (e.target !== el || disposed || !active() || !prefs.createEnabled || !board ||
        canvas.readonly || canvas.isDragging || e.defaultPrevented || e.button !== 0 ||
        e.ctrlKey || e.metaKey || e.altKey) return;
    const action = e.shiftKey ? prefs.shiftAction : prefs.createAction;
    if (action === "text") return; // Allow Canvas's own double-click handler.
    e.preventDefault();
    e.stopImmediatePropagation();
    if (creating || action === "none") return;
    creating = true;
    void create(e, board, action).catch(error => {
      console.error("DewCanvas", error);
      new Notice("DewCanvas · 无法新建笔记，请检查存放位置及写入权限。");
    }).finally(() => { creating = false; });
  };
  el.addEventListener("dblclick", double, true);
  return () => {
    disposed = true;
    el.removeEventListener("dblclick", double, true);
  };
}
