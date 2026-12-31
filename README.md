# dsh-gpt-memory — DSH / DSH-Go long-term memory plugin

[English](README.md) | [简体中文](README.zh-CN.md)


A local-first long-term memory plugin for DSH and DSH-Go. It stores durable preferences, facts and project constraints, retrieves relevant memories before a new message is sent, and includes management pages in the DSH Web left sidebar and Settings.
## 0.5.0-beta.2 mobile and project controls

- Large native records are split across DSH-Go KV entries. Existing arrays remain readable. Updates require staging space within the plugin quota. Export a backup before downgrading because older versions cannot read chunk manifests.
- Review requires an Ollama version supporting structured outputs. It can be cancelled and times out after three minutes.
- Narrow Web panels stack editor fields. The native panel shows eight previews per page. Open a record before deleting it.
- Create projects in Web settings and switch in either panel. Existing records stay in the default space. Each project has separate memories, history and backup operations. Settings and storage quotas are shared.
- **Switching affects every chat in the current profile.** Finish pending calls and start a fresh chat after switching. Existing conversation context stays with the host. Projects do not enforce user access boundaries.
- The Web profile groups editable personal facts, preferences, habits and workflow records.
- Enable saved memory and history, run Ollama with `ollama pull qwen2.5:3b` on the engine host, and choose the review action. It sends up to 12 user inputs from the last 30 days to the local model. Review suggestions before saving. Say “continue” to recall a saved recap. Assistant responses are excluded. Clearing history leaves saved recaps intact.

## Memory controls in 0.4.0

Native and Web settings apply across the active profile.

- Saved memory defaults on. DSH-Go requires before-send permission. Plain DSH uses agent/pre-step. Rules capture names, residence, occupation, common editors, programming languages and response preferences. Recognized corrections retain the ID. Ranking uses relevance, importance, recency and recall count. Native saves show a toast. Plain DSH asks the model to acknowledge saves.
- Optional history starts empty and stores eligible new user drafts only, up to 100 excerpts of 600 characters. Up to three excerpts from the last 30 days are recalled. Expired entries are pruned on the next write. No assistant replies or pre-install chats are imported. Clear history separately. Backups exclude history and settings.
- Temporary mode pauses automatic reads, writes and memory tools across all chats until switched off. Management remains available. Host logs and existing conversation context are unaffected.
- Optional vector search requires Ollama on the engine host and `ollama pull bge-m3`. Queries and candidate texts go to 127.0.0.1:11434. Slow or offline requests fall back to lexical search. The native vector budget is 110 ms.
- Native drafts may be recorded before send confirmation, even on cancellation. Filtering cannot catch every secret. Recalled text travels to the active chat model. Enable temporary mode before sensitive conversations.


Review and delete individual plugin history entries in Web settings, even when history is disabled. Deletion leaves host conversations and saved memories intact. Named follow-ups search by topic. A standalone “continue” recalls recent inputs.

## Compatibility

- **Minimum DSH-Go app version: 2.2.0**
- Tested against the shared native plugin API in DSH-Go 2.2.0 and 2.3.3.
- Uses DSH engine 0.3.0-rc.2 APIs. The app version and DSH engine version are separate version numbers.

## Features

- Local persistence through DSH-Go's plugin-private KV storage; memory is not uploaded to an external service.
- After permission is granted, a before-send hook retrieves up to six relevant memories and appends them to the outgoing user message as clearly labeled context.
- Explicit “remember this” requests are captured automatically. Passwords, authentication codes, payment credentials, government IDs and private keys are rejected on automatic capture, manual saves and backup imports.
- Model-facing tools: `memory_save`, `memory_search`, `memory_forget_candidates`, `memory_list`, `memory_export`, `memory_import`, and `memory_delete`.
- Clear corrections to supported durable preferences update the existing canonical preference; language, format and response-style preferences also reconcile across differing titles to reduce conflicts.
- Safe forget flow: `memory_forget_candidates` is read-only; the model must show exact matches and obtain the user's confirmation before deleting a selected id.
- Local JSON backup through `memory_export` and validated restore through `memory_import`; restore merges records, validates the full backup before writing, and never deletes unrelated local memories. Export does not upload data; review backups before sharing.
- Versioned storage migration from `memories.v1` to `memories.v2` retains the old value as a rollback backup.
- Native management panel to review memories and delete individual entries. Updating an entry is supported by calling `memory_save` with its existing id.
- Web management page in the **left sidebar → dsh-gpt-memory** and **Settings → dsh-gpt-memory**: browse, search, add, edit, delete, import and export memories.
- Plugin icon and localized display name (`dsh-gpt-memory`) in the plugin manager.
- Local JSON fallback for plain DSH Web profiles without DSH-Go storage.

## Web interface (DSH Web / Desktop)

1. Update the plugin and restart DSH (or the DSH-Go engine), then refresh the Web page.
2. Open **dsh-gpt-memory** from the left sidebar, or open **Settings → dsh-gpt-memory**.
3. Manage memories directly there. The management API is served by the plugin under `/dsh-gpt-memory` and is limited to the local DSH origin.

In a DSH-Go profile memories stay in plugin-private KV storage. In a plain DSH Web profile without the DSH-Go service, they are stored at `~/.dsh/profiles/<profile>/dsh-gpt-memory/memories.json` (respecting `DSH_HOME` / `DSH_PROFILE`).

## Installation

### Option 1: Install from the latest GitHub Release

Run in the DSH-Go Terminal:

    dsh plugin --profile web add "https://github.com/llychao/dsh-gpt-memory/releases/latest/download/dsh-gpt-memory.tgz"

This downloads the prebuilt plugin package attached to the GitHub Release. No `git clone`, Git executable, or local source checkout is required. Each release attaches its own `.tgz` package.

Verify installation with:

    dsh plugin --profile web ls

Plugin code is downloaded remotely; memory data remains in DSH-Go's plugin-private local storage.

### Option 2: Install from npm (published)

The plugin is published on npm as `dsh-gpt-memory`. Install the latest version by package name:

    dsh plugin --profile web add dsh-gpt-memory

If you need a specific version instead of the latest, append `@latest` or a specific version number, for example `dsh-gpt-memory@latest`.

Both installation methods use the same plugin code and keep memories locally on the device.

### Development install (local source)

Contributors testing unreleased code can use:

    git clone https://github.com/llychao/dsh-gpt-memory.git
    cd dsh-gpt-memory/plugin
    npm install --ignore-scripts
    npm test
    dsh plugin --profile web add "$PWD"

A local source install links that directory, so keep it in place. Restart the DSH engine after changing plugin code.

## Important boundaries

2. Context is appended to the outgoing user message; it does not modify a hidden System Prompt.
4. Plugin-private storage has a 1 MiB per-plugin quota; this implementation caps memories at 500.
6. User-reported device smoke test passed: the plugin loaded, saved a memory, and retrieved it in a subsequent question. The exact app version was not recorded; broader lifecycle, upgrade/migration, and long-session validation remain outstanding.

## Development

    cd plugin
    npm test
