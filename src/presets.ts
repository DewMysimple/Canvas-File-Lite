import { preferences, presets, type Preferences } from "./options";

type Snapshot = Omit<Preferences, "cards" | "activePreset" | "pathFolders" | "lastPath" | "boardPaths">;
export interface SharedPreset { id: string; name: string; values: Snapshot }

export function snapshot(prefs: Preferences): Snapshot {
  const { cards, activePreset, pathFolders, lastPath, boardPaths, ...values } = preferences(prefs);
  return values;
}

export function validName(raw: string, list: SharedPreset[], except?: string) {
  const name = raw.trim();
  if (!name || name.length > 64 || /[\x00-\x1f]/.test(name)) throw Error("请输入 1 到 64 个字符的预设名。");
  if (Object.values(presets).some(p => p.name === name) ||
      list.some(p => p.id !== except && p.name.toLowerCase() === name.toLowerCase())) {
    throw Error("已有同名预设，请换一个名字。");
  }
  return name;
}

// Validate imported data before it reaches a dropdown or a file operation.
export function decodePreset(raw: unknown) {
  const data = raw as Partial<SharedPreset> | null;
  const values = data?.values;
  if (!values || typeof data?.name !== "string" || typeof values !== "object" ||
      Array.isArray(values) || !Object.hasOwn(values, "markdown")) throw Error("预设内容无效。");
  const result = snapshot(preferences(values));
  for (const key of Object.keys(result) as (keyof Snapshot)[]) {
    if (Object.hasOwn(values, key) && values[key] !== result[key]) throw Error("无效的预设选项 " + key);
  }
  return { name: validName(data.name, []), values: result };
}

export function fromJSON(text: string) {
  const raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (raw?.format !== "dewcanvas/1") throw Error("请选择 DewCanvas 导出的 JSON 预设。");
  return decodePreset(raw);
}

export function toJSON({ name, values }: SharedPreset) {
  return JSON.stringify({ format: "dewcanvas/1", name, values }, null, 2);
}

type Desktop = {
  app: { getPath(key: string): string };
  dialog: {
    showOpenDialog(options: object): Promise<{ filePaths: string[] }>;
    showSaveDialog(options: object): Promise<{ filePath?: string }>;
  };
};
const desktop = (): Desktop => require("electron").remote;
const fs = () => require("fs") as typeof import("fs");
const filters = [{ name: "DewCanvas", extensions: ["json"] }];

export async function importPreset() {
  const { filePaths } = await desktop().dialog.showOpenDialog({ filters, properties: ["openFile"] });
  const file = filePaths[0];
  if (!file) return;
  if (fs().statSync(file).size > 1024 * 1024) throw Error("预设文件过大。");
  return fromJSON(await fs().promises.readFile(file, "utf8"));
}

export async function exportPreset(item: SharedPreset) {
  const safeName = item.name.replace(/[\\/<>:"|?*]/g, "_");
  const { filePath } = await desktop().dialog.showSaveDialog({ filters, defaultPath: "DewCanvas-" + safeName + ".json" });
  if (filePath) await fs().promises.writeFile(filePath, toJSON(item), "utf8");
}

// Libraries are shared within this desktop profile. Re-read under an exclusive
// staging file to avoid silently overwriting edits made in a second window.
export const profileDirectory = () => desktop().app.getPath("userData");
export function updateLibrary<T>(file: string, update: () => T): T {
  const io = fs(), temp = file + ".tmp";
  const fd = io.openSync(temp, "wx", 0o600);
  let closed = false;
  try {
    const data = update();
    io.writeFileSync(fd, JSON.stringify(data, null, 2));
    io.fsyncSync(fd);
    io.closeSync(fd);
    closed = true;
    io.renameSync(temp, file);
    return data;
  } catch (e) {
    if (!closed) io.closeSync(fd);
    io.unlinkSync(temp);
    throw e;
  }
}

export class PresetLibrary {
  private readonly file: string;
  constructor(directory = profileDirectory()) {
    this.file = require("path").join(directory, "dewcanvas-presets.json");
  }
  read(): SharedPreset[] {
    const io = fs();
    if (!io.existsSync(this.file)) return [];
    const data = JSON.parse(io.readFileSync(this.file, "utf8"));
    if (!Array.isArray(data)) throw Error("共享预设文件无效。");
    const list: SharedPreset[] = [];
    for (const row of data) {
      const { name, values } = decodePreset(row);
      if (typeof row.id !== "string" || !/^user-[a-f0-9-]+$/.test(row.id) ||
          list.some(p => p.id === row.id)) throw Error("共享预设编号无效。");
      list.push({ id: row.id, name: validName(name, list), values });
    }
    return list;
  }

  // The exclusive staging file serializes writers. Recheck the specific
  // preset under the lock so another window's changes cannot be overwritten.
  save(previous?: SharedPreset, replacement?: Pick<SharedPreset, "name" | "values">) {
    let item: SharedPreset | undefined;
    updateLibrary(this.file, () => {
      const list = this.read();
      const index = previous ? list.findIndex(p => p.id === previous.id) : list.length;
      if (previous && (index < 0 || JSON.stringify(previous) !== JSON.stringify(list[index]))) {
        throw Error("其他仓库已修改此预设，请刷新后重试。");
      }
      if (replacement) {
        const { name, values } = decodePreset(replacement);
        item = { id: previous?.id ?? "user-" + crypto.randomUUID(), name: validName(name, list, previous?.id), values };
        list[index] = item;
      } else if (previous) list.splice(index, 1);
      return list;
    });
    return item;
  }
}
