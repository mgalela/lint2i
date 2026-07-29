# lint2i — Lint to Issues

**lint2i** adalah Claude Code skill yang mengubah output linter menjadi backlog issue yang rapi dan dapat ditindak.

Alur: **deteksi bahasa → jalankan linter → normalisasi → tulis file issue → (opsional) push ke GitHub**.

## Cara pakai

Pasang skill ini di Claude Code, lalu minta Claude lint repo apa pun:

```
lint repo ini
audit kualitas kode
buatkan issue dari masalah lint
jalankan eslint
```

Claude akan otomatis:
1. Deteksi bahasa dari manifest dan ekstensi file
2. Jalankan linter yang sesuai (dengan config repo yang sudah ada)
3. Tulis file issue per rule ke `docs/issues/` dengan format `LI-YYYYMMDD-NNN-slug.md`
4. Buat `INDEX.md` ringkasan semua temuan

## Bahasa yang didukung

| Bahasa | Linter |
|---|---|
| Go | golangci-lint |
| TypeScript / JavaScript | ESLint |
| Python | Ruff |
| Rust | Clippy |
| Ruby | RuboCop |
| Shell | ShellCheck |

Lihat [`language-tools.md`](language-tools.md) untuk detail deteksi, perintah, dan cara menambah bahasa baru.

## Memasang skill

Salin folder ini ke `~/.claude/skills/lint2i/` atau tambahkan path-nya ke konfigurasi Claude Code.

```bash
cp -r . ~/.claude/skills/lint2i/
```

## Isi repo

```
SKILL.md                  # Runbook skill (Claude membaca ini saat dijalankan)
detect_and_lint.py        # Deteksi bahasa, jalankan linter, normalize ke JSON
write_issues.py           # Group temuan → tulis file issue + INDEX.md
create_github_issues.py   # (Opsional) buat GitHub issue via gh-axi
issue-template.md         # Template tiap file LI-*.md
index-template.md         # Template INDEX.md
language-tools.md         # Matriks bahasa → linter → perintah
eslint.config.mjs         # ESLint flat config (medium profile) untuk TypeScript
.prettierrc.json          # Prettier config
package.linter-snippet.json  # Scripts snippet untuk package.json
LINTER-README.md          # Panduan setup ESLint+Prettier untuk proyek TypeScript
```

## Setup TypeScript (ESLint + Prettier)

Untuk proyek TypeScript yang belum punya linter, lihat [`LINTER-README.md`](LINTER-README.md) — berisi panduan instalasi, scripts, dan pemetaan golangci-lint → ESLint.

## Output contoh

```
docs/issues/
├── INDEX.md
├── LI-20260729-001-no-floating-promises.md
├── LI-20260729-002-no-explicit-any.md
└── LI-20260729-003-cognitive-complexity.md
```

Tiap file berisi: severity, tool, rule, daftar lokasi terdampak, saran perbaikan, dan acceptance criteria.

## GitHub Issues (opsional)

Tambahkan `--execute` atau minta Claude "buat juga di GitHub" untuk push temuan ke repo GitHub via [`gh-axi`](https://github.com/gh-axi/gh-axi). Dedupe otomatis — menjalankan ulang tidak membuat duplikat.
