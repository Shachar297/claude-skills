#!/usr/bin/env python3
"""Lists Claude Code sessions with activity in a period. Reads local files only.

Fallback for list-sessions.js: keep the behaviour and output of both the same.
Usage: list-sessions.py --since YYYY-MM-DD [--until YYYY-MM-DD] [--out file.json]
Needs Python 3.7 or later and no packages.
"""
import argparse
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone

SECRETS = [
    (r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|\Z)", "[REDACTED]", 0),
    (r"\b(sk-|gh[pousr]_|github_pat_|glpat-|xox[a-z]-|AKIA|AIza)[A-Za-z0-9_-]{10,}", "[REDACTED]", 0),
    (r"\beyJ[\w-]{10,}\.[\w-]+(\.[\w-]*)?", "[REDACTED]", 0),
    (r"(://[^\s:@/]+:)[^\s@/]+@", r"\1[REDACTED]@", 0),
    (r"\b(Bearer\s+)[\w.~+/=-]{12,}", r"\1[REDACTED]", re.I),
    (r"""((?:password|passwd|pwd|secret|token|api[_-]?key|account[_-]?key|סיסמה|סיסמא)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;]+)""",
     r"\1[REDACTED]", re.I),
]


def day(value):
    try:
        if not re.match(r"\d{4}-\d{2}-\d{2}\Z", value):
            raise ValueError
        return datetime.strptime(value, "%Y-%m-%d")
    except ValueError:
        sys.exit("Not a valid YYYY-MM-DD date: " + value)


def redact(text):
    for pattern, replacement, flags in SECRETS:
        text = re.sub(pattern, replacement, text, flags=flags)
    return text


def prompt_text(rec):
    """The user's own words, without context blocks added by the tool."""
    if rec.get("type") != "user" or rec.get("isMeta") or rec.get("isSidechain") or rec.get("isCompactSummary"):
        return ""
    message = rec.get("message")
    content = message.get("content") if isinstance(message, dict) else None
    if isinstance(content, str):
        parts = [content]
    else:
        parts = [c.get("text") or "" for c in content or [] if isinstance(c, dict) and c.get("type") == "text"]
    parts = [re.sub(r"<([a-z][\w-]*)(?:\s[^>]*)?>[\s\S]*?</\1>", " ", p).strip() for p in parts]
    parts = [p for p in parts if p and not p.startswith(("<", "[Request interrupted"))]
    return re.sub(r"\s+", " ", " ".join(parts))


def parse_time(value):
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)
    except (AttributeError, ValueError):
        return None


def iso(moment):
    return moment.strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (moment.microsecond // 1000)


def read_session(file, since, until):
    titles, branches, first_prompt, cwd = {}, [], "", ""
    start = end = None
    prompts = 0
    with open(file, encoding="utf-8", errors="replace") as lines:
        for line in lines:
            try:
                rec = json.loads(line)
            except ValueError:
                continue
            if not isinstance(rec, dict):
                continue
            kind = rec.get("type")
            if kind == "custom-title":
                titles["custom"] = rec.get("customTitle")
            elif kind == "ai-title":
                titles["ai"] = rec.get("aiTitle")
            elif kind == "summary":
                titles["summary"] = rec.get("summary")

            text = prompt_text(rec)
            first_prompt = first_prompt or text

            if kind not in ("user", "assistant"):
                continue
            at = parse_time(rec.get("timestamp"))
            if at is None or at < since or (until and at >= until):
                continue
            start = min(start or at, at)
            end = max(end or at, at)
            cwd = cwd or rec.get("cwd") or ""
            branch = rec.get("gitBranch")
            if branch and branch not in branches:
                branches.append(branch)
            if text:
                prompts += 1
    if not prompts:
        return None
    return {
        "id": os.path.basename(file)[: -len(".jsonl")],
        "title": redact(titles.get("custom") or titles.get("ai") or titles.get("summary") or ""),
        "firstPrompt": redact(first_prompt)[:300],
        "cwd": cwd,
        "branches": branches,
        "start": iso(start),
        "end": iso(end),
        "prompts": prompts,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--since", required=True)
    parser.add_argument("--until")
    parser.add_argument("--out")
    args = parser.parse_args()
    since = day(args.since).astimezone(timezone.utc)
    until = (day(args.until) + timedelta(days=1)).astimezone(timezone.utc) if args.until else None
    base = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(os.path.expanduser("~"), ".claude")
    root = os.path.join(base, "projects")
    if not os.path.isdir(root):
        sys.exit("No Claude Code sessions folder at " + root)
    if os.name == "nt":  # Lets Windows open paths longer than 260 characters.
        root = "\\\\?\\" + os.path.abspath(root)

    unreadable = 0
    sessions = []
    for project in os.listdir(root):
        folder = os.path.join(root, project)
        if not os.path.isdir(folder):
            continue
        try:
            names = os.listdir(folder)
        except OSError:
            unreadable += 1
            continue
        for name in names:
            if not name.endswith(".jsonl") or name.startswith("agent-"):
                continue
            file = os.path.join(folder, name)
            try:
                if os.path.getmtime(file) < since.timestamp():
                    continue
                session = read_session(file, since, until)
                if session:
                    sessions.append(session)
            except Exception:
                unreadable += 1
    sessions.sort(key=lambda s: s["start"])

    result = {"since": args.since, "until": args.until, "unreadable": unreadable, "sessions": sessions}
    data = json.dumps(result, ensure_ascii=False, indent=2).encode("utf-8", "replace")
    if args.out:
        with open(args.out, "wb") as target:
            target.write(data)
        print("sessions: %d, unreadable: %d" % (len(sessions), unreadable))
    else:
        sys.stdout.buffer.write(data + b"\n")


if __name__ == "__main__":
    main()
