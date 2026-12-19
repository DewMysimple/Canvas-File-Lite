import { Plugin, Notice } from "obsidian";
import { Card, counts } from "./card";
import { isFileNode, type Canvas, type CanvasApp, type CanvasNode, type CanvasView } from "./canvas";
import { wrap, type Undo } from "./wrap";

class CanvasFileLite extends Plugin {
  private stopped = false;
  private boards!: WeakMap<Canvas, { cards: WeakMap<CanvasNode, Card>; undo: Undo[] }>;
  private undo!: Undo[];

  onload() {
    this.stopped = false;
    this.boards = new WeakMap();
    this.undo = [];
    const registry = (this.app as CanvasApp).viewRegistry;
    const plugin = this;
    // Catch newly constructed boards before setViewData imports any nodes.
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
    this.addCommand({
      id: "inspect", name: "查看当前白板加载统计",
      checkCallback: checking => {
        const canvas = (this.app.workspace.activeLeaf?.view as CanvasView | undefined)?.canvas;
        if (!canvas?.nodes) return false;
        if (!checking) {
          const s = counts(canvas);
          new Notice("文件 " + s.files + "　仅标题 " + s.titles + "　正文视图 " + s.bodies +
            "　编辑中 " + s.editing + "　文本 " + s.texts, 7500);
        }
        return true;
      }
    });
  }

  private attach(canvas?: Canvas) {
    if (this.stopped || !canvas?.nodes || this.boards.has(canvas) ||
        typeof canvas.addNode !== "function") return;
    const cards = new WeakMap<CanvasNode, Card>(), undo: Undo[] = [];
    this.boards.set(canvas, { cards, undo });
    const attachNode = (node: CanvasNode) => {
      if (!cards.has(node) && isFileNode(node)) cards.set(node, new Card(node));
    };
    wrap(canvas, "addNode", next => function (this: Canvas, node, ...args) {
      const result = next.call(this, node, ...args);
      attachNode(node);
      return result;
    }, undo);
    for (const node of canvas.nodes.values()) attachNode(node);
  }

  onunload() {
    this.stopped = true;
    this.undo.reverse().forEach(fn => fn());
    for (const leaf of this.app.workspace.getLeavesOfType("canvas")) {
      const canvas = (leaf.view as CanvasView).canvas;
      if (!canvas) continue;
      const state = this.boards.get(canvas);
      if (!state) continue;
      state.undo.reverse().forEach(fn => fn());
      for (const node of canvas.nodes.values()) state.cards.get(node)?.restore();
    }
  }
}

export = CanvasFileLite;
