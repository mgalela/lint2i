#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");

const HOME = os.homedir();
const PKG_DIR = path.resolve(__dirname, "..");

// ── CLI args ──────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const force = args.includes("--force") || args.includes("--update");
const local = args.includes("--local");
const setupLinter = args.includes("--setup-linter") || args.includes("--linter");
const showHelp = args.includes("--help") || args.includes("-h");

const skillDirIdx = args.indexOf("--skill-dir");
if (skillDirIdx !== -1 && !args[skillDirIdx + 1]) {
  console.error("ERROR: --skill-dir butuh nilai path.");
  process.exit(1);
}

const forIdx = args.indexOf("--for");
if (forIdx !== -1 && !args[forIdx + 1]) {
  console.error("ERROR: --for butuh nama tool (claude, opencode, codex, gemini, all).");
  process.exit(1);
}
const forTarget = forIdx !== -1 ? args[forIdx + 1] : "claude";

// ── Tool definitions ──────────────────────────────────────────────────────────

// Untuk non-Claude tools, scripts di-copy ke ~/.lint2i/ (global) atau .lint2i/ (local).
// Instruction file ditulis dengan section marker agar tidak menimpa konten lain.

const SECTION_START = "<!-- lint2i:start -->";
const SECTION_END   = "<!-- lint2i:end -->";

const TOOLS = {
  claude: {
    label: "Claude Code",
    detect: () => fs.existsSync(path.join(HOME, ".claude")),
  },
  opencode: {
    label: "OpenCode",
    detect: () => fs.existsSync(path.join(HOME, ".config", "opencode")),
    globalInstructionFile: path.join(HOME, ".config", "opencode", "AGENTS.md"),
    localInstructionFile: "AGENTS.md",
  },
  codex: {
    label: "Codex",
    detect: () => fs.existsSync(path.join(HOME, ".codex")),
    globalInstructionFile: path.join(HOME, ".codex", "instructions.md"),
    localInstructionFile: "AGENTS.md",
  },
  gemini: {
    label: "Gemini CLI",
    detect: () => fs.existsSync(path.join(HOME, ".gemini")),
    globalInstructionFile: path.join(HOME, ".gemini", "GEMINI.md"),
    localInstructionFile: "GEMINI.md",
  },
};

const KNOWN_TOOLS = Object.keys(TOOLS);

function resolveTargets() {
  if (forTarget === "all") {
    return KNOWN_TOOLS.filter(t => t === "claude" || TOOLS[t].detect());
  }
  if (!TOOLS[forTarget]) {
    console.error(`ERROR: tool tidak dikenal "${forTarget}". Pilih: ${KNOWN_TOOLS.join(", ")}, all`);
    process.exit(1);
  }
  return [forTarget];
}

// ── Help ──────────────────────────────────────────────────────────────────────

if (showHelp) {
  console.log(`
lint2i — install lint-to-issues skill untuk AI coding assistant

Usage:
  npx lint2i [options]
  npx github:mgalela/lint2i [options]
  npx github:mgalela/lint2i#v1.0.0 [options]   (tag tertentu)

Options:
  --for <tool>          Target AI tool: claude (default), opencode, codex, gemini, all
  --local               Install project-local (bukan global)
  --skill-dir <path>    Override direktori instalasi Claude (default: ~/.claude/skills/lint2i)
  --setup-linter        Copy ESLint + Prettier config ke project saat ini
  --update              Update instalasi yang sudah ada (timpa semua file)
  --force               Alias --update + timpa linter config yang sudah ada
  --help                Tampilkan bantuan ini

Contoh:
  npx lint2i                         Install untuk Claude Code (global)
  npx lint2i --local                 Install untuk Claude Code (project)
  npx lint2i --for opencode          Install untuk OpenCode (global)
  npx lint2i --for all               Install untuk semua tool yang terdeteksi
  npx lint2i --local --for all       Install project-local untuk semua tool
  npx lint2i --update                Update instalasi Claude yang sudah ada
`);
  process.exit(0);
}

// ── File utils ────────────────────────────────────────────────────────────────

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
    if (entry.isDirectory()) copyDir(srcPath, destPath, label);
    else copyFile(srcPath, destPath, label);
  }
}

// Tulis/update section lint2i dalam file instruksi tool — non-destructive.
function writeInstructionSection(destFile, agentsContent, label) {
  fs.mkdirSync(path.dirname(destFile), { recursive: true });

  const section = `${SECTION_START}\n${agentsContent.trim()}\n${SECTION_END}`;

  if (!fs.existsSync(destFile)) {
    fs.writeFileSync(destFile, section + "\n");
    console.log(`  write ${label}`);
    return;
  }

  const existing = fs.readFileSync(destFile, "utf8");
  const start = existing.indexOf(SECTION_START);
  const end   = existing.indexOf(SECTION_END);

  if (start !== -1 && end !== -1) {
    if (!force) {
      console.log(`  skip  ${label} (sudah ada section lint2i; pakai --force untuk update)`);
      return;
    }
    const updated = existing.slice(0, start) + section + existing.slice(end + SECTION_END.length);
    fs.writeFileSync(destFile, updated);
    console.log(`  update ${label}`);
  } else {
    // Append ke file yang sudah ada tapi belum punya section lint2i
    fs.writeFileSync(destFile, existing.trimEnd() + "\n\n" + section + "\n");
    console.log(`  append ${label}`);
  }
}

// ── Install Claude ────────────────────────────────────────────────────────────

function installClaude() {
  const dir =
    skillDirIdx !== -1
      ? path.resolve(args[skillDirIdx + 1])
      : local
      ? path.resolve(".claude", "skills", "lint2i")
      : path.join(HOME, ".claude", "skills", "lint2i");

  console.log(`\n[Claude Code] Menginstal ke ${dir}...\n`);
  fs.mkdirSync(dir, { recursive: true });

  copyFile(path.join(PKG_DIR, "SKILL.md"),       path.join(dir, "SKILL.md"),       "SKILL.md");
  copyFile(path.join(PKG_DIR, "LINTER-README.md"), path.join(dir, "LINTER-README.md"), "LINTER-README.md");

  for (const d of ["scripts", "assets", "references"]) {
    copyDir(path.join(PKG_DIR, d), path.join(dir, d), d);
  }

  console.log(`\n  Terpasang. Di Claude: "lint repo ini"\n`);
}

// ── Install non-Claude tool ───────────────────────────────────────────────────

function installTool(toolName) {
  const tool = TOOLS[toolName];
  const agentsContent = fs.readFileSync(path.join(PKG_DIR, "AGENTS.md"), "utf8");

  // Lokasi scripts untuk tool ini
  const scriptsDir = local
    ? path.resolve(".lint2i")
    : path.join(HOME, ".lint2i");

  console.log(`\n[${tool.label}] Menginstal scripts ke ${scriptsDir}...\n`);
  for (const d of ["scripts", "assets", "references"]) {
    copyDir(path.join(PKG_DIR, d), path.join(scriptsDir, d), d);
  }

  // Tulis file instruksi
  let instructionFile;
  let label;
  if (local) {
    instructionFile = path.resolve(tool.localInstructionFile);
    label = tool.localInstructionFile;
  } else {
    instructionFile = tool.globalInstructionFile;
    label = instructionFile;
  }

  // Inject path aktual ke AGENTS.md sebelum ditulis
  const resolvedContent = agentsContent.replace(
    /\$\{LINT2I_HOME:-\$HOME\/\.lint2i\}/g,
    scriptsDir
  ).replace(
    /\$LINT2I_HOME/g,
    scriptsDir
  );

  writeInstructionSection(instructionFile, resolvedContent, label);
  console.log(`  Terpasang. Beri instruksi ke ${tool.label}: "lint repo ini"\n`);
}

// ── Main ──────────────────────────────────────────────────────────────────────

const targets = resolveTargets();

for (const t of targets) {
  if (t === "claude") installClaude();
  else installTool(t);
}

// ── Setup linter (opsional) ───────────────────────────────────────────────────

if (!setupLinter) {
  console.log(`Tip: tambahkan --setup-linter untuk menyalin ESLint + Prettier config ke project saat ini.`);
  process.exit(0);
}

const cwd = process.cwd();
const configSrc = path.join(PKG_DIR, "linter-configs");
console.log(`\nMenyiapkan linter config di ${cwd}...\n`);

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

const pkgJsonPath = path.join(cwd, "package.json");
const snippetPath = path.join(configSrc, "package.snippet.json");

if (!fs.existsSync(pkgJsonPath)) {
  console.log(`  skip  package.json merge (tidak ada package.json di sini)`);
} else if (fs.existsSync(snippetPath)) {
  const pkg     = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
  const snippet = JSON.parse(fs.readFileSync(snippetPath, "utf8"));
  const conflicts = Object.keys(snippet.scripts || {}).filter(k => pkg.scripts?.[k]);
  if (conflicts.length > 0 && !force) {
    console.log(`  warn  package.json sudah punya scripts: ${conflicts.join(", ")}`);
    console.log(`        Pakai --force untuk timpa, atau merge manual dari LINTER-README.md`);
  } else {
    pkg.scripts        = { ...(pkg.scripts || {}),        ...snippet.scripts };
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
