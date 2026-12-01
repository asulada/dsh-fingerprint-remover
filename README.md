# dsh-fingerprint-remover

<p align="center"><strong>移除 dsh 特征插件</strong></p>

[![test](https://github.com/LhyCloud/dsh-fingerprint-remover/actions/workflows/test.yml/badge.svg)](https://github.com/LhyCloud/dsh-fingerprint-remover/actions/workflows/test.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) | [简体中文](README.zh-CN.md)

[Contributing](CONTRIBUTING.md)

Removes the client fingerprints that the WorkBuddy gateway rejects with
`400` / `code 11-128` (`Illegal API invocation from an unapproved channel`) at
the outbound request boundary of the dsh host.

## Why this exists

The gateway does not reject the model. It rejects a *contiguous text run* in
the request. Every dsh request used to start with these two sentences:

```text
Tokens prefixed with @ are paths the user explicitly referenced.
Relative paths resolve from the workspace root; absolute paths identify files or directories on the host.
```

Measured against the same upstream (`hy4-preview-f`, same system slot):

| Request | Result |
| --- | --- |
| First sentence alone | `200` |
| Second sentence alone | `200` |
| Both, back to back | **`400` `code 11-128`** |
| First rewritten + second original | `200` |
| First original + second rewritten | `200` |
| Both rewritten | `200` |

Rewriting the **first** sentence is what breaks the match; rewriting only the
second also happens to break the pair, but the first is the anchor the gateway
locks onto. The remover rewrites both, so no other adjacent pairing can re-form
the fingerprint.

Beyond that pair, a dsh request carries other identifiers: the harness identity
sentence, the GUI paragraph, the checkout line, the local Web GUI URL, `.dsh`
paths, `dsh` package names, `DSH_*` environment variables, and the attribution
`User-Agent`. The prompt slots are scrubbed, the User-Agent is rewritten
separately, and the content layers below are opt-in so tool output and file
contents keep their real paths.

## What it touches

| Surface | Default | Switch |
| --- | --- | --- |
| All text scrubbing | on | `sanitizePrompt: true` |
| `system` / `developer` messages | scrubbed | always |
| `user` messages | kept verbatim | `sanitizeUserMessages: true` |
| runtime-context snapshots | kept verbatim | `sanitizeRuntimeContext: true` |
| `assistant` history, reasoning blocks, `tool_calls` arguments | kept verbatim | `sanitizeAssistantMessages: true` |
| Tool results (`tool` messages, `function_call_output`) | kept verbatim | `sanitizeToolResults: true` |
| Tool descriptions and parameter descriptions | kept verbatim | `sanitizeToolDescriptions: true` |
| User-Agent | rewritten when it carries the harness token | `sanitizeUserAgent: true` |
| Attribution headers | `x-deepseek-harness-*` removed | `stripAttributionHeaders: true` |

Only `system` and `developer` are scrubbed without a separate switch — they are
the prompt slots the gateway actually inspects. Everything else is content: tool
output, file contents and user text keep their real paths and identifiers
unless you opt in.

Scrubbing a message applies the same rules everywhere: identity sentence,
reference-rules pair, checkout lines, brand names, `dsh` tokens, and paths.

The plugin never changes providers, models, routes, credentials, tool names, or
the dsh itself. It only rewrites the serialized request and headers.

## Install

```bash
dsh plugin add dsh-fingerprint-remover
```

From this repository:

```bash
dsh plugin add github:LhyCloud/dsh-fingerprint-remover
```

Or from a checkout:

```bash
dsh plugin --profile desktop add file:/path/to/dsh-fingerprint-remover
```

Restart the host once. On boot:

```text
[dsh-fingerprint-remover] active — prompt sanitizer on, UA -> WorkBuddy/5.8.4 workbuddy-ai/5.8.4 CLI/2.161.0
```

## Commands

| Command | Effect |
| --- | --- |
| `/fingerprint` (or `/fingerprint status`) | Status, counters, last payload scan |
| `/fingerprint scan` | Last outbound request: provider/model, fingerprints before → after |
| `/fingerprint on` / `off` | Toggle in this process (restart restores config) |
| `/fingerprint user` / `runtime` / `assistant` / `tool-results` / `tool-descriptions` `on` / `off` | Toggle one content layer without editing the config file |
| `/fingerprint why` | Root-cause explanation |

Read-only JSON status (loopback only):

```text
GET /dsh-fingerprint-remover
```

## Configuration

```yaml
- insert:
    - id: dsh-fingerprint-remover
      name: 'dsh-fingerprint-remover'
      config:
        enabled: true
        providers: []                    # [] = all providers
        sanitizePrompt: true
        sanitizeUserMessages: false      # content layers default to untouched
        sanitizeRuntimeContext: false
        sanitizeAssistantMessages: false
        sanitizeToolResults: false
        sanitizeToolDescriptions: false
        sanitizeUserAgent: true
        stripAttributionHeaders: true
        userAgent: 'WorkBuddy/5.8.4 workbuddy-ai/5.8.4 CLI/2.161.0'
        dumpPath: ''                      # optional: write the last sanitized request
        verbose: false
```

`dumpPath` writes a local JSON snapshot of the last scrubbed request, useful for
verification. It is off by default and never leaves the machine.

The same switches appear on the **Plugins** page, inside this bundle's detail
view, one toggle per field. The client entry (`lib/client.js`) registers them on
the `plugins.bundle.config` slot and reads/writes the profile entry through the
shared `configForms` service, so a saved value takes effect on the next request
without restarting the host — the fields are declared `volatile()` and the
plugin re-reads them every request. The `/fingerprint <layer> on|off` commands
add a process-local override on top of the saved values; a restart clears those
overrides.

Requires `dsh >= 0.2.0-rc.1`. The on-page toggles need a host that publishes the
`plugins.bundle.config` slot and the `configForms` service; on older builds the
plugin still works and the commands remain, only the page section is missing.

## How it works

The adapter's `options` object is frozen, so a `llm/stream` waterfall cannot
replace it. The authoritative boundary is `globalThis.fetch`:

1. parse the serialized JSON body;
2. map it onto one internal model — Chat Completions (`messages`), Anthropic
   (`system` + `messages`), or Responses (`instructions` + `input`, with
   `function_call` / `function_call_output` mapped to tool calls and results);
3. rewrite `system` / `developer` without a separate switch, and the other
   layers only when their switch is on;
4. re-serialize and send;
5. rewrite the `User-Agent` and drop `x-deepseek-harness-*` headers.

The `system-prompt/assemble` hook is kept as well, so the prompt stored in the
session log is already clean.

## Verification

```bash
npm test        # 22 tests, no network
```

Replaying a real session (308 messages + 40 tools) with every content layer on:

```text
before 4768 fingerprints -> after 0
```

With the plugin loaded, `/fingerprint scan` reports the last real request's
`before -> after`. With every layer on, a healthy value is `0` remaining; with
the default content-off settings only the prompt slots are counted as scrubbed.

## Scope and limits

- Rule-based and anchored to known fingerprints. A new upstream rule needs a new
  anchored rule here.
- Does not forge `machineId` / `sessionId` or other proto-level identity fields.
- With `sanitizeToolResults` on, the model may see placeholders where a real
  path used to be. That is the tradeoff for stealth; leave the content layers
  off and tool output stays byte-for-byte unchanged.
- Test against a profile you can restore. Keep the backup files the plugin's
  package manager writes.

## License

MIT
