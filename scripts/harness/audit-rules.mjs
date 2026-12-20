import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = process.cwd();
const AGENTS_MD_PATH = path.join(REPO_ROOT, "AGENTS.md");
const RULES_DIR = path.join(REPO_ROOT, ".agents", "rules");
const MAX_AGENTS_MD_LINES_HARD = 120;
const TARGET_AGENTS_MD_LINES = 110;
const MAX_RULE_BYTES = 24000;
const VALID_TRIGGERS = new Set(["model_decision", "glob", "always_on", "manual"]);

/**
 * Extract raw YAML frontmatter between leading `---` lines.
 * @param {string} content
 * @returns {string | null}
 */
function extractFrontmatter(content) {
  const normalized = content.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return null;
  }
  const endIndex = normalized.indexOf("\n---\n", 4);
  if (endIndex === -1) {
    return normalized.endsWith("\n---") ? normalized.slice(4, -4) : null;
  }
  return normalized.slice(4, endIndex);
}

/**
 * Parse top-level YAML scalar fields (supports folded/literal block scalars).
 * @param {string} frontmatter
 * @returns {Map<string, string>}
 */
function parseFrontmatterFields(frontmatter) {
  const fields = new Map();
  const lines = frontmatter.split("\n");

  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    const match = /^([A-Za-z_][A-Za-z0-9_-]*):\s*(.*)$/.exec(line);
    if (!match) {
      index += 1;
      continue;
    }

    const key = match[1] ?? "";
    const rawValue = (match[2] ?? "").trim();

    if (/^[>|][+-]?$/.test(rawValue)) {
      const blockLines = [];
      let nextIndex = index + 1;
      while (nextIndex < lines.length) {
        const candidate = lines[nextIndex] ?? "";
        if (candidate.trim() === "" || /^[ \t]+/.test(candidate)) {
          blockLines.push(candidate.trim());
          nextIndex += 1;
        } else {
          break;
        }
      }
      const joined = rawValue.startsWith("|")
        ? blockLines.join("\n").trim()
        : blockLines.filter(Boolean).join(" ").trim();
      fields.set(key, joined);
      index = nextIndex;
      continue;
    }

    let value = rawValue;
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    const contLines = [];
    let nextIndex = index + 1;
    while (nextIndex < lines.length) {
      const candidate = lines[nextIndex] ?? "";
      if (/^[ \t]+\S/.test(candidate)) {
        contLines.push(candidate.trim());
        nextIndex += 1;
      } else {
        break;
      }
    }

    if (contLines.length > 0) {
      value = [value, ...contLines].filter(Boolean).join(" ");
    }

    fields.set(key, value.trim());
    index = nextIndex;
  }

  return fields;
}

/**
 * Format an ASCII table.
 * @param {string[]} headers
 * @param {string[][]} rows
 * @returns {string}
 */
function renderTable(headers, rows) {
  const widths = headers.map((header, col) =>
    Math.max(header.length, ...rows.map((row) => (row[col] ?? "").length)),
  );
  const sep = widths.map((w) => "-".repeat(w)).join("-|-");
  const formatRow = (cols) => cols.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join(" | ");
  return [formatRow(headers), sep, ...rows.map(formatRow)].join("\n");
}

function main() {
  const failures = [];
  const rows = [];

  if (!fs.existsSync(AGENTS_MD_PATH)) {
    failures.push("Missing root AGENTS.md");
    rows.push(["AGENTS.md", "always_on", "0", "0", "FAIL (missing)"]);
  } else {
    const content = fs.readFileSync(AGENTS_MD_PATH, "utf8");
    const bytes = Buffer.byteLength(content, "utf8");
    const lineCount = content.replace(/\r\n/g, "\n").trimEnd().split("\n").length;
    const issues = [];
    if (lineCount > MAX_AGENTS_MD_LINES_HARD) {
      issues.push(`line count ${lineCount} > hard cap ${MAX_AGENTS_MD_LINES_HARD}`);
    }
    if (bytes > MAX_RULE_BYTES) {
      issues.push(`size ${bytes} bytes > ${MAX_RULE_BYTES} bytes`);
    }
    if (issues.length > 0) {
      failures.push(`AGENTS.md: ${issues.join(", ")}`);
    } else if (lineCount > TARGET_AGENTS_MD_LINES) {
      console.warn(
        `[audit-rules] WARN: AGENTS.md is ${lineCount} lines (target <= ${TARGET_AGENTS_MD_LINES}, hard cap <= ${MAX_AGENTS_MD_LINES_HARD}).`,
      );
    }
    rows.push([
      "AGENTS.md",
      "always_on",
      String(lineCount),
      String(bytes),
      issues.length === 0 ? "PASS" : `FAIL (${issues.join("; ")})`,
    ]);
  }

  if (!fs.existsSync(RULES_DIR)) {
    failures.push(`Missing directory: ${RULES_DIR}`);
  } else {
    const ruleFiles = fs
      .readdirSync(RULES_DIR, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const file of ruleFiles) {
      const fullPath = path.join(RULES_DIR, file.name);
      const relPath = path.relative(REPO_ROOT, fullPath).replace(/\\/g, "/");
      const content = fs.readFileSync(fullPath, "utf8");
      const bytes = Buffer.byteLength(content, "utf8");
      const lineCount = content.replace(/\r\n/g, "\n").trimEnd().split("\n").length;

      const frontmatter = extractFrontmatter(content);
      const issues = [];
      let trigger = "";

      if (frontmatter === null) {
        issues.push("missing/invalid YAML frontmatter");
      } else {
        const fields = parseFrontmatterFields(frontmatter);
        trigger = fields.get("trigger") ?? "";
        const description = fields.get("description") ?? "";
        if (!trigger) {
          issues.push("missing trigger");
        } else if (!VALID_TRIGGERS.has(trigger)) {
          issues.push(`invalid trigger "${trigger}"`);
        }
        if (!description) {
          issues.push("missing description");
        }
      }

      if (bytes > MAX_RULE_BYTES) {
        issues.push(`size ${bytes} bytes > ${MAX_RULE_BYTES} bytes`);
      }

      if (issues.length > 0) {
        failures.push(`${relPath}: ${issues.join(", ")}`);
      }

      rows.push([
        relPath,
        trigger || "(none)",
        String(lineCount),
        String(bytes),
        issues.length === 0 ? "PASS" : `FAIL (${issues.join("; ")})`,
      ]);
    }
  }

  process.stdout.write(
    `${renderTable(["Rule File", "Trigger", "Lines", "Bytes", "Status"], rows)}\n`,
  );

  if (failures.length > 0) {
    console.error("\n[audit-rules] FAILED:");
    for (const failure of failures) {
      console.error(`  - ${failure}`);
    }
    process.exit(1);
  }

  process.stdout.write("\n[audit-rules] PASSED — AGENTS.md and all scoped rules valid.\n");
}

main();
