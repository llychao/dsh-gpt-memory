# dsh-gpt-memory

跨会话长期记忆，让 AI 记住你的偏好、项目背景和重要事实。

## 功能

- 对话发送前自动检索相关记忆并作为背景注入，不相关时不打扰上下文。
- 提供 `memory_save`、`memory_search`、`memory_list`、`memory_forget_candidates`、`memory_delete`、`memory_export`、`memory_import` 工具。
- 支持显式「记住……」以及稳定的语言、格式、风格偏好持久化。
- 敏感凭据（密码、密钥、验证码等）会被拒绝保存。
- Web 界面：在 **设置 → dsh-gpt-memory** 中查看、搜索、新增、编辑、删除、导入和导出记忆。
- dsh-go 手机端：在插件原生面板中管理记忆。

最多保存 500 条；备份为 `schemaVersion: 2` 的 JSON。
