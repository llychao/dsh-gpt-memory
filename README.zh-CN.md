# DSH GPT Memory（DSH-Go 原生记忆插件）

把长期记忆安装到 DSH-Go。插件以本地优先方式保存偏好、稳定事实和项目约束，并在发送新消息前检索相关记忆。

## 兼容性

- **DSH-Go 最低版本：2.2.0**
- 已针对 DSH-Go 2.2.0 与 2.3.3 的共同原生插件接口进行兼容性检查。
- 使用 DSH 引擎 0.3.0-rc.2 的原生插件 API；App 版本与 DSH 引擎版本是两个不同的版本号。

## 功能

- **本地持久化**：使用 DSH-Go 为插件提供的私有 KV 存储，不向外部服务上传记忆。
- **自动检索**：获得发送前处理权限后，按当前消息检索最多 6 条相关记忆，并作为明确标注的背景信息附加到用户消息。
- **明确指令保存**：识别“记住……”等明确请求；密码、验证码、银行卡、证件号、私钥等敏感凭据不会自动保存。
- **AI 记忆工具**：`memory_save`、`memory_search`、`memory_list`、`memory_delete`。
- **原生管理面板**：查看记忆并删除单条记忆；可通过 `memory_save` 指定原 ID 更新。

## 安卓端安装（无需电脑）

在 DSH-Go 的 Terminal 中执行：

    git clone https://github.com/llychao/dsh-gpt-memory.git
    cd dsh-gpt-memory
    dsh plugin --profile web add "$PWD/plugin"

如果仓库已存在，先进入仓库目录后执行安装命令。若报错明确提示 profile bundle `plugin` 未安装，先执行 `dsh plugin --profile web install`，完成后再重试 `add` 命令。插件目录需要保留；更新插件代码后重启本机 DSH 引擎。

## 重要说明

1. 发送前钩子由用户显式授权，默认关闭；未授权时不会自动注入上下文。
2. 注入发生在用户消息正文末尾，不是修改隐藏 System Prompt。
3. DSH-Go 生命周期事件只广播元数据，不包含对话正文。普通长期信息由模型调用 `memory_save` 保存；插件不会偷偷读取会话日志，也不会在后台运行额外模型。
4. 私有 KV 存储每插件总配额为 1 MiB，记忆条数上限 500。
5. 插件不读取凭据、不发起外部网络请求。记忆保存在设备本地，但当前版本未提供端到端加密。
6. User-reported device smoke test passed: the plugin loaded, saved a memory, and retrieved it in a subsequent question. The exact app version was not recorded; broader lifecycle, upgrade/migration, and long-session validation remain outstanding.

## 开发测试

    cd plugin
    npm test
