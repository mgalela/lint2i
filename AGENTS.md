# lint2i — Lint → Issues

Mengubah keluaran linter menjadi berkas issue yang rapi dan dapat ditindak.
Alur: **deteksi bahasa → pilih & jalankan linter → normalisasi temuan
→ kelompokkan jadi issue → tulis berkas (+ opsi GitHub)**.

Skrip ada di `$LINT2I_HOME/scripts/`, template di `$LINT2I_HOME/assets/`.
`LINT2I_HOME` diset saat instalasi — global: `~/.lint2i`, project-local: `.lint2i`.

**Gunakan runbook ini setiap kali user meminta:**
- "lint repo ini" / "audit kualitas kode"
- "buatkan issue dari masalah lint"
- "jalankan eslint / ruff / golangci-lint / clippy / rubocop / shellcheck"

**Jangan gunakan** untuk: review kode ad-hoc, memformat kode, memperbaiki bug
tertentu, atau sekadar menjelaskan linter — runbook ini menjalankan tool linter
dan menghasilkan berkas issue.

---

## Langkah 0 — Tentukan opsi (tanyakan hanya bila ambigu)

| Opsi | Default | Keterangan |
|---|---|---|
| Paths | `.` | direktori/berkas yang di-lint |
| Target dir | `docs/issues/` | tempat berkas issue ditulis |
| Pengelompokan | `rule` | satu issue per rule (alternatif: `file`, `none`) |
| Severity minimum | `warning` | sembunyikan `info` kecuali diminta |
| GitHub | mati | aktifkan hanya bila user memintanya |

**Format nama berkas:** `LI-<YYYYMMDD>-<NNN>-<slug>.md`.
Contoh: `LI-20260729-001-no-floating-promises.md`. Counter `NNN` monotonic,
tidak dipakai ulang.

## Langkah 1 — Deteksi bahasa & jalankan linter

```bash
LINT2I_HOME="${LINT2I_HOME:-$HOME/.lint2i}"
python "$LINT2I_HOME/scripts/detect_and_lint.py" --paths . --out /tmp/findings.json
```

Bahasa didukung: Go (golangci-lint), TypeScript/JS (ESLint), Python (Ruff),
Rust (Clippy), Ruby (RuboCop), Shell (ShellCheck). Multi-bahasa digabung otomatis.

Untuk memaksa bahasa: `--lang typescript` (koma-separated).
Exit code non-nol dari linter saat ada temuan itu **normal**, bukan error.

Setelah jalan, **periksa `meta.errors`**. Tool yang belum terpasang harus
dilaporkan ke user beserta perintah instalasi — jangan diam-diam dilewati.

Jika bahasa/linter belum didukung, buka `$LINT2I_HOME/references/language-tools.md`,
jalankan linter secara manual dengan output JSON, petakan ke skema temuan
(didokumentasikan di header `detect_and_lint.py`).

## Langkah 2 — Tulis berkas issue

```bash
LINT2I_HOME="${LINT2I_HOME:-$HOME/.lint2i}"
python "$LINT2I_HOME/scripts/write_issues.py" \
  --findings /tmp/findings.json \
  --target docs/issues \
  --group-by rule \
  --min-severity warning \
  --template "$LINT2I_HOME/assets/issue-template.md" \
  --index-template "$LINT2I_HOME/assets/index-template.md" \
  --manifest /tmp/issue-manifest.json
```

Menghasilkan:
- satu berkas `LI-...md` per grup
- `INDEX.md` ringkasan semua issue
- `/tmp/issue-manifest.json` untuk langkah GitHub

## Langkah 3 — (Opsional) Buat GitHub issue via gh-axi

Hanya bila user memintanya. Prasyarat: `gh` terpasang & `gh auth login` beres,
Node 20+.

```bash
# pratinjau (cetak perintah saja, tidak membuat apa pun)
LINT2I_HOME="${LINT2I_HOME:-$HOME/.lint2i}"
python "$LINT2I_HOME/scripts/create_github_issues.py" \
  --manifest /tmp/issue-manifest.json --label lint
```

Lakukan dedupe remote sebelum membuat: cek `gh issue list` atau
`npx -y gh-axi issue list` untuk memastikan judul belum ada.

```bash
# jalankan + writeback URL ke frontmatter
LINT2I_HOME="${LINT2I_HOME:-$HOME/.lint2i}"
python "$LINT2I_HOME/scripts/create_github_issues.py" \
  --manifest /tmp/issue-manifest.json --execute --label lint --repo owner/name
```

## Langkah 4 — Laporkan ke user

Ringkas: berapa issue dibuat, sebaran severity, bahasa/tool yang terlibat,
path `INDEX.md`, tool yang belum terpasang. Sebutkan perintah auto-fix bila
ada temuan `fixable` (`eslint --fix`, `ruff check --fix`, `golangci-lint run --fix`).

## Prinsip penting

- **Hormati config repo.** Pakai config yang sudah ada (`.golangci.yml`,
  `eslint.config.*`, dll.) apa adanya.
- **Jangan sembunyikan kegagalan.** Tool hilang / config rusak / output bukan
  JSON harus dilaporkan.
- **Idempoten.** Counter selalu maju; menjalankan ulang menambah issue baru,
  bukan menimpa.
- **Skala pengelompokan.** `--group-by rule` (default) menghasilkan backlog
  yang bisa ditindak.
