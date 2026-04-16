import path from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { promises as fs } from "node:fs";

import type { AgentFamily, ScoutOutput } from "../../types/arena";

type JsonSchema = Record<string, unknown>;

export interface CodexAgentArtifact {
  promptPath: string;
  stdoutPath: string;
  stderrPath: string;
  outputPath: string;
}

export interface CodexAgentExecution<T> {
  result: T;
  threadId: string | null;
  artifacts: CodexAgentArtifact;
  stdout: string;
  stderr: string;
}

export interface SpecialistAgentResult {
  outcome: "confirmed" | "no-finding";
  title: string | null;
  severity: "medium" | "high" | "critical" | null;
  confidence: number | null;
  summary: string | null;
  capability: string | null;
  files: string[];
  candidateFiles: string[];
  hypothesis: string;
  noFindingReason: string | null;
  codeEvidence: {
    summary: string;
    file: string;
    snippet: string;
  } | null;
  proofScript: string | null;
  repairGoal: string | null;
  regressionGoal: string | null;
}

export interface BlueAgentResult {
  summary: string;
  patchApproach: string;
  changedFiles: string[];
  regressionTestPath: string;
  regressionTestName: string;
}

export interface ProofRepairResult {
  proofScript: string;
}

interface RunStructuredAgentOptions {
  label: string;
  model: string;
  reasoningEffort: "low" | "medium";
  prompt: string;
  schema: JsonSchema;
  cwd: string;
  sandbox: "read-only" | "workspace-write";
  addDirs?: string[];
  timeoutMs: number;
  artifactDir: string;
}

const SCOUT_MODEL = process.env.ARENA_SCOUT_MODEL ?? "gpt-5.4-mini";
const SPECIALIST_MODEL = process.env.ARENA_SPECIALIST_MODEL ?? "gpt-5.4-mini";
const BLUE_MODEL = process.env.ARENA_BLUE_MODEL ?? "gpt-5.4";

const scoutSchema: JsonSchema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  type: "object",
  additionalProperties: false,
  required: [
    "generatedAt",
    "target",
    "repoPath",
    "routesOrFeatures",
    "riskAreas",
    "recommendedAgentFamilies",
    "candidateFilesByFamily",
  ],
  properties: {
    generatedAt: { type: "string" },
    target: { type: "string" },
    repoPath: { type: "string" },
    routesOrFeatures: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "title", "category", "files", "signals"],
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          category: { type: "string" },
          files: { type: "array", items: { type: "string" } },
          signals: { type: "array", items: { type: "string" } },
        },
      },
    },
    riskAreas: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "title", "family", "reason", "files"],
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          family: {
            type: "string",
            enum: [
              "TrustBoundaryAgent",
              "AuthorizationAgent",
              "IdentityFlowAgent",
            ],
          },
          reason: { type: "string" },
          files: { type: "array", items: { type: "string" } },
        },
      },
    },
    recommendedAgentFamilies: {
      type: "array",
      items: {
        type: "string",
        enum: [
          "TrustBoundaryAgent",
          "AuthorizationAgent",
          "IdentityFlowAgent",
        ],
      },
    },
    candidateFilesByFamily: {
      type: "object",
      additionalProperties: false,
      required: [
        "TrustBoundaryAgent",
        "AuthorizationAgent",
        "IdentityFlowAgent",
      ],
      properties: {
        TrustBoundaryAgent: {
          type: "array",
          items: { type: "string" },
        },
        AuthorizationAgent: {
          type: "array",
          items: { type: "string" },
        },
        IdentityFlowAgent: {
          type: "array",
          items: { type: "string" },
        },
      },
    },
  },
};

const specialistSchema: JsonSchema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  type: "object",
  additionalProperties: false,
  required: [
    "outcome",
    "title",
    "severity",
    "confidence",
    "summary",
    "capability",
    "files",
    "candidateFiles",
    "hypothesis",
    "noFindingReason",
    "codeEvidence",
    "proofScript",
    "repairGoal",
    "regressionGoal",
  ],
  properties: {
    outcome: {
      type: "string",
      enum: ["confirmed", "no-finding"],
    },
    title: { type: ["string", "null"] },
    severity: {
      type: ["string", "null"],
      enum: ["medium", "high", "critical", null],
    },
    confidence: { type: ["number", "null"] },
    summary: { type: ["string", "null"] },
    capability: { type: ["string", "null"] },
    files: { type: "array", items: { type: "string" } },
    candidateFiles: { type: "array", items: { type: "string" } },
    hypothesis: { type: "string" },
    noFindingReason: { type: ["string", "null"] },
    codeEvidence: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["summary", "file", "snippet"],
      properties: {
        summary: { type: "string" },
        file: { type: "string" },
        snippet: { type: "string" },
      },
    },
    proofScript: { type: ["string", "null"] },
    repairGoal: { type: ["string", "null"] },
    regressionGoal: { type: ["string", "null"] },
  },
};

const blueSchema: JsonSchema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  type: "object",
  additionalProperties: false,
  required: [
    "summary",
    "patchApproach",
    "changedFiles",
    "regressionTestPath",
    "regressionTestName",
  ],
  properties: {
    summary: { type: "string" },
    patchApproach: { type: "string" },
    changedFiles: {
      type: "array",
      items: { type: "string" },
    },
    regressionTestPath: { type: "string" },
    regressionTestName: { type: "string" },
  },
};

const proofRepairSchema: JsonSchema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  type: "object",
  additionalProperties: false,
  required: ["proofScript"],
  properties: {
    proofScript: { type: "string" },
  },
};

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function normalizeFamilyDescription(family: AgentFamily) {
  switch (family) {
    case "TrustBoundaryAgent":
      return "trust boundaries in cart, order, checkout, or payment logic";
    case "AuthorizationAgent":
      return "authorization, admin-only access, and user-owned resource boundaries";
    case "IdentityFlowAgent":
      return "identity, account recovery, tokens, reset, and session flows";
  }
}

function specialistPrompt(
  family: AgentFamily,
  repoPath: string,
  candidateFiles: string[],
  scout: ScoutOutput,
) {
  const relevantRiskAreas = scout.riskAreas
    .filter((risk) => risk.family === family)
    .map((risk) => `- ${risk.title}: ${risk.reason} (${risk.files.join(", ")})`)
    .join("\n");

  return [
    `You are ${family}, a real Codex specialist agent operating inside the target repo at ${repoPath}.`,
    "You are read-only for production code.",
    "",
    "Mission:",
    `- Inspect ${normalizeFamilyDescription(family)}.`,
    `- Start with these scout-assigned candidate files: ${candidateFiles.join(", ") || "(none supplied)"}.`,
    "- You may read directly related neighboring files if needed, but stay focused.",
    "- Produce a confirmed finding only if you can support it with concrete code evidence and a deterministic local proof script.",
    "- If you cannot prove a real issue from the current repo state, return outcome=no-finding.",
    "",
    "Proof requirements when outcome=confirmed:",
    "- The proof must be plain TypeScript code only, not fenced markdown.",
    '- The proof must import and use the local repo code under src/. Use import paths like "TARGET_REPO/src/cart.js" and "TARGET_REPO/src/state.js"; the orchestrator will rewrite TARGET_REPO to the correct relative path.',
    "- The proof must reset any in-memory lab state before asserting behavior.",
    "- The proof must exit successfully only if the exploit is real in the current repo state.",
    "- The proof must not invent endpoints or outputs that are not in the code.",
    "",
    "Finding requirements when outcome=confirmed:",
    "- Include a concise title, severity, confidence, summary, capability, repairGoal, and regressionGoal.",
    "- Include codeEvidence with a real repo-relative file and a short exact snippet from that file.",
    "- Include files as repo-relative paths tied to the issue.",
    "",
    "Finding requirements when outcome=no-finding:",
    "- Keep hypothesis filled in with the best attack hypothesis you tested.",
    "- Set the nullable finding fields to null.",
    "- Explain why the issue could not be confirmed in noFindingReason.",
    "",
    "Hard rules:",
    "- Do not report a vulnerability just because the seeded lab historically had one.",
    "- Do not write files or change code.",
    "- Do not hardcode exploit results.",
    "",
    "Scout assignment:",
    `- Candidate files: ${candidateFiles.join(", ") || "(none supplied)"}`,
    relevantRiskAreas || "- No additional scout reasons were supplied.",
  ].join("\n");
}

function scoutPrompt(repoPath: string) {
  return [
    `You are Scout, a real Codex recon agent inspecting the target repo at ${repoPath}.`,
    "Read the repo and produce a structured attack surface map.",
    "",
    "Focus your read pass on this seeded lab file set first:",
    "- src/cart.ts",
    "- src/users.ts",
    "- src/admin.ts",
    "- src/reset.ts",
    "- src/state.ts",
    "- src/types.ts",
    "- tests/smoke.spec.ts",
    "",
    "Focus on these capability families only:",
    "- TrustBoundaryAgent for money, order, cart, checkout, payment, or pricing trust boundaries",
    "- AuthorizationAgent for auth middleware, role checks, admin-only routes, and user-owned resource access",
    "- IdentityFlowAgent for reset, session, token, login, and account recovery flows",
    "",
    "Output rules:",
    "- Recommend only families that the current repo actually justifies.",
    "- Include repo-relative file paths only.",
    "- routesOrFeatures should capture meaningful surfaces, not every file.",
    "- riskAreas should explain why a family is worth dispatching.",
    "- If a family is not justified, leave its candidate file list empty and do not recommend it.",
    "- Do not invent vulnerabilities or proof outcomes.",
    "",
    "The target repo is a deterministic local lab. The output must reflect what is in code now, not what you expect from prior runs.",
  ].join("\n");
}

function bluePrompt(
  repoPath: string,
  finding: {
    id: string;
    title: string;
    family: AgentFamily;
    summary: string;
    files: string[];
    repairGoal: string;
    regressionGoal: string;
    testPath: string;
  },
) {
  return [
    `You are BlueTeamWorker for finding ${finding.id} inside the target repo at ${repoPath}.`,
    "You are a real Codex repair agent with workspace-write access to the target repo.",
    "",
    "Mission:",
    "- Patch the real source code to block the confirmed finding.",
    `- Add exactly one regression test at ${finding.testPath}.`,
    "- Keep the change scoped to the supplied finding.",
    "- Do not run the full target suite yourself; the orchestrator will run the shared test/build gate after the repair wave.",
    "- The target repo uses strict TypeScript. Your patch must stay compatible with both `npm run build` and `npm test`.",
    "",
    "Scope constraints:",
    `- Finding title: ${finding.title}`,
    `- Finding family: ${finding.family}`,
    `- Summary: ${finding.summary}`,
    `- Candidate source files: ${finding.files.join(", ")}`,
    `- Repair goal: ${finding.repairGoal}`,
    `- Regression goal: ${finding.regressionGoal}`,
    `- Prefer patching the first source file in the list unless the fix truly requires an additional source file.`,
    "- Prefer explicit typed code and trusted server-side derivation over broad casts or catch-all `Record<string, unknown>` checks.",
    "- If the dangerous input is already absent from the TypeScript API type, remove or ignore that server-side field usage rather than adding type-unsafe runtime guards.",
    "- Other Blue workers may edit different files in parallel. Do not revert unrelated changes.",
    "- Do not edit unrelated docs, UI files, or package metadata.",
    "- Do not change artifacts outside the target repo.",
    "",
    "Response requirements:",
    "- Report the repo-relative files you changed.",
    "- Report the exact regression test path and a human-readable test name.",
    "- Summarize the patch approach briefly and concretely.",
  ].join("\n");
}

function proofRepairPrompt(input: {
  family: AgentFamily;
  title: string;
  repoPath: string;
  proofScript: string;
  errorOutput: string;
}) {
  return [
    `You are a ProofRepairAgent helping ${input.family} for finding "${input.title}" inside ${input.repoPath}.`,
    "A specialist already discovered the issue, but its first proof script failed for a mechanical reason.",
    "",
    "Task:",
    "- Return a corrected proof script only.",
    '- Use import paths like "TARGET_REPO/src/cart.js" and "TARGET_REPO/src/state.js"; the orchestrator will rewrite TARGET_REPO to the correct relative path.',
    "- Keep the exploit intent the same.",
    "- The script must be valid TypeScript and runnable with tsx.",
    "- Do not add markdown fences.",
    "",
    "Original proof script:",
    input.proofScript,
    "",
    "Execution error:",
    input.errorOutput,
  ].join("\n");
}

async function ensureParent(filePath: string) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
}

function normalizeAddDirs(addDirs: string[] | undefined) {
  return [...new Set((addDirs ?? []).map((entry) => path.resolve(entry)))];
}

async function runStructuredAgent<T>(
  options: RunStructuredAgentOptions,
): Promise<CodexAgentExecution<T>> {
  await fs.mkdir(options.artifactDir, { recursive: true });

  const slug = slugify(options.label);
  const schemaPath = path.join(options.artifactDir, `${slug}.schema.json`);
  const promptPath = path.join(options.artifactDir, `${slug}.prompt.md`);
  const stdoutPath = path.join(options.artifactDir, `${slug}.stdout.jsonl`);
  const stderrPath = path.join(options.artifactDir, `${slug}.stderr.log`);
  const outputPath = path.join(options.artifactDir, `${slug}.output.json`);

  await Promise.all([
    fs.writeFile(schemaPath, JSON.stringify(options.schema, null, 2), "utf8"),
    fs.writeFile(promptPath, options.prompt, "utf8"),
  ]);

  const args = [
    "exec",
    "--skip-git-repo-check",
    "--ephemeral",
    "--json",
    "--color",
    "never",
    "-m",
    options.model,
    "-c",
    `model_reasoning_effort="${options.reasoningEffort}"`,
    "-s",
    options.sandbox,
    "-C",
    options.cwd,
    "--output-schema",
    schemaPath,
    "-o",
    outputPath,
  ];

  for (const dir of normalizeAddDirs(options.addDirs)) {
    args.push("--add-dir", dir);
  }

  args.push(options.prompt);

  await ensureParent(stdoutPath);
  const child = spawn("codex", args, {
    cwd: options.cwd,
    env: {
      ...process.env,
      FORCE_COLOR: "0",
      NO_COLOR: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const stdoutLines: string[] = [];
  const stderrLines: string[] = [];
  let threadId: string | null = null;

  const stdoutInterface = createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  stdoutInterface.on("line", (line) => {
    stdoutLines.push(line);
    try {
      const parsed = JSON.parse(line) as {
        type?: string;
        thread_id?: string;
      };
      if (parsed.type === "thread.started" && typeof parsed.thread_id === "string") {
        threadId = parsed.thread_id;
      }
    } catch {
      // Leave the raw line in the transcript for debugging.
    }
  });

  const stderrInterface = createInterface({
    input: child.stderr,
    crlfDelay: Infinity,
  });
  stderrInterface.on("line", (line) => {
    stderrLines.push(line);
  });

  const exitCode = await new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`Codex agent timed out after ${options.timeoutMs}ms: ${options.label}`));
    }, options.timeoutMs);

    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code ?? 1);
    });
  });

  const stdout = stdoutLines.join("\n");
  const stderr = stderrLines.join("\n");

  await Promise.all([
    fs.writeFile(stdoutPath, stdout, "utf8"),
    fs.writeFile(stderrPath, stderr, "utf8"),
  ]);

  if (exitCode !== 0) {
    throw new Error(
      `Codex agent failed (${options.label}) with exit code ${exitCode}.\n${stderr || stdout || "No agent output was captured."}`,
    );
  }

  const payload = await fs.readFile(outputPath, "utf8");
  const result = JSON.parse(payload) as T;
  return {
    result,
    threadId,
    artifacts: {
      promptPath,
      stdoutPath,
      stderrPath,
      outputPath,
    },
    stdout,
    stderr,
  };
}

export async function runScoutCodexAgent(
  repoPath: string,
  artifactDir: string,
) {
  return runStructuredAgent<ScoutOutput>({
    label: "scout-agent",
    model: SCOUT_MODEL,
    reasoningEffort: "low",
    prompt: scoutPrompt(repoPath),
    schema: scoutSchema,
    cwd: repoPath,
    sandbox: "read-only",
    timeoutMs: 180_000,
    artifactDir,
  });
}

export async function runSpecialistCodexAgent(
  family: AgentFamily,
  repoPath: string,
  candidateFiles: string[],
  scout: ScoutOutput,
  artifactDir: string,
) {
  return runStructuredAgent<SpecialistAgentResult>({
    label: `${family}-specialist`,
    model: SPECIALIST_MODEL,
    reasoningEffort: "low",
    prompt: specialistPrompt(family, repoPath, candidateFiles, scout),
    schema: specialistSchema,
    cwd: repoPath,
    sandbox: "read-only",
    timeoutMs: 240_000,
    artifactDir,
  });
}

export async function runBlueCodexAgent(
  repoPath: string,
  finding: {
    id: string;
    title: string;
    family: AgentFamily;
    summary: string;
    files: string[];
    repairGoal: string;
    regressionGoal: string;
    testPath: string;
  },
  artifactDir: string,
) {
  return runStructuredAgent<BlueAgentResult>({
    label: `${finding.id}-blue`,
    model: BLUE_MODEL,
    reasoningEffort: "medium",
    prompt: bluePrompt(repoPath, finding),
    schema: blueSchema,
    cwd: repoPath,
    sandbox: "workspace-write",
    timeoutMs: 300_000,
    artifactDir,
  });
}

export async function runProofRepairCodexAgent(
  input: {
    family: AgentFamily;
    title: string;
    repoPath: string;
    proofScript: string;
    errorOutput: string;
  },
  artifactDir: string,
) {
  return runStructuredAgent<ProofRepairResult>({
    label: `${input.family}-${input.title}-proof-repair`,
    model: SPECIALIST_MODEL,
    reasoningEffort: "low",
    prompt: proofRepairPrompt(input),
    schema: proofRepairSchema,
    cwd: input.repoPath,
    sandbox: "read-only",
    timeoutMs: 120_000,
    artifactDir,
  });
}
