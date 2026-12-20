import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const MAX_STOP_RETRIES = 4;
const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".sql"]);
const PASSTHROUGH_REASONS = new Set([
  "USER_CANCELED",
  "MAX_INVOCATIONS",
  "MAX_FORCED_INVOCATIONS",
  "MAX_TOKEN_BUDGET_EXCEEDED",
]);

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
 * Load `.agents/.hook-state.json` safely into a Map (avoids dynamic delete/prototype keys).
 * @param {string} stateFile
 * @returns {Map<string, number>}
 */
function loadState(stateFile) {
  try {
    if (!fs.existsSync(stateFile)) return new Map();
    const parsed = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    if (!parsed || typeof parsed !== "object") return new Map();
    const map = new Map();
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v)) {
        map.set(k, v);
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

/**
 * Persist `.agents/.hook-state.json`.
 * @param {string} stateFile
 * @param {Map<string, number>} state
 */
function saveState(stateFile, state) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(
    stateFile,
    `${JSON.stringify(Object.fromEntries(state.entries()), null, 2)}\n`,
    "utf8",
  );
}

/**
 * Collect modified code files from git status.
 * @param {string} repoRoot
 * @returns {string[]}
 */
function getModifiedCodeFiles(repoRoot) {
  const res = spawnSync("git", ["status", "--porcelain"], {
    cwd: repoRoot,
    encoding: "utf8",
    timeout: 10000,
  });
  if (res.status !== 0 || !res.stdout) return [];
  const files = [];
  for (const line of res.stdout.split(/\r?\n/)) {
    if (line.length < 4) continue;
    const rawPath = line
      .slice(3)
      .trim()
      .replace(/^"(.*)"$/, "$1");
    const filePath = rawPath.includes(" -> ") ? (rawPath.split(" -> ").pop() ?? "") : rawPath;
    if (CODE_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
      files.push(filePath.replace(/\\/g, "/"));
    }
  }
  return files;
}

/**
 * Truncate command output cleanly.
 * @param {string} text
 * @returns {string}
 */
function truncate(text, maxChars = 2000) {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars)}\n... [truncated]`;
}

/**
 * Emit a Stop hook result (exit 0).
 * @param {"allow" | "continue"} decision
 * @param {string} [reason]
 */
function emitStop(decision, reason) {
  const out = reason ? { decision, reason } : { decision };
  process.stdout.write(`${JSON.stringify(out)}\n`);
  process.exit(0);
}

function main() {
  const payload = readStdinJson();
  const repoRoot = typeof payload.cwd === "string" && payload.cwd ? payload.cwd : process.cwd();
  const stateFile =
    process.env.HARNESS_STATE_PATH || path.join(repoRoot, ".agents", ".hook-state.json");
  const sessionKey =
    typeof payload.conversationId === "string" && payload.conversationId
      ? payload.conversationId
      : "default";

  const terminationReason =
    typeof payload.terminationReason === "string" ? payload.terminationReason : "NO_TOOL_CALL";

  const state = loadState(stateFile);
  if (PASSTHROUGH_REASONS.has(terminationReason)) {
    state.delete(sessionKey);
    saveState(stateFile, state);
    emitStop("allow");
  }

  // Optional deterministic test override for smoke-test-harness.mjs
  const forcedFailure = process.env.HARNESS_STOP_FORCE_FAIL;
  let failureOutput = "";

  if (forcedFailure) {
    failureOutput = forcedFailure;
  } else {
    const modifiedFiles = getModifiedCodeFiles(repoRoot);
    if (modifiedFiles.length === 0) {
      state.delete(sessionKey);
      saveState(stateFile, state);
      emitStop("allow");
    }

    const typecheck = spawnSync("pnpm", ["turbo", "typecheck"], {
      cwd: repoRoot,
      encoding: "utf8",
      shell: process.platform === "win32",
      timeout: 60000,
    });
    if (typecheck.status !== 0) {
      failureOutput = `typecheck failed:\n${truncate(`${typecheck.stdout ?? ""}\n${typecheck.stderr ?? ""}`)}`;
    } else {
      const affectedPackages = new Set();
      for (const file of modifiedFiles) {
        const match = /^(apps|packages)\/([^/]+)\//.exec(file);
        if (!match) continue;
        const pkgJson = path.join(repoRoot, match[1] ?? "", match[2] ?? "", "package.json");
        if (fs.existsSync(pkgJson)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(pkgJson, "utf8"));
            if (typeof parsed.name === "string") affectedPackages.add(parsed.name);
          } catch {
            // ignore unreadable package.json
          }
        }
      }

      if (affectedPackages.size > 0) {
        const filterArgs = [...affectedPackages].map((pkg) => `--filter=${pkg}`);
        const testRun = spawnSync("pnpm", ["turbo", "test", ...filterArgs], {
          cwd: repoRoot,
          encoding: "utf8",
          shell: process.platform === "win32",
          timeout: 60000,
        });
        if (testRun.status !== 0) {
          failureOutput = `affected vitest tests failed:\n${truncate(`${testRun.stdout ?? ""}\n${testRun.stderr ?? ""}`)}`;
        }
      }
    }
  }

  if (!failureOutput) {
    state.delete(sessionKey);
    saveState(stateFile, state);
    emitStop("allow");
  }

  const currentRetries = state.get(sessionKey) ?? 0;
  if (currentRetries >= MAX_STOP_RETRIES) {
    const banner = [
      "============================================================",
      "HARNESS_MAX_RETRIES_REACHED (4/4 consecutive stop rejections)",
      "Stopping automatic retry loop for human operator escalation.",
      `Last failure: ${truncate(failureOutput, 600)}`,
      "============================================================",
    ].join("\n");
    console.error(banner);
    state.delete(sessionKey);
    saveState(stateFile, state);
    emitStop("allow", banner);
  }

  const nextRetries = currentRetries + 1;
  state.set(sessionKey, nextRetries);
  saveState(stateFile, state);
  emitStop(
    "continue",
    `[HARNESS Stop Verification FAILED — retry ${nextRetries}/${MAX_STOP_RETRIES}]\n${failureOutput}`,
  );
}

main();
