import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { discover, sync } from "../scripts/sync.mjs";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "dewcanvas-sync-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, "vaults"), a = join(root, "My Vault"), b = join(root, "sub", "测试库");
  const plugin = join(a, ".obsidian", "plugins", "canvas-file-lite");
  mkdirSync(plugin, { recursive: true });
  mkdirSync(join(b, ".obsidian"), { recursive: true });
  writeFileSync(join(dir, "obsidian.json"), JSON.stringify({vaults:{a:{path:a}}}));
  writeFileSync(join(a, ".obsidian", "community-plugins.json"), '["a","canvas-file-lite","b"]');
  writeFileSync(join(plugin, "manifest.json"), '{"id":"canvas-file-lite","version":"1.1.0"}');
  writeFileSync(join(plugin, "data.json"), '{"click":"open","labelClick":"select"}');
  writeFileSync(join(plugin, "main.js"), "previous");
  return {dir, root, a, b, plugin};
}

test("deploy finds registered and nested vaults once, enables, backs up, preserves settings and is idempotent", t => {
  const {dir, root, a, b, plugin} = fixture(t);
  const targets = discover(dir, [root]);
  assert.equal(targets.length, 2);
  assert.throws(() => sync(targets, dir, true), /Pending/);
  const r = sync(targets, dir);
  assert.equal(r.updated, 2);
  assert.equal(readFileSync(join(plugin, "data.json"), "utf8"), '{"click":"open","labelClick":"select"}');
  assert.equal(readFileSync(join(a, ".obsidian", "community-plugins.json"), "utf8"), '["a","canvas-file-lite","b"]');
  assert.deepEqual(JSON.parse(readFileSync(join(b, ".obsidian", "community-plugins.json"))), ["canvas-file-lite"]);
  const i = JSON.parse(readFileSync(join(r.backup,"vaults.json"))).findIndex(x => x.endsWith("My Vault"));
  assert.equal(readFileSync(join(r.backup,String(i),"main.js"),"utf8"),"previous");
  assert.deepEqual(readFileSync(join(r.backup,String(i),"data.json")),readFileSync(join(plugin,"data.json")));
  assert.equal(sync(targets, dir, true).verified, 2);
  assert.equal(sync(targets, dir).updated, 0);
});

test("preflight rejects malformed enable lists before touching any vault", t => {
  const {dir, a, b, plugin} = fixture(t);
  writeFileSync(join(b, ".obsidian", "community-plugins.json"), "{}");
  assert.throws(() => sync([a,b],dir), /Invalid/);
  assert.equal(readFileSync(join(plugin, "main.js"), "utf8"), "previous");
  assert.equal(existsSync(join(b, ".obsidian", "plugins")), false);
});
