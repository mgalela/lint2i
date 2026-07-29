# Matriks Deteksi Bahasa → Tool Linter

Dibaca oleh `detect_and_lint.py`, tapi juga dipakai Claude untuk menalar manual
bila skrip gagal atau bahasanya belum didukung. Prinsip pemilihan:

1. **Deteksi bahasa** dari berkas manifest (paling kuat) lalu ekstensi berkas.
2. **Utamakan config yang sudah ada** di repo. Kalau ada, jalankan tool apa
   adanya (jangan menimpa aturan tim). Kalau tidak ada, pakai default tool.
3. **Cek tool terinstal** (`command -v`). Kalau belum ada, JANGAN diam-diam
   dilewati — laporkan ke user beserta perintah instalasinya.
4. Satu repo bisa multi-bahasa. Jalankan tiap linter, gabungkan temuan dengan
   tag `lang` + `tool`.

## Tabel

| Bahasa | Sinyal deteksi | Linter default | Berkas config | Perintah (JSON) | Instalasi | Pola URL dokumentasi rule |
|---|---|---|---|---|---|---|
| Go | `go.mod`, `*.go` | golangci-lint | `.golangci.{yml,yaml,toml,json}` | v2: `golangci-lint run --output.json.path stdout ./...` · v1: `golangci-lint run --out-format json ./...` | `go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@latest` | `https://golangci-lint.run/usage/linters/` |
| TypeScript / JS | `package.json`, `tsconfig.json`, `*.ts,*.tsx,*.js,*.jsx` | ESLint | `eslint.config.{js,mjs,cjs,ts}`, `.eslintrc.*` | `eslint --format json <paths>` (via `npx eslint`) | `npm i -D eslint` | `https://eslint.org/docs/latest/rules/<rule>` (rule inti); plugin: cari `<plugin> <rule>` |
| Python | `pyproject.toml`, `setup.cfg`, `ruff.toml`, `*.py` | Ruff | `pyproject.toml [tool.ruff]`, `ruff.toml`, `.ruff.toml` | `ruff check --output-format json <paths>` | `pip install ruff` atau `uv tool install ruff` | `https://docs.astral.sh/ruff/rules/#<code>` (URL sudah disertakan Ruff di output) |
| Rust | `Cargo.toml`, `*.rs` | Clippy | `Cargo.toml`, `clippy.toml` | `cargo clippy --message-format json` | `rustup component add clippy` | `https://rust-lang.github.io/rust-clippy/master/#<lint>` |
| Ruby | `Gemfile`, `*.rb` | RuboCop | `.rubocop.yml` | `rubocop --format json <paths>` | `gem install rubocop` | `https://docs.rubocop.org/` |
| Shell | `*.sh`, `*.bash` | ShellCheck | `.shellcheckrc` | `shellcheck -f json <files>` | `apt install shellcheck` / `brew install shellcheck` | `https://www.shellcheck.net/wiki/SC<code>` |

## Catatan per-tool

**golangci-lint** — deteksi versi dulu: `golangci-lint version`. Flag JSON beda
antara v1 dan v2 (lihat tabel). JSON v2 punya struktur `{"Issues":[{FromLinter,
Text, Severity, Pos:{Filename,Line,Column}}]}`. Exit code non-nol adalah normal
kalau ada temuan — jangan anggap error.

**ESLint** — pakai `npx eslint` supaya memakai versi yang terpasang di proyek.
Butuh config; kalau tak ada config sama sekali, ESLint v9 akan error — laporkan
dan sarankan config (mis. hasil dari skill setup linter). Output JSON = array
`[{filePath, messages:[{ruleId, severity, message, line, column, endLine, fix}]}]`
(`severity` 2=error, 1=warning).

**Ruff** — output JSON menyertakan `url` dokumentasi tiap rule; pakai itu
langsung. Kalau proyek belum punya config Ruff, default Ruff tetap jalan (aman).

**Clippy** — `--message-format json` menghasilkan NDJSON aliran pesan cargo.
Ambil objek dengan `reason == "compiler-message"` dan `message.code != null`.

**Exit codes** — hampir semua linter mengembalikan exit code non-nol saat ada
temuan. Skrip menangani ini (tidak menganggapnya kegagalan). Kegagalan asli =
tool tidak ada, config rusak, atau output bukan JSON valid.

**Severity seragam** — Ruff dan ShellCheck tidak membedakan error/warning di
output default-nya; skrip menandai temuannya sebagai `warning`. Akibatnya
`--min-severity error` akan menyaring semua temuan Ruff/ShellCheck. Gunakan
`--min-severity warning` (default) untuk bahasa-bahasa ini. golangci-lint,
ESLint, RuboCop, dan Clippy membawa severity sungguhan.

## Menambah bahasa baru

Untuk mendukung linter lain, tambahkan entri di `LINTERS` dalam
`detect_and_lint.py` (fungsi deteksi + builder perintah + parser → skema
temuan ternormalisasi). Skema temuan ada di komentar atas berkas itu.
