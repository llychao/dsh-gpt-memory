package com.dsh.memory;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * DSH Memory: local-first long-term memory store.
 * Data never leaves the device. Call buildContext() to retrieve only relevant memories.
 */
public final class MemoryStore {
    private static final String PREF = "dsh_memory_v1";
    private static final String KEY = "items";
    private static final int MAX_ITEMS = 500;

    private MemoryStore() { }

    public static final class Item {
        public final String id, category, title, content;
        public final long createdAt, updatedAt;
        public final int importance;

        Item(String id, String category, String title, String content,
             long createdAt, long updatedAt, int importance) {
            this.id = id; this.category = category; this.title = title; this.content = content;
            this.createdAt = createdAt; this.updatedAt = updatedAt; this.importance = importance;
        }
    }

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREF, Context.MODE_PRIVATE);
    }

    private static JSONArray read(Context c) {
        try { return new JSONArray(prefs(c).getString(KEY, "[]")); }
        catch (Exception e) { return new JSONArray(); }
    }

    private static void write(Context c, JSONArray a) {
        prefs(c).edit().putString(KEY, a.toString()).apply();
    }

    public static synchronized int count(Context c) { return read(c).length(); }

    public static synchronized String save(Context c, String id, String category,
            String title, String content, int importance) {
        String t = clean(title, 100), body = clean(content, 2000);
        if (t.isEmpty() || body.isEmpty()) throw new IllegalArgumentException("标题和内容不能为空");
        String cat = clean(category, 24);
        if (cat.isEmpty()) cat = "general";
        int score = Math.max(1, Math.min(5, importance));
        JSONArray old = read(c), out = new JSONArray();
        String key = id == null ? "" : id.trim();
        long now = System.currentTimeMillis();
        boolean replaced = false;
        String resultId = key.isEmpty() ? UUID.randomUUID().toString() : key;
        for (int i = 0; i < old.length(); i++) {
            JSONObject o = old.optJSONObject(i);
            if (o == null) continue;
            if (resultId.equals(o.optString("id"))) {
                try {
                    out.put(new JSONObject().put("id", resultId).put("category", cat)
                            .put("title", t).put("content", body)
                            .put("createdAt", o.optLong("createdAt", now))
                            .put("updatedAt", now).put("importance", score));
                } catch (Exception ignored) { }
                replaced = true;
            } else out.put(o);
        }
        if (!replaced) {
            if (out.length() >= MAX_ITEMS) throw new IllegalStateException("记忆已达到500条上限，请先整理");
            try {
                out.put(new JSONObject().put("id", resultId).put("category", cat)
                        .put("title", t).put("content", body)
                        .put("createdAt", now).put("updatedAt", now)
                        .put("importance", score));
            } catch (Exception ignored) { }
        }
        write(c, out);
        return resultId;
    }

    public static synchronized boolean delete(Context c, String id) {
        JSONArray old = read(c), out = new JSONArray();
        boolean removed = false;
        for (int i = 0; i < old.length(); i++) {
            JSONObject o = old.optJSONObject(i);
            if (o == null) continue;
            if (id != null && id.equals(o.optString("id"))) removed = true;
            else out.put(o);
        }
        if (removed) write(c, out);
        return removed;
    }

    public static synchronized void clear(Context c) { write(c, new JSONArray()); }

    public static synchronized List<Item> all(Context c) {
        JSONArray a = read(c);
        List<Item> list = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null) list.add(item(o));
        }
        Collections.sort(list, new Comparator<Item>() {
            public int compare(Item x, Item y) { return Long.compare(y.updatedAt, x.updatedAt); }
        });
        return list;
    }

    public static synchronized List<Item> search(Context c, String query, int limit) {
        List<Item> all = all(c), hits = new ArrayList<>();
        String q = normalize(query);
        if (q.isEmpty()) return all.subList(0, Math.min(all.size(), Math.max(0, limit)));
        List<String> terms = queryTerms(q);
        final java.util.Map<String, Integer> scores = new java.util.HashMap<>();
        for (Item x : all) {
            String title = normalize(x.title);
            String body = normalize(x.category + " " + x.content);
            int score = 0;
            for (String term : terms) {
                if (term.length() < 1) continue;
                if (title.contains(term)) score += 6;
                else if (body.contains(term)) score += 2;
            }
            if (score > 0) { score += x.importance * 2; scores.put(x.id, score); hits.add(x); }
        }
        Collections.sort(hits, new Comparator<Item>() {
            public int compare(Item x, Item y) {
                int d = scores.get(y.id) - scores.get(x.id);
                return d != 0 ? d : Long.compare(y.updatedAt, x.updatedAt);
            }
        });
        return hits.subList(0, Math.min(hits.size(), Math.max(0, limit)));
    }

    /** Compact prompt fragment; maxTokens is a hard approximate budget (4 chars/token). */
    public static synchronized String buildContext(Context c, String query, int maxTokens) {
        int budget = Math.max(0, maxTokens) * 4;
        if (budget < 16) return "";
        List<Item> hits = search(c, query, 30);
        StringBuilder out = new StringBuilder("DSH记忆（仅供相关时使用）：\n");
        for (Item x : hits) {
            String line = "- " + x.category + "/" + x.title + "：" + x.content + "\n";
            if (out.length() + line.length() > budget) {
                int remain = budget - out.length();
                if (remain > 24) out.append(line.substring(0, Math.min(remain - 1, line.length()))).append("…");
                break;
            }
            out.append(line);
        }
        if (out.length() == "DSH记忆（仅供相关时使用）：\n".length()) return "";
        return out.toString();
    }

    /**
     * Chinese prompts commonly contain no whitespace. Split CJK runs into overlapping
     * bigrams while retaining short phrases, so a natural-language question can recall
     * memories without requiring an external tokenizer or network service.
     */
    private static List<String> queryTerms(String query) {
        java.util.LinkedHashSet<String> out = new java.util.LinkedHashSet<>();
        String[] chunks = query.split("\\s+");
        for (String chunk : chunks) {
            if (chunk.isEmpty()) continue;
            boolean hasCjk = false;
            for (int i = 0; i < chunk.length(); i++) {
                char ch = chunk.charAt(i);
                if (ch >= '\\u4e00' && ch <= '\\u9fff') { hasCjk = true; break; }
            }
            if (!hasCjk) {
                out.add(chunk);
            } else if (chunk.length() <= 2) {
                out.add(chunk);
            } else {
                if (chunk.length() <= 6) out.add(chunk);
                for (int i = 0; i + 1 < chunk.length(); i++) {
                    char a = chunk.charAt(i), b = chunk.charAt(i + 1);
                    boolean aCjk = a >= '\\u4e00' && a <= '\\u9fff';
                    boolean bCjk = b >= '\\u4e00' && b <= '\\u9fff';
                    if (aCjk && bCjk) out.add(chunk.substring(i, i + 2));
                    else if (!aCjk && !Character.isWhitespace(a)) out.add(String.valueOf(a));
                }
            }
        }
        return new ArrayList<>(out);
    }

    private static Item item(JSONObject o) {
        return new Item(o.optString("id"), o.optString("category", "general"),
                o.optString("title"), o.optString("content"), o.optLong("createdAt"),
                o.optLong("updatedAt"), o.optInt("importance", 3));
    }

    private static String clean(String s, int max) {
        if (s == null) return "";
        String v = s.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }

    private static String normalize(String s) {
        return s == null ? "" : s.toLowerCase(Locale.ROOT).replaceAll("[，。！？、；：,.!?;:]+", " ").trim();
    }
}
