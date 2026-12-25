# Android integration

Include the android directory as a Gradle library module and add project dependency :dsh-memory. The package namespace is com.dsh.memory and there are no third-party runtime dependencies.

## Save and retrieve

    String id = MemoryStore.save(context, null, "project", "App architecture",
        "The Android client is Java-based.", 5);
    String memoryContext = MemoryStore.buildContext(context,
        "What do we know about the Android client?", 250);
    if (!memoryContext.isEmpty()) {
        // Add this compact fragment to your prompt if relevant and permitted.
    }

## Management APIs
- MemoryStore.all(context): list all records, newest updated first.
- MemoryStore.search(context, query, limit): lexical retrieval.
- MemoryStore.delete(context, id): delete one record.
- MemoryStore.clear(context): delete all records.
- MemoryStore.count(context): record count.

Optional UI: register com.dsh.memory.MemoryActivity in the host manifest as a non-exported Activity, then launch it from settings.

Call APIs off the main thread for frequent writes or larger workloads. The store is designed for a small personal memory set, not large-scale indexing. The token estimator is approximate. No automatic chat observation, memory inference, LLM call or prompt modification is performed by this module. The host app owns those steps.

This release does not encrypt data. Do not persist secrets or credentials.
