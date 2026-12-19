import type { TAbstractFile } from "obsidian";
import { isFileNode, type Canvas, type CanvasNode, type FileNode } from "./canvas";
import { Card, statistics } from "./card";
import { inScope, keyFor, kind, type Mode, type Preferences } from "./options";
import { CardModeModal } from "./settings";
import { installCreation } from "./creation";
import { wrap, type Undo } from "./wrap";

export class Board {
  private readonly cards = new Map<CanvasNode, Card>();
  private readonly undo: Undo[] = [];
  private path = "";
  enabled = false;
  private paused = false;
  private resume?: ReturnType<typeof setTimeout>;
  private stopped = false;
  private queued = false;
  private syncing = false;
  private badge?: HTMLElement;
  private dynamic = false;
  private hasOverrides = false;
  private moved = false;

  constructor(readonly canvas: Canvas, readonly prefs: Preferences,
    private readonly change: (patch: Partial<Preferences>) => void, detach: () => void) {
    this.scope();
    this.undo.push(installCreation(canvas, prefs, () => this.enabled && !this.stopped, change));
    const attach = (node: CanvasNode) => {
      if (!this.cards.has(node) && isFileNode(node)) {
        this.cards.set(node, new Card(node, this));
        this.changed();
      }
    };
    wrap(canvas, "addNode", next => (node, ...args) => {
      const result = next.call(canvas, node, ...args);
      attach(node);
      return result;
    }, this.undo);
    if (typeof canvas.removeNode === "function") wrap(canvas, "removeNode", next => node => {
      const result = next.call(canvas, node);
      this.cards.get(node)?.restore();
      this.cards.delete(node);
      this.changed();
      return result;
    }, this.undo);
    if (typeof canvas.unload === "function") wrap(canvas, "unload", next => () => {
      try { return next.call(canvas); } finally { detach(); }
    }, this.undo);
    // Canvas runs virtualize before rendering newly visible nodes and blurring
    // the previous selection. Decide which embeds to mount in that same frame.
    if (typeof canvas.virtualize === "function") wrap(canvas, "virtualize", next => () => {
      const result = next.call(canvas);
      if (this.path !== (canvas.view.file?.path ?? "")) this.configureBoard();
      else if (this.dynamic) {
        if (canvas.viewportChanged || canvas.isDragging || this.moved) this.motion();
        this.moved = !!(canvas.viewportChanged || canvas.isDragging);
        this.sync();
      }
      return result;
    }, this.undo);
    if (typeof canvas.markViewportChanged === "function") wrap(canvas, "markViewportChanged", next => () => {
      this.moved = true;
      return next.call(canvas);
    }, this.undo);
    if (typeof canvas.setDragging === "function") wrap(canvas, "setDragging", next => dragging => {
      this.moved = true;
      return next.call(canvas, dragging);
    }, this.undo);
    for (const node of canvas.nodes.values()) attach(node);
    this.configureBoard();
  }

  private scope() {
    this.path = this.canvas.view.file?.path ?? "";
    this.enabled = inScope(this.path, this.prefs);
    const prefix = "[" + JSON.stringify(this.path) + ",";
    this.hasOverrides = Object.keys(this.prefs.cards).some(key => key.startsWith(prefix));
    this.dynamic = this.enabled && (this.prefs.stats || this.prefs.hover ||
      this.prefs.click === "preview" || this.prefs.doubleClick === "preview" ||
      !this.prefs.hideAfterEdit || !!this.prefs.releaseDelay ||
      [this.prefs.markdown, this.prefs.pdf, this.prefs.image, this.prefs.other]
        .some(mode => mode !== "title" && mode !== "native") ||
      this.hasOverrides);
  }

  override(node: FileNode): Mode | undefined {
    if (!this.hasOverrides || !this.path || !node.id) return;
    return this.prefs.cards[keyFor(this.path, node.id)];
  }

  mode(node: FileNode): Mode {
    if (!this.enabled || !node.file || node.file.deleted) return "native";
    return this.override(node) ?? this.prefs[kind(node.file.extension)];
  }

  configure(node: FileNode) {
    if (!node.file || !this.path || !node.id) return;
    const type = kind(node.file.extension);
    new CardModeModal(node.app, node.file.name, this.prefs[type], this.override(node), mode => {
      if (node.destroyed || !this.path || this.stopped) return;
      const key = keyFor(this.path, node.id);
      const cards = { ...this.prefs.cards };
      if (mode) cards[key] = mode;
      else delete cards[key];
      this.change({ cards });
    }).open();
  }

  private motion() {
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
        const style = (key: string, value: string) => el.style.setProperty("--cfl-" + key, value);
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

  private clearStyle(el: HTMLElement) {
    this.badge?.remove();
    this.badge = undefined;
    for (const key of ["font-size", "weight", "align", "color"]) el.style.removeProperty("--cfl-" + key);
    delete el.dataset.cflLabel;
    delete el.dataset.cflClick;
    delete el.dataset.cflEllipsis;
    delete el.dataset.cflCardColor;
  }

  modified(file: TAbstractFile) {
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
      const visible = this.dynamic && c.getViewportNodes && c.wrapperEl?.isConnected && c.nodes.size
        ? new Set(c.getViewportNodes()) : null;
      const rows = [];
      let slots = this.prefs.limit || Infinity;
      for (const [node, card] of this.cards) {
        const mode = this.mode(card.node);
        const inside = visible ? visible.has(node) : card.node.isAttached !== false;
        const rank = card.priority(mode, inside, this.paused);
        if (rank === 100) slots--;
        rows.push({ card, mode, rank, inside });
      }
      // Stable tie-breaking prevents an unchanged viewport from cycling embeds.
      if (slots < rows.length) rows.sort((a, b) => b.rank - a.rank);
      // Release before allocating so even a one-card limit holds during switches.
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
    } finally { this.syncing = false; }
  }

  restore() {
    this.stopped = true;
    clearTimeout(this.resume);
    this.undo.reverse().forEach(fn => fn());
    if (this.canvas.wrapperEl) this.clearStyle(this.canvas.wrapperEl);
    for (const card of this.cards.values()) card.restore();
    this.cards.clear();
  }
}
