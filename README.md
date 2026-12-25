# DSH GPT Memory

[简体中文](README.zh-CN.md) | English

Local-first Android memory component for AI-enabled apps. Stores durable user-approved facts on-device and retrieves relevant records under a context budget instead of attaching full chat history.

## Implemented
- App-private SharedPreferences persistence; up to 500 records.
- Create, update, list, search and delete records.
- Keyword retrieval with title weighting and importance ranking.
- Compact context assembly with an approximate token budget.
- Optional Android memory-manager Activity.
- No network calls or automatic uploads.

## Not implemented yet
Automatic chat extraction, automatic prompt injection, semantic/vector retrieval, encryption at rest, cross-device sync and conflict resolution. The host app must explicitly call retrieval and connect it to its AI pipeline.

## Quick use
Call `MemoryStore.save(context, null, category, title, content, importance)`, then call `MemoryStore.buildContext(context, currentQuestion, maxTokens)` before constructing a model prompt. Include only relevant returned text.

The default estimator assumes roughly four characters per token. This is only an approximation, not a model tokenizer. Production integrations should use the target model tokenizer and reserve room for system instructions and the current message.

## Privacy
Data is stored in app-private preferences but is NOT encrypted in this starter release. Never store passwords, API keys, payment credentials or authentication tokens. Clearing app data or uninstalling the host app removes these records.

See [Architecture](docs/ARCHITECTURE.md) and [Integration](docs/INTEGRATION.md).

## Build
This repository provides an Android library module for integration into a host Android application. Include it from an Android Gradle project using Android Gradle Plugin 8.x and compile SDK 35.

## License
No open-source license has been selected. All rights reserved by the repository owner unless a license is added.
