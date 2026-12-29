# dsh-codex-responses

[npm](https://www.npmjs.com/package/dsh-codex-responses) · [安装指南](docs/install.md) · [实验记录](docs/design.md) · [常见问题](docs/troubleshooting.md)

让 DeepSeek Harness（DSH）继续使用 OpenAI Responses API，同时避免部分中转站在请求里额外塞入一份 Codex CLI 默认提示词。**默认只对 `api.codexhot.com` 生效。**

## 为什么需要它？

DSH 已经把系统指令放在 `input` 数组的 `developer` 消息里，但请求顶层的 `instructions` 可能留空。有些中转站为了兼容 Codex CLI，看到这个字段为空就会补上一整套默认指令。结果是，模型既收到了 DSH 的规则，又收到了另一套面向 Codex CLI 的工具说明和操作要求。

这会增加输入 token，也可能让模型反复解释下一步操作，或者提到当前环境没有的工具。插件只在匹配的请求缺少非空 `instructions` 时补上一句短提示，让中转站不再触发这条默认规则。DSH 原有的 `developer` 消息仍在原处。

**你需要安装吗？**

- 使用 `openai-responses`，且中转站会在 `instructions` 为空时补入默认提示词：适用。
- 使用 `/chat/completions`、请求已有非空 `instructions`，或网关没有上述行为：通常不需要安装。
- 如果网关无论如何都会追加指令，本插件不能删除网关在服务端加入的内容。

### 如何判断网关是否有这个行为

向同一网关和模型发送两次相同的最小请求，例如 `input: "hi"`。第一次省略 `instructions`，第二次只增加 `"instructions": "."`，比较两次响应的 `usage.input_tokens`。真实请求可能产生费用。

下面是本项目在 `api.codexhot.com` 的一次对照结果，不代表其他网关或实际 DSH 会话的固定用量：

| 顶层 `instructions` | 输入 token |
| --- | ---: |
| 缺失、空串或纯空白 | 4,387 |
| `"."` | 12 |
| 插件默认占位句 | 21 |

如果两次用量相近，不必仅因模型回复冗长就安装。完整会话还包含历史消息、工具定义和 DSH 指令；评估效果时要保持这些条件相同。详见[实验方法与数据](docs/design.md)。

## 从 npm 安装

在 DSH 的插件管理器中，使用 npm 包名 **`dsh-codex-responses`** 安装到正在使用的 profile。也可以在 DSH 对话中直接说：

> 请用插件管理器从 npm 安装并启用 dsh-codex-responses，确认 codex-responses-fix 已处于 active 状态。

如果使用 DSH CLI，例如安装到 `web` profile：

```sh
dsh plugin --profile web add dsh-codex-responses
```

将 `web` 换成实际的 profile 名称。要固定版本，可把包名写成 `dsh-codex-responses@1.0.2`。普通项目目录里的 `npm install` 只添加项目依赖，不等于在 DSH 中启用插件。

1. 确认目标 provider 的 `api` 是 `openai-responses`，并核对 `baseURL` 的主机名。无需另起本地代理。
2. 确认当前 profile 已启用该 bundle，且 `codex-responses-fix` 为 `active`。如果插件管理器返回 `restart-required`，保存工作后重启 DSH。
3. 如果使用其他网关，按下节设置 `hosts`。插件自带挂载配置，不要再手动 `insert` 同一条目。

**兼容性：** 插件 1.0.2 支持 DSH 0.2.x（从 `0.2.0-rc.1` 起）、0.3.x（从 `0.3.0-alpha.1` 起）和 0.4.x（从 `0.4.0-alpha.1` 起），不含 0.5.0 及其预发行版。已实测 `0.2.3-alpha.4`、`0.3.0-rc.1`、`0.4.0-alpha.1`，其余版本未逐一运行。Node.js 版本还须符合 DSH 宿主要求。

从旧版手工挂载迁移、安装本地源码或 GitHub 发行包，请看[分步安装指南](docs/install.md)。

## 配置

以下是插件 `config` 的示例。替换示例域名，只列出确实需要补全指令的网关。

```yaml
hosts:
  - api.codexhot.com
  - gateway.example.com
placeholder: Follow the developer instructions supplied in the input array.
pathSuffix: /responses
log: false
```

| 配置项 | 默认值 | 用途 |
| --- | --- | --- |
| `hosts` | `["api.codexhot.com"]` | 按主机名或带端口的主机精确匹配，不写协议和路径。空列表停用改写。 |
| `placeholder` | 上面的英文句子 | 提醒模型遵循 `input` 里的指令。不能是空串或纯空白。 |
| `pathSuffix` | `/responses` | 只匹配路径以此结尾的请求。 |
| `log` | `false` | 临时打开后可查看逐请求的 `inject` 和 `skip` 日志。 |

## 怎么确认它在工作？

临时将 `log` 设为 `true`，让配置生效后，通过目标 provider 发送一条短消息。

- `inject`：插件已补全 `instructions`。是否节省 token 还要看网关返回的用量。
- `skip`：请求本身已有非空指令，插件未覆盖。
- 没有这两种日志：先核对 profile、插件状态、实际主机和请求路径，再看[排错手册](docs/troubleshooting.md)。

排查完请关闭调试日志。日志可能包含完整 URL，启用插件时也可能打印占位句；不要把密钥放入 URL 或占位句，分享日志前请脱敏。

## 工作边界与卸载

插件在 DSH 进程中包装 `globalThis.fetch`，因此同一进程中其他组件发往匹配端点的请求也可能被处理。它只尝试改写符合条件的 POST JSON 请求，改写后移除旧的 `Content-Length`，不改写响应或缓存 SSE 流。无法解析的请求原样转发；绕过全局 `fetch` 的客户端不受影响。

在插件管理器中禁用或移除 `dsh-codex-responses` 即可。卸载时插件会移除自己的包装，无需更换 provider 或运行旧版链接脚本。

## 开发与验证

在源码目录运行以下离线测试，无需网关 API 密钥：

```sh
npm test
npm run test:dsh
```

第一条检查请求匹配、字段保留和卸载行为。第二条需要把 `DSH_INSTALL_DIR` 指向已安装的 `@deepseek-ai/dsh` 包目录，使用真实的 Cordis 和 pi-ai 适配器验证版本边界、加载、卸载、重载和流式响应。详见[测试说明](docs/install.md#52-跑自测)。

## 版本记录

- **1.0.2**：支持 DSH 0.4.x，新增 Cordis / pi-ai 离线集成测试、中英文说明和图标。
- **1.0.1**：支持 DSH 0.3.x，保留原有 0.2.x 兼容范围。
- **1.0.0**：首次提供按主机和请求路径补全 `instructions` 的功能。

[MIT License](LICENSE) · [Lzzdyyy](https://github.com/Lzzdyyy)
