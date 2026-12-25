# DSH GPT Memory

简体中文 | [English](README.md)

**这是为 DSH-Go 开发的 AI 长期记忆插件项目。** 目标是让 DSH-Go 能够保存用户认可、具有长期价值的信息，并在后续对话中检索相关记忆，减少重复输入和不必要的聊天历史 Token 消耗。

当前仓库提供插件所需的 Android 本地记忆基础模块。**目前尚未完成与 DSH-Go 聊天流程的完整接入**：自动提取聊天记忆、自动检索并注入 AI Prompt 等能力仍需在 DSH-Go 的实际 AI 请求入口完成集成。

## 当前已实现

- **本地存储**：使用应用私有的 SharedPreferences 保存记录，最多 500 条。
- **记忆管理**：支持新增、更新、列出、搜索和删除记录。
- **关键词检索**：根据关键词匹配，并结合标题权重和重要性排序。
- **上下文组装**：按给定的近似 Token 预算，整理精简的相关记忆文本。
- **管理界面**：提供可选的 Android 记忆管理 Activity，可查看、检索、新增、编辑和删除记忆。
- **本地优先**：当前版本不发起网络请求，也不会自动上传记忆。

## 尚未实现

以下能力不属于当前版本，不能视为已经可用：

- 从 DSH-Go 聊天内容中自动识别并提取长期记忆。
- 在 DSH-Go 后续对话中自动检索记忆。
- 自动将检索结果注入 DSH-Go 的 AI Prompt。
- 语义检索、向量检索或 Embedding。
- 静态数据加密（at-rest encryption）。
- 跨设备同步及数据冲突解决。
- 智能去重、记忆置信度和自动过期策略。

完成 DSH-Go 集成后，插件应能在合适的对话时机提取长期记忆，并只把与当前问题相关的记忆加入模型上下文，而不是每次发送完整记忆库。

## 快速接入

保存一条记忆：

```java
MemoryStore.save(
    context,
    null,
    category,
    title,
    content,
    importance
);
```

在构造模型 Prompt 之前，根据当前问题检索相关记忆：

```java
String memoryContext = MemoryStore.buildContext(
    context,
    currentQuestion,
    maxTokens
);
```

将返回的相关文本按需加入 Prompt。建议只注入与当前任务有关的内容，不要无差别附加全部记忆。

### Token 预算说明

当前默认估算方式约为 **4 个字符折算 1 个 Token**。这只是粗略估算，并非任何模型的真实 Tokenizer。

正式集成时，建议：
- 使用目标模型对应的 Tokenizer 计算长度。
- 为 System Prompt、当前用户消息和模型输出预留 Token 空间。
- 设置合理的记忆上下文上限，避免记忆挤占主要任务的上下文。

## 隐私与数据安全

**当前入门版本尚未加密本地存储数据。**

数据保存在宿主应用私有的 SharedPreferences 中，不会由本组件自动上传。但这不等于加密存储。请勿保存以下敏感凭证：

- 密码或 PIN。
- API Key、访问令牌或身份验证凭证。
- 银行卡、支付凭证及其他金融账户秘密。

清除宿主应用数据或卸载宿主应用，会删除该应用私有目录中的这些记忆记录。若产品需要更高安全等级，应在正式发布前加入 Android Keystore 与 AES-GCM 等加密方案，并设计密钥轮换、备份和恢复策略。

## 构建要求

本仓库当前以 Android Library 形式提供记忆功能基础模块，供 DSH-Go 集成使用。

当前配置面向：
- Android Gradle Plugin 8.x。
- Compile SDK 35。
- Java 17 构建环境。

## 文档

- [系统架构](docs/ARCHITECTURE.md)
- [集成说明](docs/INTEGRATION.md)

## 许可证

当前仓库尚未选择或添加开源许可证。在仓库所有者添加明确许可证之前，除适用法律另有规定外，代码版权归仓库所有者所有。
