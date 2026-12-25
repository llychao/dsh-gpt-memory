# DSH GPT Memory — native DSH-Go plugin

[English](README.md) | [简体中文](README.zh-CN.md)


A local-first long-term memory plugin for DSH-Go. It stores durable preferences, facts and project constraints, then retrieves relevant memories before a new message is sent.

## Compatibility

- **Minimum DSH-Go app version: 2.2.0**
- Tested against the shared native plugin API in DSH-Go 2.2.0 and 2.3.3.
- Uses DSH engine 0.3.0-rc.2 APIs. The app version and DSH engine version are separate version numbers.

## Features

- Local persistence through DSH-Go's plugin-private KV storage; memory is not uploaded to an external service.
- After permission is granted, a before-send hook retrieves up to six relevant memories and appends them to the outgoing user message as clearly labeled context.
- Retrieval combines Chinese bigrams, English tokens, relevance scoring and curated Chinese/English synonym expansion; it is lightweight lexical retrieval, not vector/embedding search.
- Explicit “remember this” requests are captured automatically. Passwords, authentication codes, payment credentials, government IDs and private keys are rejected on automatic capture, manual saves and backup imports.
- Model-facing tools: `memory_save`, `memory_search`, `memory_forget_candidates`, `memory_list`, `memory_export`, `memory_import`, and `memory_delete`.
- Clear corrections to supported durable preferences update the existing canonical preference; language, format and response-style preferences also reconcile across differing titles to reduce conflicts.
- Safe forget flow: `memory_forget_candidates` is read-only; the model must show exact matches and obtain the user's confirmation before deleting a selected id.
- Local JSON backup through `memory_export` and validated restore through `memory_import`; restore merges records, validates the full backup before writing, and never deletes unrelated local memories. Export does not upload data; review backups before sharing.
- Versioned storage migration from `memories.v1` to `memories.v2` retains the old value as a rollback backup.
- Native management panel to review memories and delete individual entries. Updating an entry is supported by calling `memory_save` with its existing id.

## Install from npm (after publication)

Once the package is published to the public npm registry, install it directly on the active DSH-Go host:

    dsh plugin --profile web add dsh-gpt-memory

To update an installed version after a newer release is published:

    dsh plugin --profile web update dsh-gpt-memory

The package is downloaded and managed by the DSH profile; you do not need to clone the source repository or keep a checkout on the device. Memory data remains in DSH-Go's plugin-private local storage.

## Install from source (development)

For contributors testing unreleased code, use a local checkout:

    git clone https://github.com/llychao/dsh-gpt-memory.git
    cd dsh-gpt-memory/plugin
    npm install --ignore-scripts
    npm test
    dsh plugin --profile web add "$PWD"

A source-directory install links the local folder, so keep it in place. Restart the on-device DSH engine after changing plugin code.
## Important boundaries

1. The before-send hook is opt-in and disabled until the user grants permission.
2. Context is appended to the outgoing user message; it does not modify a hidden System Prompt.
3. DSH-Go lifecycle events expose metadata, not transcript text. Ordinary durable facts are saved when the model calls `memory_save`; the plugin does not secretly read session logs or run a background model.
4. Plugin-private storage has a 1 MiB per-plugin quota; this implementation caps memories at 500.
5. The plugin does not read credentials or make external network requests. Data stays on-device, but this version does not provide end-to-end encryption.
6. User-reported device smoke test passed: the plugin loaded, saved a memory, and retrieved it in a subsequent question. The exact app version was not recorded; broader lifecycle, upgrade/migration, and long-session validation remain outstanding.

## Development

    cd plugin
    npm test
