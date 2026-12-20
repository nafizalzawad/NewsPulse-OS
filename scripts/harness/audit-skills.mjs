import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = process.cwd();
const SKILLS_DIR = path.join(REPO_ROOT, ".agents", "skills");
const MAX_TOTAL_SKILLS = 18;
const RESERVED_CUSTOM_SKILLS = 0;
const MAX_METADATA_TOKENS = 3500;
const CHARS_PER_TOKEN = 4;
const REQUIRED_CUSTOM_SKILLS = [
  "newspulse-design-system-lock",
  "newspulse-bangla-harfbuzz-renderer",
  "newspulse-dynamic-pr-adops",
];

/**
 * Extract the raw YAML frontmatter block between leading `---` delimiters.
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
 * Parse top-level YAML scalar keys (including folded/literal block scalars `>`, `>-`, `|`, `|-`).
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
 * Format an ASCII table from row objects.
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
  if (!fs.existsSync(SKILLS_DIR)) {
    console.error(`[audit-skills] Missing directory: ${SKILLS_DIR}`);
    process.exit(1);
  }

  const entries = fs
    .readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  const seenNames = new Map();
  const failures = [];
  const rows = [];
  let totalMetadataChars = 0;
  let totalFrontmatterChars = 0;

  for (const entry of entries) {
    const skillMdPath = path.join(SKILLS_DIR, entry.name, "SKILL.md");
    const relPath = path.relative(REPO_ROOT, skillMdPath).replace(/\\/g, "/");

    if (!fs.existsSync(skillMdPath)) {
      failures.push(`Missing SKILL.md for directory "${entry.name}" (${relPath})`);
      rows.push([entry.name, relPath, "0", "0", "0", "FAIL (missing SKILL.md)"]);
      continue;
    }

    const content = fs.readFileSync(skillMdPath, "utf8");
    const frontmatter = extractFrontmatter(content);
    if (frontmatter === null) {
      failures.push(`Invalid or missing YAML frontmatter in ${relPath}`);
      rows.push([entry.name, relPath, "0", "0", "0", "FAIL (bad frontmatter)"]);
      continue;
    }

    const fields = parseFrontmatterFields(frontmatter);
    const name = fields.get("name") ?? "";
    const description = fields.get("description") ?? "";

    const issues = [];
    if (!name) issues.push("missing name");
    if (!description) issues.push("missing description");
    if (name && seenNames.has(name)) {
      issues.push(`duplicate name (also in ${seenNames.get(name)})`);
    } else if (name) {
      seenNames.set(name, relPath);
    }

    // Startup metadata injected by progressive disclosure = name + description
    const metadataChars = name.length + description.length;
    const frontmatterChars = frontmatter.length;
    const estTokens = Math.ceil(metadataChars / CHARS_PER_TOKEN);

    totalMetadataChars += metadataChars;
    totalFrontmatterChars += frontmatterChars;

    if (issues.length > 0) {
      failures.push(`${relPath}: ${issues.join(", ")}`);
    }

    rows.push([
      name || entry.name,
      relPath,
      String(metadataChars),
      String(frontmatterChars),
      String(estTokens),
      issues.length === 0 ? "PASS" : `FAIL (${issues.join("; ")})`,
    ]);
  }

  const totalCount = entries.length;
  const totalWithCustom = totalCount + RESERVED_CUSTOM_SKILLS;
  const estTotalTokens = Math.ceil(totalMetadataChars / CHARS_PER_TOKEN);
  const estFrontmatterTokens = Math.ceil(totalFrontmatterChars / CHARS_PER_TOKEN);

  if (totalCount > MAX_TOTAL_SKILLS) {
    failures.push(`Skill count ${totalCount} exceeds hard cap of ${MAX_TOTAL_SKILLS}`);
  } else if (totalWithCustom > MAX_TOTAL_SKILLS) {
    failures.push(
      `Skill count ${totalCount} leaves fewer than ${RESERVED_CUSTOM_SKILLS} reserved custom slots (${totalWithCustom} > ${MAX_TOTAL_SKILLS})`,
    );
  }

  if (estTotalTokens >= MAX_METADATA_TOKENS) {
    failures.push(
      `Estimated startup metadata tokens (${estTotalTokens}) must be < ${MAX_METADATA_TOKENS}`,
    );
  }

  for (const required of REQUIRED_CUSTOM_SKILLS) {
    if (!seenNames.has(required)) {
      failures.push(`Missing required proprietary skill "${required}"`);
    }
  }

  const table = renderTable(
    ["Skill", "Path", "Meta Chars", "FM Chars", "Est. Tokens", "Status"],
    rows,
  );

  process.stdout.write(`${table}\n\n`);
  process.stdout.write(
    `Installed skills: ${totalCount} / ${MAX_TOTAL_SKILLS} max (incl. ${REQUIRED_CUSTOM_SKILLS.length} proprietary NewsPulse skills)\n`,
  );
  process.stdout.write(
    `Startup metadata (name+description): ${totalMetadataChars} chars (~${estTotalTokens} tokens, limit < ${MAX_METADATA_TOKENS})\n`,
  );
  process.stdout.write(
    `Full raw frontmatter: ${totalFrontmatterChars} chars (~${estFrontmatterTokens} tokens)\n`,
  );

  if (failures.length > 0) {
    console.error("\n[audit-skills] FAILED:");
    for (const failure of failures) {
      console.error(`  - ${failure}`);
    }
    process.exit(1);
  }

  process.stdout.write("\n[audit-skills] PASSED — all skills valid and within budget.\n");
}

main();
