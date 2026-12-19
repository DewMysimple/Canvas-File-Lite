export const modes = {
  title: "仅显示标题", summary: "摘要预览", selected: "选中时显示正文",
  zoom: "缩放自适应", always: "始终显示正文", native: "沿用原生显示"
};
export const actions = { select: "仅选中", open: "跳转文件", edit: "在卡片内编辑", preview: "临时预览" };
export const doubles = { none: "无操作", open: actions.open, edit: actions.edit, preview: actions.preview };
export const labels = { open: actions.open, edit: actions.edit, select: actions.select };
export const targets = { current: "当前标签页", tab: "新标签页", split: "左右分屏", window: "新窗口" };
export const locations = { native: "跟随 Obsidian", folder: "指定文件夹", board: "白板所在文件夹",
  preset: "使用路径预设", ask: "每次询问存放位置" };
export const creationTypes = { ask: "每次询问", text: "文本节点", new: "新建文件", existing: "添加已有文件" };
export const memories = { board: "按白板分别记忆", last: "记住上次选择", default: "始终使用默认路径" };
export const afterCreate = { edit: "在卡片内编辑", open: "打开文件", only: "仅创建卡片" };
export const shiftActions = {
  ...creationTypes, edit: "新建并在卡片内编辑", open: "新建并打开文件",
  only: "仅创建文件卡片", none: "无操作"
};
export const alignments = { left: "左对齐", center: "居中", right: "右对齐" };
export const colors = { theme: "跟随主题", card: "跟随卡片", custom: "自定义" };
export const kinds = { markdown: "Markdown", image: "图片", pdf: "PDF", other: "其他附件" };

export type Mode = keyof typeof modes;
export type Kind = keyof typeof kinds;
export type Action = keyof typeof actions | "none";
export interface Preferences extends Record<Kind, Mode> {
  click: keyof typeof actions;
  doubleClick: keyof typeof doubles;
  labelClick: keyof typeof labels;
  target: keyof typeof targets;
  hover: boolean;
  hoverDelay: number;
  length: number;
  threshold: number;
  hideAfterEdit: boolean;
  label: boolean;
  title: boolean;
  extension: boolean;
  autoSize: boolean;
  fontSize: number;
  align: keyof typeof alignments;
  bold: boolean;
  color: keyof typeof colors;
  customColor: string;
  wrap: boolean;
  icon: boolean;
  path: boolean;
  offscreen: boolean;
  limit: number;
  releaseDelay: number;
  pause: boolean;
  resumeDelay: number;
  stats: boolean;
  folders: string;
  excluded: string;
  cards: Record<string, Mode>;
  activePreset: string;
  createEnabled: boolean;
  createType: keyof typeof creationTypes;
  existingAction: keyof typeof afterCreate;
  markdownOnly: boolean;
  pathMemory: keyof typeof memories;
  defaultPath: string;
  pathFolders: Record<string, string>;
  lastPath: string;
  boardPaths: Record<string, string>;
  createLocation: keyof typeof locations;
  createFolder: string;
  createAction: keyof typeof afterCreate;
  createTarget: keyof typeof targets;
  shiftAction: keyof typeof shiftActions;
  customWidth: boolean;
  customHeight: boolean;
  createWidth: number;
  createHeight: number;
}

export const defaults: Readonly<Preferences> = {
  markdown: "title", image: "native", pdf: "native", other: "native",
  click: "select", doubleClick: "edit", labelClick: "open", target: "current",
  hover: false, hoverDelay: 500, length: 120, threshold: 80, hideAfterEdit: true,
  label: true, title: true, extension: false, autoSize: true, fontSize: 24,
  align: "center", bold: true, color: "theme", customColor: "#7c5cbb", wrap: true,
  icon: false, path: false, offscreen: true, limit: 0, releaseDelay: 0,
  pause: true, resumeDelay: 250, stats: false, folders: "", excluded: "", cards: {},
  activePreset: "", createEnabled: true, createLocation: "native", createFolder: "",
  createType: "ask", existingAction: "only", markdownOnly: false, pathMemory: "board",
  pathFolders: {}, boardPaths: {}, defaultPath: "", lastPath: "",
  createAction: "open", createTarget: "tab", shiftAction: "text",
  customWidth: false, customHeight: false, createWidth: 400, createHeight: 200
};

export const ranges = {
  hoverDelay: [100, 2000, 50], length: [20, 1000, 10], threshold: [10, 300, 5],
  fontSize: [10, 72, 1], limit: [0, 100, 1], releaseDelay: [0, 5000, 50],
  resumeDelay: [0, 2000, 50], createWidth: [100, 2000, 10], createHeight: [60, 2000, 10]
} as const;
const choices = {
  click: actions, doubleClick: doubles, labelClick: labels, target: targets,
  align: alignments, color: colors, markdown: modes, image: modes, pdf: modes, other: modes,
  createType: creationTypes, existingAction: afterCreate, pathMemory: memories,
  createLocation: locations, createAction: afterCreate, createTarget: targets, shiftAction: shiftActions
};
const has = (object: object, value: string) => Object.prototype.hasOwnProperty.call(object, value);

export const isPathId = (id: string) => /^path-[a-f0-9-]+$/.test(id);
export const validFolder = (path: string) => path === "/" || !!path && !/[\\:*?"<>|\x00-\x1f]/.test(path) &&
  path.split("/").every(part => part && part !== "." && part !== ".." && !/[ .]$/.test(part));
export const validChoice = (id: string) => id === "native" || id === "board" || isPathId(id) ||
  id.startsWith("dir:") && validFolder(id.slice(4));

export function preferences(raw?: unknown): Preferences {
  const prefs: Preferences = { ...defaults, cards: {}, pathFolders: {}, boardPaths: {} };
  if (!raw || typeof raw !== "object") return prefs;
  for (const key of Object.keys(defaults) as (keyof Preferences)[]) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === "boolean" && typeof defaults[key] === "boolean") {
      Object.assign(prefs, { [key]: value });
    } else if (typeof value === "number" && Number.isFinite(value) && has(ranges, key)) {
      const [min, max] = ranges[key as keyof typeof ranges];
      Object.assign(prefs, { [key]: Math.max(min, Math.min(max, Math.round(value))) });
    } else if (typeof value === "string") {
      if (key === "defaultPath" && (!value || isPathId(value)) ||
          key === "lastPath" && validChoice(value) ||
          key === "excluded" || key === "folders" || key === "activePreset" || key === "createFolder" ||
          key === "customColor" && /^#[a-f0-9]{6}$/i.test(value) ||
          has(choices, key) && has(choices[key as keyof typeof choices], value)) {
        Object.assign(prefs, { [key]: value });
      }
    } else if ((key === "pathFolders" || key === "boardPaths") && value && typeof value === "object") {
      for (const [id, path] of Object.entries(value)) {
        if (typeof path !== "string") continue;
        if (key === "pathFolders" && isPathId(id) && validFolder(path)) prefs.pathFolders[id] = path;
        if (key === "boardPaths" && id.endsWith(".canvas") && validChoice(path)) prefs.boardPaths[id] = path;
      }
    } else if (key === "cards" && value && typeof value === "object") {
      for (const [id, mode] of Object.entries(value)) {
        if (id.startsWith("[") && typeof mode === "string" && has(modes, mode)) prefs.cards[id] = mode as Mode;
      }
    }
  }
  return prefs;
}

export const presets = {
  default: { name: "默认", markdown: "title", click: "select", hover: false, hideAfterEdit: true },
  fast: { name: "极致性能", markdown: "title", click: "open", hover: false, hideAfterEdit: true },
  read: { name: "阅读模式", markdown: "selected", click: "preview", hover: true, hideAfterEdit: true },
  edit: { name: "编辑模式", markdown: "selected", click: "edit", hover: false, hideAfterEdit: true },
  native: { name: "原生模式", markdown: "always", click: "select", hover: false, hideAfterEdit: false }
} as const;

export function preset(key: keyof typeof presets): Partial<Preferences> {
  const { name, ...behavior } = presets[key];
  const native = key === "native";
  return { ...behavior, activePreset: key, labelClick: "open", doubleClick: "edit",
    offscreen: !native, pause: !native, limit: key === "fast" ? 1 : 0, releaseDelay: 0 };
}

export function kind(extension: string): Kind {
  if (extension === "md") return "markdown";
  if (extension === "pdf") return "pdf";
  return /^(png|jpe?g|gif|bmp|webp|svg|avif|heic|tiff?)$/i.test(extension) ? "image" : "other";
}

const clean = (line: string) => line.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
const paths = (text: string) => text.split(/\r?\n/).map(clean).filter(Boolean);

export function inScope(path: string, prefs: Preferences) {
  const folders = paths(prefs.folders);
  return !paths(prefs.excluded).some(item => item === path || item + ".canvas" === path) &&
    (!folders.length || folders.some(dir => path.startsWith(dir + "/")));
}

export const keyFor = (path: string, id: string) => JSON.stringify([path, id]);

export function renameCards(cards: Preferences["cards"], oldPath: string, newPath: string) {
  const updated: Preferences["cards"] = {};
  for (const [key, mode] of Object.entries(cards)) {
    try {
      const [path, id] = JSON.parse(key);
      if (typeof path !== "string" || typeof id !== "string") continue;
      const moved = path === oldPath || path.startsWith(oldPath + "/");
      updated[moved ? keyFor(newPath + path.slice(oldPath.length), id) : key] = mode;
    } catch { /* Ignore malformed records in manually edited data. */ }
  }
  return updated;
}
