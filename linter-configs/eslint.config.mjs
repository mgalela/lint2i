// =============================================================================
// eslint.config.mjs — ESLint v9 (flat config)
// Padanan dari .golangci.yml (golangci-lint v2), profil MEDIUM.
// Tujuan: menjaga kualitas kode hasil generate LLM sekaligus menegakkan
// batasan clean architecture pada proyek TypeScript.
//
// Cara pakai cepat:
//   npx eslint .
//   npx eslint "src/**/*.ts"
//   npx eslint . --fix          # auto-fix yang bisa diperbaiki
//   npx prettier . --write      # formatter (padanan `golangci-lint fmt`)
//
// PRASYARAT:
//   - Ada tsconfig.json yang valid (rule type-aware butuh info tipe).
//   - Instal dependensi (lihat package.linter-snippet.json).
//
// CATATAN: Sesuaikan pola pada bagian BOUNDARIES (paling bawah) dengan
// struktur folder proyek Anda. Contoh di sini mengasumsikan layout:
//   src/domain, src/usecase, src/adapter, src/delivery
// =============================================================================

import js from "@eslint/js";
import tseslint from "typescript-eslint";
import { defineConfig } from "eslint/config";

import boundaries from "eslint-plugin-boundaries";
import sonarjs from "eslint-plugin-sonarjs";
import security from "eslint-plugin-security";
import unicorn from "eslint-plugin-unicorn";
import importX from "eslint-plugin-import-x";
import eslintConfigPrettier from "eslint-config-prettier";

export default defineConfig([
  // ---------------------------------------------------------------------------
  // IGNORES — padanan `run.skip-dirs` + `exclusions.generated`.
  // ---------------------------------------------------------------------------
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "build/**",
      "coverage/**",
      "**/*.gen.ts", // file hasil generate (protobuf, openapi, dll)
      "**/generated/**",
    ],
  },

  // ---------------------------------------------------------------------------
  // BASE — padanan `default: standard`.
  // js.recommended + typescript-eslint recommendedTypeChecked = fondasi
  // penangkap bug (setara errcheck/govet/staticcheck/ineffassign/unused).
  // Kita bangun DI ATAS ini, bukan pakai `all` (terlalu berisik).
  // ---------------------------------------------------------------------------
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,

  // ---------------------------------------------------------------------------
  // KONFIG UTAMA — berlaku untuk semua sumber TypeScript.
  // Angka di sini adalah profil MEDIUM. Lihat catatan "strict/longgar"
  // di tiap rule untuk menyetel ketat/longgar.
  // ---------------------------------------------------------------------------
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: {
        // Aktifkan analisis berbasis tipe (wajib untuk rule type-aware).
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      boundaries,
      sonarjs,
      security,
      unicorn,
      "import-x": importX,
    },
    settings: {
      // --- Definisi layer untuk eslint-plugin-boundaries (lihat bagian bawah) ---
      "boundaries/elements": [
        { type: "domain", pattern: "src/domain/**/*" },
        { type: "usecase", pattern: "src/usecase/**/*" },
        { type: "adapter", pattern: "src/adapter/**/*" },
        { type: "delivery", pattern: "src/delivery/**/*" },
      ],
      // Test boleh melintasi layer -> kecualikan dari pengecekan boundary.
      "boundaries/ignore": ["**/*.test.ts", "**/*.spec.ts", "**/__mocks__/**"],
    },
    rules: {
      // =======================================================================
      // PRIORITAS TINGGI UNTUK KODE LLM: bug & error handling
      // (padanan errorlint, nilerr, nilnil, noctx, contextcheck, errcheck)
      // =======================================================================
      // Promise "menggantung" tanpa await/catch — bug paling umum dari LLM.
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      // Hanya boleh throw Error, bukan string/objek (padanan error-strings/naming).
      "@typescript-eslint/only-throw-error": "error",
      "@typescript-eslint/prefer-promise-reject-errors": "error",
      // catch (e) harus di-treat sebagai unknown lalu di-narrow (setara errorlint).
      "@typescript-eslint/use-unknown-in-catch-callback-variable": "error",
      // Kondisi yang selalu true/false (sering muncul di guard nil ala LLM).
      "@typescript-eslint/no-unnecessary-condition": "warn",
      // await pada nilai non-Promise / return await tak perlu.
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/return-await": ["error", "in-try-catch"],
      // switch enum harus lengkap (padanan exhaustive).
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: true }, // `default:` dianggap menutup
      ],

      // =======================================================================
      // KOMPLEKSITAS & UKURAN
      // =======================================================================
      // gocognit  -> sonarjs/cognitive-complexity. Medium: 20 (Strict 15, Longgar 30).
      "sonarjs/cognitive-complexity": ["error", 20],
      // cyclop    -> complexity (siklomatik). Medium: 15.
      complexity: ["error", 15],
      // nestif    -> max-depth (kedalaman blok). Medium: 5.
      "max-depth": ["error", 5],
      // funlen    -> max-lines-per-function + max-statements. Medium: 80 baris / 50 statement.
      "max-lines-per-function": [
        "error",
        { max: 80, skipComments: true, skipBlankLines: true },
      ],
      "max-statements": ["error", 50],
      // dupl      -> deteksi duplikasi (copy-paste LLM).
      "sonarjs/no-identical-functions": "error",
      "sonarjs/no-duplicate-string": ["warn", { threshold: 5 }],

      // =======================================================================
      // KEAMANAN (padanan gosec)
      // =======================================================================
      // Rules dari eslint-plugin-security. detect-object-injection dimatikan
      // karena sangat berisik (mirip mengecualikan rule gosec tertentu).
      ...security.configs.recommended.rules,
      "security/detect-object-injection": "off",

      // =======================================================================
      // KUALITAS GAYA & KEBERSIHAN
      // (padanan revive, gocritic, mnd, wastedassign, unconvert, unparam)
      // =======================================================================
      // unparam / wastedassign -> variabel & argumen tak terpakai.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // mnd -> magic number. Fokus pada argumen/kondisi, bukan deklarasi.
      "@typescript-eslint/no-magic-numbers": [
        "warn",
        {
          ignore: [0, 1, 2, 10, 100, -1],
          ignoreEnums: true,
          ignoreReadonlyClassProperties: true,
          ignoreTypeIndexes: true,
          ignoreDefaultValues: true,
        },
      ],
      // unconvert -> konversi/asersi tipe yang tidak perlu.
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      // revive var-naming / exported -> naming convention (set ringan-medium).
      "@typescript-eslint/naming-convention": [
        "warn",
        { selector: "typeLike", format: ["PascalCase"] },
        { selector: "variableLike", format: ["camelCase", "PascalCase", "UPPER_CASE"], leadingUnderscore: "allow" },
        { selector: "interface", format: ["PascalCase"], custom: { regex: "^I[A-Z]", match: false } },
      ],
      // Kurangi `any` liar dari LLM (revive-ish, tapi ringan sebagai warning).
      "@typescript-eslint/no-explicit-any": "warn",
      // importas -> paksa `import type` konsisten (analog alias import).
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],

      // gocritic -> unicorn (opinionated tapi berguna). Ambil recommended,
      // lalu longgarkan beberapa yang terlalu memaksa (mirip disabled-checks).
      ...unicorn.configs.recommended.rules,
      "unicorn/prevent-abbreviations": "off", // sering false positive di DTO/param
      "unicorn/no-null": "off",
      "unicorn/prefer-top-level-await": "off",
      "unicorn/filename-case": "off",

      // goimports/importas -> pengelompokan & urutan import.
      // Import lokal (mis. dari package Anda) dipisah ke grup terpisah.
      "import-x/order": [
        "error",
        {
          groups: ["builtin", "external", "internal", ["parent", "sibling", "index"]],
          "newlines-between": "always",
          alphabetize: { order: "asc", caseInsensitive: true },
          // GANTI "@/" dengan prefix path lokal proyek Anda (lihat tsconfig paths).
          pathGroups: [{ pattern: "@/**", group: "internal", position: "before" }],
        },
      ],
    },
  },

  // ---------------------------------------------------------------------------
  // BOUNDARIES — inti penegakan clean architecture (padanan DEPGUARD).
  // Prinsip: dependensi hanya boleh menunjuk KE DALAM (ke arah domain).
  //   delivery  ->  adapter  ->  usecase  ->  domain
  //   domain TIDAK BOLEH tahu apa pun tentang usecase/adapter/framework.
  // ---------------------------------------------------------------------------
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "boundaries/element-types": [
        "error",
        {
          default: "disallow", // secara default semua lintas-layer dilarang
          rules: [
            // domain hanya boleh impor domain (paling murni).
            { from: "domain", allow: ["domain"] },
            // usecase boleh tahu domain (+ sesama usecase).
            { from: "usecase", allow: ["domain", "usecase"] },
            // adapter boleh tahu usecase & domain.
            { from: "adapter", allow: ["domain", "usecase", "adapter"] },
            // delivery (HTTP/CLI) boleh tahu semua yang di bawahnya.
            { from: "delivery", allow: ["domain", "usecase", "adapter", "delivery"] },
          ],
        },
      ],
      // list-mode: lax -> izinkan file yang belum diklasifikasikan.
      "boundaries/no-unknown": "off",
      "boundaries/no-unknown-files": "off",
    },
  },

  // ---------------------------------------------------------------------------
  // LARANGAN IMPORT PER-LAYER (padanan `deny:` di depguard).
  // domain & usecase tidak boleh bergantung pada framework/ORM/HTTP.
  // SESUAIKAN daftar paket dengan stack Anda (Prisma/TypeORM/Express/Nest/dll).
  // ---------------------------------------------------------------------------
  {
    files: ["src/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["typeorm", "@prisma/*", "prisma", "drizzle-orm", "sequelize", "mongoose"], message: "domain tidak boleh bergantung pada ORM/driver DB" },
            { group: ["express", "fastify", "@nestjs/*", "koa", "node:http", "http", "https"], message: "domain tidak boleh bergantung pada framework/transport HTTP" },
            { group: ["**/usecase/**", "**/adapter/**", "**/delivery/**"], message: "arah dependensi terbalik: domain tidak boleh impor layer di atasnya" },
          ],
        },
      ],
    },
  },
  {
    files: ["src/usecase/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["typeorm", "@prisma/*", "prisma", "drizzle-orm", "sequelize", "mongoose"], message: "usecase berbicara lewat interface repository, bukan ORM langsung" },
            { group: ["express", "fastify", "@nestjs/*", "koa", "node:http", "http", "https"], message: "usecase tidak boleh tahu framework/transport HTTP" },
            { group: ["**/adapter/**", "**/delivery/**"], message: "usecase tidak boleh impor adapter/delivery (dependensi lewat interface)" },
          ],
        },
      ],
    },
  },

  // ---------------------------------------------------------------------------
  // EXCLUSIONS — kurangi false positive tanpa mematikan linter sepenuhnya.
  // ---------------------------------------------------------------------------
  {
    // Di file test: kompleksitas/duplikasi/keamanan/panjang fungsi kadang wajar.
    files: ["**/*.test.ts", "**/*.spec.ts", "**/*.e2e.ts"],
    rules: {
      "max-lines-per-function": "off",
      "max-statements": "off",
      "sonarjs/cognitive-complexity": "off",
      "sonarjs/no-duplicate-string": "off",
      "sonarjs/no-identical-functions": "off",
      "@typescript-eslint/no-magic-numbers": "off",
      "@typescript-eslint/no-explicit-any": "off",
      ...Object.fromEntries(
        Object.keys(security.configs.recommended.rules).map((r) => [r, "off"]),
      ),
    },
  },
  {
    // File mock hasil generate: tidak perlu dicek gaya/param.
    files: ["**/*.mock.ts", "**/__mocks__/**"],
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/naming-convention": "off",
      "unicorn/no-empty-file": "off",
    },
  },

  // ---------------------------------------------------------------------------
  // PRETTIER — WAJIB PALING AKHIR. Mematikan semua rule gaya yang bentrok
  // dengan formatter (padanan `formatters` gofumpt/goimports di v2).
  // ---------------------------------------------------------------------------
  eslintConfigPrettier,
]);
