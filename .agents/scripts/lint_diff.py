#!/usr/bin/env python3
"""Deterministic checks of the Moneta code standard over a unified diff.

Only added lines are checked. Each finding is printed as ``RULE|path:line|content``.

Usage:
  lint_diff.py DIFF_FILE [--ref REF | --staged] [--pre-commit]

  DIFF_FILE     unified diff ("-" reads stdin).
  --ref REF     read whole files from REF for rules that need file context.
  --staged      read whole files from the index (used by the pre-commit hook).
  --pre-commit  split into blocking errors and warnings; exit 1 on a blocking one.
"""

import re
import subprocess
import sys

BLOCKING = {
    "SPANISH-COMMENT", "TICKET-IN-COMMENT", "ANY", "NGIF-NGFOR", "NGMODULE",
    "CONSOLE-LOG", "SECRET",
}

SPANISH_WORDS = {
    "que", "para", "por", "con", "una", "del", "los", "las", "cuando", "porque",
    "pero", "esta", "este", "esto", "solo", "hay", "sin", "sobre", "entre",
    "hasta", "desde", "donde", "como", "cada", "otro", "otra", "tiene", "puede",
    "debe", "el", "la", "de", "en", "se", "lo", "al", "es",
}

STRING_LITERAL = re.compile(r"'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\"|`(?:\\.|[^`\\])*`")
CODE_EXT = (".ts", ".js", ".mjs", ".html", ".scss", ".css")
SECRET = re.compile(r"GOCSPX-[\w-]{10,}|AIza[\w-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----")
ENV_FILE = re.compile(r"^src/environments/environment(\.prod)?\.ts$")


def parse_diff(diff_text):
    """Yields (path, line number, text) for every added line."""
    path, number, in_hunk = None, 0, False
    for raw in diff_text.splitlines():
        if raw.startswith("diff --git"):
            in_hunk = False
            continue
        if not in_hunk and raw.startswith("+++ "):
            target = raw[4:].strip()
            path = None if target == "/dev/null" else re.sub(r"^b/", "", target)
            continue
        hunk = re.match(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@", raw)
        if hunk:
            number, in_hunk = int(hunk.group(1)), True
            continue
        if path is None or not in_hunk or raw.startswith(("-", "\\")):
            continue
        if raw.startswith("+"):
            yield path, number, raw[1:]
        number += 1


def comment_of(path, text):
    """Returns the comment portion of a line, or None."""
    if path.endswith(".html"):
        match = re.search(r"<!--(.*?)(-->|$)", text)
        return match.group(1) if match else None
    if re.match(r"^\s*(/\*+|\*(?=\s|/|$))", text):
        return re.sub(r"^\s*(/\*+|\*)\s?", "", text).replace("*/", "")
    code = STRING_LITERAL.sub('""', text)
    index = code.find("//")
    return None if index == -1 else code[index + 2:]


def is_spanish(comment):
    prose = STRING_LITERAL.sub('""', comment)
    if re.search(r"[¿¡]", prose) or re.search(r"\b[a-z]*[áéíóúñ][a-záéíóúñ]*\b", prose):
        return True
    return len({w for w in re.findall(r"[a-z]+", prose.lower()) if w in SPANISH_WORDS}) >= 2


def read_file(path, ref, staged):
    if staged or ref:
        spec = f":{path}" if staged else f"{ref}:{path}"
        result = subprocess.run(["git", "show", spec], capture_output=True, text=True,
                                encoding="utf-8", errors="replace")
        return result.stdout if result.returncode == 0 else ""
    try:
        with open(path, encoding="utf-8") as handle:
            return handle.read()
    except OSError:
        return ""


def check(added, ref, staged):
    findings, files = [], {}
    for path, number, text in added:
        def add(rule, content=text):
            findings.append((rule, path, number, content.strip()[:160]))

        if ENV_FILE.match(path):
            add("SECRET", "environment file must not be committed")
            continue
        if SECRET.search(text):
            add("SECRET", "possible credential (value hidden)")
        if not path.endswith(CODE_EXT):
            continue

        comment = comment_of(path, text)
        if comment and comment.strip():
            if is_spanish(comment):
                add("SPANISH-COMMENT")
            if re.search(r"(?<![\w&])#\d{1,5}\b(?![\w;])|\b(issue|ticket)\s*#?\d+\b", comment, re.I):
                add("TICKET-IN-COMMENT")

        if path.endswith((".ts", ".html")) and re.search(r"\*ng(If|For)\b", text):
            add("NGIF-NGFOR")
        if path.endswith(".html") and "[innerHTML]" in text:
            add("SEC-INNERHTML")
        if not path.endswith(".ts") or (comment is not None and text.lstrip().startswith(("*", "/"))):
            continue

        code = STRING_LITERAL.sub('""', text).split("//")[0]
        is_spec = path.endswith(".spec.ts")

        if not is_spec and re.search(r"(:\s*any\b|\bas\s+any\b|<any>|\bany\[\])", code):
            add("ANY")
        if "@NgModule" in code:
            add("NGMODULE")
        if is_spec or not path.startswith("src/"):
            continue
        if re.search(r"\bconsole\.log\(", code):
            add("CONSOLE-LOG")
        if re.search(r"\bsetTimeout\(", code):
            add("SETTIMEOUT")
        if re.search(r"https?://[^'\"`]*\?[^'\"`]*=|\$\{[^}]+\}\?\w+=", text):
            add("QUERY-CONCAT")
        if re.search(r"\bbypassSecurityTrust\w+\(", code):
            add("SEC-TRUST-BYPASS")
        if ".subscribe(" in code:
            files.setdefault(path, read_file(path, ref, staged))
            if "/services/" not in path and "takeUntil" not in files[path]:
                add("SUBSCRIBE-NO-TAKEUNTIL")

    return sorted(findings, key=lambda f: (f[1], f[2], f[0]))


def main(argv):
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")
    args = argv[1:]
    if not args or args[0] in ("-h", "--help"):
        print(__doc__)
        return 0
    diff_file, rest = args[0], args[1:]
    ref, staged, pre_commit = None, False, False
    while rest:
        flag = rest.pop(0)
        if flag == "--ref" and rest:
            ref = rest.pop(0)
        elif flag == "--staged":
            staged = True
        elif flag == "--pre-commit":
            pre_commit = True
        else:
            print(f"Unknown option: {flag}", file=sys.stderr)
            return 2

    if diff_file == "-":
        diff_text = sys.stdin.read()
    else:
        with open(diff_file, encoding="utf-8", errors="replace") as handle:
            diff_text = handle.read()
    findings = check(parse_diff(diff_text), ref, staged)

    if not pre_commit:
        for rule, path, line, content in findings:
            print(f"{rule}|{path}:{line}|{content}")
        return 0

    for rule, path, line, content in findings:
        if rule.startswith("SEC-"):
            continue
        title = "Blocks" if rule in BLOCKING else "Warning"
        print(f"  {title:8} {rule:24} {path}:{line}\n           {content}")
    return 1 if any(f[0] in BLOCKING for f in findings) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
