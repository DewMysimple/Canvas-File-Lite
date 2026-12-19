import { isPathId, validChoice, validFolder, type Preferences } from "./options";
import { profileDirectory, updateLibrary } from "./presets";

export interface PathPreset { id: string; name: string }
export type Change = (patch: Partial<Preferences>) => void;

function validate(raw: unknown): PathPreset[] {
  if (!Array.isArray(raw)) throw Error("无法读取路径预设列表。");
  const ids = new Set(), names = new Set();
  return raw.map(item => {
    const id = item?.id, name = typeof item?.name === "string" ? item.name.trim() : "";
    if (typeof id !== "string" || !isPathId(id) || ids.has(id)) throw Error("路径预设编号无效。");
    if (!name || name.length > 64 || /[\x00-\x1f]/.test(name)) throw Error("请输入 1 到 64 个字符的名称。");
    if (names.has(name.toLowerCase())) throw Error("已有同名路径预设。");
    ids.add(id);
    names.add(name.toLowerCase());
    return { id, name };
  });
}

// Only the ordered names and stable IDs cross vault boundaries.
export class PathLibrary {
  private readonly file: string;
  constructor(directory = profileDirectory()) {
    this.file = require("path").join(directory, "dewcanvas-paths.json");
  }
  read(): PathPreset[] {
    const io: typeof import("fs") = require("fs");
    return io.existsSync(this.file) ? validate(JSON.parse(io.readFileSync(this.file, "utf8"))) : [];
  }
  save(before: PathPreset[], next: PathPreset[]) {
    return updateLibrary(this.file, () => {
      if (JSON.stringify(this.read()) !== JSON.stringify(before)) {
        throw Error("其他仓库已修改路径预设，请重新打开管理窗口。");
      }
      return validate(next);
    });
  }
}

export function initialPath(p: Preferences, board: string) {
  const remembered = p.pathMemory === "board" ? p.boardPaths[board] : p.pathMemory === "last" ? p.lastPath : "";
  if (remembered) return remembered;
  if (p.createLocation === "folder") return "dir:" + p.createFolder;
  if (p.createLocation === "preset") return p.defaultPath;
  return p.createLocation === "board" ? "board" : "native";
}

export function remember(p: Preferences, board: string, choice: string): Partial<Preferences> {
  if (!validChoice(choice)) return {};
  if (p.pathMemory === "board" && p.boardPaths[board] !== choice) {
    return { boardPaths: { ...p.boardPaths, [board]: choice } };
  }
  if (p.pathMemory === "last" && p.lastPath !== choice) return { lastPath: choice };
  return {};
}

export function resolvePath(p: Preferences, choice: string, list: PathPreset[]) {
  if (isPathId(choice)) return list.some(r => r.id === choice) ? p.pathFolders[choice] : undefined;
  if (choice.startsWith("dir:") && validFolder(choice.slice(4))) return choice.slice(4);
}

export function renamePaths(p: Preferences, from: string, to: string) {
  const move = (s: string) => s === from || s.startsWith(from + "/") ? to + s.slice(from.length) : s;
  const choice = (s: string) => s.startsWith("dir:") ? "dir:" + move(s.slice(4)) : s;
  const before = { createFolder: p.createFolder, pathFolders: p.pathFolders,
    lastPath: p.lastPath, boardPaths: p.boardPaths };
  const after = {
    createFolder: move(p.createFolder),
    pathFolders: Object.fromEntries(Object.entries(p.pathFolders).map(([id, path]) => [id, move(path)])),
    lastPath: choice(p.lastPath),
    boardPaths: Object.fromEntries(Object.entries(p.boardPaths).map(([id, path]) => [move(id), choice(path)]))
  };
  return JSON.stringify(before) === JSON.stringify(after) ? {} : after;
}
