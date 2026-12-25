# Architecture

Each record contains id, category, title, content, importance (1-5), createdAt and updatedAt. The starter serializes records as JSON in one app-private SharedPreferences value and caps the collection at 500.

Retrieval is lexical: whitespace-separated query terms are matched against title/category/content. Title matches receive greater weight; importance and update time affect ranking. This is not semantic search.

buildContext assembles ranked matches under a character budget estimated at four characters per token. It is not a true tokenizer. A production caller should use the target model tokenizer and leave headroom for the rest of the prompt.

## Suggested future pipeline
1. An AI conversation layer proposes candidate memories after a turn.
2. A policy/user approval layer checks sensitivity, confidence, duplication and conflicts.
3. Approved candidates are persisted.
4. Before a new turn, retrieve top-k memories using the current query.
5. Apply a real tokenizer budget and include only relevant, permitted records.
6. Provide inspect, edit, export and delete controls.

Automatic extraction and injection are intentionally outside this library because they depend on the host application's AI conversation pipeline.
