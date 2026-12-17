"""
Fuwari 笔记自动化工具

询问标题、分类和标签，然后在 src/content/posts/ 下生成文章文件。
用法：python 新建笔记.py

文章地址由文件名决定：/posts/<文件名>/ ，所以文件名里不放日期，日期写在文件头的 published 里。
"""

import glob
import json
import os
import re
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.abspath(__file__))
POSTS_DIR = os.path.join(ROOT, "src", "content", "posts")


def existing_categories():
    """扫描已有文章的 category，给输入分类时做个提示。"""
    categories = set()
    for path in glob.glob(os.path.join(POSTS_DIR, "**", "*.md"), recursive=True):
        with open(path, encoding="utf-8") as f:
            text = f.read()
        match = re.match(r"\A---\n(.*?)\n---", text, re.S)
        if not match:
            continue
        for line in match.group(1).splitlines():
            if line.startswith("category:"):
                categories.add(line.split(":", 1)[1].strip())
    return sorted(categories)


def create_post():
    print("📝 Fuwari 笔记自动化工具\n")

    # 1. 收集文章基础信息
    title = input("👉 1. 请输入文章标题 (必填): ").strip()
    if not title:
        print("❌ 标题不能为空！")
        return

    known = existing_categories()
    if known:
        print(f"   （现有分类：{'、'.join(known)}）")
    category = input("👉 2. 请输入分类 (默认: 力扣): ").strip() or "力扣"

    tags_input = input("👉 3. 请输入标签 (用逗号分隔，默认: leetcode): ").strip() or "leetcode"
    tags = [t.strip().lower() for t in tags_input.split(",") if t.strip()]

    # 2. 获取当前时间 (东八区)
    now = datetime.now(timezone(timedelta(hours=8)))
    date_file = now.strftime("%Y-%m-%d")

    # 3. 生成文件名，也就是文章地址
    slug = re.sub(r"[^\w\s-]", "", title).strip().lower()
    slug = re.sub(r"[-\s]+", "-", slug)
    if not slug:
        print("❌ 从标题里生成不出文件名，请换个标题，或在标题里加上文字或数字！")
        return

    filepath = os.path.join(POSTS_DIR, f"{slug}.md")
    if os.path.exists(filepath):
        print(f"❌ 文件已存在，没有覆盖：{os.path.relpath(filepath, ROOT)}")
        return

    # 4. 生成 Front Matter。字符串一律加引号，标题里有冒号、井号也不会弄坏文件头
    quoted_tags = ", ".join(json.dumps(tag, ensure_ascii=False) for tag in tags)
    content = f"""---
title: {json.dumps(title, ensure_ascii=False)}
published: {date_file}
description: ""
tags: [{quoted_tags}]
category: {json.dumps(category, ensure_ascii=False)}
---

从这里开始记录你的笔记...
"""

    # 5. 执行创建
    try:
        os.makedirs(POSTS_DIR, exist_ok=True)
        with open(filepath, "w", encoding="utf-8", newline="\n") as f:
            f.write(content)
        print("\n✅ 成功生成！")
        print(f"📄 文件: {os.path.relpath(filepath, ROOT).replace(os.sep, '/')}")
        print(f"🔗 地址: /posts/{slug}/")
        print("写完后可以运行「新建笔记的检查.py」体检一下。")
    except Exception as e:
        print(f"❌ 发生错误: {e}")


if __name__ == "__main__":
    create_post()
