---
type: log
status: archived
kind: feature
task_status: completed
updated: 2026-12-19
topic: dewcanvas-2
sources:
  - "manifest.json"
  - "src/settings.ts"
  - "src/creation.ts"
  - "src/presets.ts"
  - "src/preset-ui.ts"
  - "scripts/sync.mjs"
  - "docs/verification.md"
  - "dist/DewCanvas-v2.0.0.zip"
---

# DewCanvas 共享预设和新建笔记

用户确定 DewCanvas 名称，要求保留旧设置与 UI、共享自定义预设、在白板双击创建未命名文件，统一部署和启用。基于 main 分支的 `b904319` 构建 2.0.0。原地更名公开 GitHub 仓库。项目迁入新目录，旧空目录清理受限，未影响源文件与 Git 历史。

工程选择保留历史 ID、使用桌面用户配置目录集中保存预设。当前使用的配置和单卡状态仍在仓库内。新建采用文件管理器原生位置和命名方法，默认在新标签页打开。程序支持切换到卡内编辑和仅创建卡片，Shift 双击默认保留原生文本卡。

执行 `npm ci` 和 `npm run release`。29 项行为测试、类型检查、打包、2 项产物和 2 项部署测试通过。独立桌面环境完成 48 项旧功能回归和 27 项新流程检查，第二个测试库验证共享项更新不会改写当前设置。详见 [验证记录](../../docs/verification.md)。已备份并统一更新本机目标仓库，复核时无待更新项目。保持原有设置和其他插件启用列表，单独重载运行中的插件并核对设置页，未逐一启动关闭的仓库。

后续发布继续执行本机同步和复核，升级 Obsidian 时优先检查原生新建与编辑器接口。
