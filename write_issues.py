#!/usr/bin/env python3
"""
write_issues.py — ubah temuan ternormalisasi (dari detect_and_lint.py) menjadi
berkas issue terstruktur di target directory, dengan penomoran berurutan.

Nama berkas: LI-<YYYYMMDD>-<NNN>-<slug>.md
  - NNN: counter 3 digit, lanjut dari nomor tertinggi yang sudah ada di target
    (monotonic; tidak pernah dipakai ulang). Lihat --counter-scope.
  - slug: dari rule/berkas, huruf kecil, non-alnum -> '-'.

Pengelompokan (--group-by):
  rule  (default) : satu issue per rule linter (mis. semua no-floating-promises).
  file            : satu issue per berkas.
  none            : satu issue gabungan berisi semua temuan.

Pemakaian:
  python write_issues.py --findings findings.json \
      --target docs/issues --group-by rule --min-severity warning \
      --template ../assets/issue-template.md --index-template ../assets/index-template.md \
      --manifest /tmp/issue-manifest.json
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
from pathlib import Path

SEV_RANK = {"info": 0, "warning": 1, "error": 2}
SEV_EMOJI = {"error": "🔴", "warning": "🟡", "info": "🔵"}
COUNTER_RE = re.compile(r"LI-\d{8}-(\d{3})-")


def slugify(text: str, maxlen: int = 40) -> str:
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-")
    return (text[:maxlen].rstrip("-")) or "issue"


def next_counter(target: Path) -> int:
    hi = 0
    if target.exists():
        for p in target.iterdir():
            m = COUNTER_RE.search(p.name)
            if m:
                hi = max(hi, int(m.group(1)))
    return hi + 1


def group_findings(findings, mode):
    groups: dict[str, list] = {}
    for f in findings:
        if mode == "rule":
            key = f"{f.get('tool')}::{f.get('rule')}"
        elif mode == "file":
            key = f.get("file", "unknown")
        else:  # none
            key = "all"
        groups.setdefault(key, []).append(f)
    return groups


def group_severity(items):
    return max((SEV_RANK.get(i.get("severity", "info"), 0) for i in items), default=0)


def render_locations(items, limit=50):
    lines = ["| Berkas | Baris:Kolom | Pesan |", "|---|---|---|"]
    for it in items[:limit]:
        msg = (it.get("message") or "").replace("|", "\\|")
        if len(msg) > 100:
            msg = msg[:97] + "..."
        lines.append(f"| `{it.get('file')}` | {it.get('line')}:{it.get('column')} | {msg} |")
    if len(items) > limit:
        lines.append(f"| ... | ... | (+{len(items) - limit} lagi) |")
    return "\n".join(lines)


def fix_hint(items, tool):
    fixable = any(i.get("fixable") for i in items)
    hints = {
        "eslint": "Coba auto-fix: `npx eslint <paths> --fix`.",
        "golangci-lint": "Sebagian bisa auto-fix: `golangci-lint run --fix`.",
        "ruff": "Coba auto-fix: `ruff check --fix <paths>`.",
        "rubocop": "Coba auto-fix: `rubocop -a` (atau `-A` untuk unsafe).",
        "clippy": "Coba auto-fix: `cargo clippy --fix`.",
        "shellcheck": "ShellCheck tidak auto-fix; ikuti saran pada tiap SC code.",
    }
    base = hints.get(tool, "Ikuti anjuran pada dokumentasi rule.")
    if not fixable and tool in ("eslint", "golangci-lint", "ruff"):
        base += " (Temuan spesifik ini kemungkinan perlu perbaikan manual.)"
    return base


def build_title(mode, key, items):
    tool = items[0].get("tool", "lint")
    sev = [s for s, r in sorted(SEV_RANK.items(), key=lambda x: -x[1]) if any(i.get("severity") == s for i in items)][0]
    if mode == "rule":
        rule = items[0].get("rule")
        return f"[{tool}][{sev}] {rule} — {len(items)} temuan"
    if mode == "file":
        return f"[{tool}][{sev}] {len(items)} masalah lint di {key}"
    return f"[{tool}][{sev}] {len(items)} temuan lint gabungan"


def yaml_list(vals):
    return ", ".join(f'"{v}"' for v in vals)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--findings", required=True)
    ap.add_argument("--target", default="docs/issues")
    ap.add_argument("--group-by", choices=["rule", "file", "none"], default="rule")
    ap.add_argument("--min-severity", choices=["info", "warning", "error"], default="info")
    ap.add_argument("--template", required=True)
    ap.add_argument("--index-template", default=None)
    ap.add_argument("--date", default=None, help="override tanggal YYYYMMDD (default: hari ini)")
    ap.add_argument("--extra-labels", default="", help="label tambahan, koma-separated")
    ap.add_argument("--manifest", default=None, help="tulis manifest JSON untuk langkah GitHub")
    args = ap.parse_args()

    data = json.loads(Path(args.findings).read_text(encoding="utf-8"))
    all_findings = data.get("findings", data if isinstance(data, list) else [])
    min_rank = SEV_RANK[args.min_severity]
    findings = [f for f in all_findings if SEV_RANK.get(f.get("severity", "info"), 0) >= min_rank]

    target = Path(args.target)
    target.mkdir(parents=True, exist_ok=True)
    template = Path(args.template).read_text(encoding="utf-8")
    date = args.date or dt.date.today().strftime("%Y%m%d")
    extra = [x.strip() for x in args.extra_labels.split(",") if x.strip()]

    if not findings:
        if all_findings:
            present = sorted({f.get("severity", "info") for f in all_findings},
                             key=lambda s: SEV_RANK.get(s, 0))
            print(f"Filter --min-severity {args.min_severity} menyaring semua "
                  f"{len(all_findings)} temuan. Severity yang ada: {', '.join(present)}. "
                  f"Turunkan --min-severity untuk menampilkannya. "
                  f"(Catatan: Ruff & ShellCheck melaporkan severity seragam.)")
        else:
            print("Tidak ada temuan. Tidak ada issue dibuat.")
        return

    groups = group_findings(findings, args.group_by)
    # urutkan: severity tertinggi dulu, lalu jumlah terbanyak
    ordered = sorted(groups.items(), key=lambda kv: (-group_severity(kv[1]), -len(kv[1])))

    counter = next_counter(target)
    manifest = []
    index_rows = []

    for key, items in ordered:
        sev = [s for s, r in sorted(SEV_RANK.items(), key=lambda x: -x[1])
               if any(i.get("severity") == s for i in items)][0]
        tool = items[0].get("tool", "lint")
        lang = items[0].get("lang", "")
        rule = items[0].get("rule", "") if args.group_by != "file" else "(campuran)"
        title = build_title(args.group_by, key, items)

        slug_src = rule if args.group_by == "rule" else (key if args.group_by == "file" else f"{tool}-lint")
        issue_id = f"LI-{date}-{counter:03d}"
        slug = slugify(slug_src)
        fname = f"{issue_id}-{slug}.md"

        labels = ["lint", tool, sev] + extra
        fixable = any(i.get("fixable") for i in items)
        summary = (f"Linter **{tool}** menemukan **{len(items)}** pelanggaran rule "
                   f"`{rule}` pada {len({i.get('file') for i in items})} berkas."
                   if args.group_by == "rule" else
                   f"Terdapat **{len(items)}** temuan lint dari **{tool}**.")

        body = template
        repl = {
            "{{ID}}": issue_id,
            "{{TITLE}}": title.replace('"', "'"),
            "{{STATUS}}": "open",
            "{{SEVERITY}}": sev,
            "{{TOOL}}": tool,
            "{{LANG}}": lang,
            "{{RULE}}": rule,
            "{{COUNT}}": str(len(items)),
            "{{FIXABLE}}": "true" if fixable else "false",
            "{{DATE}}": date,
            "{{LABELS}}": yaml_list(labels),
            "{{GH_ISSUE}}": "",
            "{{SUMMARY}}": summary,
            "{{SAMPLE_MESSAGE}}": (items[0].get("message") or "").replace("\n", " "),
            "{{LOCATIONS}}": render_locations(items),
            "{{FIX_HINT}}": fix_hint(items, tool),
            "{{RULE_URL}}": items[0].get("rule_url", ""),
        }
        for k, v in repl.items():
            body = body.replace(k, v)

        (target / fname).write_text(body, encoding="utf-8")

        manifest.append({
            "id": issue_id, "path": str(target / fname), "title": title,
            "labels": labels, "severity": sev, "tool": tool, "rule": rule,
            "count": len(items),
        })
        index_rows.append(
            f"| {issue_id} | {SEV_EMOJI.get(sev,'')} {sev} | {tool} | `{rule}` | "
            f"{len(items)} | open | [{fname}](./{fname}) |"
        )
        counter += 1

    # tulis / perbarui INDEX.md
    if args.index_template and Path(args.index_template).exists():
        idx = Path(args.index_template).read_text(encoding="utf-8")
        langs = ", ".join(sorted({f.get("lang", "") for f in findings if f.get("lang")}))
        idx = (idx.replace("{{DATE}}", date)
                  .replace("{{TOTAL_ISSUES}}", str(len(manifest)))
                  .replace("{{TOTAL_FINDINGS}}", str(len(findings)))
                  .replace("{{LANGS}}", langs)
                  .replace("{{ROWS}}", "\n".join(index_rows)))
        (target / "INDEX.md").write_text(idx, encoding="utf-8")

    if args.manifest:
        Path(args.manifest).write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"Membuat {len(manifest)} issue di {target}/ (LI-{date}-{manifest[0]['id'].split('-')[-1]} .. {manifest[-1]['id']})")
    for m in manifest:
        print(f"  {m['id']}  {SEV_EMOJI.get(m['severity'],'')} {m['severity']:7} {m['tool']:14} {m['rule']}  ({m['count']})")


if __name__ == "__main__":
    main()
