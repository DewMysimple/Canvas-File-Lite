import { setIcon, type TFile } from "obsidian";
import type { FileNode } from "./canvas";
import { kind, type Mode, type Preferences } from "./options";

const icons = { markdown: "file-text", image: "image", pdf: "file-type", other: "file" };

export function excerpt(text: string, length: number) {
  const body = text.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?:\r?\n|$)/, "")
    .slice(0, length * 12 + 2048)
    .replace(/!?\[\[(?:[^\]\n|]+\|)?([^\[\]\n]+)\]\]/g, "$1")
    .replace(/!?\[([^\]\n]+)\]\([^\n)]*\)/g, "$1")
    .replace(/^\s*(?:#+\s+|>\s*|[-*+]\s+|```.*$)/gm, "")
    .replace(/(\*\*|__|`|~~)([^\n]+?)\1/g, "$2")
    .replace(/\s+/g, " ").trim();
  const chars = Array.from(body);
  return chars.slice(0, length).join("") + (chars.length > length ? "…" : "");
}

export class FileTitle {
  // Advanced Canvas searches this small record without loading the Markdown view.
  data = "";
  unload() {}
  private key = "";
  private summary?: string;
  private pending = 0;
  private output?: HTMLElement;

  clear() {
    this.pending++;
    this.key = "";
    this.output = undefined;
    this.summary = undefined;
  }

  private load(node: FileNode, file: TFile, length: number) {
    const key = JSON.stringify([file.path, file.stat.mtime, length]);
    if (this.key === key) return;
    this.key = key;
    this.summary = undefined;
    const ticket = ++this.pending;
    const show = (value: string) => {
      if (ticket !== this.pending || node.destroyed || node.file !== file) return;
      this.summary = value;
      if (this.output) this.output.textContent = value;
    };
    void node.app.vault.cachedRead(file).then(text => show(excerpt(text, length)),
      () => show("无法读取摘要"));
  }

  paint(node: FileNode, prefs: Preferences, mode: Mode, canRead: boolean) {
    const file = node.file!;
    const type = kind(file.extension);
    const label = (prefs.extension ? file.name : file.basename) +
      (type === "markdown" && node.subpath ? " › " + node.subpath.slice(1) : "");
    if (node.labelEl && node.labelEl.textContent !== label) node.labelEl.textContent = label;
    const box = node.placeholderEl;
    if (!box || node.child !== this) return;
    this.output = undefined;
    box.replaceChildren();
    const create = (cls: string, text = "") => {
      const el = box.ownerDocument.createElement("span");
      el.className = cls;
      el.textContent = text;
      box.appendChild(el);
      return el;
    };
    if (prefs.icon) setIcon(create("cfl-icon"), icons[type]);
    if (prefs.title) create("cfl-name", label);
    if (prefs.path) create("cfl-path", file.path);
    if (mode === "summary") {
      if (type === "markdown") {
        if (canRead) this.load(node, file, prefs.length);
        this.output = create("cfl-summary", this.summary ?? "");
      } else {
        create("cfl-summary", file.extension.toUpperCase() + " · " + Math.ceil(file.stat.size / 1024) + " KB");
      }
    }
  }
}
