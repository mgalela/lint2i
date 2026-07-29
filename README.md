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

Lihat [`references/language-tools.md`](references/language-tools.md) untuk detail deteksi, perintah, dan cara menambah bahasa baru.

## Memasang skill

**Claude Code — global:**
```bash
npx github:mgalela/lint2i
npx github:mgalela/lint2i#v1.0.0   # versi tertentu
```

**Claude Code — project-local:**
```bash
npx github:mgalela/lint2i --local
```

**OpenCode / Codex / Gemini CLI:**
```bash
npx github:mgalela/lint2i --for opencode     # global: ~/.config/opencode/AGENTS.md
npx github:mgalela/lint2i --for codex        # global: ~/.codex/instructions.md
npx github:mgalela/lint2i --for gemini       # global: ~/.gemini/GEMINI.md

npx github:mgalela/lint2i --local --for opencode   # project: ./AGENTS.md
npx github:mgalela/lint2i --local --for gemini     # project: ./GEMINI.md
```

**Semua tool sekaligus:**
```bash
npx github:mgalela/lint2i --for all           # global, semua tool terdeteksi
npx github:mgalela/lint2i --local --for all   # project-local, semua tool
```

**Update instalasi yang sudah ada:**
```bash
npx github:mgalela/lint2i --update
npx github:mgalela/lint2i --for all --update
```

**Opsi lain:**
```bash
npx github:mgalela/lint2i --setup-linter      # salin ESLint + Prettier config ke project saat ini
npx github:mgalela/lint2i --skill-dir <path>  # override direktori Claude skill
npx github:mgalela/lint2i --help
```

## Isi repo

```
SKILL.md                        # Claude skill definition
LINTER-README.md                # Panduan setup ESLint+Prettier untuk proyek TypeScript
package.json                    # npm package (npx github:mgalela/lint2i)
bin/
└── lint2i.js                   # npx entry point
scripts/
├── detect_and_lint.py          # Deteksi bahasa, jalankan linter, normalize ke JSON
├── write_issues.py             # Group temuan → tulis file issue + INDEX.md
└── create_github_issues.py     # (Opsional) buat GitHub issue via gh-axi
assets/
├── issue-template.md           # Template tiap file LI-*.md
└── index-template.md           # Template INDEX.md
references/
└── language-tools.md           # Matriks bahasa → linter → perintah
linter-configs/
├── eslint.config.mjs           # ESLint flat config (medium profile) untuk TypeScript
├── .prettierrc.json            # Prettier config
└── package.snippet.json        # Scripts + devDependencies untuk package.json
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
