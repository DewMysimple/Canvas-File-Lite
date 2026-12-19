# Canvas File Lite

在 Obsidian 白板内，Markdown 文件卡上方保留可点击的原生文件名，卡片中央显示居中的文件名。浏览时不创建笔记正文视图。文本卡、分组、图片、PDF 和其他附件仍使用原有行为。

![卡片上方和中央同时显示文件名](docs/images/file-card.png)

## 安装

1. 下载 [Canvas File Lite 1.0.1 安装包](https://github.com/DewMysimple/Canvas-File-Lite/raw/refs/heads/main/dist/canvas-file-lite-v1.0.1.zip) 并解压，或直接复制 [解压目录](dist/canvas-file-lite/)。
2. 将整个 `canvas-file-lite` 文件夹放入仓库的 `.obsidian/plugins/` 下。检查 `.obsidian/plugins/canvas-file-lite/main.js` 是否存在。
3. 在 Obsidian 中重新加载仓库，进入「设置 → 第三方插件」，启用 Canvas File Lite。更新前请先停用旧版。

插件要求 Obsidian 桌面版 1.15.1 或更高版本。已安装 Node.js 的 Windows 用户也可以在检出源码后运行以下命令，将示例路径换成自己的仓库。脚本只复制 `dist` 中的三个插件文件，不改动笔记和白板。

```powershell
.\scripts\install.ps1 -Vault 'D:\MyVault'
```

## 使用

- 单击卡片上方的文件名，在当前标签页打开笔记。可用左上角的后退按钮返回白板。按住 Ctrl 点击沿用 Obsidian 原有的打开方式。
- 单击卡片内部可选中卡片，双击进入原生编辑器。点击白板空白处或切换到其他卡片后，插件会释放正文视图。
- 白板缩小时仍保留上方的文件名。如果白板设置已将卡片标签设为悬停显示或从不显示，插件会沿用该设置。
- 在「设置 → 第三方插件」中开关 Canvas File Lite。停用后恢复原生文件卡。
- 旧的 `canvas-file-preview` CSS 片段可以保持关闭。
- 在白板上按 Ctrl+P，运行「Canvas File Lite → 查看当前白板加载统计」。统计按需执行，不在后台定时扫描。
- Advanced Canvas 的白板内搜索只能在轻量文件卡中搜索文件名。查找正文时请使用仓库的全文搜索。

## 工作原理

插件在白板创建文件节点时接入，也会接管启用时已经打开的白板。浏览状态下，文件节点使用轻量标题对象和原生缩略占位元素，因而跳过 Markdown 嵌入视图的创建。单击上方标签时调用原生文件跳转方法，保留节点指向的标题或块。编辑时调用 Obsidian 的嵌入工厂，在笔记读取完成后启动编辑器。保存由 Obsidian 处理。

插件没有第三方运行依赖，不发起网络请求。使用了 Canvas 的内部接口，已在 Windows 桌面版 Obsidian 1.15.1 和 Advanced Canvas 7.1.3 下验证。升级 Obsidian 后可用统计命令复查。后台索引、其他插件读取和已打开的独立笔记不受本插件控制。

在包含 15 个 Markdown 文件节点的白板上，浏览时文件正文视图从 15 个降至 0 个。详见[实测记录及回归步骤](docs/verification.md)。

## 工程结构

| 位置 | 用途 |
| --- | --- |
| [src/](src/) | TypeScript 入口、文件卡行为、Canvas 接口和方法恢复逻辑 |
| [manifest.json](manifest.json)、[styles.css](styles.css) | 插件元数据和样式的源文件 |
| [tests/](tests/) | 模拟 Canvas 行为测试、安装包内容校验 |
| [scripts/](scripts/)、[esbuild.config.mjs](esbuild.config.mjs) | 安装、构建和打包 |
| [dist/](dist/) | 最新可安装目录和按版本保留的 ZIP |
| [docs/](docs/) | 界面截图、实测数据和回归步骤 |
| [prompt/](prompt/) | 整理后的功能需求 |
| [wiki_memory/](wiki_memory/README.md) | 当前状态和工作日志 |

## 开发与发布

使用 Node.js 22 或更高版本和 npm。在项目根目录执行以下命令。

```sh
npm ci
npm run verify
```

`npm run verify` 依次运行行为测试、类型检查、生产构建和安装包测试。只改源码时可用 `npm test` 快速运行行为测试，测试会从源码临时构建，不依赖已有的 `dist`。

- `npm run dev` 监听 TypeScript 变更并写入 `.dev/canvas-file-lite/`。修改元数据或样式后重启监听。
- `npm run build` 执行类型检查，更新 `dist/canvas-file-lite/` 和对应的版本 ZIP。
- 发布新版本时用 `npm version <版本> --no-git-tag-version` 更新 npm 元数据，同步修改 `manifest.json` 中的版本与上方安装链接，再执行 `npm run verify`。提交安装目录和新 ZIP，保留旧版本 ZIP。

构建和维护工具的来源及许可范围见 [LICENSE](LICENSE)。
