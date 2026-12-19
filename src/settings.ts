import { App, Modal, Plugin, PluginSettingTab, Setting } from "obsidian";
import { actions, alignments, colors, defaults, doubles, kinds, labels, modes, preset,
  presets, ranges, targets, type Mode, type Preferences } from "./options";

export class CardModeModal extends Modal {
  constructor(app: App, private readonly filename: string, private readonly inherited: Mode,
    private readonly current: Mode | undefined, private readonly apply: (mode?: Mode) => void) {
    super(app);
  }
  onOpen() {
    this.setTitle("此卡片的显示方式");
    this.contentEl.createEl("p", { text: this.filename, cls: "cfl-filename" });
    const row = (text: string, mode?: Mode) => {
      const button = this.contentEl.createEl("button", { text, cls: "cfl-mode" });
      if (this.current === mode) button.addClass("mod-cta");
      button.onclick = () => { this.apply(mode); this.close(); };
    };
    row("跟随文件类型 · " + modes[this.inherited]);
    for (const mode of Object.keys(modes) as Mode[]) row(modes[mode], mode);
  }
}

const pages = ["交互", "显示", "外观", "性能", "范围"] as const;
type Page = typeof pages[number];
type ToggleKey = { [K in keyof Preferences]: Preferences[K] extends boolean ? K : never }[keyof Preferences];

export class CardSettingsTab extends PluginSettingTab {
  private page: Page = "交互";
  constructor(plugin: Plugin, private readonly values: Preferences,
    private readonly change: (patch: Partial<Preferences>) => void) {
    super(plugin.app, plugin);
  }

  display() {
    const { containerEl: root, values: v } = this;
    root.empty();
    const patch = (values: Partial<Preferences>, refresh = false) => {
      this.change(values);
      if (refresh) this.display();
    };
    const row = (name: string, desc = "") => new Setting(root).setName(name).setDesc(desc);
    const dropdown = (key: keyof Preferences, name: string, options: Record<string, string>,
      desc = "", refresh = false) => row(name, desc).addDropdown(d => {
      d.addOptions(options).setValue(String(v[key])).onChange(value =>
        patch({ [key]: key === "wrap" ? value === "true" : value }, refresh));
    });
    const toggle = (key: ToggleKey, name: string, desc = "", refresh = false) =>
      row(name, desc).addToggle(t => t.setValue(v[key]).onChange(value => patch({ [key]: value }, refresh)));
    const slider = (key: keyof typeof ranges, name: string, unit = "", desc = "") => {
      const label = (number: number) => name + " · " + (key === "limit" && !number ? "不限" : number + unit);
      const setting = row(label(v[key]), desc);
      const [min, max, step] = ranges[key];
      setting.addSlider(s => s.setLimits(min, max, step).setValue(v[key]).setDynamicTooltip().onChange(value => {
        setting.setName(label(value));
        patch({ [key]: value });
      }));
    };

    const presetRow = row("快速切换", "预设调整 Markdown 卡片的交互和加载策略，保留外观、范围及单卡设置。");
    presetRow.addDropdown(d => {
      d.addOption("", "应用预设…");
      for (const [id, item] of Object.entries(presets)) d.addOption(id, item.name);
      d.setValue("").onChange(key => { if (key) patch(preset(key as keyof typeof presets), true); });
    });
    const nav = root.createDiv("cfl-tabs");
    for (const page of pages) {
      const button = nav.createEl("button", { text: page });
      button.setAttribute("aria-pressed", String(this.page === page));
      button.onclick = () => { this.page = page; this.display(); };
    }

    switch (this.page) {
      case "交互":
        dropdown("click", "单击卡片内部", actions, "拖动仍可移动卡片，临时预览在取消选中后结束。", true);
        dropdown("doubleClick", "双击卡片内部", doubles, v.click === "select"
          ? "快速双击卡片可执行此操作。" : "单击会立即执行。改为「仅选中」后可启用双击。")
          .setDisabled(v.click !== "select");
        dropdown("labelClick", "单击上方文件名", labels, "仅 Markdown 支持卡内编辑。");
        dropdown("target", "跳转位置", targets, "用于所有「跳转文件」操作。");
        toggle("hover", "悬停预览", "移开指针后自动结束预览。", true);
        if (v.hover) slider("hoverDelay", "悬停触发延迟", " 毫秒");
        break;
      case "显示":
        dropdown("markdown", "Markdown 文件卡", modes, "右键文件卡可单独指定显示方式。");
        slider("length", "摘要字数", " 字", "摘要仅提取笔记纯文本，不创建正文视图。其他文件显示文件信息。");
        slider("threshold", "正文加载阈值", "%", "仅在缩放自适应模式下使用，100% 为原始大小。");
        toggle("hideAfterEdit", "退出编辑后自动收起", "关闭后保留刚编辑的正文，仍受视口和数量限制。");
        toggle("label", "显示上方文件名", "沿用白板的标签可见性设置。");
        toggle("title", "显示中央文件名");
        toggle("extension", "显示文件扩展名", "同时应用到上方和中央文件名。");
        break;
      case "外观":
        toggle("autoSize", "自动调整字号", "按卡片宽度调整中央标题。", true);
        if (!v.autoSize) slider("fontSize", "标题字号", " px");
        dropdown("align", "标题对齐", alignments);
        toggle("bold", "加粗标题");
        dropdown("color", "标题颜色", colors, "", true);
        if (v.color === "custom") row("自定义颜色").addColorPicker(c =>
          c.setValue(v.customColor).onChange(customColor => patch({ customColor })));
        dropdown("wrap", "长标题处理", { true: "自动换行", false: "省略号" });
        toggle("icon", "显示文件图标");
        toggle("path", "显示文件路径", "在标题下方显示仓库内的相对路径。");
        break;
      case "性能":
        toggle("offscreen", "卸载视口外的正文", "编辑中的卡片始终保留。");
        slider("limit", "同时加载的正文上限", " 张", "每张白板分别计数。优先保留编辑器、临时预览和选中卡片。0 表示不限。");
        slider("releaseDelay", "退出预览后延迟释放", " 毫秒");
        toggle("pause", "拖动或缩放时暂停加载", "移动期间仅暂停新预览。", true);
        if (v.pause) slider("resumeDelay", "停止移动后延迟恢复", " 毫秒");
        toggle("stats", "显示实时渲染统计", "在白板左下角显示文件卡、正文和编辑器数量。");
        break;
      case "范围":
        for (const key of ["folders", "excluded"] as const) {
          const folders = key === "folders";
          row(folders ? "仅启用这些文件夹" : "排除这些白板", folders
            ? "每行一个相对路径，包含子文件夹。留空时应用到全部白板。"
            : "每行一张白板的相对路径。排除规则优先于单卡设置。")
            .addTextArea(t => t.setPlaceholder(folders ? "课程/章节梳理" : "课程/草稿.canvas")
              .setValue(v[key]).onChange(value => patch({ [key]: value })));
        }
        for (const key of Object.keys(kinds) as (keyof typeof kinds)[]) {
          dropdown(key, kinds[key], modes, key === "image" ? "沿用原生显示时，插件不接管该类型的交互和加载。" : "");
        }
        row("单卡设置", "已有 " + Object.keys(v.cards).length + " 张卡片单独设置。右键卡片可恢复跟随文件类型。");
        break;
    }
    row("恢复默认设置", "重置所有选项，包括单张卡片的设置。").addButton(button =>
      button.setButtonText("恢复默认").onClick(() => {
        const modal = new Modal(this.app);
        modal.setTitle("恢复 Canvas File Lite 默认设置？");
        modal.contentEl.createEl("p", { text: "将清除自定义选项和单卡设置。笔记及白板文件不受影响。" });
        new Setting(modal.contentEl).addButton(b => b.setButtonText("取消").onClick(() => modal.close()))
          .addButton(b => b.setButtonText("恢复默认").setWarning().onClick(() => {
            modal.close();
            patch({ ...defaults, cards: {} }, true);
          }));
        modal.open();
      }));
  }
}
