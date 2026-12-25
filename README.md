# DSH GPT Memory

[简体中文](README.zh-CN.md) | English

**An AI long-term memory plugin project for DSH-Go.** Its goal is to let DSH-Go retain user-approved, durable information and retrieve relevant memories in later conversations, reducing repeated input and unnecessary chat-history tokens.

This repository currently provides the Android local-memory foundation for the plugin. **Full integration with DSH-Go's chat flow is not complete yet.** Automatic extraction from conversations, retrieval during later chats, and injection into AI prompts still need to be connected to DSH-Go's actual AI request pipeline.

## Implemented
- App-private SharedPreferences persistence; up to 500 records.
- Create, update, list, search and delete records.
- Keyword retrieval with title weighting and importance ranking.
- Compact context assembly with an approximate token budget.
- Optional Android memory-manager Activity.
- No network calls or automatic uploads.

## Not implemented yet
Automatic extraction of durable memories from DSH-Go chats, automatic retrieval in later conversations, automatic prompt injection, semantic/vector retrieval, encryption at rest, cross-device sync and conflict resolution, intelligent deduplication and confidence scoring.

Once integrated, the plugin should extract durable memories at appropriate points and add only memories relevant to the current question to the model context, rather than sending the entire memory store on every request.

## Quick use
Call `MemoryStore.save(context, null, category, title, content, importance)`, then call `MemoryStore.buildContext(context, currentQuestion, maxTokens)` before constructing a model prompt. Include only relevant returned text.

The default estimator assumes roughly four characters per token. This is only an approximation, not a model tokenizer. Production integrations should use the target model tokenizer and reserve room for system instructions and the current message.

## Privacy
Data is stored in app-private preferences but is **not encrypted** in this starter release. Never store passwords, API keys, payment credentials or authentication tokens. Clearing app data or uninstalling the host app removes these records.

See [Architecture](docs/ARCHITECTURE.md) and [Integration](docs/INTEGRATION.md).

## Build
The memory foundation is currently provided as an Android Library module for integration into DSH-Go. It targets Android Gradle Plugin 8.x and compile SDK 35.

## License
No open-source license has been selected. All rights reserved by the repository owner unless a license is added.
