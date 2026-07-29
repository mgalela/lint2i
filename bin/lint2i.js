#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");

const PKG_DIR = path.resolve(__dirname, "..");
const DEFAULT_SKILL_DIR = path.join(os.homedir(), ".claude", "skills", "lint2i");

const args = process.argv.slice(2);
const force = args.includes("--force");
const setupLinter = args.includes("--setup-linter") || args.includes("--linter");
const showHelp = args.includes("--help") || args.includes("-h");
const skillDirIdx = args.indexOf("--skill-dir");
const skillDir = skillDirIdx !== -1 ? args[skillDirIdx + 1] : DEFAULT_SKILL_DIR;

if (skillDirIdx !== -1 && !args[skillDirIdx + 1]) {
  console.error("ERROR: --skill-dir butuh nilai path.");
  process.exit(1);
}

if (showHelp) {
  console.log(`
lint2i — install lint-to-issues Claude Code skill

Usage:
  npx lint2i [options]

Options:
  --setup-linter        Copy ESLint + Prettier config ke project saat ini,
                        merge lint scripts ke package.json
  --skill-dir <path>    Override install dir
                        (default: ~/.claude/skills/lint2i)
  --force               Timpa file yang sudah ada
  --help                Tampilkan bantuan ini

Setelah install, di Claude Code session manapun:
  "lint repo ini"
  "audit kualitas kode"
  "buatkan issue dari masalah lint"
`);
  process.exit(0);
}

function copyFile(src, dest, label) {
  if (!force && fs.existsSync(dest)) {
    console.log(`  skip  ${label} (sudah ada; pakai --force untuk timpa)`);
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log(`  copy  ${label}`);
}

function copyDir(src, destBase, labelBase) {
  if (!fs.existsSync(src)) return;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(destBase, entry.name);
    const label = path.join(labelBase, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath, label);
    } else {
      copyFile(srcPath, destPath, label);
    }
  }
}

// ── 1. Install skill ──────────────────────────────────────────────────────────

console.log(`\nMenginstal lint2i skill ke ${skillDir}...\n`);
fs.mkdirSync(skillDir, { recursive: true });

copyFile(path.join(PKG_DIR, "SKILL.md"), path.join(skillDir, "SKILL.md"), "SKILL.md");
copyFile(path.join(PKG_DIR, "LINTER-README.md"), path.join(skillDir, "LINTER-README.md"), "LINTER-README.md");

for (const dir of ["scripts", "assets", "references"]) {
  copyDir(path.join(PKG_DIR, dir), path.join(skillDir, dir), dir);
}

console.log(`\nSkill terpasang. Di Claude Code: "lint repo ini"\n`);

// ── 2. Setup linter (opsional) ────────────────────────────────────────────────

if (!setupLinter) {
  console.log(`Tip: jalankan dengan --setup-linter untuk menyalin ESLint + Prettier config ke project saat ini.`);
  process.exit(0);
}

const cwd = process.cwd();
const configSrc = path.join(PKG_DIR, "linter-configs");
console.log(`Menyiapkan linter config di ${cwd}...\n`);

// ESLint: cek semua nama config yang dikenal ESLint v9
const ESLINT_CONFIGS = [
  "eslint.config.js", "eslint.config.mjs", "eslint.config.cjs",
  "eslint.config.ts", ".eslintrc.js", ".eslintrc.cjs", ".eslintrc.json", ".eslintrc.yml", ".eslintrc.yaml",
];
const existingEslint = ESLINT_CONFIGS.find(f => fs.existsSync(path.join(cwd, f)));
if (existingEslint && !force) {
  console.log(`  skip  eslint.config.mjs (project sudah punya ${existingEslint}; pakai --force untuk tetap salin)`);
} else {
  copyFile(path.join(configSrc, "eslint.config.mjs"), path.join(cwd, "eslint.config.mjs"), "eslint.config.mjs");
}

// Prettier: cek semua nama config yang dikenal Prettier
const PRETTIER_CONFIGS = [
  ".prettierrc", ".prettierrc.json", ".prettierrc.json5", ".prettierrc.yaml",
  ".prettierrc.yml", ".prettierrc.js", ".prettierrc.mjs", ".prettierrc.cjs",
  "prettier.config.js", "prettier.config.mjs", "prettier.config.cjs",
];
const existingPrettier = PRETTIER_CONFIGS.find(f => fs.existsSync(path.join(cwd, f)));
if (existingPrettier && !force) {
  console.log(`  skip  .prettierrc.json (project sudah punya ${existingPrettier}; pakai --force untuk tetap salin)`);
} else {
  copyFile(path.join(configSrc, ".prettierrc.json"), path.join(cwd, ".prettierrc.json"), ".prettierrc.json");
}

// Merge package.json scripts + devDependencies
const pkgJsonPath = path.join(cwd, "package.json");
const snippetPath = path.join(configSrc, "package.snippet.json");

if (!fs.existsSync(pkgJsonPath)) {
  console.log(`  skip  package.json merge (tidak ada package.json di sini)`);
} else if (fs.existsSync(snippetPath)) {
  const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
  const snippet = JSON.parse(fs.readFileSync(snippetPath, "utf8"));

  const conflictScripts = Object.keys(snippet.scripts || {}).filter(k => pkg.scripts?.[k]);
  if (conflictScripts.length > 0 && !force) {
    console.log(`  warn  package.json sudah punya scripts: ${conflictScripts.join(", ")}`);
    console.log(`        Pakai --force untuk timpa, atau merge manual dari LINTER-README.md`);
  } else {
    pkg.scripts = { ...(pkg.scripts || {}), ...snippet.scripts };
    pkg.devDependencies = { ...(pkg.devDependencies || {}), ...snippet.devDependencies };
    fs.writeFileSync(pkgJsonPath, JSON.stringify(pkg, null, 2) + "\n");
    console.log(`  patch package.json (scripts + devDependencies)`);
  }
}

console.log(`
Langkah selanjutnya:
  1. npm install
  2. Sesuaikan eslint.config.mjs (lihat LINTER-README.md — bagian "Yang WAJIB disesuaikan")
`);
