"""
检查文章有没有常见的格式问题

用法：
  python 新建笔记的检查.py            检查 src/content/posts/ 下最近修改的一篇
  python 新建笔记的检查.py 某篇文章.md  检查指定的一篇

检查结果退出码为 0 表示通过，1 表示有问题，可以直接接到 git 钩子或 CI 里。
"""

import glob
import os
import re
import sys
from datetime import datetime

ROOT = os.path.dirname(os.path.abspath(__file__))
POSTS_DIR = os.path.join(ROOT, "src", "content", "posts")
PUBLIC_DIR = os.path.join(ROOT, "public")


def all_posts():
    return glob.glob(os.path.join(POSTS_DIR, "**", "*.md"), recursive=True)


def get_latest_post():
    """获取 src/content/posts/ 目录下最新修改的 Markdown 文件"""
    list_of_files = all_posts()
    if not list_of_files:
        return None
    return max(list_of_files, key=os.path.getmtime)


def post_slugs():
    """所有文章的地址：文件名（Astro 会转成小写），或者文件头里用 slug 固定住的。"""
    slugs = set()
    for path in all_posts():
        name = os.path.splitext(os.path.basename(path))[0]
        slugs.add(name.lower())
        with open(path, encoding="utf-8") as f:
            pinned = re.search(r"(?m)^slug:\s*([^\s#]+)", f.read())
        if pinned:
            slugs.add(pinned.group(1))
    return slugs


def rel(path):
    return os.path.relpath(path, ROOT).replace(os.sep, "/")


def check_file(filepath):
    print(f"🔍 正在为你体检笔记: {rel(filepath)}\n")
    issues = 0
    slugs = post_slugs()

    def problem(line_num, message, line):
        nonlocal issues
        issues += 1
        print(f"❌ [行 {line_num}] {message}")
        print(f"   原文: {line.strip()}\n")

    with open(filepath, encoding="utf-8") as f:
        lines = f.read().split("\n")

    # 0. 文件头：title 和 published 必填，published 必须是合法日期，缺了整站构建会失败
    if len(lines) < 3 or lines[0].strip() != "---":
        issues += 1
        print("❌ 文件的第一行必须是 ---，也就是文件头的开始\n")
    else:
        end = lines.index("---", 1) if "---" in lines[1:] else -1
        front_matter = lines[1:end] if end > 0 else []
        if not any(re.match(r"title:\s*\S", l) for l in front_matter):
            issues += 1
            print("❌ 文件头缺少 title\n")
        published = next((l.split(":", 1)[1].strip() for l in front_matter if l.startswith("published:")), "")
        try:
            datetime.strptime(published[:10], "%Y-%m-%d")
        except ValueError:
            issues += 1
            print(f"❌ 文件头的 published 必须是日期（例如 2026-12-06），现在是：{published!r}\n")

    in_code = False
    for i, line in enumerate(lines):
        line_num = i + 1

        if line.strip().startswith("```"):
            in_code = not in_code
            # 1. 代码块的语言和标题写在第一行，引号必须用英文半角的
            if "\u201c" in line or "\u201d" in line:
                problem(line_num, "代码块第一行有中文引号！请改成英文半角引号，例如 ```c++ title=\"main.cpp\"", line)
            continue
        if in_code:
            continue

        # 2. 图片/链接路径中的反斜杠 (Windows 用户专属天坑)
        if re.search(r"\]\([^)]*\\+[^)]*\)", line):
            problem(line_num, "路径中包含反斜杠 `\\`！网页只认正斜杠 `/`", line)

        # 3. 括号为空的图片或链接 ![]()
        if re.search(r"\]\(\s*\)", line):
            problem(line_num, "存在空的链接/图片括号 ()！会导致编译报错", line)

        for target in re.findall(r"\]\(([^)\s]+)", line):
            if target.startswith("#") or re.match(r"https?://|mailto:", target):
                continue
            if target.startswith("/posts/"):
                # 4. 指向其他文章的链接，目标文章必须存在
                slug = target.strip("/").split("/")[-1]
                if slug not in slugs:
                    problem(line_num, f"链接指向的文章不存在 `({target})`，请确认文件名没写错", line)
            elif target.startswith("/"):
                # 5. 站内资源（图片、下载文件等），必须在 public/ 目录里真实存在
                local = target.split("#")[0].split("?")[0].lstrip("/")
                if not os.path.exists(os.path.join(PUBLIC_DIR, local)):
                    problem(line_num, f"站内资源不存在 `({target})`，文件要放在 public/ 目录下", line)
            elif line.lstrip().startswith("![") or re.match(r"[\w./-]+\.(png|jpe?g|gif|webp|svg|zip)", target):
                problem(line_num, f"图片和下载文件要用以 / 开头的站内路径 `({target})`，例如 /assets/img/xxx.png", line)

    if issues == 0:
        print("✅ 体检通过！没有任何常见格式问题，可以放心上传了。")
        return 0

    print(f"🚨 体检结束，共发现 {issues} 个问题，请修复后再上传！")
    return 1


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else get_latest_post()
    if target:
        sys.exit(check_file(os.path.abspath(target)))
    print("🤷 没在 src/content/posts/ 文件夹里找到任何 markdown 笔记。")
    sys.exit(1)
