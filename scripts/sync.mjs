import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import { Script } from "node:vm";

const project = fileURLToPath(new URL("../", import.meta.url));
const id = "canvas-file-lite"; // Stable since 1.0. Keep hotkeys, enablement and data.json.
const files = ["main.js", "styles.css", "manifest.json"];
const read = file => existsSync(file) ? readFileSync(file) : null;
const json = data => JSON.parse(data.toString("utf8").replace(/^\uFEFF/, ""));
const encode = value => Buffer.from(JSON.stringify(value, null, 2) + "\n");
const same = (a, b) => a === b || Boolean(a && b && a.equals(b));

export function discover(profile, roots) {
  const vaults = new Set();
  const registry = json(readFileSync(join(profile, "obsidian.json")));
  for (const { path } of Object.values(registry.vaults)) vaults.add(realpathSync(path));
  function scan(folder) {
    for (const item of readdirSync(folder, { withFileTypes: true })) {
      if (!item.isDirectory() || item.isSymbolicLink()) continue;
      if (item.name === ".obsidian") vaults.add(folder);
      else if (![".git", ".trash", ".tmp.driveupload", ".tmp.drivedownload"].includes(item.name)) {
        scan(join(folder, item.name));
      }
    }
  }
  for (const root of roots) scan(realpathSync(root));
  if (!vaults.size) throw Error("No vaults found");
  return [...vaults].sort();
}

function checkPath(file, directory) {
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (stat && (stat.isSymbolicLink() || !(directory ? stat.isDirectory() : stat.isFile()))) {
    throw Error("Unexpected file type or link at " + file);
  }
}

function replace(file, data) {
  if (!data) return unlinkSync(file);
  mkdirSync(dirname(file), { recursive: true });
  const stage = file + "." + randomUUID() + ".tmp";
  writeFileSync(stage, data, { flag: "wx" });
  try { renameSync(stage, file); }
  catch (e) { unlinkSync(stage); throw e; }
}

function plan(vault, source) {
  const config = join(vault, ".obsidian");
  const folder = join(config, "plugins", id);
  const list = join(config, "community-plugins.json");
  if (!existsSync(config)) throw Error("Missing .obsidian in " + vault);
  for (const dir of [config, dirname(folder), folder]) checkPath(dir, true);
  const settings = join(folder, "data.json");
  for (const file of [list, settings, ...files.map(name => join(folder, name))]) checkPath(file, false);
  const stored = read(list);
  const ids = stored ? json(stored) : [];
  if (!Array.isArray(ids) || ids.some(item => typeof item !== "string")) throw Error("Invalid " + list);
  const existing = read(join(folder, "manifest.json"));
  if (existing && json(existing).id !== id) throw Error("Unexpected plugin in " + folder);
  const enabled = ids.includes(id) ? stored : encode([...ids, id]);
  const assets = files.map(name => ({ file: join(folder, name), data: source[name], name }));
  assets.push({ file: list, data: enabled, name: "community-plugins.json" });
  const records = assets.map(a => ({ ...a, before: read(a.file) }));
  return { vault, records, settings, original: read(settings), changed: records.some(r => !same(r.data, r.before)) };
}

export function sync(vaults, backupRoot, verify = false) {
  const source = Object.fromEntries(files.map(f => [f, readFileSync(join(project, "dist", id, f))]));
  const manifest = json(source["manifest.json"]);
  if (manifest.id !== id || !same(source["manifest.json"], Buffer.from(readFileSync(join(project, "manifest.json"), "utf8").replaceAll("\r\n", "\n")))) {
    throw Error("Rebuild the plugin before deployment.");
  }
  new Script(source["main.js"].toString("utf8"));
  // Validate all destinations and finish every backup before the first write.
  const plans = vaults.map(v => plan(v, source));
  const changed = plans.filter(p => p.changed);
  if (verify && changed.length) throw Error("Pending vaults: " + changed.map(p => p.vault).join(", "));
  let backup;
  if (changed.length) {
    mkdirSync(backupRoot, { recursive: true });
    backup = mkdtempSync(join(backupRoot, "v" + manifest.version + "-" + Date.now() + "-"));
    writeFileSync(join(backup, "vaults.json"), encode(changed.map(p => p.vault)));
    for (const [i, p] of changed.entries()) {
      const destination = join(backup, String(i));
      mkdirSync(destination);
      for (const r of p.records) if (r.before) writeFileSync(join(destination, r.name), r.before);
      if (p.original) writeFileSync(join(destination, "data.json"), p.original);
    }
  }
  const written = [];
  try {
    for (const p of plans) {
      for (const r of p.records) {
        if (same(r.before, r.data)) continue;
        if (!same(read(r.file), r.before)) throw Error("Changed during sync: " + r.file);
        replace(r.file, r.data);
        written.push(r);
      }
      for (const r of p.records) if (!same(read(r.file), r.data)) throw Error("Verification failed: " + r.file);
      if (!same(read(p.settings), p.original)) throw Error("Settings changed during sync: " + p.vault);
    }
  } catch (error) {
    const errors = [error];
    for (const r of written.reverse()) {
      try {
        if (!same(read(r.file), r.data)) throw Error("Concurrent change: " + r.file);
        replace(r.file, r.before);
      } catch (e) { errors.push(e); }
    }
    throw new AggregateError(errors, "Deployment stopped. Backup: " + backup);
  }
  return { version: manifest.version, verified: plans.length, updated: changed.length, backup };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, path] = process.argv.slice(2);
  if (!["--all", "--check", "--vault"].includes(mode)) throw Error("Use --all, --check or --vault <path>");
  const profile = join(process.env.APPDATA ?? join(homedir(), ".config"), "obsidian");
  const roots = read(join(project, "sync.local.json"));
  const vaults = mode === "--vault" ? [realpathSync(path)] : discover(profile, roots ? json(roots) : []);
  const backup = join(process.env.LOCALAPPDATA ?? homedir(), "DewCanvas", "backups");
  console.log(sync(vaults, backup, mode === "--check"));
}
