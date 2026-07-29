---
name: lint-to-issues
description: >-
  Jalankan linter pada sebuah repo/codebase dan ubah temuannya menjadi berkas
  issue terstruktur. Skill ini mendeteksi bahasa secara otomatis lalu memilih
  tool & config yang tepat — golangci-lint (Go), ESLint (TypeScript/JavaScript),
  Ruff (Python), Clippy (Rust), RuboCop (Ruby), ShellCheck (shell) — menormalkan
  & mengelompokkan hasilnya, lalu menulisnya ke target directory (default
  docs/issues/, format LI-YYYYMMDD-NNN-nama) beserta INDEX ringkasan, dengan opsi
  membuat GitHub issue lewat gh-axi. Gunakan skill ini setiap kali user ingin
  menjalankan linter atau static analysis, mengaudit atau mengecek kualitas kode
  sebuah repo, mengubah temuan lint menjadi issue/tiket/laporan/backlog
  perbaikan, menulis hasil lint ke file atau ke GitHub, atau menyebut linter apa
  pun (golangci-lint, eslint, ruff, clippy, rubocop, shellcheck) — termasuk
  permintaan singkat seperti "lint repo ini", "audit kualitas kode ini",
  "buatkan issue dari masalah lint", atau "jalankan <nama-linter>". JANGAN pakai
  skill ini untuk review kode atau PR ad-hoc tanpa linter, memformat kode
  (gofmt/prettier), memperbaiki bug tertentu, menulis test, atau sekadar
  menjelaskan sebuah linter — skill ini menjalankan tool linter dan menghasilkan
  berkas issue, bukan sekadar membaca atau mengomentari kode.
---

# Lint → Issues

Mengubah keluaran linter menjadi berkas issue yang rapi dan dapat ditindak.
Alur besarnya: **deteksi bahasa → pilih & jalankan linter → normalisasi temuan
→ kelompokkan jadi issue → tulis berkas (+ opsi GitHub)**.

Semua skrip ada di `scripts/`, template di `assets/`, dan matriks pemilihan
tool di `references/language-tools.md` — kesemuanya relatif terhadap direktori
instalasi skill (`$HOME/.claude/skills/lint2i` secara default, disebut
`$SKILL_DIR` dalam perintah-perintah di bawah). Jalankan skrip dari root repo
target.

## Langkah 0 — Tentukan opsi (tanyakan hanya bila ambigu)

Default yang dipakai bila user tak menyebut:

| Opsi | Default | Keterangan |
|---|---|---|
| Paths | `.` | direktori/berkas yang di-lint |
| Target dir | `docs/issues/` | tempat berkas issue ditulis |
| Pengelompokan | `rule` | satu issue per rule (alternatif: `file`, `none`) |
| Severity minimum | `warning` | sembunyikan `info` kecuali diminta |
| GitHub | mati | aktifkan hanya bila user memintanya |

Kalau user menyebut kebutuhan spesifik (mis. "pisahkan per file", "termasuk
info", "langsung ke GitHub"), pakai itu. Jangan bertanya berlebihan untuk hal
yang defaultnya sudah masuk akal.

**Format nama berkas:** `LI-<YYYYMMDD>-<NNN>-<slug>.md`.
Contoh: `LI-20260729-001-no-floating-promises.md`. `NNN` adalah counter 3 digit
yang lanjut dari nomor tertinggi yang sudah ada di target dir (monotonic, tak
dipakai ulang). Catatan: user menulis pola tanggal `YYYYMMHH` — ini diperlakukan
sebagai `YYYYMMDD` (tahun-bulan-tanggal). Bila user memang ingin format lain,
ganti lewat `--date`.

## Langkah 1 — Deteksi bahasa & jalankan linter

Jalankan runner. Ia mendeteksi bahasa dari manifest + ekstensi, memilih linter
yang cocok, **memakai config yang sudah ada di repo bila ada**, menjalankan tiap
linter dengan output JSON, lalu menormalkannya ke satu skema.

```bash
SKILL_DIR="${LINT2I_HOME:-$HOME/.claude/skills/lint2i}"
python "$SKILL_DIR/scripts/detect_and_lint.py" --paths . --out /tmp/findings.json
```

- Multi-bahasa didukung: semua linter yang cocok dijalankan dan digabung.
- Untuk memaksa bahasa tertentu: `--lang typescript` (atau koma-separated).
- Exit code non-nol dari linter saat ada temuan itu **normal**, bukan error.

Setelah jalan, **periksa `meta.errors`** di `/tmp/findings.json`. Bila ada tool
yang belum terpasang, sampaikan ke user beserta perintah instalasinya (ada di
pesan error) — jangan diam-diam melewatinya.

Jika bahasa/linter belum didukung skrip, buka `$SKILL_DIR/references/language-tools.md`,
jalankan linter yang sesuai secara manual dengan output JSON, lalu petakan
hasilnya ke skema temuan (didokumentasikan di header `detect_and_lint.py`) agar
langkah berikutnya tetap bisa dipakai.

## Langkah 2 — Tulis berkas issue

```bash
SKILL_DIR="${LINT2I_HOME:-$HOME/.claude/skills/lint2i}"
python "$SKILL_DIR/scripts/write_issues.py" \
  --findings /tmp/findings.json \
  --target docs/issues \
  --group-by rule \
  --min-severity warning \
  --template "$SKILL_DIR/assets/issue-template.md" \
  --index-template "$SKILL_DIR/assets/index-template.md" \
  --manifest /tmp/issue-manifest.json
```

Ini menghasilkan:
- satu berkas `LI-...md` per grup (dari `assets/issue-template.md`),
- `INDEX.md` berisi tabel ringkasan semua issue,
- `/tmp/issue-manifest.json` (dipakai langkah GitHub).

Sesuaikan flag sesuai opsi Langkah 0. Untuk laporan tunggal, pakai
`--group-by none`. Untuk memasukkan `info`, pakai `--min-severity info`.

## Langkah 3 — (Opsional) Buat GitHub issue via gh-axi

Hanya bila user memintanya. Integrasi GitHub memakai **gh-axi** — wrapper `gh`
yang agent-ergonomic (`npx -y gh-axi`, tanpa perlu instal). Prasyarat: `gh`
terpasang & `gh auth login` sudah beres, Node 20+.

Penting: gh-axi dirancang untuk **dijalankan agen**, bukan diparse skrip. Karena
itu skrip di bawah default-nya hanya **mencetak** perintah `gh-axi issue
create ...`, aman (tidak membuat apa pun). Alur yang dianjurkan:

```bash
# 1) cetak perintahnya lebih dulu (pratinjau)
SKILL_DIR="${LINT2I_HOME:-$HOME/.claude/skills/lint2i}"
python "$SKILL_DIR/scripts/create_github_issues.py" --manifest /tmp/issue-manifest.json --label lint
```

Lalu **dedupe remote secara agen** sebelum membuat: jalankan `npx -y gh-axi
issue list` (atau `npx -y gh-axi search issues "<judul>"`) dan baca sendiri
output-nya untuk memastikan judul belum ada. Baru jalankan perintah `issue
create` yang dicetak tadi (satu per issue), dan tulis URL hasilnya balik ke
frontmatter berkas (`github_issue`, `status: reported`).

Untuk otomatisasi penuh (menjalankan + writeback URL best-effort):

```bash
SKILL_DIR="${LINT2I_HOME:-$HOME/.claude/skills/lint2i}"
python "$SKILL_DIR/scripts/create_github_issues.py" --manifest /tmp/issue-manifest.json \
  --execute --label lint --repo owner/name
```

- Dedupe lokal selalu aktif: berkas yang sudah punya `github_issue` dilewati,
  jadi menjalankan ulang tidak menduplikasi.
- `--repo owner/name` bila bukan repo aktif; `--hostname` untuk GitHub Enterprise.
- `--gh-cmd gh-axi` bila gh-axi sudah dipasang global (mengganti `npx -y gh-axi`).

## Langkah 4 — Laporkan ke user

Ringkas: berapa issue dibuat, sebaran severity, bahasa/tool yang terlibat, path
`INDEX.md`, dan tool yang belum terpasang (bila ada). Kalau ada temuan yang
`fixable`, sebutkan perintah auto-fix yang relevan (mis. `eslint --fix`,
`ruff check --fix`, `golangci-lint run --fix`).

## Prinsip penting

- **Hormati config repo.** Bila ada `.golangci.yml`, `eslint.config.*`, config
  Ruff, dll., pakai apa adanya. Tujuan skill ini melaporkan, bukan mengubah
  aturan tim.
- **Jangan sembunyikan kegagalan.** Tool hilang / config rusak / output bukan
  JSON harus dilaporkan, bukan menghasilkan "0 issue" yang menyesatkan.
- **Idempoten.** Counter selalu maju; menjalankan ulang menambah issue baru,
  bukan menimpa. Untuk GitHub, dedupe menjaga tidak ada duplikat.
- **Skala pengelompokan.** Ratusan temuan sebagai ratusan file itu berisik —
  `--group-by rule` (default) menghasilkan backlog yang bisa ditindak
  ("perbaiki semua pelanggaran X").

## Berkas dalam skill ini

- `scripts/detect_and_lint.py` — deteksi bahasa, jalankan linter, normalisasi.
- `scripts/write_issues.py` — kelompokkan temuan, tulis berkas issue + INDEX.
- `scripts/create_github_issues.py` — buat GitHub issue (opsional, via `gh-axi`;
  default mencetak perintah, `--execute` untuk menjalankan).
- `assets/issue-template.md` — template berkas issue (token `{{...}}`).
- `assets/index-template.md` — template INDEX.md.
- `references/language-tools.md` — matriks bahasa→tool→config→perintah. Baca
  bila perlu menalar manual atau menambah dukungan bahasa.
