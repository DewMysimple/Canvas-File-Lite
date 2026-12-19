# Canvas File Lite 开发约定

## Git 与交付

- 远程为公开仓库 [DewMysimple/Canvas-File-Lite](https://github.com/DewMysimple/Canvas-File-Lite)，主分支为 `main`。变更前查看当前分支、上游和工作区，保留其他任务的改动。
- 按用户授权提交及推送。推送后核对本地提交与远程分支，遇到分叉时先检查差异。
- 仓库只收录项目文件。文档示例使用通用路径，避免上传笔记、凭据和本机配置。

## 源码与构建

- 修改 `src/` 下的源码及根目录的 `manifest.json`、`styles.css`。保留原生标题、单击跳转与按需编辑，不改动文本节点。
- `npm ci` 安装依赖，`npm run verify` 测试并生成可安装目录与 ZIP。发布版本时同步插件清单、npm 版本、锁文件和 README 安装链接。保留已有版本 ZIP。
- 影响白板内部接口时参见 [桌面回归步骤](docs/verification.md)，区分模拟测试和桌面实测。

<!-- wiki-memory:start -->
## 工程记忆

工程记忆位于 `wiki_memory/`。接续开发时读取 `wiki_memory/AGENTS.md` 和 `wiki_memory/README.md`，核对当前状态。已授权的开发任务完成或中断时，根据实际证据同步记录。只读任务保持只读。
<!-- wiki-memory:end -->
