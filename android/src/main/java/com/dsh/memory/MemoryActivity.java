package com.dsh.memory;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.os.Bundle;
import android.graphics.Color;
import android.graphics.Typeface;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** DSH Memory manager. All records are stored in this app's private preferences. */
public class MemoryActivity extends Activity {
    private LinearLayout list;
    private TextView count;
    private EditText query;
    private TextView preview;
    private int bg = 0xFF0D121B, card = 0xFF171F2B, text = 0xFFE7ECF4, sub = 0xFF98A6B8;
    private int accent = 0xFFE6B85C;

    private int dp(float v) { return (int)(v * getResources().getDisplayMetrics().density + 0.5f); }

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(bg);
        root.setPadding(dp(16), dp(12), dp(16), dp(12));

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = label("DSH Memory", 21, text, true);
        top.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        Button add = button("＋ 添加");
        top.addView(add);
        add.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { edit(null); }
        });
        root.addView(top);

        TextView desc = label("长期记忆 · 本地保存 · 按需检索 · 控制上下文 Token", 11, sub, false);
        desc.setPadding(0, dp(7), 0, dp(10));
        root.addView(desc);
        TextView privacy = label("隐私说明：记忆仅保存在本机应用私有数据中，不会自动上传。卸载应用或清除应用数据可能导致记忆丢失。", 11, 0xFFB7C5D8, false);
        privacy.setPadding(dp(10), dp(9), dp(10), dp(9));
        privacy.setBackground(round(card, 10));
        root.addView(privacy);

        count = label("", 12, accent, true);
        count.setPadding(0, dp(12), 0, dp(8));
        root.addView(count);

        TextView searchTitle = label("检索预览（模拟当前问题会取回哪些记忆）", 12, sub, true);
        root.addView(searchTitle);
        query = new EditText(this);
        query.setSingleLine(true);
        query.setTextColor(text);
        query.setHintTextColor(sub);
        query.setHint("输入问题关键词，例如：项目版本 / 我的偏好");
        query.setTextSize(13);
        query.setPadding(dp(10), dp(7), dp(10), dp(7));
        query.setBackground(round(card, 8));
        LinearLayout.LayoutParams qp = new LinearLayout.LayoutParams(-1, -2);
        qp.topMargin = dp(6);
        root.addView(query, qp);
        Button run = button("检索记忆");
        LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(-2, -2);
        rp.topMargin = dp(6);
        root.addView(run, rp);
        preview = label("检索结果会显示在这里。", 11, sub, false);
        preview.setPadding(dp(10), dp(8), dp(10), dp(8));
        preview.setBackground(round(card, 8));
        LinearLayout.LayoutParams pp = new LinearLayout.LayoutParams(-1, -2);
        pp.topMargin = dp(6);
        root.addView(preview, pp);
        run.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { showPreview(); }
        });

        TextView section = label("已保存的记忆（点按编辑，长按删除）", 13, text, true);
        section.setPadding(0, dp(14), 0, dp(7));
        root.addView(section);
        ScrollView scroll = new ScrollView(this);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(list);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
        render();
    }

    private TextView label(String s, float size, int color, boolean bold) {
        TextView v = new TextView(this);
        v.setText(s); v.setTextSize(size); v.setTextColor(color);
        if (bold) v.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return v;
    }

    private Button button(String s) {
        Button b = new Button(this);
        b.setText(s); b.setTextSize(12); b.setTextColor(accent);
        b.setAllCaps(false);
        return b;
    }

    private android.graphics.drawable.GradientDrawable round(int color, int radius) {
        android.graphics.drawable.GradientDrawable d = new android.graphics.drawable.GradientDrawable();
        d.setColor(color); d.setCornerRadius(dp(radius)); return d;
    }

    private void render() {
        list.removeAllViews();
        List<MemoryStore.Item> items = MemoryStore.all(this);
        count.setText("共 " + items.size() + " 条记忆 · 单条最多约 2,000 字 · 最多 500 条");
        if (items.isEmpty()) {
            TextView empty = label("还没有记忆。可以先添加长期偏好、项目背景或重要决定。", 12, sub, false);
            empty.setPadding(dp(12), dp(16), dp(12), dp(16));
            list.addView(empty);
        }
        for (final MemoryStore.Item item : items) {
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setPadding(dp(12), dp(10), dp(12), dp(10));
            box.setBackground(round(card, 10));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
            lp.bottomMargin = dp(7);
            list.addView(box, lp);
            TextView heading = label(item.title, 14, text, true);
            box.addView(heading);
            TextView meta = label(item.category + " · 重要度 " + item.importance + "/5 · " +
                    new SimpleDateFormat("MM-dd HH:mm", Locale.getDefault()).format(new Date(item.updatedAt)), 10, accent, false);
            meta.setPadding(0, dp(4), 0, dp(4));
            box.addView(meta);
            TextView body = label(item.content, 12, sub, false);
            body.setMaxLines(4);
            box.addView(body);
            box.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) { edit(item); }
            });
            box.setOnLongClickListener(new View.OnLongClickListener() {
                public boolean onLongClick(View v) {
                    new AlertDialog.Builder(MemoryActivity.this).setTitle("删除这条记忆？")
                            .setMessage(item.title).setNegativeButton("取消", null)
                            .setPositiveButton("删除", new DialogInterface.OnClickListener() {
                                public void onClick(DialogInterface dialog, int which) {
                                    MemoryStore.delete(MemoryActivity.this, item.id);
                                    render();
                                }
                            }).show();
                    return true;
                }
            });
        }
    }

    private void showPreview() {
        String q = query.getText() == null ? "" : query.getText().toString();
        String result = MemoryStore.buildContext(this, q, 350);
        preview.setText(result.isEmpty() ? "没有找到相关记忆。" : result + "\n约 " + (result.length() + 3) / 4 + " tokens（估算）");
    }

    private void edit(final MemoryStore.Item old) {
        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(dp(4), dp(4), dp(4), dp(4));
        final EditText category = field("分类：profile / project / preference / fact", old == null ? "general" : old.category, false);
        final EditText title = field("标题（必填）", old == null ? "" : old.title, false);
        final EditText body = field("记忆内容（必填）", old == null ? "" : old.content, true);
        final EditText importance = field("重要度 1-5（默认 3）", old == null ? "3" : String.valueOf(old.importance), false);
        form.addView(category); form.addView(title); form.addView(body); form.addView(importance);
        new AlertDialog.Builder(this).setTitle(old == null ? "添加记忆" : "编辑记忆")
                .setView(form).setNegativeButton("取消", null)
                .setPositiveButton("保存", new DialogInterface.OnClickListener() {
                    public void onClick(DialogInterface dialog, int which) {
                        try {
                            int score = Integer.parseInt(importance.getText().toString().trim());
                            MemoryStore.save(MemoryActivity.this, old == null ? null : old.id,
                                    category.getText().toString(), title.getText().toString(),
                                    body.getText().toString(), score);
                            render();
                            Toast.makeText(MemoryActivity.this, "记忆已保存在本机", Toast.LENGTH_SHORT).show();
                        } catch (Exception e) {
                            Toast.makeText(MemoryActivity.this, "保存失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
                        }
                    }
                }).show();
    }

    private EditText field(String hint, String value, boolean multiline) {
        EditText e = new EditText(this);
        e.setHint(hint); e.setText(value); e.setTextColor(text); e.setHintTextColor(sub);
        e.setTextSize(13); e.setPadding(dp(9), dp(7), dp(9), dp(7));
        e.setBackground(round(card, 8));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
        p.bottomMargin = dp(7); e.setLayoutParams(p);
        if (multiline) { e.setMinLines(3); e.setMaxLines(6); e.setGravity(Gravity.TOP); }
        return e;
    }
}
