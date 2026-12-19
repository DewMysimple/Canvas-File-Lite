import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import { buildSync } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = name => readFileSync(join(root, name));
const { id, version } = JSON.parse(read("manifest.json"));
const dir = `dist/${id}`;
const names = ["main.js", "manifest.json", "styles.css"];

test("plugin ID and version agree across manifest, package and lockfile", () => {
  const lock = JSON.parse(read("package-lock.json"));
  for (const data of [JSON.parse(read("package.json")), lock, lock.packages[""]]) {
    assert.equal(data.name, id);
    assert.equal(data.version, version);
  }
});

test("install directory and ZIP contain only the matching production files", () => {
  const zip = unzipSync(read(`dist/DewCanvas-v${version}.zip`));
  assert.deepEqual(Object.keys(zip).sort(), names.map(name => `${id}/${name}`));
  assert.deepEqual(readdirSync(join(root, dir)).sort(), names);
  for (const name of names) {
    assert.deepEqual(Buffer.from(zip[`${id}/${name}`]), read(`${dir}/${name}`));
  }
  for (const name of ["manifest.json", "styles.css"]) {
    assert.equal(read(`${dir}/${name}`).toString(), read(name).toString().replaceAll("\r\n", "\n"));
  }
  const result = buildSync({
    absWorkingDir: root, entryPoints: ["src/main.ts"], bundle: true,
    external: ["obsidian", "electron", "fs", "path"], format: "cjs", target: "es2020", write: false,
  });
  assert.equal(read(`${dir}/main.js`).toString(), result.outputFiles[0].text);
});
