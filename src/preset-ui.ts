import { type App, Menu, Modal, Notice, Setting } from "obsidian";
import { preset, presets, type Preferences } from "./options";
import { exportPreset, importPreset, PresetLibrary, snapshot, type SharedPreset } from "./presets";

function report(error: unknown) {
  console.error("DewCanvas", error);
  new Notice("DewCanvas · " + (error instanceof Error ? error.message : "无法读写共享预设。"));
}

function ask(app: App, title: string, value: string, apply: (name: string) => void) {
  const modal = new Modal(app);
  modal.setTitle(title);
  const input = modal.contentEl.createEl("input", { cls: "cfl-preset-name", attr: {
    type: "text", maxlength: "64", placeholder: "预设名称", "aria-label": "预设名称"
  } });
  input.value = value;
  const submit = () => {
    try { apply(input.value); modal.close(); } catch (error) { report(error); input.focus(); }
  };
  input.onkeydown = e => {
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); submit(); }
  };
  new Setting(modal.contentEl).addButton(b => b.setButtonText("取消").onClick(() => modal.close()))
    .addButton(b => b.setButtonText("保存").setCta().onClick(submit));
  modal.open();
  input.focus();
  input.select();
}

export function presetControls(app: App, row: Setting, values: Preferences,
  apply: (data: Partial<Preferences>) => void, refresh: () => void) {
  let list: SharedPreset[] = [];
  const current = () => list.find(p => p.id === values.activePreset);
  const builtIn = () => Object.entries(presets).find(([id]) => id === values.activePreset);
  const describe = () => {
    const active = current(), base = builtIn();
    if (active) {
      const same = JSON.stringify(active.values) === JSON.stringify(snapshot(values));
      row.setDesc("当前预设 · " + active.name + (same ? "" : "（与共享版本不同）"));
    } else if (base) row.setDesc("上次应用 · " + base[1].name + "（内置）");
    else row.setDesc("自定义预设在本机各仓库共享，单卡设置仅保存在当前仓库。");
  };
  row.settingEl.addClass("cfl-presets");
  row.addDropdown(d => {
    const select = d.selectEl;
    const update = () => {
      try { list = new PresetLibrary().read(); }
      catch (error) { report(error); }
      select.empty();
      d.addOption("", "应用预设…");
      for (const [id, item] of Object.entries(presets)) d.addOption(id, item.name);
      if (list.length) {
        const group = select.createEl("optgroup", { attr: { label: "我的预设" } });
        for (const item of list) group.createEl("option", { text: item.name, value: item.id });
      }
      d.setValue("");
      describe();
    };
    update();
    select.onpointerdown = update;
    select.onfocus = update;
    d.onChange(id => {
      const item = list.find(p => p.id === id);
      if (item) apply({ ...item.values, activePreset: id });
      else if (Object.hasOwn(presets, id)) apply(preset(id as keyof typeof presets));
    });
  });

  row.addExtraButton(b => b.setIcon("ellipsis").setTooltip("管理预设").onClick(() => {
    const active = current();
    const saved = active ?? { name: builtIn()?.[1].name ?? "当前设置", id: "", values: snapshot(values) };
    const menu = new Menu();
    const action = (label: string, icon: string, handler: () => void | Promise<void>, disabled = false) =>
      menu.addItem(i => i.setTitle(label).setIcon(icon).setDisabled(disabled).onClick(async () => {
        try { await handler(); } catch (error) { report(error); refresh(); }
      }));
    const saveAs = (title: string, name: string, data: SharedPreset["values"], select = false) =>
      ask(app, title, name, value => {
        const item = new PresetLibrary().save(undefined, { name: value, values: data });
        if (select && item) apply({ activePreset: item.id });
        else refresh();
      });
    const confirm = (remove: boolean) => {
      if (!active) return;
      const dialog = new Modal(app);
      const verb = remove ? "删除" : "更新";
      dialog.setTitle(verb + "共享预设「" + active.name + "」？");
      dialog.contentEl.createEl("p", { text: (remove ? "所有仓库都会移除此预设。" : "将当前设置保存到此预设。") +
        "各仓库正在使用的配置和单卡设置保持不变。" });
      new Setting(dialog.contentEl).addButton(c => c.setButtonText("取消").onClick(() => dialog.close()))
        .addButton(c => c.setButtonText(verb).setWarning().onClick(() => {
          try {
            new PresetLibrary().save(active, remove ? undefined : { name: active.name, values: snapshot(values) });
            if (remove) apply({ activePreset: "" });
            else refresh();
          } catch (err) { report(err); refresh(); }
          dialog.close();
        }));
      dialog.open();
    };
    action("保存为新预设", "plus", () => saveAs("保存为新预设", "", snapshot(values), true));
    action("更新当前预设", "save", () => confirm(false), !active);
    menu.addSeparator();
    action("重命名预设", "pencil", () => {
      if (active) ask(app, "重命名预设", active.name, name => {
        new PresetLibrary().save(active, { name, values: active.values });
        refresh();
      });
    }, !active);
    action("复制预设", "copy", () => saveAs("复制预设", saved.name + " 副本", saved.values));
    action("删除预设", "trash", () => confirm(true), !active);
    menu.addSeparator();
    action("导入预设", "upload", async () => {
      const data = await importPreset();
      if (data) saveAs("导入预设", data.name, data.values);
    });
    action("导出预设", "download", () => exportPreset(saved));
    const rect = b.extraSettingsEl.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 }, row.settingEl.ownerDocument);
  }));
  return describe;
}
