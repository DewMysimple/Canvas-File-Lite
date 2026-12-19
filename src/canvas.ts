import type { App, Menu, PaneType, TFile, View, WorkspaceLeaf } from "obsidian";

// Only the Canvas internals used by the plugin. Obsidian's public types do
// not describe these views. Check the live instance before wrapping methods.
export interface CanvasApp extends App {
  viewRegistry?: {
    getViewCreatorByType(type: string): ((leaf: WorkspaceLeaf) => CanvasView) | undefined;
  };
  embedRegistry: {
    getEmbedCreator(file: TFile): ((
      context: {
        app: App;
        containerEl: HTMLElement;
        sourcePath: string;
        linktext: string;
        depth: number;
      },
      file: TFile,
      subpath: string
    ) => MarkdownEmbed) | undefined;
  };
}

export interface CanvasView extends View {
  canvas?: Canvas;
  file?: TFile;
}

export interface Canvas {
  wrapperEl?: HTMLElement;
  config?: { defaultFileNodeDimensions: { width: number; height: number } };
  posFromEvt?(event: MouseEvent): { x: number; y: number };
  createTextNode?(options: { pos: { x: number; y: number }; position: "center" }): CanvasNode;
  requestSave?(): void;
  updateSelection?(change: () => void): void;
  getFilePathToStore?(file: TFile): string | null;
  createFileNode?(options: {
    save?: boolean;
    focus?: boolean;
    file: TFile;
    pos: { x: number; y: number };
    position: "center";
    size?: { width: number; height: number };
  }): FileNode;
  scale: number;
  isDragging?: boolean;
  viewportChanged?: boolean;
  virtualize(): void;
  getViewportNodes?(): CanvasNode[];
  setDragging(dragging: boolean): void;
  markViewportChanged(): void;
  unload(): void;
  removeNode(node: CanvasNode): void;
  nodes: Map<string, CanvasNode>;
  view: CanvasView;
  readonly: boolean;
  selection: Set<CanvasNode>;
  addNode(node: CanvasNode): void;
  markDirty(node: CanvasNode): void;
  selectOnly(node: CanvasNode): void;
}

export interface CanvasNode {
  file?: (TFile & { deleted?: boolean }) | null;
  child?: {
    previewMode?: unknown;
    editMode?: { cm: { state: { doc: { toString(): string } } } } | null;
    savePromise?: Promise<void>;
    unload(): void;
  } | null;
  getData(): { type: string };
  setText?(text: string): void;
}

interface MarkdownEmbed extends NonNullable<CanvasNode["child"]> {
  text: string;
  lastSavedData: string;
  dirty: boolean;
  useLocalPropertiesFoldState: boolean;
  editable: boolean;
  useIframe: boolean;
  requestEdit(): void;
  load(): void;
  loadFile(): Promise<void>;
  showPreview(save: boolean): void;
}

export interface FileNode extends CanvasNode {
  attach?(): void;
  id: string;
  placeholderEl?: HTMLElement;
  isAttached?: boolean;
  app: CanvasApp;
  canvas: Canvas;
  filePath: string;
  subpath: string;
  nodeEl: HTMLElement;
  labelEl?: HTMLElement | null;
  containerEl?: HTMLElement;
  contentEl: HTMLElement;
  isEditing: boolean;
  initialized: boolean;
  destroyed: boolean;
  openInLeaf?(newLeaf: boolean | PaneType): Promise<void>;
  setFilePath(path: string, subpath: string): void;
  render(): void;
  unmountContent(): void;
  mountContent(): void;
  updateBreakpoint(show: boolean): void;
  isEditable(): boolean;
  startEditing(): void;
  blur(): void;
  showMenu(menu: Menu): void;
  unloadChild(): void;
  onFileFocus(): void;
}

export function isFileNode(node: CanvasNode): node is FileNode {
  const candidate = node as Partial<FileNode>;
  if (!candidate.nodeEl || typeof candidate.setFilePath !== "function") return false;
  const methods = ["render", "unmountContent", "mountContent", "updateBreakpoint", "isEditable",
    "startEditing", "blur", "showMenu", "unloadChild", "onFileFocus"] as const;
  return methods.every(key => typeof candidate[key] === "function");
}
