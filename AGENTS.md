# DewCanvas 开发约定

## Git 与交付

- 远程为公开仓库 [DewMysimple/DewCanvas](https://github.com/DewMysimple/DewCanvas)，主分支为 `main`。变更前查看当前分支、上游和工作区，保留其他任务的改动。
- 按用户授权提交及推送。推送后核对本地提交与远程分支，遇到分叉时先检查差异。
- 仓库只收录项目文件。文档示例使用通用路径，避免上传笔记、凭据和本机配置。

## 源码与构建

- 修改 `src/` 下的源码及根目录的 `manifest.json`、`styles.css`。保留原生标题、单击跳转与按需编辑，不改动文本节点。
- `npm ci` 安装依赖，`npm run verify` 测试并生成可安装目录与 ZIP。发布版本时同步插件清单、npm 版本、锁文件和 README 安装链接。保留已有版本 ZIP。
- 影响白板内部接口时参见 [桌面回归步骤](docs/verification.md)，区分模拟测试和桌面实测。

## 每次发布都同步本机仓库

- 按用户要求，每次更新正式版本都运行 `npm run release`，先验证，再备份、同步和检查全部仓库的程序与启用列表。只做开发验证可用 `npm run verify`。不得仅更新 GitHub 和 dist 后结束版本发布。
- 目标为 Obsidian 桌面端登记的仓库及本机 `sync.local.json` 指定目录下的所有标准仓库。保留这个本机文件，禁止提交本机路径、备份或测试库内容。比对范围、更新计数、版本、原有设置和其他插件状态。检查打开中的仓库能否单独重新加载插件，报告实际生效情况。
- 兼容旧版本时保持插件 ID 和安装目录 `canvas-file-lite`，对外名称为 DewCanvas。保留原有 UI、单卡设置和快捷键。共享项由用户主动应用，不能自动覆盖其他仓库的工作配置。

<!-- wiki-memory:start -->
## 工程记忆

工程记忆位于 `wiki_memory/`。接续开发时读取 `wiki_memory/AGENTS.md` 和 `wiki_memory/README.md`，核对当前状态。已授权的开发任务完成或中断时，根据实际证据同步记录。只读任务保持只读。
<!-- wiki-memory:end -->
