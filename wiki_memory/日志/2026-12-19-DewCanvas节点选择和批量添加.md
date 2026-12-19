---
type: log
status: archived
kind: feature
task_status: completed
updated: 2026-12-19
topic: dewcanvas-2-1
sources:
  - "src/creation.ts"
  - "src/settings.ts"
  - "src/node-picker.ts"
  - "src/file-picker.ts"
  - "src/paths.ts"
  - "src/path-ui.ts"
  - "tests/main.test.js"
  - "docs/verification.md"
  - "dist/DewCanvas-v2.1.0.zip"
---

# DewCanvas 节点选择和批量添加

用户要求保留现有界面和选项，双击白板空白处默认选择文本节点、新建文件或添加已有文件。仅第三项进入搜索，支持批量添加。完成 2.1.0，并沿用六个选项卡、插件 ID 和原生命名。

基于 main 的 `36efac6` 增加双击与 Shift 双击独立选择、跨搜索保留勾选、单次网格放置、按白板记忆及共享路径名称。路径映射和记忆不进入共享快照。工程选择批量时保留白板并选中新卡片，缺少目录时提示重新设置。

执行 `npm run release` 和 `npm run sync:check`。36 项行为测试、类型检查、构建、2 项安装包测试和 2 项部署测试通过。在独立桌面环境复核旧交互、路径管理、批量写入后重开及两个测试库之间的目录隔离。实际白板会吸附网格并延迟保存，见[验证记录](../../docs/verification.md)。

已备份和同步本机全部目标仓库。逐一复核安装、启用列表和已有设置，重载当前打开的日用仓库并检查「新建」页。其他仓库下次启动加载。后续 Obsidian 版本变更时，复查节点创建、批量保存及原生文件管理器接口。
