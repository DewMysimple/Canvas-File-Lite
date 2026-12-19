import { App, Modal, setIcon } from "obsidian";
import type { Preferences } from "./options";
import { FolderPicker } from "./path-ui";
import type { PathPreset } from "./paths";

export class Picker<T> extends Modal {
  private finish!: (result: T | undefined) => void;
  readonly result = new Promise<T | undefined>(resolve => { this.finish = resolve; });
  take(value: T) {
    this.finish(value);
    this.close();
  }
  onClose() { this.finish(undefined); }
}

type Choice = { type: "text" | "new" | "existing"; path: string };
export type Point = { x: number; y: number };

export class NodePicker extends Picker<Choice> {
  private folder?: FolderPicker;
  private path: string;
  private needChoice: boolean;
  constructor(app: App, private p: Preferences, private list: PathPreset[], private point: Point,
    initial: string, private pathOnly = false) {
    super(app);
    this.path = initial;
    this.needChoice = p.createLocation === "ask" && !pathOnly;
  }
  onClose() { this.folder?.close(); super.onClose(); }
  onOpen() {
    const root = this.contentEl;
    this.modalEl.addClass("cfl-create");
    this.setTitle(this.pathOnly ? "选择存放位置" : "创建节点");
    const buttons: HTMLButtonElement[] = [];
    const action = (type: Choice["type"], icon: string, label: string, hint: string) => {
      const btn = root.createEl("button", { cls: "cfl-action", attr: { "data-action": type } });
      setIcon(btn.createSpan("cfl-action-icon"), icon);
      const body = btn.createSpan("cfl-action-body");
      body.createSpan({ text: label });
      body.createEl("small", { text: hint });
      buttons.push(btn);
      if (!this.pathOnly) btn.createEl("kbd", { text: String(buttons.length) });
      btn.onclick = () => this.take({ type, path: type === "new" && this.needChoice ? "" : this.path });
      return btn;
    };
    if (!this.pathOnly) {
      action("text", "type", "文本节点", "在白板上直接输入文字");
      action("new", "file-plus", "新建文件", "创建未命名 Markdown 笔记");
    }
    const row = root.createDiv("cfl-destination");
    setIcon(row.createSpan(), "folder");
    const select = row.createEl("select", { cls: "dropdown", attr: { "aria-label": "新建文件存放位置" } });
    const option = (value: string, text: string) => select.createEl("option", { value, text });
    const refresh = () => {
      select.empty();
      if (this.needChoice) option("", "选择存放位置…");
      option("native", "跟随 Obsidian");
      option("board", "白板所在文件夹");
      const dirs = new Set([this.p.createFolder, this.path.startsWith("dir:") ? this.path.slice(4) : ""]);
      for (const dir of dirs) if (dir) option("dir:" + dir, dir);
      for (const item of this.list) {
        const path = this.p.pathFolders[item.id];
        option(item.id, item.name + (path ? "" : " · 未指定文件夹")).title = path || "";
      }
      option("other", "选择其他文件夹…");
      if (!this.needChoice && !Array.from(select.options).some(o => o.value === this.path)) {
        option("", "请重新选择文件夹…");
        this.path = "";
      }
      select.value = this.needChoice ? "" : this.path;
      select.title = this.p.pathFolders[select.value] || select.selectedOptions[0]?.text || "";
    };
    refresh();
    select.onchange = () => {
      if (select.value === "other") {
        refresh();
        this.folder = new FolderPicker(this.app, dir => {
          this.path = "dir:" + dir;
          this.needChoice = false;
          refresh();
          buttons[this.pathOnly ? 0 : 1].focus();
        });
        this.folder.open();
      } else {
        this.path = select.value;
        this.needChoice = !this.path;
        refresh();
        buttons[this.pathOnly ? 0 : 1].focus();
      }
    };
    if (this.pathOnly) {
      const create = action("new", "file-plus", "新建文件", "在所选位置创建未命名笔记");
      create.onclick = () => {
        if (this.path) this.take({ type: "new", path: this.path });
        else select.focus();
      };
    } else {
      action("existing", "file-search", "添加已有文件", "搜索当前仓库，可批量添加");
      root.createDiv({ cls: "cfl-help", text: "↑ ↓  选择　 Enter  确认　 Esc  取消" });
    }
    root.onkeydown = e => {
      if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.target === select) return;
      const i = buttons.indexOf(root.ownerDocument.activeElement as HTMLButtonElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        buttons[(i + (e.key === "ArrowUp" ? -1 : 1) + buttons.length) % buttons.length].focus();
      } else if (/^[1-3]$/.test(e.key) && !this.pathOnly) {
        e.preventDefault();
        buttons[Number(e.key) - 1].click();
      } else if (e.key === "Enter") {
        e.preventDefault();
        buttons[Math.max(0, i)].click();
      }
    };
    const win = root.ownerDocument.defaultView!;
    const box = this.modalEl;
    const fit = (point: number, size: number, max: number) =>
      Math.max(10, Math.min(point + 8, max - size - 10)) + "px";
    box.style.left = fit(this.point.x, box.offsetWidth, win.innerWidth);
    box.style.top = fit(this.point.y, box.offsetHeight, win.innerHeight);
    queueMicrotask(() => {
      if (root.isConnected) (this.pathOnly ? select : buttons[0]).focus();
    });
  }
}
