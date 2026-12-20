import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Read JSON payload from stdin.
 * @returns {Record<string, unknown>}
 */
function readStdinJson() {
  const raw = fs.readFileSync(0, "utf8").trim();
  if (!raw) return {};
  return /** @type {Record<string, unknown>} */ (JSON.parse(raw));
}

/**
 * Truncate multi-line diagnostics for concise self-repair feedback.
 * @param {string} text
 * @param {number} [maxChars]
 * @returns {string}
 */
function truncate(text, maxChars = 1800) {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars)}\n... [truncated]`;
}

/**
 * Resolve owning workspace package name from a file path.
 * @param {string} filePath
 * @param {string} repoRoot
 * @returns {string | null}
 */
function findWorkspacePackageName(filePath, repoRoot) {
  const rel = path.relative(repoRoot, filePath).replace(/\\/g, "/");
  const match = /^(apps|packages)\/([^/]+)\//.exec(rel);
  if (!match) return null;
  const pkgJsonPath = path.join(repoRoot, match[1] ?? "", match[2] ?? "", "package.json");
  if (!fs.existsSync(pkgJsonPath)) return null;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
    return typeof pkg.name === "string" ? pkg.name : null;
  } catch {
    return null;
  }
}

/**
 * Lightweight static SQL syntax & NewsPulse RLS safety check.
 * @param {string} sqlPath
 * @returns {string[]}
 */
function checkSqlFile(sqlPath) {
  const issues = [];
  if (!fs.existsSync(sqlPath)) return issues;
  const sql = fs.readFileSync(sqlPath, "utf8");

  // Strip SQL comments for parenthesis/quote balancing
  const stripped = sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

  let parens = 0;
  let inSingle = false;
  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (ch === "'" && stripped[i + 1] === "'") {
      i += 1;
      continue;
    }
    if (ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (!inSingle) {
      if (ch === "(") parens += 1;
      else if (ch === ")") parens -= 1;
      if (parens < 0) {
        issues.push("Unmatched closing parenthesis ')'");
        break;
      }
    }
  }
  if (inSingle) issues.push("Unclosed single-quoted string literal");
  if (parens > 0) issues.push(`Unclosed parenthesis (${parens} unclosed '(')`);

  const dollarTags = stripped.match(/\$\$|\$[a-zA-Z_][a-zA-Z0-9_]*\$/g) ?? [];
  if (dollarTags.length % 2 !== 0) {
    issues.push("Unbalanced dollar-quoted block delimiter ($$)");
  }

  if (
    /\bCREATE\s+TABLE\b/i.test(stripped) &&
    !/\bENABLE\s+ROW\s+LEVEL\s+SECURITY\b/i.test(stripped)
  ) {
    issues.push(
      "CREATE TABLE detected without ENABLE ROW LEVEL SECURITY (Law #1: org_id RLS everywhere)",
    );
  }

  return issues;
}

function main() {
  const payload = readStdinJson();
  const toolCall = /** @type {Record<string, unknown> | undefined} */ (payload.toolCall);
  const toolName = typeof toolCall?.name === "string" ? toolCall.name : "";

  if (toolName !== "write_file" && toolName !== "edit_file") {
    process.stdout.write("{}\n");
    return;
  }

  const args = /** @type {Record<string, unknown>} */ (
    toolCall?.args && typeof toolCall.args === "object" ? toolCall.args : {}
  );
  const rawPath = typeof args.Path === "string" ? args.Path : "";
  if (!rawPath) {
    process.stdout.write("{}\n");
    return;
  }

  const repoRoot = typeof payload.cwd === "string" && payload.cwd ? payload.cwd : process.cwd();
  const absPath = path.isAbsolute(rawPath) ? rawPath : path.resolve(repoRoot, rawPath);
  const ext = path.extname(absPath).toLowerCase();

  if (ext === ".sql") {
    const sqlIssues = checkSqlFile(absPath);
    if (sqlIssues.length > 0) {
      process.stdout.write(
        `${JSON.stringify({
          overwriteResult: `[HARNESS PostToolUse SQL CHECK FAILED] ${path.relative(repoRoot, absPath).replace(/\\/g, "/")}:\n- ${sqlIssues.join("\n- ")}`,
        })}\n`,
      );
      return;
    }
    process.stdout.write("{}\n");
    return;
  }

  if (ext === ".ts" || ext === ".tsx") {
    if (process.env.HARNESS_SKIP_POST_CHECK === "1") {
      process.stdout.write("{}\n");
      return;
    }
    const pkgName = findWorkspacePackageName(absPath, repoRoot);
    if (!pkgName) {
      process.stdout.write("{}\n");
      return;
    }
    const result = spawnSync("pnpm", ["turbo", "typecheck", `--filter=${pkgName}`], {
      cwd: repoRoot,
      encoding: "utf8",
      shell: process.platform === "win32",
      timeout: 50000,
    });
    if (result.status !== 0) {
      const output = truncate(`${result.stdout ?? ""}\n${result.stderr ?? ""}`);
      process.stdout.write(
        `${JSON.stringify({
          overwriteResult: `[HARNESS PostToolUse TYPECHECK FAILED for ${pkgName}]\n${output}\nFix the type errors before continuing.`,
        })}\n`,
      );
      return;
    }
  }

  process.stdout.write("{}\n");
}

main();
