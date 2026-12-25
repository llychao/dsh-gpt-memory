# DSH GPT Memory（DSH-Go 原生记忆插件）

[English](README.md) | [简体中文](README.zh-CN.md)


把长期记忆安装到 DSH-Go。插件以本地优先方式保存偏好、稳定事实和项目约束，并在发送新消息前检索相关记忆。

## 兼容性

- **DSH-Go 最低版本：2.2.0**
- CI 已通过 DSH-Go 2.2.0 与 2.3.3 兼容性检查。
- 使用 DSH 引擎 0.3.0-rc.2 的原生插件 API；App 版本与 DSH 引擎版本是不同的版本号。

## 功能

- 本地持久化：使用 DSH-Go 私有 KV 存储，不向外部服务上传记忆。
- 自动检索：获得发送前处理授权后，按当前消息检索最多 6 条相关记忆，作为明确标注的背景信息附加到用户消息；当前表达优先于旧记忆。
- 轻量检索：中文双字词、英文 token、相关性评分和精选中英同义词扩展；不是向量/Embedding 语义搜索。
- 自动捕获：识别“记住……”等明确请求，以及有限范围内明确、长期有效的默认语言/格式偏好；不会把一次性要求当成长期偏好。
- 敏感信息拦截：自动捕获、手动保存和备份导入会拦截常见密码、验证码、支付凭据、证件信息、私钥、助记词及英文凭据标签。关键词规则并非对所有秘密类型的完美识别。
- 偏好更正：支持按 ID 更新、相同内容去重，并对部分偏好主题做替换，避免冲突重复。
- AI 记忆工具：`memory_save`、`memory_search`、`memory_forget_candidates`、`memory_list`、`memory_export`、`memory_import`、`memory_delete`。
- 安全遗忘：候选查询只读；应先展示准确候选并取得用户明确确认，再按指定 ID 删除。
- 本地 JSON 备份：导出格式为 `{ "schemaVersion": 2, "memories": [...] }`；导入先验证整个备份，再合并记录，不删除无关本地记忆。导出不会上传数据。
- 版本迁移：从 `memories.v1` 迁移到 `memories.v2`，保留旧值作为回滚备份。
- 原生管理面板：查看并删除单条记忆；编辑可通过 `memory_save` 携带现有 ID 更新。面板内搜索和批量操作尚未实现。

## 安装方式

### 方式一：通过 GitHub 预构建安装包远程安装（现在可用）

在 DSH-Go Terminal 中执行：

    dsh plugin --profile web add "https://raw.githubusercontent.com/llychao/dsh-gpt-memory/install-artifacts/dsh-gpt-memory-0.2.0.tgz"

该命令直接安装 GitHub 上的预构建包，无需 clone、无需设备安装 Git，也无需保留源码目录。插件源码推送到 `main` 后，GitHub Actions 会自动重新构建安装包。

检查安装结果：

    dsh plugin --profile web ls

npm 正式发布前，不要用 `dsh plugin info dsh-gpt-memory` 验证这个 GitHub 安装包，因为 info 命令查询的是 npm registry。记忆数据仍保存在 DSH-Go 插件私有本地存储中。

### 方式二：通过 npm 包名安装（正式发布后可用）

npm 包分发正在准备中，**目前尚未正式发布**。正式发布并公告后执行：

    dsh plugin --profile web add dsh-gpt-memory

正式发布前请勿执行 npm 安装命令。两种方式使用同一套插件代码，记忆数据均保存在设备本地。

### 开发者：从本地源码目录安装

    git clone https://github.com/llychao/dsh-gpt-memory.git
    cd dsh-gpt-memory/plugin
    npm install --ignore-scripts
    npm test
    dsh plugin --profile web add "$PWD"

本地源码安装会链接该目录，必须保留目录；修改代码后重启 DSH 引擎。

## 重要说明

1. 发送前钩子由用户显式授权，默认关闭；未授权时不会自动注入上下文。
2. 注入发生在用户消息正文末尾，不是修改隐藏 System Prompt。
3. DSH-Go 生命周期事件只广播元数据，不包含对话正文。普通稳定事实需要模型调用 `memory_save` 保存；插件不会偷偷读取会话日志，也不会在后台运行额外模型。
4. 私有 KV 存储每插件总配额为 1 MiB，记忆条数上限 500。
5. 本项目不读取凭据、不发起外部网络请求；数据保存在设备本地，但当前版本未提供端到端加密。
6. 用户已在 Android 设备上验证升级后原有简体中文偏好仍保留，并报告保存、召回、按 ID 更新、去重、删除及最终保留原偏好六项核心操作全部通过。测试时使用的准确 DSH-Go App 版本未记录。
7. **备份恢复尚未完成用户设备验收**。旧版手工备份不一定符合 schemaVersion 2；请保留旧备份，不要直接导入或覆盖。先用新版 `memory_export` 生成新格式备份，再单独验证恢复流程。

## 开发测试

    npm test
