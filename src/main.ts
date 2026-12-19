import { Plugin, Notice } from "obsidian";
import { renamePaths } from "./paths";
import { Board } from "./board";
import { statistics } from "./card";
import type { Canvas, CanvasApp, CanvasView } from "./canvas";
import { CardSettingsTab } from "./settings";
import { preferences, presets, preset, renameCards, type Preferences } from "./options";
import { wrap, type Undo } from "./wrap";

class DewCanvas extends Plugin {
  private stopped = false;
  private readonly boards = new Map<Canvas, Board>();
  private readonly undo: Undo[] = [];
  private readonly prefs = preferences();
  private saving = Promise.resolve();

  async onload() {
    this.stopped = false;
    const data = await this.loadData();
    if (this.stopped) return;
    Object.assign(this.prefs, preferences(data));
    this.addSettingTab(new CardSettingsTab(this, this.prefs, this.change));
    const registry = (this.app as CanvasApp).viewRegistry;
    const plugin = this;
    if (typeof registry?.getViewCreatorByType === "function") {
      wrap(registry, "getViewCreatorByType", next => function (this: typeof registry, type, ...args) {
        const create = next.call(this, type, ...args);
        if (type !== "canvas" || !create) return create;
        return function (this: unknown, ...params) {
          const view = create.apply(this, params);
          plugin.attach(view.canvas);
          return view;
        };
      }, this.undo);
    }
    const scan = () => {
      for (const leaf of this.app.workspace.getLeavesOfType("canvas")) this.attach((leaf.view as CanvasView).canvas);
    };
    scan();
    this.registerEvent(this.app.workspace.on("layout-change", scan));
    this.app.workspace.onLayoutReady(scan);
    this.registerEvent(this.app.vault.on("modify", file => {
      for (const board of this.boards.values()) board.modified(file);
    }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      const cards = renameCards(this.prefs.cards, oldPath, file.path);
      const paths = renamePaths(this.prefs, oldPath, file.path);
      if (Object.keys(paths).length || JSON.stringify(cards) !== JSON.stringify(this.prefs.cards)) this.change({ ...paths, cards });
      else for (const board of this.boards.values()) {
        if (board.canvas.view.file === file) board.configureBoard();
      }
    }));
    this.addCommand({
      id: "inspect", name: "查看当前白板加载统计",
      checkCallback: checking => {
        const canvas = (this.app.workspace.activeLeaf?.view as CanvasView | undefined)?.canvas;
        if (!canvas?.nodes) return false;
        if (!checking) new Notice(statistics(canvas), 7500);
        return true;
      }
    });
    for (const key of Object.keys(presets) as (keyof typeof presets)[]) {
      this.addCommand({
        id: "preset-" + key, name: "切换预设 · " + presets[key].name,
        callback: () => {
          this.change(preset(key));
          new Notice("DewCanvas · " + presets[key].name);
        }
      });
    }
  }

  private readonly change = (patch: Partial<Preferences>) => {
    if (this.stopped) return;
    const changedDefault = (["createLocation", "createFolder", "defaultPath"] as const)
      .some(k => k in patch && patch[k] !== this.prefs[k]);
    const snapshot = preferences({ ...this.prefs, ...(changedDefault ? { lastPath: "", boardPaths: {} } : {}), ...patch });
    Object.assign(this.prefs, snapshot);
    this.saving = this.saving.then(() => this.saveData(snapshot)).catch(error => {
      console.error("DewCanvas", error);
      new Notice("DewCanvas 设置未保存，请检查仓库写入权限。");
    });
    if (Object.keys(patch).some(k => k !== "lastPath" && k !== "boardPaths")) {
      for (const board of this.boards.values()) board.configureBoard();
    }
  };

  private attach(canvas?: Canvas) {
    if (this.stopped || !canvas?.nodes || this.boards.has(canvas) ||
        typeof canvas.addNode !== "function") return;
    this.boards.set(canvas, new Board(canvas, this.prefs, this.change, () => {
      this.boards.get(canvas)?.restore();
      this.boards.delete(canvas);
    }));
  }

  onunload() {
    this.stopped = true;
    this.undo.reverse().forEach(fn => fn());
    this.undo.length = 0;
    for (const board of this.boards.values()) board.restore();
    this.boards.clear();
  }
}

export = DewCanvas;
