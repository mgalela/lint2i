# Setup Linter TypeScript — padanan `.golangci.yml`

Stack: **ESLint v9 (flat config) + Prettier**, profil **MEDIUM**.
`golangci-lint` menyatukan lint + format; di TypeScript keduanya terpisah:
ESLint untuk lint, Prettier untuk format (padanan `golangci-lint fmt`).

## Instal

```bash
npm i -D eslint@latest typescript typescript-eslint@latest @eslint/js@latest \
  eslint-plugin-boundaries@latest eslint-plugin-sonarjs@latest \
  eslint-plugin-security@latest eslint-plugin-unicorn@latest \
  eslint-plugin-import-x@latest eslint-config-prettier@latest prettier@latest
```

Lalu salin `eslint.config.mjs` dan `.prettierrc.json` ke root proyek, dan
gabungkan `scripts` dari `package.linter-snippet.json` ke `package.json`.
Pastikan ada `tsconfig.json` yang valid (rule type-aware butuh info tipe).

## Jalankan

```bash
npm run lint          # eslint .
npm run lint:fix      # eslint . --fix
npm run format        # prettier . --write
npm run check         # lint + cek format (dipakai di CI)
```

## Yang WAJIB disesuaikan

1. **Struktur folder** di `eslint.config.mjs`: `settings["boundaries/elements"]`
   dan blok `files: ["src/domain/**"]` / `["src/usecase/**"]`. Ganti path agar
   cocok dengan layout Anda.
2. **Daftar paket terlarang** (`no-restricted-imports`): ganti contoh
   (`typeorm`, `@prisma/*`, `express`, `@nestjs/*`, ...) dengan ORM/framework
   yang benar-benar Anda pakai.
3. **Prefix import lokal** di `import-x/order` (`@/**`) — samakan dengan
   `paths` di `tsconfig.json`.

## Menyesuaikan threshold (strict ↔ longgar)

| Aspek | Rule | Strict | Medium | Longgar |
|---|---|---|---|---|
| Cognitive complexity | `sonarjs/cognitive-complexity` | 15 | **20** | 30 |
| Cyclomatic | `complexity` | 10 | **15** | 20 |
| Nesting | `max-depth` | 4 | **5** | 6 |
| Panjang fungsi | `max-lines-per-function` | 60 | **80** | 120 |

## Pemetaan golangci-lint → ESLint

| golangci-lint | Padanan TypeScript |
|---|---|
| `default: standard` (errcheck, govet, staticcheck, ineffassign, unused) | `js.recommended` + `tseslint.recommendedTypeChecked` |
| `errorlint`, `nilerr`, `noctx`, `contextcheck` | `no-floating-promises`, `only-throw-error`, `use-unknown-in-catch-callback-variable` |
| `nilnil` | `no-unnecessary-condition` (mendekati) |
| `exhaustive` | `switch-exhaustiveness-check` |
| `unparam`, `wastedassign` | `no-unused-vars` |
| `unconvert` | `no-unnecessary-type-assertion` |
| `gosec` | `eslint-plugin-security` |
| `gocognit` | `sonarjs/cognitive-complexity` |
| `cyclop` | `complexity` (core) |
| `nestif` | `max-depth` |
| `funlen` | `max-lines-per-function` + `max-statements` |
| `dupl` | `sonarjs/no-identical-functions`, `no-duplicate-string` |
| **`depguard`** | **`eslint-plugin-boundaries`** + `no-restricted-imports` |
| `importas` | `consistent-type-imports`, `import-x/order` |
| `revive` | `naming-convention`, `no-explicit-any`, dll |
| `gocritic` | `eslint-plugin-unicorn` |
| `mnd` | `no-magic-numbers` |
| `misspell` | *(opsional)* pakai `cspell` terpisah — tidak ada padanan ESLint yang baik |
| `gofumpt` + `goimports` | **Prettier** + `import-x/order` |

### Tanpa padanan (spesifik Go)

`bodyclose`, `sqlclosecheck`, `rowserrcheck`, `prealloc` — terkait manajemen
resource/slice gaya Go, tidak relevan di TypeScript. Disiplin resource di TS
lebih diselesaikan lewat `try/finally` atau `using` (TS 5.2+) daripada linter.
