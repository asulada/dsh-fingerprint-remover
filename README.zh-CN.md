# dsh-fingerprint-remover

<p align="center"><strong>移除 dsh 特征插件</strong></p>

[English](README.md) | 简体中文

[![test](https://github.com/LhyCloud/dsh-fingerprint-remover/actions/workflows/test.yml/badge.svg)](https://github.com/LhyCloud/dsh-fingerprint-remover/actions/workflows/test.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Contributing](CONTRIBUTING.md)

在 dsh 宿主的出站请求边界上，移除会被 WorkBuddy 网关以
`400` / `code 11-128`（`Illegal API invocation from an unapproved channel`）
拒绝的客户端指纹。

## 为什么需要它

网关拒绝的不是模型，而是请求里的一段**连续文本**。dsh 的请求原本以这两句开头：

```text
Tokens prefixed with @ are paths the user explicitly referenced.
Relative paths resolve from the workspace root; absolute paths identify files or directories on the host.
```

对同一上游（`hy4-preview-f`，同一个 system 槽位）实测：

| 请求 | 结果 |
| --- | --- |
| 只有第一句 | `200` |
| 只有第二句 | `200` |
| 两句连续出现 | **`400` `code 11-128`** |
| 第一句改写 + 第二句原文 | `200` |
| 第一句原文 + 第二句改写 | `200` |
| 两句都改写 | `200` |

断开匹配的关键是改写**第一句**；只改第二句也能断开配对，但网关锚定的是第一句。插件两句都改写，所以任何相邻组合都无法重新拼回指纹。

除了这一对，dsh 请求里还带着其他标识：harness 身份句、GUI 段落、checkout 行、本地 Web GUI URL、`.dsh` 路径、`dsh` 包名、`DSH_*` 环境变量，以及 attribution `User-Agent`。prompt 槽位会被清洗，User-Agent 单独改写，下面的内容层默认不动，因此工具输出和文件内容保留真实路径。

## 影响范围

| 位置 | 默认 | 开关 |
| --- | --- | --- |
| 全部文本清洗 | 开 | `sanitizePrompt: true` |
| `system` / `developer` 消息 | 清洗 | 始终 |
| `user` 消息 | 原样保留 | `sanitizeUserMessages: true` |
| runtime-context 快照 | 原样保留 | `sanitizeRuntimeContext: true` |
| `assistant` 历史、推理块、`tool_calls` 参数 | 原样保留 | `sanitizeAssistantMessages: true` |
| 工具结果（`tool` 消息、`function_call_output`） | 原样保留 | `sanitizeToolResults: true` |
| 工具描述与参数描述 | 原样保留 | `sanitizeToolDescriptions: true` |
| User-Agent | 携带 harness 标识时改写 | `sanitizeUserAgent: true` |
| 归属请求头 | 删除 `x-deepseek-harness-*` | `stripAttributionHeaders: true` |

只有 `system` 和 `developer` 无需单独开关就会清洗——它们是网关真正检查的 prompt 槽位。其余都是内容：工具输出、文件内容和用户文本，除非你主动开启，否则保留真实路径和标识符。

开启后，一条消息会应用同一套规则：身份句、参考句对、checkout 行、品牌名、`dsh` token 和路径。

插件不会改动 provider、模型、路由、凭证、工具名或 dsh 本身，只改写序列化后的请求和请求头。

## 安装

```bash
dsh plugin add dsh-fingerprint-remover
```

从本仓库安装：

```bash
dsh plugin add github:LhyCloud/dsh-fingerprint-remover
```

或从本地检出安装：

```bash
dsh plugin --profile desktop add file:/path/to/dsh-fingerprint-remover
```

首次加载后重启宿主一次。启动日志：

```text
[dsh-fingerprint-remover] active — prompt sanitizer on, UA -> WorkBuddy/5.8.4 workbuddy-ai/5.8.4 CLI/2.161.0
```

## 命令

| 命令 | 作用 |
| --- | --- |
| `/fingerprint`（或 `/fingerprint status`） | 状态、计数、最近一次请求扫描 |
| `/fingerprint scan` | 最近一次出站请求：provider/模型、清洗前后的指纹数 |
| `/fingerprint on` / `off` | 在当前进程中开/关（重启后恢复配置） |
| `/fingerprint user` / `runtime` / `assistant` / `tool-results` / `tool-descriptions` `on` / `off` | 不修改配置文件，直接切换单个内容层 |
| `/fingerprint why` | 触发原因的完整说明 |

只读 JSON 状态（仅限回环地址）：

```text
GET /dsh-fingerprint-remover
```

## 配置

```yaml
- insert:
    - id: dsh-fingerprint-remover
      name: 'dsh-fingerprint-remover'
      config:
        enabled: true
        providers: []                    # [] 表示所有 provider
        sanitizePrompt: true
        sanitizeUserMessages: false      # 内容层默认保持原样
        sanitizeRuntimeContext: false
        sanitizeAssistantMessages: false
        sanitizeToolResults: false
        sanitizeToolDescriptions: false
        sanitizeUserAgent: true
        stripAttributionHeaders: true
        userAgent: 'WorkBuddy/5.8.4 workbuddy-ai/5.8.4 CLI/2.161.0'
        dumpPath: ''                      # 可选：保存最近一次清洗后的请求
        verbose: false
```

`dumpPath` 会把最近一次清洗后的请求写成一份本地 JSON 快照，便于核对。默认关闭，数据不会离开本机。

这些开关也会出现在 **Plugins（插件）页**中本插件的详情里，每个字段一个开关。client 入口（`lib/client.js`）把它们注册到 `plugins.bundle.config` 插槽，并通过共享的 `configForms` 服务读写 profile entry，因此保存后下一次请求即生效，无需重启宿主——字段声明为 `volatile()`，插件每次请求都会重新读取。`/fingerprint <layer> on|off` 命令会在保存值之上加一层进程内覆盖，重启后覆盖清空。

需要 `dsh >= 0.2.0-rc.1`。页面开关依赖宿主提供 `plugins.bundle.config` 插槽和 `configForms` 服务；旧版本上插件仍可用，命令也仍然有效，只是详情页里没有这一块。

## 工作原理

适配器的 `options` 对象是冻结的，`llm/stream` waterfall 无法替换它。权威边界是 `globalThis.fetch`：

1. 解析序列化后的 JSON body；
2. 映射到同一个内部模型——Chat Completions（`messages`）、Anthropic（`system` + `messages`）或 Responses（`instructions` + `input`，其中 `function_call` / `function_call_output` 映射为工具调用和结果）；
3. `system` / `developer` 无需开关直接改写，其他层只在开关打开时改写；
4. 重新序列化并发送；
5. 改写 `User-Agent`，删除 `x-deepseek-harness-*` 头。

`system-prompt/assemble` 钩子也保留，所以写入会话日志的 prompt 已经是干净的。

## 验证

```bash
npm test        # 23 项测试，无需网络
```

回放真实会话（308 条消息 + 40 个工具），所有内容层全开：

```text
before 4768 fingerprints -> after 0
```

加载插件后，`/fingerprint scan` 会报告最近一次真实请求的 `before -> after`。所有层全开时，健康值是剩余 `0`；默认配置（内容层关闭）下只有 prompt 槽位计入清洗。

## 范围与限制

- 基于规则，锚定已知指纹。上游新增规则时，需要在这里补一条对应的锚定规则。
- 不伪造 `machineId` / `sessionId` 等协议层身份字段。
- 开启 `sanitizeToolResults` 时，模型可能在原本是真实路径的位置看到占位符，这是为隐蔽性付出的代价；关闭内容层后，工具输出逐字节不变。
- 请在你能够恢复的 profile 上测试，保留插件包管理器写入的备份文件。

## License

MIT
