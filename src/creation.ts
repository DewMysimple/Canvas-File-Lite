import { Notice, type App, type TFile, type TFolder } from "obsidian";
import type { Canvas, FileNode } from "./canvas";
import { FilePicker, availableFiles } from "./file-picker";
import { NodePicker, type Picker, type Point } from "./node-picker";
import { isPathId, type Preferences } from "./options";
import { initialPath, remember, resolvePath, type Change } from "./paths";
import { readPaths } from "./path-ui";

// The desktop file manager picks the localized untitled name and collision suffix.
type Manager = App["fileManager"] & {
  createNewMarkdownFile(parent: TFolder): Promise<TFile>;
};

function destination(app: App, board: TFile, p: Preferences, choice: string) {
  if (choice === "native") return app.fileManager.getNewFileParent(board.path);
  if (choice === "board") return board.parent ?? app.vault.getRoot();
  const path = resolvePath(p, choice, isPathId(choice) ? readPaths() : []);
  if (path === "/") return app.vault.getRoot();
  return path && app.vault.getFolderByPath(path);
}

function dimensions(canvas: Canvas, prefs: Preferences) {
  const base = canvas.config?.defaultFileNodeDimensions ?? { width: 400, height: 200 };
  return {
    width: prefs.customWidth ? prefs.createWidth : base.width,
    height: prefs.customHeight ? prefs.createHeight : base.height
  };
}

// Keep the grid centered around the original canvas coordinates, even after a
// search dialog, zoom or pan. One save and selection change for the entire set.
export function placeFiles(canvas: Canvas, prefs: Preferences, files: TFile[], pos: Point) {
  const count = files.length;
  const cols = Math.ceil(Math.sqrt(count)), rows = Math.ceil(count / cols);
  const size = dimensions(canvas, prefs);
  const nodes: FileNode[] = [];
  const batch = count > 1 && !!canvas.requestSave;
  try {
    for (const [i, file] of files.entries()) {
      const x = pos.x + (i % cols - (cols - 1) / 2) * (size.width + 64);
      const y = pos.y + (Math.floor(i / cols) - (rows - 1) / 2) * (size.height + 88);
      nodes.push(canvas.createFileNode!({
        file, pos: { x, y }, position: "center",
        size: count > 1 || prefs.customWidth || prefs.customHeight ? { ...size } : undefined,
        ...(batch ? { save: false, focus: false } : {})
      }));
    }
  } finally {
    if (batch && nodes.length) {
      canvas.requestSave!();
      canvas.updateSelection?.(() => {
        canvas.selection.clear();
        for (const node of nodes) canvas.selection.add(node);
      });
    }
  }
  return nodes;
}

async function afterPlacement(app: App, node: FileNode, file: TFile,
  action: Preferences["createAction"], target: Preferences["createTarget"]) {
  if (action === "edit") {
    if (file.extension && file.extension.toLowerCase() !== "md") {
      new Notice("DewCanvas · 只有 Markdown 文件支持卡内编辑，已添加卡片。");
      return;
    }
    node.attach?.();
    if (!node.initialized) node.render();
    await node.startEditing();
  } else if (action === "open") {
    const ws = app.workspace;
    const leaf = target === "split" ? ws.getLeaf("split", "vertical")
      : ws.getLeaf(target === "current" ? false : target);
    await leaf.openFile(file, { active: true, ...(file.extension === "md" ? { state: { mode: "source" } } : {}) });
  }
}

export function installCreation(canvas: Canvas, prefs: Preferences, active: () => boolean,
  change: Change = data => Object.assign(prefs, data)) {
  const el = canvas.wrapperEl;
  if (!el || !canvas.posFromEvt || !canvas.createFileNode) return () => {};
  let disposed = false;
  let creating = false;
  let dialog: { close(): void } | undefined;
  async function show<T>(picker: Picker<T>) {
    dialog = picker;
    try {
      picker.open();
      return await picker.result;
    } finally { dialog = undefined; }
  }

  async function run(event: MouseEvent, board: TFile, mode: Preferences["shiftAction"]) {
    const app = canvas.view.app;
    const valid = () => !disposed && active() && prefs.createEnabled && !canvas.readonly &&
      canvas.view.file === board;
    const pos = canvas.posFromEvt!(event);
    const point = { x: event.clientX, y: event.clientY };
    let path = initialPath(prefs, board.path);
    const ask = mode === "ask";
    while (valid()) {
      let type = mode;
      if (ask) {
        const pick = await show(new NodePicker(app, prefs, readPaths(), point, path));
        if (!pick || !valid()) return;
        type = pick.type;
        path = pick.path;
      } else if (prefs.createLocation === "ask") path = "";

      if (type === "text") {
        if (!canvas.createTextNode) throw Error("无法创建文本节点。");
        canvas.createTextNode({ pos, position: "center" });
        return;
      }
      if (type === "existing") {
        const files = app.vault.getFiles().filter(f => f !== board && canvas.getFilePathToStore?.(f) !== null);
        const matches = availableFiles(files, app.workspace.getLastOpenFiles(), prefs.markdownOnly);
        const result = await show(new FilePicker(app, matches, ask));
        if (!result || !valid()) return;
        if (result === "back") continue;
        const picked = [...new Set(result)];
        if (picked.some(f => app.vault.getFileByPath(f.path) !== f || f === board)) {
          new Notice("DewCanvas · 选中的文件已变动，请重新搜索。");
          return;
        }
        const nodes = placeFiles(canvas, prefs, picked, pos);
        if (nodes.length === 1) await afterPlacement(app, nodes[0], picked[0], prefs.existingAction, prefs.createTarget);
        return;
      }

      if (!path && prefs.createLocation === "ask") {
        const pick = await show(new NodePicker(app, prefs, readPaths(), point, initialPath(prefs, board.path), true));
        if (!pick || !valid()) return;
        path = pick.path;
      }
      const folder = destination(app, board, prefs, path);
      if (!folder) {
        new Notice("DewCanvas · 未找到目标文件夹，请在「新建」中重新选择或为路径预设指定文件夹。");
        return;
      }
      const action = type === "edit" || type === "open" || type === "only" ? type : prefs.createAction;
      const target = prefs.createTarget;
      const file = await (app.fileManager as Manager).createNewMarkdownFile(folder);
      if (!valid()) {
        new Notice("白板已切换或关闭，笔记已保存到 " + file.path);
        return;
      }
      try {
        const [node] = placeFiles(canvas, prefs, [file], pos);
        const patch = remember(prefs, board.path, path);
        if ((ask || prefs.createLocation === "ask") && Object.keys(patch).length) change(patch);
        await afterPlacement(app, node, file, action, target);
      } catch (error) {
        console.error("DewCanvas", error);
        new Notice("已创建 " + file.path + "，请检查白板上的卡片和打开方式。");
      }
      return;
    }
  }

  const double = (e: MouseEvent) => {
    const board = canvas.view.file;
    if (e.target !== el || disposed || !active() || !prefs.createEnabled || !board ||
        canvas.readonly || canvas.isDragging || e.defaultPrevented || e.button !== 0 ||
        e.ctrlKey || e.metaKey || e.altKey) return;
    const mode = e.shiftKey ? prefs.shiftAction : prefs.createType;
    if (mode === "text" && !canvas.createTextNode) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (creating || mode === "none") return;
    creating = true;
    void run(e, board, mode).catch(error => {
      console.error("DewCanvas", error);
      new Notice("DewCanvas · 创建节点失败，请检查白板和文件权限。");
    }).finally(() => { creating = false; });
  };
  el.addEventListener("dblclick", double, true);
  return () => {
    disposed = true;
    dialog?.close();
    el.removeEventListener("dblclick", double, true);
  };
}
