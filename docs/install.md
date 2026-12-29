# 安装指南

## 前置条件

| 项 | 要求 |
|---|---|
| DeepSeek Harness | 0.2.x（从 `0.2.0-rc.1` 起）、0.3.x（从 `0.3.0-alpha.1` 起）或 0.4.x（从 `0.4.0-alpha.1` 起，含后续预发布和正式版本） |
| Node | 插件自身要求 ≥ 18；使用 DSH 时以宿主要求为准，`0.4.0-alpha.1` 要求 `^24.22.3` 或 `>=26.13.1` |
| 目标 profile | 以当前 DSH 的 profile 为准，下文以 `web` 为例 |
| 前提 | 目标 provider 使用 `api: openai-responses` |

> 如果你的 provider 还是 `openai-completions`，本插件不会产生任何效果 —— 那条通道本来就没有注入。

---

## 步骤 1：以 bundle 方式安装（推荐，唯一推荐）

如果过去手工添加过插件，先备份设置，只移除旧 `insert` 中对应 `codex-responses-fix` 的手工挂载项。请保留其他插件和自定义配置覆盖。已经用插件管理器安装的用户无需手工修改 profile。

DSH 有两个不同的列表，别混淆：

| 界面 | 数据源 | 手工改 patch 层会出现吗 |
|---|---|---|
| 设置 → 插件（运行时插件清单） | loader 里的每一行 entry | 会 |
| 应用市场 → 已安装 | profile `package.json` 的 `dependencies` | **不会** |
| 插件管理 → 已安装（DSH 0.3 从左侧栏进入插件页） | `dependencies` + `dsh.profile.bundles` + 官方目录 | **不会** |

也就是说：**只把插件目录链接进 `node_modules` 再手工往 `cordis.patch.yml` 里插一行，插件能跑，但永远不会出现在「已安装」列表里。** 要让它在列表里可见、能开关、能升级，必须把它注册成 profile 的一个 bundle 包。

本插件 `package.json` 已声明：

```json
"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }
```

推荐从 [npm](https://www.npmjs.com/package/dsh-codex-responses) 安装。请在 DSH 中让助手调用插件管理器（以下是工具参数，不是终端命令）：

```text
plugin_manager  action=install_bundle  target=dsh-codex-responses
```

也可以使用 DSH CLI。以下命令以 `web` 为例，请替换为实际的 profile 名称：

```sh
dsh plugin --profile web add dsh-codex-responses
```

要锁定版本，可将目标写成 `dsh-codex-responses@1.0.2`。安装后检查当前 profile 的 bundle 注册状态和步骤 4 中的运行状态。仅在普通项目里执行 `npm install` 不会启用 DSH 插件。

开发时可改用本地源码目录（与 npm 安装二选一）：

```text
plugin_manager  action=install_bundle  target=D:/dsh-codex-responses
```

以本地目录安装为例，当前 profile 的 `package.json` 会出现两处改动：

```json
"dependencies": {
  "dsh-codex-responses": "link:D:/dsh-codex-responses"
},
"dsh": {
  "profile": {
    "bundles": [ "...", "dsh-codex-responses" ]
  }
}
```

从 GitHub 安装（公开仓库）：

```
plugin_manager  action=install_bundle  target=https://github.com/Lzzdyyy/dsh-codex-responses
```

在 DSH 0.4 上请使用 `1.0.2` 或更新的兼容版本。也可以从 [GitHub Release](https://github.com/Lzzdyyy/dsh-codex-responses/releases/tag/v1.0.2) 下载 `.tgz`，把安装目标改为其绝对路径。若提示 `already-installed`，请先保留自定义设置，再用插件管理器移除旧包、安装新包。使用本地 `link:` 的用户只需更新源码并让插件管理器重新加载。

### 开发调试：更新本地链接

使用 `link:` 不需要手工创建 junction。在启用了 HMR 的 DSH 中，更新链接目录后，可按 `list_plugins` 返回的实际 `entryId` 重新启用该行来触发重组，即使原本已启用也有效：

```
plugin_manager  action=set_plugin  target=include:codex-responses-fix  enabled=true
```

若旧版因版本不兼容被跳过，列表中没有该行，先更新源码，再用 `set_bundle` 对 `dsh-codex-responses` 设置 `enabled=true`。按步骤 4 确认是否已生效。

---

## 步骤 2：patch 层由 bundle 自带，不要手工再插一遍

本插件的 `cordis.patch.yml`（仓库根目录）内容就是挂载本体：

```yaml
- insert:
    - id: codex-responses-fix
      name: dsh-codex-responses
      config:
        hosts:
          - api.codexhot.com
        placeholder: Follow the developer instructions supplied in the input array.
        log: false
```

bundle 注册后，DSH 启动时按 `dsh.profile.bundles` 的顺序叠加各 bundle 的 `dsh.bundle.patch`，再把 profile 自己的 `cordis.patch.yml` 叠上去。

> ⚠️ **不要在 profile 的 `cordis.patch.yml` 里再手工插一个 `id: codex-responses-fix`。** 同一个 id 出现两次会让组合阶段直接失败；而带 `id` 但没有 `- insert:` 包裹的条目是「覆盖已存在的同名行」，目标行不存在时 DSH 只打一条警告然后静默跳过 —— 插件不出现也不报错，这是最常见的安装失败原因。

想同时保护多个中转站，改 `hosts` 列表（改完需重启，或由 `patchReload: live` 生效）。

---

## 步骤 3：把目标 provider 切到 responses 通道

```yaml
      codexhot-deepseek:
        displayName: 热核福利组
        apiKeyEnv: CODEXHOT_DEEPSEEK_API_KEY
        api: openai-responses                 # ← 关键
        baseURL: https://api.codexhot.com/v1  # ← 必须是官方地址，不要填本地代理
```

`baseURL` 保持官方地址即可，插件在进程内改写请求，不需要中间代理。

---

## 步骤 4：确认插件生效

`application: "applied"` 表示已生效，不需要重启。若返回 `restart-required`，请保存工作并重启 DSH；其他结果按 `nextStep` 处理。检查 `codex-responses-fix` 行的 `fiberPhase` 是否为 `active`。仅看到 bundle 勾选并不代表已加载。

---

## 步骤 5：验证

### 5.1 看请求日志

`log: true` 时，匹配并完成补全的请求会输出类似内容：

```
[codex-responses] inject: https://api.codexhot.com/v1/responses 补入 instructions（…）
```

`skip` 表示已有非空指令，不需要补全。`log: false` 不输出逐请求日志，但仍可能出现启用和卸载日志。URL 和占位串请勿包含密钥。

### 5.2 跑自测

在实际插件目录（或 `.tgz` 解压得到的 `package` 目录）运行：

```powershell
# 离线：15 项断言，零成本，不联网
node .\test\smoke.mjs

# 离线集成：使用符合 DSH 0.4 要求的 Node，DSH_INSTALL_DIR 指向 @deepseek-ai/dsh 包目录
node .\test\dsh.mjs "$env:DSH_INSTALL_DIR"

# 可选联网测试：使用已设置的 CODEXHOT_API_KEY，会产生一次真实上游请求
node .\test\smoke.mjs --live
```

集成测试使用宿主版本检查器验证范围与边界，再用实际的 Cordis 和 pi-ai Responses 适配器模拟发送，只有 HTTP 传输被替换。测试不会访问真实网关或使用真实密钥。已验证 `0.4.0-alpha.1`，其他 0.4.x 版本的范围匹配不等同于逐版实测。

联网部分示例输出（实际消耗取决于模型和网关）：

```
input_tokens = 21   instructions 归因 = 14
PASS  真实请求 input_tokens 已降到两位数
```

### 5.3 看真实会话

在目标 provider 的匹配请求上检查 `inject` 或 `skip` 日志。要评估实际节省量，请比较同一模型、上下文、工具集及网关配置下的用量。DSH 的系统提示词和工具定义也计入输入，不能用固定的 token 总数判断插件是否生效。

---

## 安装后自检清单

- [ ] profile 的 `package.json` 的 `dependencies` 里有 `dsh-codex-responses`
- [ ] profile 的 `dsh.profile.bundles` 里有 `dsh-codex-responses`
- [ ] profile 的 `cordis.patch.yml` 里**没有**重复的 `codex-responses-fix` 条目
- [ ] 在插件页的「已安装」里能看到本插件
- [ ] 目标 provider 的 `api` 是 `openai-responses`
- [ ] `node test\smoke.mjs` 全绿
- [ ] 需要在线核实时，匹配请求的日志和网关用量符合预期

---

## 常见故障

### 插件在跑，但「已安装」列表里没有它

原因：只用 junction 链接了 `node_modules`，或只在 `cordis.patch.yml` 里手工插了一行，没有把包注册进 profile 的 `dependencies` / `dsh.profile.bundles`。

修复：按步骤 1 先备份并清理旧的手工挂载项，再用 `install_bundle` 注册 bundle。

### 插件加载了，但「设置 → 插件」里看不见

该页把插件按「全局 / 本 profile」分组，**「全局」组默认折叠**，用页面上的搜索框输入 `codex-responses` 即可定位。

### 安装后没有任何效果

按顺序检查：① provider 的 `api` 是否真的是 `openai-responses`；② 插件是否在当前 profile 的 `bundles` 里；③ `hosts` 是否覆盖了你实际请求的域名（`api.codexhot.com`）。
