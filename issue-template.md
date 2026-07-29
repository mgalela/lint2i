---
id: "{{ID}}"
title: "{{TITLE}}"
type: lint
status: "{{STATUS}}"
severity: "{{SEVERITY}}"
tool: "{{TOOL}}"
language: "{{LANG}}"
rule: "{{RULE}}"
occurrences: {{COUNT}}
fixable: {{FIXABLE}}
created: "{{DATE}}"
labels: [{{LABELS}}]
github_issue: "{{GH_ISSUE}}"
---

# {{TITLE}}

> **{{TOOL}}** · rule `{{RULE}}` · **{{SEVERITY}}** · {{COUNT}} temuan · fixable: {{FIXABLE}}

## Ringkasan

{{SUMMARY}}

## Contoh pesan

> {{SAMPLE_MESSAGE}}

## Lokasi terdampak

{{LOCATIONS}}

## Saran perbaikan

{{FIX_HINT}}

## Acceptance criteria

- [ ] Semua {{COUNT}} temuan `{{RULE}}` teratasi (atau di-suppress dengan alasan eksplisit).
- [ ] `{{TOOL}}` dijalankan ulang dan tidak lagi melaporkan rule ini pada berkas di atas.
- [ ] Tidak ada regresi pada linter lain.

## Referensi

- Dokumentasi rule: {{RULE_URL}}
- Dihasilkan otomatis oleh skill `lint-to-issues` pada {{DATE}}.
