#!/usr/bin/env python3
"""
create_github_issues.py — buat GitHub issue dari berkas issue (hasil
write_issues.py) memakai **gh-axi** (wrapper gh yang agent-ergonomic).

Kenapa gh-axi & bukan parsing output-nya:
  gh-axi sengaja dirancang agar *dijalankan agen*, bukan diparse skrip imperatif
  (outputnya TOON untuk pemahaman agen, "bukan API stabil"). Karena itu skrip ini
  TIDAK memparse daftar issue gh-axi. Mode default-nya hanya **mencetak perintah**
  `gh-axi issue create ...` yang siap dijalankan — biar Claude/agen yang
  mengeksekusi dan membaca hasilnya. Pakai --execute untuk menjalankan langsung
  (best-effort: URL issue diambil dari stdout lalu ditulis balik ke frontmatter).

Dedupe:
  - Lokal (selalu): berkas yang frontmatter-nya sudah punya github_issue dilewati,
    jadi menjalankan ulang tidak menduplikasi.
  - Remote: serahkan ke agen — jalankan `gh-axi issue list` / `gh-axi search
    issues "<judul>"` dan baca sendiri sebelum membuat (lihat SKILL.md).

Prasyarat: `gh` terpasang + `gh auth login` sudah beres, Node 20+ (untuk npx).

Pemakaian:
  # cetak perintah (default, aman — tidak membuat apa pun)
  python scripts/create_github_issues.py --manifest /tmp/issue-manifest.json

  # jalankan langsung
  python scripts/create_github_issues.py --manifest /tmp/issue-manifest.json \
      --execute --repo owner/name

  # tanpa manifest: pindai direktori
  python scripts/create_github_issues.py --dir docs/issues --execute
"""
from __future__ import annotations

import argparse
import json
import re
import shlex
import shutil
import subprocess
import sys
from pathlib import Path

URL_RE = re.compile(r"https://[^\s'\"]+/issues/\d+")


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True)


def split_frontmatter(text: str):
    if not text.startswith("---"):
        return {}, text
    end = text.find("\n---", 3)
    if end == -1:
        return {}, text
    fm = {}
    for line in text[3:end].strip("\n").splitlines():
        if ":" in line:
            k, _, v = line.partition(":")
            fm[k.strip()] = v.strip().strip('"')
    return fm, text


def set_frontmatter(text: str, key: str, value: str) -> str:
    end = text.find("\n---", 3)
    head, tail = text[:end], text[end:]
    lines = head.splitlines()
    for i, line in enumerate(lines):
        if line.startswith(f"{key}:"):
            lines[i] = f'{key}: "{value}"'
            break
    else:
        lines.append(f'{key}: "{value}"')
    return "\n".join(lines) + tail


def collect(args):
    if args.manifest:
        data = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
        return [(Path(m["path"]), m["title"], m.get("labels", [])) for m in data]
    items = []
    for p in sorted(Path(args.dir).glob("LI-*.md")):
        fm, _ = split_frontmatter(p.read_text(encoding="utf-8"))
        labels = [x.strip().strip('"') for x in fm.get("labels", "").strip("[]").split(",") if x.strip()]
        items.append((p, fm.get("title", p.stem), labels))
    return items


def build_create_cmd(gh_cmd, path, title, labels, repo, hostname):
    # gh-axi mengejar paritas dengan gh: issue create --title --body-file --label
    cmd = list(gh_cmd) + ["issue", "create", "--title", title, "--body-file", str(path)]
    for lb in labels:
        cmd += ["--label", lb]
    if repo:
        cmd += ["-R", repo]
    if hostname:
        cmd += ["--hostname", hostname]
    return cmd


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--manifest", default=None)
    ap.add_argument("--dir", default="docs/issues")
    ap.add_argument("--repo", default=None, help="owner/name (default: repo aktif)")
    ap.add_argument("--hostname", default=None, help="host GitHub Enterprise")
    ap.add_argument("--label", action="append", default=[], help="label tambahan (boleh berkali)")
    ap.add_argument("--gh-cmd", default="npx -y gh-axi",
                    help="perintah dasar gh-axi (default: 'npx -y gh-axi'; pakai 'gh-axi' bila terpasang global)")
    ap.add_argument("--execute", action="store_true",
                    help="jalankan perintah (default: hanya cetak, tidak membuat apa pun)")
    args = ap.parse_args()

    gh_cmd = shlex.split(args.gh_cmd)

    if args.execute:
        base = gh_cmd[0]
        if base == "npx" and not shutil.which("npx"):
            print("ERROR: `npx` tidak ada (butuh Node 20+). Atau pakai --gh-cmd gh-axi.", file=sys.stderr)
            sys.exit(2)
        if base != "npx" and not shutil.which(base):
            print(f"ERROR: `{base}` tidak ditemukan.", file=sys.stderr)
            sys.exit(2)
        if not shutil.which("gh"):
            print("PERINGATAN: `gh` tidak terdeteksi; gh-axi membutuhkannya (gh auth login).", file=sys.stderr)

    items = collect(args)
    created = skipped = emitted = 0

    for path, title, labels in items:
        text = path.read_text(encoding="utf-8")
        fm, _ = split_frontmatter(text)
        if fm.get("github_issue"):
            print(f"SKIP (sudah ada issue): {path.name}")
            skipped += 1
            continue

        all_labels = list(dict.fromkeys(labels + args.label))
        cmd = build_create_cmd(gh_cmd, path, title, all_labels, args.repo, args.hostname)

        if not args.execute:
            print(" ".join(shlex.quote(c) for c in cmd))
            emitted += 1
            continue

        res = run(cmd)
        if res.returncode != 0 and "label" in (res.stderr + res.stdout).lower():
            # label mungkin belum ada di repo -> coba tanpa label
            res = run(build_create_cmd(gh_cmd, path, title, [], args.repo, args.hostname))
        out = res.stdout + "\n" + res.stderr
        m = URL_RE.search(out)
        if res.returncode == 0 and m:
            url = m.group(0)
            text = set_frontmatter(text, "github_issue", url)
            text = set_frontmatter(text, "status", "reported")
            path.write_text(text, encoding="utf-8")
            print(f"OK  {path.name} -> {url}")
            created += 1
        elif res.returncode == 0:
            print(f"OK  {path.name} (URL tak terbaca dari output; frontmatter tidak diperbarui)")
            created += 1
        else:
            print(f"GAGAL {path.name}: {res.stderr.strip()[:300]}", file=sys.stderr)

    if args.execute:
        print(f"\nSelesai. Dibuat: {created}, dilewati: {skipped}.")
    else:
        print(f"\n{emitted} perintah dicetak (dilewati: {skipped}). "
              f"Jalankan sendiri, atau tambah --execute untuk otomatis.")


if __name__ == "__main__":
    main()
