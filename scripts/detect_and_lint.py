#!/usr/bin/env python3
"""
detect_and_lint.py — deteksi bahasa, pilih linter + config, jalankan, dan
keluarkan temuan dalam skema ternormalisasi (JSON) ke stdout atau --out.

Skema temuan ternormalisasi (satu objek per temuan):
{
  "tool":     "eslint",                 # nama linter
  "lang":     "typescript",             # bahasa
  "file":     "src/foo.ts",             # path relatif thd cwd bila mungkin
  "line":     12,
  "column":   3,
  "end_line": 12,                        # opsional
  "rule":     "no-floating-promises",   # id rule/check
  "severity": "error",                  # error | warning | info
  "message":  "Promises must be awaited",
  "fixable":  false,
  "rule_url": "https://..."             # opsional
}

Output akhir:
{ "findings": [ ... ], "meta": { "languages": [...], "errors": [...], "generated_at": "..." } }

Pemakaian:
  python detect_and_lint.py [--paths . src] [--lang go,typescript] [--out findings.json]
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

# --------------------------------------------------------------------------- #
# Deteksi bahasa
# --------------------------------------------------------------------------- #

# Sinyal manifest (kuat) dan ekstensi (lemah) per bahasa.
LANG_SIGNALS = {
    "go":         {"manifests": ["go.mod"], "exts": [".go"]},
    "typescript": {"manifests": ["tsconfig.json"], "exts": [".ts", ".tsx"]},
    "javascript": {"manifests": ["package.json"], "exts": [".js", ".jsx", ".mjs", ".cjs"]},
    "python":     {"manifests": ["pyproject.toml", "setup.cfg", "ruff.toml", ".ruff.toml"], "exts": [".py"]},
    "rust":       {"manifests": ["Cargo.toml"], "exts": [".rs"]},
    "ruby":       {"manifests": ["Gemfile", ".rubocop.yml"], "exts": [".rb"]},
    "shell":      {"manifests": [], "exts": [".sh", ".bash"]},
}

# TS dan JS sering hidup berdampingan; kalau ada tsconfig, cukup pakai typescript
# (ESLint yang sama menangani keduanya).
SKIP_DIRS = {".git", "node_modules", "vendor", "dist", "build", "target",
             ".venv", "venv", "__pycache__", ".mypy_cache", ".ruff_cache"}


def detect_languages(paths: list[str]) -> list[str]:
    found: set[str] = set()
    roots = [Path(p) for p in paths]

    # 1) manifest di root paths
    for root in roots:
        base = root if root.is_dir() else root.parent
        for lang, sig in LANG_SIGNALS.items():
            for m in sig["manifests"]:
                if (base / m).exists():
                    found.add(lang)

    # 2) ekstensi berkas (batasi kedalaman scan agar cepat)
    ext_to_lang = {}
    for lang, sig in LANG_SIGNALS.items():
        for e in sig["exts"]:
            ext_to_lang.setdefault(e, lang)

    for root in roots:
        if not root.exists():
            continue
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
            for fn in filenames:
                lang = ext_to_lang.get(Path(fn).suffix)
                if lang:
                    found.add(lang)

    # Kalau typescript terdeteksi, JS ikut ditangani ESLint -> hindari dobel.
    if "typescript" in found:
        found.discard("javascript")
    return sorted(found)


# --------------------------------------------------------------------------- #
# Util
# --------------------------------------------------------------------------- #

def run(cmd: list[str], cwd: str | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)


def rel(path: str) -> str:
    try:
        return os.path.relpath(path, os.getcwd())
    except ValueError:
        return path


def norm_sev(s: str) -> str:
    s = str(s).lower()
    if s in ("error", "err", "2", "high", "warning-as-error"):
        return "error" if s in ("error", "err", "2") else "warning"
    if s in ("warning", "warn", "1", "medium"):
        return "warning"
    return "info"


# --------------------------------------------------------------------------- #
# Runner + parser per linter
# --------------------------------------------------------------------------- #

def lint_go(paths, meta):
    if not shutil.which("golangci-lint"):
        meta["errors"].append("golangci-lint tidak terpasang. Instal: go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@latest")
        return []
    r = run(["golangci-lint", "version"])
    ver = r.stdout + r.stderr
    m = re.search(r"v?(\d+)\.\d+", ver)
    is_v2 = bool(m and int(m.group(1)) >= 2)
    if is_v2:
        cmd = ["golangci-lint", "run", "--output.json.path", "stdout", "./..."]
    else:
        cmd = ["golangci-lint", "run", "--out-format", "json", "./..."]
    res = run(cmd)
    raw = res.stdout.strip()
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        meta["errors"].append(f"golangci-lint: output bukan JSON valid: {res.stderr[:200]}")
        return []
    out = []
    for iss in data.get("Issues") or []:
        pos = iss.get("Pos", {})
        out.append({
            "tool": "golangci-lint", "lang": "go",
            "file": rel(pos.get("Filename", "")),
            "line": pos.get("Line", 0), "column": pos.get("Column", 0),
            "rule": iss.get("FromLinter", "unknown"),
            "severity": norm_sev(iss.get("Severity") or "error"),
            "message": (iss.get("Text") or "").strip(),
            "fixable": bool(iss.get("Replacement")),
            "rule_url": "https://golangci-lint.run/usage/linters/",
        })
    return out


_ESLINT_CONFIGS = [
    "eslint.config.js", "eslint.config.mjs", "eslint.config.cjs",
    "eslint.config.ts", "eslint.config.cts", "eslint.config.mts",
    ".eslintrc.js", ".eslintrc.cjs", ".eslintrc.yaml", ".eslintrc.yml",
    ".eslintrc.json", ".eslintrc",
]


def _find_eslint_config(paths: list[str]) -> bool:
    roots = {(Path(p) if Path(p).is_dir() else Path(p).parent) for p in paths}
    for root in roots:
        if any((root / c).exists() for c in _ESLINT_CONFIGS):
            return True
        pkg = root / "package.json"
        if pkg.exists():
            try:
                if "eslintConfig" in json.loads(pkg.read_text()):
                    return True
            except Exception:
                pass
    return False


def lint_eslint(paths, meta):
    if not _find_eslint_config(paths):
        meta["errors"].append("ESLint dilewati: tidak ada config ESLint di project (eslint.config.js / .eslintrc.*)")
        return []
    runner = ["npx", "--no-install", "eslint"] if shutil.which("npx") else None
    if runner is None and shutil.which("eslint"):
        runner = ["eslint"]
    if runner is None:
        meta["errors"].append("ESLint tidak ditemukan. Instal: npm i -D eslint")
        return []
    cmd = runner + ["--format", "json"] + paths
    res = run(cmd)
    raw = res.stdout.strip()
    if not raw:
        if res.stderr:
            meta["errors"].append(f"eslint: {res.stderr[:200]}")
        return []
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        meta["errors"].append(f"eslint: output bukan JSON valid: {res.stderr[:200]}")
        return []
    out = []
    for f in data:
        for m in f.get("messages", []):
            if m.get("ruleId") is None:  # error parsing, bukan rule
                continue
            out.append({
                "tool": "eslint", "lang": "typescript",
                "file": rel(f.get("filePath", "")),
                "line": m.get("line", 0), "column": m.get("column", 0),
                "end_line": m.get("endLine"),
                "rule": m.get("ruleId", "unknown"),
                "severity": "error" if m.get("severity") == 2 else "warning",
                "message": (m.get("message") or "").strip(),
                "fixable": bool(m.get("fix")),
                "rule_url": eslint_rule_url(m.get("ruleId", "")),
            })
    return out


def eslint_rule_url(rule: str) -> str:
    if rule and "/" not in rule:
        return f"https://eslint.org/docs/latest/rules/{rule}"
    return "https://eslint.org/docs/latest/rules/"


def lint_ruff(paths, meta):
    if not shutil.which("ruff"):
        meta["errors"].append("Ruff tidak terpasang. Instal: pip install ruff")
        return []
    cmd = ["ruff", "check", "--output-format", "json"] + paths
    res = run(cmd)
    raw = res.stdout.strip()
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        meta["errors"].append(f"ruff: output bukan JSON valid: {res.stderr[:200]}")
        return []
    out = []
    for d in data:
        loc = d.get("location", {})
        out.append({
            "tool": "ruff", "lang": "python",
            "file": rel(d.get("filename", "")),
            "line": loc.get("row", 0), "column": loc.get("column", 0),
            "rule": d.get("code") or "unknown",
            "severity": "warning",  # Ruff tidak bedakan error/warning secara default
            "message": (d.get("message") or "").strip(),
            "fixable": bool(d.get("fix")),
            "rule_url": d.get("url") or "https://docs.astral.sh/ruff/rules/",
        })
    return out


def lint_clippy(paths, meta):
    if not shutil.which("cargo"):
        meta["errors"].append("cargo/clippy tidak terpasang. Instal: rustup component add clippy")
        return []
    cmd = ["cargo", "clippy", "--message-format", "json", "--quiet"]
    res = run(cmd)
    out = []
    for line in res.stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            continue
        if obj.get("reason") != "compiler-message":
            continue
        msg = obj.get("message", {})
        code = (msg.get("code") or {}).get("code")
        if not code or not str(code).startswith("clippy::"):
            continue
        spans = msg.get("spans", [])
        primary = next((s for s in spans if s.get("is_primary")), spans[0] if spans else {})
        out.append({
            "tool": "clippy", "lang": "rust",
            "file": rel(primary.get("file_name", "")),
            "line": primary.get("line_start", 0), "column": primary.get("column_start", 0),
            "rule": code,
            "severity": norm_sev(msg.get("level") or "warning"),
            "message": (msg.get("message") or "").strip(),
            "fixable": False,
            "rule_url": f"https://rust-lang.github.io/rust-clippy/master/#{str(code).replace('clippy::','')}",
        })
    return out


def lint_rubocop(paths, meta):
    if not shutil.which("rubocop"):
        meta["errors"].append("RuboCop tidak terpasang. Instal: gem install rubocop")
        return []
    res = run(["rubocop", "--format", "json"] + paths)
    raw = res.stdout.strip()
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        meta["errors"].append(f"rubocop: output bukan JSON valid: {res.stderr[:200]}")
        return []
    out = []
    for f in data.get("files", []):
        for off in f.get("offenses", []):
            locn = off.get("location", {})
            out.append({
                "tool": "rubocop", "lang": "ruby",
                "file": rel(f.get("path", "")),
                "line": locn.get("start_line", locn.get("line", 0)),
                "column": locn.get("start_column", locn.get("column", 0)),
                "rule": off.get("cop_name", "unknown"),
                "severity": norm_sev(off.get("severity") or "warning"),
                "message": (off.get("message") or "").strip(),
                "fixable": bool(off.get("correctable")),
                "rule_url": "https://docs.rubocop.org/",
            })
    return out


def lint_shell(paths, meta):
    if not shutil.which("shellcheck"):
        meta["errors"].append("ShellCheck tidak terpasang. Instal: apt install shellcheck / brew install shellcheck")
        return []
    files = []
    for p in paths:
        pp = Path(p)
        if pp.is_dir():
            for dp, dn, fnames in os.walk(pp):
                dn[:] = [d for d in dn if d not in SKIP_DIRS]
                files += [str(Path(dp) / fn) for fn in fnames if fn.endswith((".sh", ".bash"))]
        elif pp.suffix in (".sh", ".bash"):
            files.append(str(pp))
    if not files:
        return []
    res = run(["shellcheck", "-f", "json"] + files)
    raw = res.stdout.strip()
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        meta["errors"].append(f"shellcheck: output bukan JSON valid: {res.stderr[:200]}")
        return []
    out = []
    for d in data:
        out.append({
            "tool": "shellcheck", "lang": "shell",
            "file": rel(d.get("file", "")),
            "line": d.get("line", 0), "column": d.get("column", 0),
            "rule": f"SC{d.get('code')}",
            "severity": norm_sev(d.get("level") or "warning"),
            "message": (d.get("message") or "").strip(),
            "fixable": bool(d.get("fix")),
            "rule_url": f"https://www.shellcheck.net/wiki/SC{d.get('code')}",
        })
    return out


LINTERS = {
    "go": lint_go,
    "typescript": lint_eslint,
    "javascript": lint_eslint,
    "python": lint_ruff,
    "rust": lint_clippy,
    "ruby": lint_rubocop,
    "shell": lint_shell,
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--paths", nargs="*", default=["."], help="path yang di-lint")
    ap.add_argument("--lang", default=None, help="paksa bahasa (koma-separated), lewati deteksi")
    ap.add_argument("--out", default=None, help="tulis JSON ke berkas (default: stdout)")
    args = ap.parse_args()

    meta = {"languages": [], "errors": [], "generated_at": dt.datetime.now().isoformat(timespec="seconds")}

    if args.lang:
        langs = [x.strip() for x in args.lang.split(",") if x.strip()]
    else:
        langs = detect_languages(args.paths)
    meta["languages"] = langs

    findings = []
    for lang in langs:
        fn = LINTERS.get(lang)
        if not fn:
            meta["errors"].append(f"Tidak ada linter terdaftar untuk bahasa: {lang}")
            continue
        findings.extend(fn(args.paths, meta))

    result = {"findings": findings, "meta": meta}
    payload = json.dumps(result, indent=2, ensure_ascii=False)
    if args.out:
        Path(args.out).write_text(payload, encoding="utf-8")
        print(f"Menulis {len(findings)} temuan ke {args.out}", file=sys.stderr)
    else:
        print(payload)


if __name__ == "__main__":
    main()
