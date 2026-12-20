import fs from "node:fs";
import path from "node:path";

/**
 * Read full JSON payload from stdin.
 * @returns {Record<string, unknown>}
 */
function readStdinJson() {
  const raw = fs.readFileSync(0, "utf8").trim();
  if (!raw) return {};
  return /** @type {Record<string, unknown>} */ (JSON.parse(raw));
}

/**
 * Emit a valid Antigravity PreToolUse response (camelCase, exit 0).
 * @param {"allow" | "deny"} decision
 * @param {string} [reason]
 */
function emitDecision(decision, reason) {
  const payload = reason ? { decision, reason } : { decision };
  process.stdout.write(`${JSON.stringify(payload)}\n`);
  process.exit(0);
}

const DESTRUCTIVE_COMMAND_PATTERNS = [
  {
    label: "recursive forced delete (rm -rf)",
    regex:
      /\brm\s+(?:-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r|--recursive\s+--force|--force\s+--recursive)\b/i,
  },
  {
    label: "forced git push (git push --force)",
    regex: /\bgit\s+push\b[^\n;|&]*(?:--force(?!-with-lease)|-f\b)/i,
  },
  {
    label: "destructive SQL DROP TABLE",
    regex: /\bDROP\s+TABLE\b/i,
  },
  {
    label: "destructive SQL DROP DATABASE",
    regex: /\bDROP\s+DATABASE\b/i,
  },
  {
    label: "linked Supabase DB reset (supabase db reset --linked)",
    regex: /\bsupabase\s+db\s+reset\b[^\n;|&]*--linked\b/i,
  },
  {
    label: "remote script pipe to shell (curl/wget | sh/bash)",
    regex: /\b(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:bash|sh|zsh|pwsh|powershell)\b/i,
  },
];

const SECRET_PATTERNS = [
  {
    label: "API key (sk-*)",
    regex: /\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{20,}\b/,
  },
  {
    label: "GitHub token (ghp_/github_pat_)",
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b/,
  },
  {
    label: "JWT token (eyJ*)",
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  },
  {
    label: "AWS/R2 access key ID (AKIA/ASIA)",
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  },
  {
    label: "Hardcoded AWS/R2/Supabase/Meta secret assignment",
    regex:
      /\b(?:R2_SECRET_ACCESS_KEY|AWS_SECRET_ACCESS_KEY|SUPABASE_SERVICE_ROLE_KEY|META_SYSTEM_USER_TOKEN|META_APP_SECRET|ENCRYPTION_MASTER_KEY)\s*[:=]\s*["']?(?!\$\{)[A-Za-z0-9/+=_-]{20,}["']?/,
  },
  {
    label: "Meta Graph access token (EAA*)",
    regex: /\bEAA[A-Za-z0-9]{30,}\b/,
  },
];

const BANNED_RENDER_ENGINE_PATTERNS = [
  {
    label: "Satori / @vercel/og / next/og",
    regex:
      /\b(?:from\s+["'](?:satori|@vercel\/og|next\/og)["']|require\(["'](?:satori|@vercel\/og|next\/og)["']\))/,
  },
  {
    label: "node-canvas",
    regex: /\b(?:from\s+["']canvas["']|require\(["']canvas["']\)|node-canvas)\b/,
  },
  {
    label: "Sharp SVG <text> rendering",
    regex: /sharp\s*\([\s\S]{0,400}<text\b/i,
  },
];

/**
 * Collect newly written text from write_file or edit_file arguments.
 * @param {Record<string, unknown>} args
 * @returns {string}
 */
function collectWrittenContent(args) {
  const chunks = [];
  if (typeof args.Content === "string") chunks.push(args.Content);
  if (typeof args.Replacement === "string") chunks.push(args.Replacement);
  if (Array.isArray(args.Edits)) {
    for (const edit of args.Edits) {
      if (edit && typeof edit === "object" && typeof edit.Replacement === "string") {
        chunks.push(edit.Replacement);
      }
    }
  }
  return chunks.join("\n");
}

function main() {
  const payload = readStdinJson();
  const toolCall = /** @type {Record<string, unknown> | undefined} */ (payload.toolCall);
  const toolName = typeof toolCall?.name === "string" ? toolCall.name : "";
  const args = /** @type {Record<string, unknown>} */ (
    toolCall?.args && typeof toolCall.args === "object" ? toolCall.args : {}
  );

  if (toolName === "run_command") {
    const commandLine = typeof args.CommandLine === "string" ? args.CommandLine : "";
    for (const rule of DESTRUCTIVE_COMMAND_PATTERNS) {
      if (rule.regex.test(commandLine)) {
        emitDecision("deny", `[HARNESS PreToolUse] Blocked destructive command (${rule.label}).`);
      }
    }
    emitDecision("allow");
  }

  if (toolName === "write_file" || toolName === "edit_file") {
    const rawPath = typeof args.Path === "string" ? args.Path : "";
    const normalizedPath = rawPath.replace(/\\/g, "/");
    const baseName = path.posix.basename(normalizedPath);

    // 1. Protect frozen TDD test files
    if (baseName.endsWith(".frozen.test.ts") && process.env.HARNESS_ALLOW_TEST_EDIT !== "1") {
      emitDecision(
        "deny",
        `[HARNESS PreToolUse] Protected frozen test file "${baseName}". Set HARNESS_ALLOW_TEST_EDIT=1 only with explicit approval.`,
      );
    }

    const writtenContent = collectWrittenContent(args);

    // 2. Block hardcoded API keys / secrets (skip .env.example placeholder template)
    if (baseName !== ".env.example") {
      for (const secret of SECRET_PATTERNS) {
        if (secret.regex.test(writtenContent)) {
          emitDecision(
            "deny",
            `[HARNESS PreToolUse] Potential hardcoded secret detected (${secret.label}) in "${baseName}". Use environment variables instead.`,
          );
        }
      }
    }

    // 3. Ban Satori / node-canvas / Sharp SVG <text> inside apps/render-service/
    if (/(?:^|\/)apps\/render-service\//.test(normalizedPath)) {
      for (const banned of BANNED_RENDER_ENGINE_PATTERNS) {
        if (banned.regex.test(writtenContent)) {
          emitDecision(
            "deny",
            `[HARNESS PreToolUse] Banned Bangla/card render engine (${banned.label}) inside apps/render-service/. Use Dockerized Linux Playwright Chromium + HarfBuzz only.`,
          );
        }
      }
    }

    emitDecision("allow");
  }

  emitDecision("allow");
}

main();
