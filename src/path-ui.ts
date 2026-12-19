import { App, Modal, Notice, Setting, SuggestModal, type TFolder } from "obsidian";
import type { Preferences } from "./options";
import { PathLibrary, type Change, type PathPreset } from "./paths";

export class FolderPicker extends SuggestModal<TFolder> {
  constructor(app: App, private readonly choose: (path: string) => void) {
    super(app);
    this.setPlaceholder("搜索仓库内的文件夹…");
  }
  getSuggestions(query: string) {
    return this.app.vault.getAllFolders(true).filter(f => f.path.toLowerCase().includes(query.trim().toLowerCase()));
  }
  renderSuggestion(folder: TFolder, el: HTMLElement) { el.setText(folder.path === "/" ? "/（仓库根目录）" : folder.path); }
  onChooseSuggestion(folder: TFolder) { this.choose(folder.path); }
}

function report(error: unknown) {
  new Notice("DewCanvas · " + (error instanceof Error ? error.message : "路径预设读写失败。"));
}

export function readPaths() {
  try { return new PathLibrary().read(); }
  catch (error) { report(error); return []; }
}

export class PathManager extends Modal {
  private list: PathPreset[] = [];
  constructor(app: App, private p: Preferences, private change: Change) {
    super(app);
  }
  onOpen() {
    this.setTitle("管理路径预设");
    this.list = readPaths();
    this.render();
  }
  private save(next: PathPreset[]) {
    this.list = new PathLibrary().save(this.list, next);
  }
  private edit(item?: PathPreset) {
    const modal = new Modal(this.app);
    modal.setTitle(item ? "编辑路径预设" : "添加路径预设");
    let folder = item ? this.p.pathFolders[item.id] : "";
    const name = modal.contentEl.createEl("input", { cls: "cfl-preset-name", attr: {
      type: "text", maxlength: "64", placeholder: "预设名称", "aria-label": "预设名称"
    } });
    name.value = item?.name ?? "";
    const location = new Setting(modal.contentEl).setName("当前仓库的文件夹")
      .setDesc(folder || "请选择目标文件夹。").addButton(b => b.setButtonText("选择文件夹…").onClick(() =>
        new FolderPicker(this.app, path => { folder = path; location.setDesc(path); }).open()));
    const submit = () => {
      try {
        const id = item?.id ?? "path-" + crypto.randomUUID();
        if (!folder || folder !== "/" && !this.app.vault.getFolderByPath(folder)) {
          throw Error("请先选择当前仓库中的文件夹。");
        }
        const entry = { id, name: name.value };
        this.save(item ? this.list.map(x => x.id === id ? entry : x) : [...this.list, entry]);
        this.change({ pathFolders: { ...this.p.pathFolders, [id]: folder } });
        modal.close();
        this.render();
      } catch (error) { report(error); }
    };
    name.onkeydown = e => {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); submit(); }
    };
    new Setting(modal.contentEl).addButton(b => b.setButtonText("取消").onClick(() => modal.close()))
      .addButton(b => b.setButtonText("保存").setCta().onClick(submit));
    modal.open();
    name.focus();
  }
  private remove(item: PathPreset) {
    const modal = new Modal(this.app);
    modal.setTitle("删除路径预设「" + item.name + "」？");
    modal.contentEl.createEl("p", { text: "所有仓库都会移除此预设。文件夹及其中的文件将保留。" });
    new Setting(modal.contentEl).addButton(b => b.setButtonText("取消").onClick(() => modal.close()))
      .addButton(b => b.setButtonText("删除").setWarning().onClick(() => {
        try {
          this.save(this.list.filter(x => x !== item));
          const pathFolders = { ...this.p.pathFolders };
          delete pathFolders[item.id];
          const { lastPath, boardPaths, defaultPath } = this.p;
          this.change({ pathFolders, lastPath: lastPath === item.id ? "" : lastPath,
            boardPaths: Object.fromEntries(Object.entries(boardPaths).filter(([, value]) => value !== item.id)),
            defaultPath: defaultPath === item.id ? "" : defaultPath });
          modal.close();
          this.render();
        } catch (error) { report(error); }
      }));
    modal.open();
  }
  private render() {
    const root = this.contentEl;
    root.empty();
    new Setting(root).setName("路径预设").setDesc("名称和排序在本机共享，文件夹和默认选择仅用于当前仓库。")
      .addButton(b => b.setButtonText("添加预设").setCta().onClick(() => this.edit()));
    this.list.forEach((item, i) => {
      const path = this.p.pathFolders[item.id];
      const missing = path && path !== "/" && !this.app.vault.getFolderByPath(path);
      const current = this.p.createLocation === "preset" && this.p.defaultPath === item.id;
      const move = (offset: number) => {
        const next = this.list.slice();
        next.splice(i, 1);
        next.splice(i + offset, 0, item);
        try { this.save(next); this.render(); } catch (error) { report(error); }
      };
      const row = new Setting(root).setName(item.name + (current ? " · 默认" : ""))
        .setDesc(path ? path + (missing ? "（未找到）" : "") : "当前仓库尚未设置文件夹。");
      const icon = (id: string, label: string, run: () => void, disabled = false) =>
        row.addExtraButton(b => b.setIcon(id).setTooltip(label).setDisabled(disabled).onClick(run));
      icon("star", "设为默认", () => {
        this.change({ defaultPath: item.id, createLocation: "preset", lastPath: "", boardPaths: {} });
        this.render();
      }, current || !path || !!missing);
      icon("arrow-up", "上移", () => move(-1), !i);
      icon("arrow-down", "下移", () => move(1), i === this.list.length - 1);
      icon("pencil", "编辑路径预设", () => this.edit(item));
      icon("trash", "删除路径预设", () => this.remove(item));
    });
  }
}
