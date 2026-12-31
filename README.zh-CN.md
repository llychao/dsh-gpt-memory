# dsh-gpt-memory（DSH / DSH-Go 长期记忆插件）

[English](README.md) | [简体中文](README.zh-CN.md)


把长期记忆安装到 DSH / DSH-Go。插件以本地优先方式保存稳定偏好、事实和项目约束，在发送新消息前检索相关记忆，并在 DSH Web 左侧目录栏和设置页提供记忆管理界面。
## 0.4.0 记忆设置

在原生记忆面板或 Web 管理页调整开关，设置对当前配置下的所有会话生效。

- 长期记忆默认开启。DSH-Go 需要授权发送前处理，纯 DSH 使用 agent/pre-step。规则识别称呼、城市、职业、常用编辑器、编程语言和回答偏好。同主题纠正会保留原 ID。召回综合相关度、重要性、更新时间和引用次数。DSH-Go 用提示条反馈，纯 DSH 会请模型转告保存结果。
- 历史引用默认关闭。开启后，插件记录符合条件的新用户输入，每条截取前 600 个字符，保留最多 100 条，召回近 30 天内最多 3 条。旧记录在下一次写入时淘汰。不会回填已有会话或记录助手回复。关闭不删除数据，可单独清空。记忆备份不含历史和开关。
- 临时聊天会暂停自动读写和所有记忆工具，直到手动关闭。管理页仍可使用。宿主自己的聊天记录和当前上下文不受影响。
- 可选向量检索需要在引擎所在设备运行 Ollama 并执行 `ollama pull bge-m3`。开启后查询和候选文本发送至 127.0.0.1:11434，超时或不可用时使用关键词检索。DSH-Go 仅等待向量服务 110 毫秒。
- DSH-Go 在发送确认前处理草稿，取消发送也可能留下记录。敏感词过滤无法识别所有隐私信息。召回的内容随消息发送给当前模型，敏感对话请提前开启临时聊天。


Web 管理页可查看插件历史并逐条删除，包括已关闭历史引用时保留的记录。删除仅影响插件历史，不会删除宿主聊天或长期记忆。指定主题续聊会优先匹配该主题，单独说“继续”会引用最近的输入。

## 兼容性

- **DSH-Go 最低版本：2.2.0**
- CI 已通过 DSH-Go 2.2.0 与 2.3.3 兼容性检查。
- 使用 DSH 引擎 0.3.0-rc.2 的原生插件 API；App 版本与 DSH 引擎版本是不同的版本号。

## 功能

- **本地持久化**：使用 DSH-Go 私有 KV 存储，不向外部服务上传记忆。
- **自动检索**：获得发送前处理授权后，按当前消息检索最多 6 条相关记忆，并作为明确标注的背景信息附加到用户消息；当前表达优先于旧记忆。
- **明确捕获**：识别“记住……”等明确请求，以及有限范围内明确、长期有效的默认语言/格式偏好；不会把一次性要求当成长期偏好。
- **敏感信息拦截**：自动捕获、手动保存和备份导入会拦截常见密码、验证码、支付凭据、证件信息、私钥、助记词及英文凭据标签。关键词规则并非对所有秘密类型的完美识别。
- **偏好更正与去重**：支持按 ID 更新、相同内容去重，并对部分偏好主题做替换，避免冲突重复。
- **记忆工具**：`memory_save`、`memory_search`、`memory_forget_candidates`、`memory_list`、`memory_export`、`memory_import`、`memory_delete`。
- **安全遗忘**：候选查询只读；应先展示准确候选并取得用户明确确认，再按指定 ID 删除。
- **本地 JSON 备份**：导出格式为 `{ "schemaVersion": 2, "memories": [...] }`；导入会先验证整个备份，再合并记录，不删除无关本地记忆。导出仅返回给用户，不会上传。
- **版本迁移**：从 `memories.v1` 迁移到 `memories.v2`，保留旧值作为回滚备份。
- **原生管理面板**：查看并删除单条记忆；编辑可通过 `memory_save` 携带现有 ID 完成。面板内搜索和批量管理尚未实现。
- **Web 管理页**：在 **左侧目录栏 → dsh-gpt-memory** 或 **设置 → dsh-gpt-memory** 中查看、搜索、新增、编辑、删除、导入和导出记忆。
- **插件图标与显示名**：插件管理器中显示 `dsh-gpt-memory` 和新图标。
- **纯 Web 环境兜底**：没有 DSH-Go 存储服务时，使用本地 JSON 文件保存记忆。

## Web 界面（DSH Web / 桌面端）

1. 更新插件后重启 DSH（或 DSH-Go 引擎），刷新网页。
2. 点击左侧目录栏的 **dsh-gpt-memory**，或打开 **设置 → dsh-gpt-memory**。
3. 在页面中直接管理记忆。管理接口由插件在 `/dsh-gpt-memory` 下提供，仅允许本机 DSH 来源访问。

DSH-Go 环境仍使用插件私有 KV 存储；纯 DSH Web 环境（无 DSH-Go 服务）保存到 `~/.dsh/profiles/<profile>/dsh-gpt-memory/memories.json`（遵循 `DSH_HOME` / `DSH_PROFILE`）。

## 安装方式

### 方式一：通过 GitHub Release 安装最新版

在 DSH-Go Terminal 中执行：

    dsh plugin --profile web add "https://github.com/llychao/dsh-gpt-memory/releases/latest/download/dsh-gpt-memory.tgz"

该命令直接下载 GitHub Release 附件中的预构建插件包，无需 `git clone`、无需设备安装 Git，也无需保留源码目录。每个 Release 都会附带对应版本的 `.tgz` 安装包。

检查安装结果：

    dsh plugin --profile web ls

插件程序远程下载，记忆数据仍保存在 DSH-Go 插件私有本地存储中。

### 方式二：通过 npm 包名安装（已发布）

插件已发布到 npm，包名为 `dsh-gpt-memory`。在 DSH-Go Terminal 执行：

    dsh plugin --profile web add dsh-gpt-memory

如果需要指定某个版本而不是最新版，可在包名后追加 `@latest` 或具体版本号，例如 `dsh-gpt-memory@latest`。

两种安装方式使用同一套插件代码，记忆数据均保存在设备本地。

### 开发者：从本地源码目录安装

开发者测试尚未发布的代码时，可执行：

    git clone https://github.com/llychao/dsh-gpt-memory.git
    cd dsh-gpt-memory/plugin
    npm install --ignore-scripts
    npm test
    dsh plugin --profile web add "$PWD"

本地源码安装会链接该目录，因此必须保留目录。修改插件代码后，需要重启 DSH 引擎。

## 验收与限制

2. 注入发生在用户消息正文末尾，不是修改隐藏 System Prompt。
4. 私有 KV 存储每插件总配额为 1 MiB，记忆条数上限 500。
5. 记忆保存在设备本地；当前版本未提供端到端加密。
6. 用户已在 Android 设备上验证升级后原有简体中文偏好仍保留，并报告保存、召回、按 ID 更新、去重、删除及最终保留原偏好六项核心操作全部通过。测试时使用的准确 DSH-Go App 版本未记录。
7. 自动化 CI 的单元测试及 DSH-Go 2.2.0/2.3.3 兼容性检查已通过。
8. **备份恢复尚未完成用户设备验收**：旧版手工备份不一定符合 schemaVersion 2；请保留旧备份，不要直接导入或覆盖。建议先用新版 `memory_export` 生成新格式备份，再单独验证恢复流程。

## 开发测试

    cd plugin
    npm test
