import { App, prepareFuzzySearch, setIcon, type TFile } from "obsidian";
import { Picker } from "./node-picker";

export function availableFiles(files: TFile[], recent: string[], markdownOnly: boolean) {
  const order = new Map(recent.map((path, index) => [path, index]));
  return files.filter(file => !markdownOnly || file.extension.toLowerCase() === "md")
    .sort((a, b) => (order.get(a.path) ?? Infinity) - (order.get(b.path) ?? Infinity) ||
      b.stat.mtime - a.stat.mtime || a.path.localeCompare(b.path));
}

// Match paths without reading note bodies. For a blank query preserve recency.
export function searchFiles(files: TFile[], input: string) {
  const query = input.trim().replace(/\\/g, "/");
  if (!query) return files;
  const match = prepareFuzzySearch(query);
  const rows = [];
  for (const file of files) {
    const score = match(file.name) ?? match(file.path);
    if (score) rows.push({ file, score: score.score });
  }
  rows.sort((a, b) => b.score - a.score);
  return rows.map(row => row.file);
}

export class FilePicker extends Picker<TFile[] | "back"> {
  constructor(app: App, private files: TFile[], private back: boolean) { super(app); }

  onOpen() {
    this.setTitle("添加已有文件");
    this.modalEl.addClass("cfl-search");
    const root = this.contentEl;
    const bar = root.createDiv("cfl-search-bar");
    if (this.back) {
      const back = bar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "返回节点选择" } });
      setIcon(back, "arrow-left");
      back.onclick = () => this.take("back");
    }
    const input = bar.createEl("input", { attr: {
      type: "search", placeholder: "输入文件名或路径…", "aria-label": "搜索文件名或路径"
    } });
    const list = root.createDiv("cfl-files");
    const footer = root.createDiv("cfl-search-footer");
    const review = footer.createEl("button", { cls: "cfl-review" });
    const clear = footer.createEl("button", { text: "清空" });
    const done = footer.createEl("button", { cls: "mod-cta" });
    root.createDiv({ cls: "cfl-help", text: "↑ ↓  选择　 Ctrl + Enter  勾选　 Enter  添加　 Esc  取消" });
    const chosen = new Set<TFile>();
    let selectedOnly = false;
    let matches: TFile[] = [];
    let index = 0;
    let rendered = 0;
    const rows: HTMLDivElement[] = [];
    const controls = () => {
      review.setText(selectedOnly ? "显示全部" : "已选 " + chosen.size + " 项");
      review.disabled = !chosen.size;
      clear.disabled = !chosen.size;
      done.disabled = !chosen.size && !matches.length;
      done.setText(chosen.size ? "添加 " + chosen.size + " 个文件" : "添加文件");
    };
    const toggle = (file: TFile, row: HTMLElement) => {
      if (chosen.has(file)) chosen.delete(file);
      else chosen.add(file);
      if (selectedOnly) {
        selectedOnly = !!chosen.size;
        refresh();
      } else {
        row.querySelector("input")!.checked = chosen.has(file);
        controls();
      }
      input.focus();
    };
    const highlight = (i: number) => {
      rows[index]?.removeClass("is-selected");
      index = i;
      rows[i]?.addClass("is-selected");
    };
    // Append in pages so large vaults do not allocate thousands of DOM rows.
    const append = () => {
      const end = Math.min(matches.length, rendered + 60);
      for (; rendered < end; rendered++) {
        const i = rendered, file = matches[i];
        const row = list.createDiv("cfl-file");
        rows.push(row);
        const box = row.createEl("input", { attr: { type: "checkbox", "aria-label": file.path } });
        box.checked = chosen.has(file);
        const label = row.createDiv();
        label.createDiv({ text: file.name });
        label.createEl("small", { text: file.parent?.path || "/" });
        row.title = file.path;
        row.onmousemove = () => { if (index !== i) highlight(i); };
        row.onclick = e => {
          highlight(i);
          if (e.target === box || e.ctrlKey || e.metaKey || chosen.size) toggle(file, row);
          else this.take([file]);
        };
      }
    };
    const refresh = () => {
      matches = searchFiles(selectedOnly ? [...chosen] : this.files, input.value);
      rendered = 0;
      rows.length = 0;
      list.empty();
      list.scrollTop = 0;
      if (matches.length) { append(); highlight(0); }
      else list.createDiv({ cls: "cfl-empty", text: "没有匹配的文件" });
      controls();
    };
    list.onscroll = () => {
      if (rendered < matches.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 100) append();
    };
    review.onclick = () => { selectedOnly = !selectedOnly; input.value = ""; refresh(); input.focus(); };
    clear.onclick = () => { selectedOnly = false; chosen.clear(); refresh(); input.focus(); };
    done.onclick = () => {
      if (chosen.size) this.take([...chosen]);
      else if (matches[index]) this.take([matches[index]]);
    };
    input.oninput = refresh;
    input.onkeydown = e => {
      if (e.isComposing) return;
      if (e.key === "Enter") {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
          if (matches[index]) toggle(matches[index], rows[index]);
        } else done.click();
      } else if (matches.length && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        const next = Math.max(0, Math.min(matches.length - 1, index + (e.key === "ArrowUp" ? -1 : 1)));
        if (next >= rendered) append();
        highlight(next);
        rows[next].scrollIntoView({ block: "nearest" });
      }
    };
    refresh();
    queueMicrotask(() => { if (root.isConnected) input.focus(); });
  }
}
