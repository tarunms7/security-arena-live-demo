import path from "node:path";
import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { promises as fs } from "node:fs";

import {
  runBlueCodexAgent,
  runProofRepairCodexAgent,
  runScoutCodexAgent,
  runSpecialistCodexAgent,
} from "./codexRunner";
import type {
  AgentFamily,
  AgentRun,
  ArenaChain,
  ArenaEvent,
  ArenaSnapshot,
  ArtifactKind,
  ChainId,
  ChainStatus,
  CodeEvidence,
  Finding,
  PatchArtifact,
  ScoutCandidateMap,
  ScoutOutput,
  SecurityState,
  VerificationResult,
} from "../../types/arena";

const execFile = promisify(execFileCallback);

const ROOT_DIR = process.cwd();
const TARGET_REPO_PATH = path.resolve(ROOT_DIR, "lab/raid-shop");
const TARGET_REPO_RELATIVE = "lab/raid-shop";
const ARTIFACT_ROOT = path.resolve(ROOT_DIR, "artifacts/current-run");
const BASELINE_PATH = path.resolve(ROOT_DIR, "artifacts/baseline/raid-shop.json");
const FAMILY_ORDER: AgentFamily[] = [
  "TrustBoundaryAgent",
  "AuthorizationAgent",
  "IdentityFlowAgent",
];
const OVERVIEW_EVENT_LIMIT = 200;
const FAMILY_ORDER_INDEX = new Map(
  FAMILY_ORDER.map((family, index) => [family, index]),
);

type ArenaAction = "red" | "blue" | "verify" | "full";

interface OverviewPayload {
  snapshot: ArenaSnapshot;
  events: ArenaEvent[];
}

interface OverviewOptions {
  source?: "memory" | "disk";
}

interface RunContext {
  runId: string;
  mode: ArenaAction;
}

interface BaselineManifest {
  capturedAt: string;
  files: Array<{
    relativePath: string;
    content: string;
  }>;
}

interface RuntimeState {
  snapshot: ArenaSnapshot;
  events: ArenaEvent[];
  nextEventNumber: number;
  nextRunNumber: number;
  subscribers: Set<(event: ArenaEvent) => void>;
  busy: boolean;
  baseline: BaselineManifest | null;
}

const runtime: RuntimeState = {
  snapshot: createSnapshot(),
  events: [],
  nextEventNumber: 1,
  nextRunNumber: 1,
  subscribers: new Set(),
  busy: false,
  baseline: null,
};

let bootstrapPromise: Promise<void> | null = null;
let persistQueue: Promise<void> = Promise.resolve();

function createSnapshot(): ArenaSnapshot {
  return {
    securityState: "idle",
    stageLabel: "Preparing the local arena.",
    runBusy: false,
    canRunRed: true,
    canRunBlue: false,
    canRunVerify: false,
    canReset: true,
    timerStartedAt: null,
    survivalMs: null,
    lastRunId: null,
    prUrl: null,
    artifactDirectory: relativeArtifactPath(),
    artifacts: [],
    chains: defaultChains(),
    orders: [],
    scout: null,
    agents: [],
    findings: [],
    patches: [],
    verification: [],
    reportSummary: "The arena will launch real Codex agents for Scout, Red, Blue, and verification.",
    targetSummary: defaultTargetSummary(),
  };
}

function defaultTargetSummary(): ArenaSnapshot["targetSummary"] {
  return {
    name: "Raid Shop",
    repoPath: TARGET_REPO_RELATIVE,
    languages: ["TypeScript"],
    attackSurface: ["src/cart.ts", "src/users.ts", "src/reset.ts", "src/admin.ts"],
    seededForDemo: true,
    attackerUser: "attacker@raid.local",
    adminUser: "admin@raid.local",
    resetModel: "Seeded vulnerable lab restored from artifacts/baseline/raid-shop.json.",
  };
}

function defaultChains(filesByFamily?: ScoutCandidateMap): ArenaChain[] {
  const defaults: ScoutCandidateMap = filesByFamily ?? {
    TrustBoundaryAgent: ["src/cart.ts"],
    AuthorizationAgent: ["src/users.ts", "src/admin.ts"],
    IdentityFlowAgent: ["src/reset.ts"],
  };

  return FAMILY_ORDER.map((family) => ({
    id: family,
    title:
      family === "TrustBoundaryAgent"
        ? "Trust boundary"
        : family === "AuthorizationAgent"
          ? "Authorization"
          : "Identity flow",
    subtitle:
      family === "TrustBoundaryAgent"
        ? "Cart, checkout, and pricing boundary"
        : family === "AuthorizationAgent"
          ? "User ownership and admin gating"
          : "Password reset and session recovery",
    impact:
      family === "TrustBoundaryAgent"
        ? "Price or order trust violations"
        : family === "AuthorizationAgent"
          ? "Cross-user or admin-only access"
          : "Predictable or replayable recovery tokens",
    status: "idle",
    files: defaults[family],
  }));
}

function toPosix(filePath: string) {
  return filePath.split(path.sep).join(path.posix.sep);
}

function relativeArtifactPath(...segments: string[]) {
  return toPosix(path.posix.join("artifacts/current-run", ...segments));
}

function absoluteArtifactPath(...segments: string[]) {
  return path.resolve(ARTIFACT_ROOT, ...segments);
}

function nextRunId() {
  const id = `run_${String(runtime.nextRunNumber).padStart(3, "0")}`;
  runtime.nextRunNumber += 1;
  return id;
}

function nextEventId() {
  const id = `event_${String(runtime.nextEventNumber).padStart(4, "0")}`;
  runtime.nextEventNumber += 1;
  return id;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function appendArtifact(kind: ArtifactKind, label: string, relativePath: string) {
  runtime.snapshot.artifacts = [
    ...runtime.snapshot.artifacts,
    {
      kind,
      label,
      relativePath,
      updatedAt: new Date().toISOString(),
    },
  ];
}

function publishEvent(partial: Omit<ArenaEvent, "id" | "timestamp"> & { timestamp?: string }) {
  const event: ArenaEvent = {
    ...partial,
    id: nextEventId(),
    timestamp: partial.timestamp ?? new Date().toISOString(),
    snapshot: partial.snapshot ? clone(partial.snapshot) : clone(runtime.snapshot),
  };
  runtime.events.push(event);
  for (const subscriber of runtime.subscribers) {
    try {
      subscriber(clone(event));
    } catch {
      // Subscribers should not break the orchestrator.
    }
  }
  void schedulePersistence();
  return event;
}

function updateSnapshot(partial: Partial<ArenaSnapshot>) {
  runtime.snapshot = {
    ...runtime.snapshot,
    ...partial,
  };
  void schedulePersistence(false);
}

function familyTitle(family: AgentFamily) {
  switch (family) {
    case "TrustBoundaryAgent":
      return "Trust boundary specialist";
    case "AuthorizationAgent":
      return "Authorization specialist";
    case "IdentityFlowAgent":
      return "Identity flow specialist";
  }
}

function agentSummary(family: AgentFamily, files: string[]) {
  switch (family) {
    case "TrustBoundaryAgent":
      return `Real Codex agent inspecting cart and checkout trust boundaries in ${files.join(", ")}.`;
    case "AuthorizationAgent":
      return `Real Codex agent inspecting ownership and role checks in ${files.join(", ")}.`;
    case "IdentityFlowAgent":
      return `Real Codex agent inspecting reset and token flows in ${files.join(", ")}.`;
  }
}

function buildScoutFiles(scout: ScoutOutput | null): ScoutCandidateMap {
  return scout?.candidateFilesByFamily ?? {
    TrustBoundaryAgent: ["src/cart.ts"],
    AuthorizationAgent: ["src/users.ts", "src/admin.ts"],
    IdentityFlowAgent: ["src/reset.ts"],
  };
}

function chainStatusForFamily(family: AgentFamily): ChainStatus {
  const finding = runtime.snapshot.findings.find((entry) => entry.family === family);
  if (finding?.verificationStatus === "blocked") {
    return "blocked";
  }
  if (finding?.verificationStatus === "still-exploitable") {
    return "compromised";
  }
  if (runtime.snapshot.patches.some((patch) => patch.findingId === finding?.id)) {
    return "patched";
  }
  const agent = runtime.snapshot.agents.find((entry) => entry.family === family);
  if (agent?.status === "running") {
    return "attacking";
  }
  if (agent?.status === "confirmed") {
    return "compromised";
  }
  if (agent?.status === "repairing") {
    return "repairing";
  }
  if (runtime.snapshot.scout?.recommendedAgentFamilies.includes(family)) {
    return "armed";
  }
  return "idle";
}

function updateChainsFromScout(scout: ScoutOutput | null) {
  const filesByFamily = buildScoutFiles(scout);
  runtime.snapshot.chains = FAMILY_ORDER.map((family) => ({
    ...defaultChains(filesByFamily).find((chain) => chain.id === family)!,
    status: chainStatusForFamily(family),
  }));
}

function updateChainStatus(family: AgentFamily, status: ChainStatus) {
  runtime.snapshot.chains = runtime.snapshot.chains.map((chain) =>
    chain.id === family ? { ...chain, status } : chain,
  );
}

async function ensureDirectories() {
  await Promise.all([
    fs.mkdir(ARTIFACT_ROOT, { recursive: true }),
    fs.mkdir(absoluteArtifactPath("agents"), { recursive: true }),
    fs.mkdir(absoluteArtifactPath("contracts"), { recursive: true }),
    fs.mkdir(absoluteArtifactPath("findings"), { recursive: true }),
    fs.mkdir(absoluteArtifactPath("proofs"), { recursive: true }),
    fs.mkdir(absoluteArtifactPath("repairs"), { recursive: true }),
    fs.mkdir(absoluteArtifactPath("scout"), { recursive: true }),
    fs.mkdir(absoluteArtifactPath("verification"), { recursive: true }),
  ]);
}

async function persistSnapshot() {
  await ensureDirectories();
  await fs.writeFile(
    absoluteArtifactPath("snapshot.json"),
    JSON.stringify(runtime.snapshot, null, 2),
    "utf8",
  );
}

async function persistTimeline() {
  await ensureDirectories();
  await fs.writeFile(
    absoluteArtifactPath("timeline.json"),
    JSON.stringify(runtime.events, null, 2),
    "utf8",
  );
}

function schedulePersistence(includeTimeline = true) {
  persistQueue = persistQueue
    .catch(() => undefined)
    .then(async () => {
      await persistSnapshot();
      if (includeTimeline) {
        await persistTimeline();
      }
    });
  return persistQueue;
}

async function loadBaseline(): Promise<BaselineManifest> {
  const content = await fs.readFile(BASELINE_PATH, "utf8");
  return JSON.parse(content) as BaselineManifest;
}

async function readPersistedJson<T>(filePath: string) {
  try {
    const content = await fs.readFile(filePath, "utf8");
    return JSON.parse(content) as T;
  } catch {
    return null;
  }
}

async function readFreshOverview(options: { limit?: number | null } = {}): Promise<OverviewPayload | null> {
  await ensureDirectories();
  const [persistedSnapshot, persistedTimeline] = await Promise.all([
    readPersistedJson<ArenaSnapshot>(absoluteArtifactPath("snapshot.json")),
    readPersistedJson<ArenaEvent[]>(absoluteArtifactPath("timeline.json")),
  ]);

  if (!persistedSnapshot && !persistedTimeline) {
    return null;
  }

  const limit = options.limit === undefined ? OVERVIEW_EVENT_LIMIT : options.limit;
  const timeline = persistedTimeline ?? runtime.events;

  return {
    snapshot: clone(persistedSnapshot ?? runtime.snapshot),
    events: (limit == null ? timeline : timeline.slice(-limit)).map((event) => clone(event)),
  };
}

function syncRuntimeFromOverview(overview: OverviewPayload) {
  const lastEventId = overview.events.at(-1)?.id;
  const lastRunId = overview.snapshot.lastRunId;
  const nextEventNumberFromDisk = lastEventId?.startsWith("event_")
    ? Number.parseInt(lastEventId.replace("event_", ""), 10) + 1
    : runtime.nextEventNumber;
  const nextRunNumberFromDisk = lastRunId?.startsWith("run_")
    ? Number.parseInt(lastRunId.replace("run_", ""), 10) + 1
    : runtime.nextRunNumber;

  runtime.snapshot = clone(overview.snapshot);
  runtime.events = overview.events.map((event) => clone(event));
  runtime.nextEventNumber = Number.isFinite(nextEventNumberFromDisk)
    ? nextEventNumberFromDisk
    : runtime.nextEventNumber;
  runtime.nextRunNumber = Number.isFinite(nextRunNumberFromDisk)
    ? nextRunNumberFromDisk
    : runtime.nextRunNumber;
  runtime.busy = overview.snapshot.runBusy;
}

async function ensureInitialized() {
  if (bootstrapPromise) {
    return bootstrapPromise;
  }

  bootstrapPromise = (async () => {
    runtime.baseline = await loadBaseline();
    await ensureDirectories();
    const persistedSnapshot = await readPersistedJson<ArenaSnapshot>(absoluteArtifactPath("snapshot.json"));
    if (persistedSnapshot) {
      runtime.snapshot = persistedSnapshot;
    } else {
      await persistSnapshot();
    }

    const persistedTimeline = await readPersistedJson<ArenaEvent[]>(absoluteArtifactPath("timeline.json"));
    if (persistedTimeline) {
      runtime.events = persistedTimeline;
      runtime.nextEventNumber = persistedTimeline.length + 1;
    } else {
      await persistTimeline();
    }
  })();

  return bootstrapPromise;
}

async function wipeCurrentRunArtifacts() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await fs.rm(ARTIFACT_ROOT, {
        recursive: true,
        force: true,
        maxRetries: 4,
        retryDelay: 120,
      });
      break;
    } catch (error) {
      const code =
        error instanceof Error && "code" in error
          ? String((error as NodeJS.ErrnoException).code)
          : null;
      if (code !== "ENOTEMPTY" && code !== "EBUSY") {
        throw error;
      }
      await sleep(160 * (attempt + 1));
    }
  }
  await ensureDirectories();
}

async function walkRelativeFiles(baseDir: string) {
  const results: string[] = [];

  async function visit(relativeDir: string) {
    const absoluteDir = path.join(baseDir, relativeDir);
    try {
      const entries = await fs.readdir(absoluteDir, {
        withFileTypes: true,
      });
      for (const entry of entries) {
        const nextRelative = path.posix.join(relativeDir, entry.name);
        const nextAbsolute = path.join(baseDir, nextRelative);
        if (entry.isDirectory()) {
          await visit(nextRelative);
        } else if (entry.isFile()) {
          results.push(toPosix(nextRelative));
        } else if (entry.isSymbolicLink()) {
          const stats = await fs.stat(nextAbsolute);
          if (stats.isFile()) {
            results.push(toPosix(nextRelative));
          }
        }
      }
    } catch {
      return;
    }
  }

  await visit("");
  return results;
}

async function restoreSeededState() {
  await ensureInitialized();
  if (!runtime.baseline) {
    throw new Error("Baseline manifest is not available.");
  }

  const baselineFiles = new Set(runtime.baseline.files.map((entry) => entry.relativePath));
  const currentFiles = (await walkRelativeFiles(TARGET_REPO_PATH)).filter(
    (entry) => entry.startsWith("src/") || entry.startsWith("tests/"),
  );

  for (const relativePath of currentFiles) {
    if (!baselineFiles.has(relativePath)) {
      await fs.rm(path.join(TARGET_REPO_PATH, relativePath), { force: true });
    }
  }

  for (const file of runtime.baseline.files) {
    const absolutePath = path.join(TARGET_REPO_PATH, file.relativePath);
    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, file.content, "utf8");
  }

  await wipeCurrentRunArtifacts();
  runtime.events = [];
  runtime.snapshot = createSnapshot();
  updateChainsFromScout(null);
  publishEvent({
    type: "arena.reset",
    summary: "Seeded vulnerable state restored in the target repo.",
    status: "idle",
  });
  await persistSnapshot();
  await persistTimeline();
}

async function runCommand(command: string, args: string[], cwd: string) {
  try {
    const { stdout, stderr } = await execFile(command, args, {
      cwd,
      maxBuffer: 20 * 1024 * 1024,
    });
    return {
      ok: true,
      output: `${stdout}${stderr}`.trim(),
    };
  } catch (error) {
    const stdout =
      error instanceof Error && "stdout" in error
        ? String((error as { stdout?: unknown }).stdout ?? "")
        : "";
    const stderr =
      error instanceof Error && "stderr" in error
        ? String((error as { stderr?: unknown }).stderr ?? "")
        : "";
    return {
      ok: false,
      output: `${stdout}${stderr}`.trim(),
    };
  }
}

async function runProofScript(proofPath: string) {
  return runCommand(
    path.resolve(ROOT_DIR, "node_modules/.bin/tsx"),
    [proofPath],
    ROOT_DIR,
  );
}

async function readTargetFile(relativePath: string) {
  return fs.readFile(path.join(TARGET_REPO_PATH, relativePath), "utf8");
}

function sanitizeFiles(files: string[]) {
  return [...new Set(files.map((entry) => toPosix(entry.trim())).filter(Boolean))];
}

async function fileExistsInTarget(relativePath: string) {
  try {
    await fs.access(path.join(TARGET_REPO_PATH, relativePath));
    return true;
  } catch {
    return false;
  }
}

async function sanitizeScoutOutput(rawScout: ScoutOutput): Promise<ScoutOutput> {
  const candidateFilesByFamily: ScoutCandidateMap = {
    TrustBoundaryAgent: [],
    AuthorizationAgent: [],
    IdentityFlowAgent: [],
  };

  for (const family of FAMILY_ORDER) {
    for (const file of sanitizeFiles(rawScout.candidateFilesByFamily?.[family] ?? [])) {
      if (await fileExistsInTarget(file)) {
        candidateFilesByFamily[family].push(file);
      }
    }
  }

  const recommendedAgentFamilies = FAMILY_ORDER.filter(
    (family) =>
      rawScout.recommendedAgentFamilies.includes(family) &&
      candidateFilesByFamily[family].length > 0,
  );

  const featureFiles = new Set(Object.values(candidateFilesByFamily).flat());
  const routesOrFeatures = rawScout.routesOrFeatures
    .map((feature) => ({
      ...feature,
      files: sanitizeFiles(feature.files).filter((file) => featureFiles.has(file)),
      signals: [...new Set(feature.signals.filter(Boolean))],
    }))
    .filter((feature) => feature.files.length > 0);

  const riskAreas = rawScout.riskAreas
    .filter((risk) => FAMILY_ORDER.includes(risk.family))
    .map((risk) => ({
      ...risk,
      files: sanitizeFiles(risk.files).filter((file) => featureFiles.has(file)),
    }))
    .filter((risk) => risk.files.length > 0);

  return {
    generatedAt: new Date().toISOString(),
    target: rawScout.target || "Raid Shop",
    repoPath: TARGET_REPO_RELATIVE,
    routesOrFeatures,
    riskAreas,
    recommendedAgentFamilies,
    candidateFilesByFamily,
  };
}

function findingIdFor(family: AgentFamily, title: string) {
  return `${family.replace("Agent", "").replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()}-${slugify(title)}`;
}

function proofScriptPathFor(family: AgentFamily, title: string) {
  return absoluteArtifactPath("proofs", `${slugify(title)}-${slugify(family)}.ts`);
}

function proofScriptRelativePath(family: AgentFamily, title: string) {
  return relativeArtifactPath("proofs", `${slugify(title)}-${slugify(family)}.ts`);
}

function normalizeProofScript(script: string, proofAbsolutePath: string) {
  const repoRootRelative = toPosix(path.relative(path.dirname(proofAbsolutePath), TARGET_REPO_PATH));
  return `${script
    .trim()
    .replace(/(["'])TARGET_REPO\/src\//g, `$1${repoRootRelative}/src/`)
    .replace(/(["'])\.\/src\//g, `$1${repoRootRelative}/src/`)
    .replace(/(["'])src\//g, `$1${repoRootRelative}/src/`)}\n`;
}

async function appendAgentArtifacts(
  label: string,
  files: {
    promptPath: string;
    stdoutPath: string;
    outputPath: string;
  },
) {
  appendArtifact("agent", `${label} prompt`, relativeArtifactPath("agents", path.basename(files.promptPath)));
  appendArtifact("agent", `${label} log`, relativeArtifactPath("agents", path.basename(files.stdoutPath)));
  appendArtifact("agent", `${label} output`, relativeArtifactPath("agents", path.basename(files.outputPath)));
}

function findingMarkdown(
  finding: Finding,
  proofOutput: string,
  proofSucceeded: boolean,
  stderrPath: string,
) {
  const evidence = finding.evidence as CodeEvidence;
  return [
    `# ${finding.title}`,
    "",
    `- Finding id: \`${finding.id}\``,
    `- Family: \`${finding.family}\``,
    `- Severity: \`${finding.severity}\``,
    `- Confidence: ${finding.confidence.toFixed(2)}`,
    `- Files: ${finding.files.join(", ")}`,
    `- Proof script: \`${finding.proofScript}\``,
    `- Agent transcript: \`${stderrPath}\``,
    "",
    "## Summary",
    finding.summary,
    "",
    "## Hypothesis",
    finding.hypothesis,
    "",
    "## Code evidence",
    `${evidence.summary}`,
    "",
    `File: \`${evidence.file}\``,
    "",
    "```ts",
    evidence.snippet,
    "```",
    "",
    "## Proof result",
    proofSucceeded ? "Confirmed by executing the generated proof script." : "The proof did not confirm the hypothesis.",
    "",
    "```text",
    proofOutput || "(no proof output)",
    "```",
    "",
    "## Blue repair goal",
    finding.repairGoal,
    "",
    "## Regression goal",
    finding.regressionGoal,
    "",
  ].join("\n");
}

async function writeScoutArtifacts(scout: ScoutOutput) {
  const scoutJsonPath = absoluteArtifactPath("scout", "scout.json");
  const scoutMdPath = absoluteArtifactPath("scout", "scout.md");
  const scoutMarkdown = [
    "# Scout report",
    "",
    `- Generated at: ${scout.generatedAt}`,
    `- Target: ${scout.target}`,
    `- Repo: ${scout.repoPath}`,
    "",
    "## Recommended families",
    scout.recommendedAgentFamilies.length
      ? scout.recommendedAgentFamilies.map((family) => `- ${family}`).join("\n")
      : "- None",
    "",
    "## Features",
    ...scout.routesOrFeatures.flatMap((feature) => [
      `### ${feature.title}`,
      `- Category: ${feature.category}`,
      `- Files: ${feature.files.join(", ")}`,
      `- Signals: ${feature.signals.join(", ")}`,
      "",
    ]),
    "## Risk areas",
    ...scout.riskAreas.flatMap((risk) => [
      `### ${risk.title}`,
      `- Family: ${risk.family}`,
      `- Files: ${risk.files.join(", ")}`,
      `- Reason: ${risk.reason}`,
      "",
    ]),
  ].join("\n");

  await Promise.all([
    fs.writeFile(scoutJsonPath, JSON.stringify(scout, null, 2), "utf8"),
    fs.writeFile(scoutMdPath, scoutMarkdown, "utf8"),
  ]);

  appendArtifact("scout", "Scout JSON", relativeArtifactPath("scout", "scout.json"));
  appendArtifact("scout", "Scout report", relativeArtifactPath("scout", "scout.md"));
}

async function writeFindingsContract() {
  const contract = {
    generatedAt: new Date().toISOString(),
    target: TARGET_REPO_RELATIVE,
    findings: runtime.snapshot.findings,
  };
  await Promise.all([
    fs.writeFile(
      absoluteArtifactPath("findings", "findings.json"),
      JSON.stringify(contract, null, 2),
      "utf8",
    ),
    fs.writeFile(
      absoluteArtifactPath("contracts", "findings.json"),
      JSON.stringify(contract, null, 2),
      "utf8",
    ),
  ]);

  appendArtifact("contract", "Confirmed findings contract", relativeArtifactPath("contracts", "findings.json"));
}

async function writeFindingArtifacts(
  finding: Finding,
  proofOutput: string,
  proofSucceeded: boolean,
  stderrPath: string,
) {
  const findingJsonPath = absoluteArtifactPath("findings", `${finding.id}.json`);
  const findingMdPath = absoluteArtifactPath("findings", `${finding.id}.md`);
  await Promise.all([
    fs.writeFile(findingJsonPath, JSON.stringify(finding, null, 2), "utf8"),
    fs.writeFile(
      findingMdPath,
      findingMarkdown(finding, proofOutput, proofSucceeded, stderrPath),
      "utf8",
    ),
  ]);
  appendArtifact("finding", finding.title, relativeArtifactPath("findings", `${finding.id}.json`));
  appendArtifact("finding", `${finding.title} markdown`, relativeArtifactPath("findings", `${finding.id}.md`));
  await writeFindingsContract();
}

async function writeRepairArtifact(
  finding: Finding,
  summary: string,
  patchApproach: string,
  diff: string,
  suiteOutput: string,
  buildOutput: string,
) {
  const repairPath = absoluteArtifactPath("repairs", `${finding.id}.md`);
  const repairMarkdown = [
    `# ${finding.title}`,
    "",
    `- Finding id: \`${finding.id}\``,
    `- Family: \`${finding.family}\``,
    "",
    "## Summary",
    summary,
    "",
    "## Patch approach",
    patchApproach,
    "",
    "## Diff",
    "```diff",
    diff || "(no diff captured)",
    "```",
    "",
    "## Test output",
    "```text",
    suiteOutput || "(no test output)",
    "```",
    "",
    "## Build output",
    "```text",
    buildOutput || "(no build output)",
    "```",
    "",
  ].join("\n");
  await fs.writeFile(repairPath, repairMarkdown, "utf8");
  appendArtifact("patch", `${finding.title} repair`, relativeArtifactPath("repairs", `${finding.id}.md`));
}

async function writeVerificationArtifact(result: VerificationResult, output: string) {
  const verificationPath = absoluteArtifactPath("verification", `${result.findingId}.md`);
  await fs.writeFile(
    verificationPath,
    [
      `# ${result.findingId}`,
      "",
      `- Status: ${result.status}`,
      `- Proof path: ${result.proofPath}`,
      "",
      "```text",
      output || "(no verification output)",
      "```",
      "",
    ].join("\n"),
    "utf8",
  );
  appendArtifact("summary", `${result.findingId} verification`, relativeArtifactPath("verification", `${result.findingId}.md`));
}

async function captureGitDiff(files: string[]) {
  if (files.length === 0) {
    return "";
  }
  const result = await runCommand("git", ["-C", TARGET_REPO_PATH, "diff", "--", ...files], ROOT_DIR);
  return result.output;
}

function testPathForFinding(finding: Finding) {
  return `tests/${finding.id}.spec.ts`;
}

function familyRank(family: AgentFamily) {
  return FAMILY_ORDER_INDEX.get(family) ?? FAMILY_ORDER.length;
}

function sortAgentsForSnapshot(agents: AgentRun[]) {
  return [...agents].sort((left, right) => {
    const familyDelta = familyRank(left.family) - familyRank(right.family);
    if (familyDelta !== 0) {
      return familyDelta;
    }
    return left.id.localeCompare(right.id);
  });
}

function sortFindingsForSnapshot(findings: Finding[]) {
  return [...findings].sort((left, right) => {
    const familyDelta = familyRank(left.family) - familyRank(right.family);
    if (familyDelta !== 0) {
      return familyDelta;
    }
    const titleDelta = left.title.localeCompare(right.title);
    if (titleDelta !== 0) {
      return titleDelta;
    }
    return left.id.localeCompare(right.id);
  });
}

function sortPatchesForSnapshot(
  patches: PatchArtifact[],
  order: Map<string, number>,
) {
  return [...patches].sort((left, right) => {
    return (
      (order.get(left.findingId) ?? Number.MAX_SAFE_INTEGER) -
      (order.get(right.findingId) ?? Number.MAX_SAFE_INTEGER)
    );
  });
}

function primaryRepairFileForFinding(finding: Finding) {
  if (finding.evidence.kind === "code") {
    return finding.evidence.file;
  }
  return finding.files[0] ?? "";
}

function blueFilesForFinding(finding: Finding) {
  return sanitizeFiles([primaryRepairFileForFinding(finding), testPathForFinding(finding)]);
}

function findingsShareBlueFiles(left: Finding, right: Finding) {
  const rightFiles = new Set(blueFilesForFinding(right));
  return blueFilesForFinding(left).some((file) => rightFiles.has(file));
}

function buildBlueBatches(findings: Finding[]) {
  const batches: Finding[][] = [];
  for (const finding of findings) {
    let placed = false;
    for (const batch of batches) {
      if (batch.every((existing) => !findingsShareBlueFiles(existing, finding))) {
        batch.push(finding);
        placed = true;
        break;
      }
    }
    if (!placed) {
      batches.push([finding]);
    }
  }
  return batches;
}

async function launchScout(runId: string) {
  publishEvent({
    type: "scout.started",
    runId,
    title: "Scout starting",
    summary: "Launching a real Codex Scout agent against the target repo.",
    status: "scouting",
  });

  const scoutAgent = await runScoutCodexAgent(TARGET_REPO_PATH, absoluteArtifactPath("agents"));
  await appendAgentArtifacts("Scout", scoutAgent.artifacts);
  const scout = await sanitizeScoutOutput(scoutAgent.result);
  runtime.snapshot.scout = scout;
  runtime.snapshot.targetSummary = {
    ...runtime.snapshot.targetSummary,
    attackSurface: [...new Set(scout.routesOrFeatures.flatMap((feature) => feature.files))],
  };
  updateChainsFromScout(scout);
  await writeScoutArtifacts(scout);
  publishEvent({
    type: "scout.completed",
    runId,
    title: "Scout completed",
    summary: `Scout recommended ${scout.recommendedAgentFamilies.length} real specialist agent${scout.recommendedAgentFamilies.length === 1 ? "" : "s"}.`,
    files: Object.values(scout.candidateFilesByFamily).flat(),
    status: "scouting",
  });
  return scout;
}

function newAgent(family: AgentFamily, candidateFiles: string[]): AgentRun {
  return {
    id: `${family}_${String(runtime.snapshot.agents.length + 1).padStart(2, "0")}`,
    family,
    title: familyTitle(family),
    summary: agentSummary(family, candidateFiles),
    status: "running",
    candidateFiles,
    findings: [],
  };
}

async function dispatchFamily(
  family: AgentFamily,
  scout: ScoutOutput,
  runId: string,
): Promise<Finding | null> {
  const candidateFiles = sanitizeFiles(scout.candidateFilesByFamily[family] ?? []);
  const agent = newAgent(family, candidateFiles);
  runtime.snapshot.agents = [...runtime.snapshot.agents, agent];
  updateChainStatus(family, "attacking");
  publishEvent({
    type: "agent.dispatched",
    runId,
    family,
    agentId: agent.id,
    title: agent.title,
    summary: `Launching a real Codex ${family} worker.`,
    files: candidateFiles,
    status: "running",
    reason: `Scout assigned ${candidateFiles.length} candidate file(s) to ${family}.`,
  });

  const agentResult = await runSpecialistCodexAgent(
    family,
    TARGET_REPO_PATH,
    candidateFiles,
    scout,
    absoluteArtifactPath("agents"),
  );
  await appendAgentArtifacts(agent.title, agentResult.artifacts);

  runtime.snapshot.agents = runtime.snapshot.agents.map((entry) =>
    entry.id === agent.id
      ? {
          ...entry,
          hypothesis: agentResult.result.hypothesis,
        }
      : entry,
  );
  publishEvent({
    type: "hypothesis.created",
    runId,
    family,
    agentId: agent.id,
    title: agentResult.result.title ?? `${family} hypothesis`,
    summary: agentResult.result.hypothesis,
    files: candidateFiles,
    confidence: agentResult.result.confidence ?? undefined,
    status: "armed",
  });

  if (agentResult.result.outcome !== "confirmed") {
    runtime.snapshot.agents = runtime.snapshot.agents.map((entry) =>
      entry.id === agent.id
        ? { ...entry, status: "no-finding" }
        : entry,
    );
    updateChainStatus(family, "blocked");
    publishEvent({
      type: "run.completed",
      runId,
      family,
      agentId: agent.id,
      title: agent.title,
      summary: agentResult.result.noFindingReason ?? `${family} did not confirm a finding.`,
      files: candidateFiles,
      status: "no-finding",
    });
    return null;
  }

  const title = agentResult.result.title;
  const severity = agentResult.result.severity;
  const confidence = agentResult.result.confidence;
  const summary = agentResult.result.summary;
  const capability = agentResult.result.capability;
  const codeEvidence = agentResult.result.codeEvidence;
  const proofScript = agentResult.result.proofScript;
  const repairGoal = agentResult.result.repairGoal;
  const regressionGoal = agentResult.result.regressionGoal;

  if (
    !title ||
    !severity ||
    confidence == null ||
    !summary ||
    !capability ||
    !codeEvidence ||
    !proofScript ||
    !repairGoal ||
    !regressionGoal
  ) {
    throw new Error(`${family} returned a malformed confirmed finding.`);
  }

  const proofAbsolutePath = proofScriptPathFor(family, title);
  const proofRelativePath = proofScriptRelativePath(family, title);
  await fs.writeFile(
    proofAbsolutePath,
    normalizeProofScript(proofScript, proofAbsolutePath),
    "utf8",
  );
  appendArtifact("proof", `${title} proof`, proofRelativePath);
  publishEvent({
    type: "proof.started",
    runId,
    family,
    agentId: agent.id,
    title,
    summary: `Executing the real proof script for ${title}.`,
    files: sanitizeFiles(agentResult.result.files),
    confidence,
    status: "running",
  });

  let proofResult = await runProofScript(proofAbsolutePath);
  if (!proofResult.ok) {
    const repairedProof = await runProofRepairCodexAgent(
      {
        family,
        title,
        repoPath: TARGET_REPO_PATH,
        proofScript,
        errorOutput: proofResult.output,
      },
      absoluteArtifactPath("agents"),
    );
    await appendAgentArtifacts(`${title} proof repair`, repairedProof.artifacts);
    await fs.writeFile(
      proofAbsolutePath,
      normalizeProofScript(repairedProof.result.proofScript, proofAbsolutePath),
      "utf8",
    );
    proofResult = await runProofScript(proofAbsolutePath);
  }
  if (!proofResult.ok) {
    runtime.snapshot.agents = runtime.snapshot.agents.map((entry) =>
      entry.id === agent.id
        ? { ...entry, status: "no-finding" }
        : entry,
    );
    updateChainStatus(family, "blocked");
    publishEvent({
      type: "run.completed",
      runId,
      family,
      agentId: agent.id,
      title,
      summary: `${family} generated a hypothesis, but the proof did not confirm it.`,
      files: sanitizeFiles(agentResult.result.files),
      status: "no-finding",
      reason: proofResult.output,
    });
    return null;
  }

  const findingId = findingIdFor(family, title);
  const finding: Finding = {
    id: findingId,
    chainId: family,
    title,
    severity,
    confidence,
    summary,
    family,
    capability,
    files: sanitizeFiles(agentResult.result.files),
    agentId: agent.id,
    agentFamily: family,
    hypothesis: agentResult.result.hypothesis,
    proofScript: proofRelativePath,
    proofDocument: proofRelativePath,
    findingDocument: relativeArtifactPath("findings", `${findingId}.md`),
    evidence: {
      kind: "code",
      summary: codeEvidence.summary,
      file: codeEvidence.file,
      snippet: codeEvidence.snippet,
    },
    repairGoal,
    regressionGoal,
    verificationStatus: "pending",
  };

  runtime.snapshot.findings = [...runtime.snapshot.findings, finding];
  runtime.snapshot.agents = runtime.snapshot.agents.map((entry) =>
    entry.id === agent.id
      ? { ...entry, status: "confirmed", findings: [...entry.findings, finding.id] }
      : entry,
  );
  updateChainStatus(family, "compromised");
  await writeFindingArtifacts(finding, proofResult.output, true, relativeArtifactPath("agents", path.basename(agentResult.artifacts.stderrPath)));
  publishEvent({
    type: "finding.confirmed",
    runId,
    family,
    agentId: agent.id,
    findingId: finding.id,
    title: finding.title,
    summary: finding.summary,
    files: finding.files,
    confidence: finding.confidence,
    reason: finding.hypothesis,
    impact: finding.repairGoal,
    evidence: finding.evidence,
    status: "confirmed",
  });
  return finding;
}

async function runTargetSuite() {
  const testResult = await runCommand("npm", ["test"], TARGET_REPO_PATH);
  if (!testResult.ok) {
    throw new Error(`Target repo tests failed.\n${testResult.output}`);
  }
  const buildResult = await runCommand("npm", ["run", "build"], TARGET_REPO_PATH);
  if (!buildResult.ok) {
    throw new Error(`Target repo build failed.\n${buildResult.output}`);
  }
  return {
    testOutput: testResult.output,
    buildOutput: buildResult.output,
  };
}

async function runRedTeam(ctx: RunContext) {
  await ensureInitialized();
  if (runtime.busy) {
    throw new Error("The arena is already running.");
  }

  runtime.busy = true;
  updateSnapshot({
    runBusy: true,
    canReset: false,
    canRunRed: false,
    lastRunId: ctx.runId,
    securityState: "scouting",
    stageLabel: "Scout is mapping the target repo with a real Codex agent.",
    timerStartedAt: runtime.snapshot.timerStartedAt ?? new Date().toISOString(),
  });
  publishEvent({
    type: "run.started",
    runId: ctx.runId,
    title: "Red team run started",
    summary: "Launching Scout and the scout-selected real specialist agents.",
    status: "running",
  });

  try {
    const scout = await launchScout(ctx.runId);
    runtime.snapshot.securityState = "under-attack";
    runtime.snapshot.stageLabel = scout.recommendedAgentFamilies.length
      ? `Launching ${scout.recommendedAgentFamilies.length} scout-selected specialist agent${scout.recommendedAgentFamilies.length === 1 ? "" : "s"} in parallel.`
      : "Scout completed without launching a specialist.";
    runtime.snapshot.reportSummary = scout.recommendedAgentFamilies.length
      ? `Scout recommended ${scout.recommendedAgentFamilies.join(", ")} and launched them in parallel.`
      : "Scout did not recommend any specialist families for this repo state.";

    const specialistSettled = await Promise.allSettled(
      scout.recommendedAgentFamilies.map((family) => dispatchFamily(family, scout, ctx.runId)),
    );
    const specialistFailures = specialistSettled.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected",
    );
    if (specialistFailures.length > 0) {
      const failure = specialistFailures[0].reason;
      throw failure instanceof Error
        ? failure
        : new Error(`One or more specialist agents failed: ${String(failure)}`);
    }

    const findings = sortFindingsForSnapshot(
      specialistSettled.flatMap((entry) =>
        entry.status === "fulfilled" && entry.value != null ? [entry.value] : [],
      ),
    );
    runtime.snapshot.findings = findings;
    runtime.snapshot.agents = sortAgentsForSnapshot(runtime.snapshot.agents);

    runtime.snapshot.canRunBlue = findings.length > 0;
    runtime.snapshot.canRunVerify = false;
    runtime.snapshot.canRunRed = true;
    runtime.snapshot.securityState = findings.length > 0 ? "handoff" : "contained";
    runtime.snapshot.stageLabel = findings.length > 0
      ? "Confirmed findings are ready for Blue."
      : "Red completed with no confirmed findings.";
    runtime.snapshot.reportSummary = findings.length > 0
      ? `Real Codex specialists confirmed ${findings.length} finding${findings.length === 1 ? "" : "s"}.`
      : "Real Codex specialists did not confirm any finding.";
    publishEvent({
      type: "handoff.started",
      runId: ctx.runId,
      summary: findings.length > 0 ? "Confirmed findings contract is ready for Blue." : "No findings were confirmed, so no handoff is needed.",
      status: findings.length > 0 ? "handoff" : "contained",
    });

    if (ctx.mode === "red") {
      return;
    }

    if (findings.length > 0) {
      await runBlueTeam(ctx);
      await runVerification(ctx);
    }

    publishEvent({
      type: "duel.completed",
      runId: ctx.runId,
      summary:
        runtime.snapshot.securityState === "contained"
          ? "The duel completed with every confirmed finding blocked."
          : findings.length === 0
            ? "The duel completed with no confirmed findings."
            : "The duel completed with unresolved findings.",
      status: runtime.snapshot.securityState,
    });
  } catch (error) {
    runtime.snapshot.securityState = "failed";
    runtime.snapshot.stageLabel = error instanceof Error ? error.message : "The duel failed.";
    runtime.snapshot.reportSummary = runtime.snapshot.stageLabel;
    publishEvent({
      type: "run.failed",
      runId: ctx.runId,
      summary: runtime.snapshot.stageLabel,
      status: "failed",
      reason: runtime.snapshot.stageLabel,
    });
    throw error;
  } finally {
    runtime.busy = false;
    runtime.snapshot.runBusy = false;
    runtime.snapshot.canReset = true;
    runtime.snapshot.canRunRed = true;
    publishEvent({
      type: "snapshot.updated",
      runId: ctx.runId,
      summary: runtime.snapshot.stageLabel,
      status: runtime.snapshot.securityState,
    });
    await persistSnapshot();
    await persistTimeline();
  }
}

async function runBlueTeam(ctx: RunContext) {
  if (runtime.snapshot.findings.length === 0) {
    throw new Error("Blue team requires confirmed findings.");
  }

  const findings = sortFindingsForSnapshot(runtime.snapshot.findings);
  const batches = buildBlueBatches(findings);

  runtime.snapshot.securityState = "repairing";
  runtime.snapshot.stageLabel = batches.length === 1
    ? findings.length === 1
      ? "Blue Codex worker is patching the target repo."
      : `Launching ${findings.length} Blue Codex workers in parallel.`
    : `Launching ${findings.length} Blue Codex workers in ${batches.length} safe parallel batch${batches.length === 1 ? "" : "es"}.`;
  runtime.snapshot.canRunBlue = false;
  publishEvent({
    type: "handoff.started",
    runId: ctx.runId,
    summary: "Confirmed findings contract handed to real Blue Codex workers.",
    status: "handoff",
    impact: "Blue will patch the target repo and add one regression test per finding.",
  });

  const findingOrder = new Map(findings.map((finding, index) => [finding.id, index]));

  for (const batch of batches) {
    const blueRuns = batch.map(async (finding) => {
      publishEvent({
        type: "patch.started",
        runId: ctx.runId,
        family: finding.family,
        findingId: finding.id,
        title: finding.title,
        summary: `Launching a real Blue Codex worker for ${finding.title}.`,
        files: finding.files,
        reason: finding.repairGoal,
        impact: finding.regressionGoal,
        status: "repairing",
      });

      runtime.snapshot.agents = runtime.snapshot.agents.map((agent) =>
        agent.family === finding.family ? { ...agent, status: "repairing" } : agent,
      );
      updateChainStatus(finding.family, "repairing");

      const blueResult = await runBlueCodexAgent(
        TARGET_REPO_PATH,
        {
          id: finding.id,
          title: finding.title,
          family: finding.family,
          summary: finding.summary,
          files: finding.files,
          repairGoal: finding.repairGoal,
          regressionGoal: finding.regressionGoal,
          testPath: testPathForFinding(finding),
        },
        absoluteArtifactPath("agents"),
      );
      await appendAgentArtifacts(`${finding.title} blue`, blueResult.artifacts);
      const diff = await captureGitDiff(blueResult.result.changedFiles);

      return {
        finding,
        blueResult,
        diff,
      };
    });

    const settled = await Promise.allSettled(blueRuns);
    const failures = settled.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected",
    );
    if (failures.length > 0) {
      const failure = failures[0].reason;
      throw failure instanceof Error
        ? failure
        : new Error(`One or more Blue workers failed: ${String(failure)}`);
    }

    const completed = settled
      .filter(
        (
          entry,
        ): entry is PromiseFulfilledResult<{
          finding: Finding;
          blueResult: Awaited<ReturnType<typeof runBlueCodexAgent>>;
          diff: string;
        }> => entry.status === "fulfilled",
      )
      .map((entry) => entry.value)
      .sort((left, right) => {
        return (
          (findingOrder.get(left.finding.id) ?? Number.MAX_SAFE_INTEGER) -
          (findingOrder.get(right.finding.id) ?? Number.MAX_SAFE_INTEGER)
        );
      });

    const suite = await runTargetSuite();
    const suiteOutput = `${suite.testOutput}\n\n${suite.buildOutput}`.trim();

    for (const { finding, blueResult, diff } of completed) {
      const patchArtifact: PatchArtifact = {
        chainId: finding.chainId,
        findingId: finding.id,
        title: finding.title,
        files: sanitizeFiles(blueResult.result.changedFiles),
        diff,
        testName: blueResult.result.regressionTestName,
        summary: blueResult.result.summary,
        suiteOutput,
      };
      runtime.snapshot.patches = [...runtime.snapshot.patches, patchArtifact];
      runtime.snapshot.agents = runtime.snapshot.agents.map((agent) =>
        agent.family === finding.family ? { ...agent, status: "patched" } : agent,
      );
      runtime.snapshot.agents = sortAgentsForSnapshot(runtime.snapshot.agents);
      updateChainStatus(finding.family, "patched");

      await writeRepairArtifact(
        finding,
        blueResult.result.summary,
        blueResult.result.patchApproach,
        diff,
        suite.testOutput,
        suite.buildOutput,
      );
      publishEvent({
        type: "test.passed",
        runId: ctx.runId,
        family: finding.family,
        findingId: finding.id,
        title: finding.title,
        summary: `Blue patched ${finding.title} and the target repo tests/build passed.`,
        files: sanitizeFiles(blueResult.result.changedFiles),
        testName: blueResult.result.regressionTestName,
        status: "patched",
      });
    }

    runtime.snapshot.patches = sortPatchesForSnapshot(runtime.snapshot.patches, findingOrder);
  }

  runtime.snapshot.securityState = "ready-to-verify";
  runtime.snapshot.stageLabel = "Blue finished patching and regression tests.";
  runtime.snapshot.reportSummary = findings.length === 1
    ? "Blue patched the target repo with a real Codex repair agent and the shared target suite passed."
    : `Blue patched the target repo with ${findings.length} parallel Codex repair agents and the shared target suite passed.`;
  runtime.snapshot.canRunVerify = true;
  publishEvent({
    type: "snapshot.updated",
    runId: ctx.runId,
    summary: runtime.snapshot.stageLabel,
    status: runtime.snapshot.securityState,
  });
}

async function runVerification(ctx: RunContext) {
  if (runtime.snapshot.findings.length === 0) {
    throw new Error("Verification requires confirmed findings.");
  }

  runtime.snapshot.securityState = "ready-to-verify";
  runtime.snapshot.stageLabel = "Verification is replaying the proof scripts.";
  const results = await Promise.all(runtime.snapshot.findings.map(async (finding) => {
    const proofPath = path.resolve(ROOT_DIR, finding.proofScript);
    const proofResult = await runProofScript(proofPath);
    const status: VerificationResult["status"] = proofResult.ok ? "still-exploitable" : "blocked";
    const result: VerificationResult = {
      findingId: finding.id,
      status,
      summary:
        status === "blocked"
          ? `Re-attack blocked for ${finding.title}.`
          : `Proof still succeeds for ${finding.title}.`,
      proofPath: finding.proofScript,
    };
    await writeVerificationArtifact(result, proofResult.output);
    runtime.snapshot.findings = runtime.snapshot.findings.map((entry) =>
      entry.id === finding.id ? { ...entry, verificationStatus: status } : entry,
    );
    updateChainStatus(finding.family, status === "blocked" ? "blocked" : "compromised");
    publishEvent({
      type: status === "blocked" ? "reattack.blocked" : "run.failed",
      runId: ctx.runId,
      family: finding.family,
      findingId: finding.id,
      title: finding.title,
      summary: result.summary,
      status,
      reason: proofResult.output || result.summary,
      impact: finding.regressionGoal,
    });
    return result;
  }));

  runtime.snapshot.verification = results;
  runtime.snapshot.canRunVerify = false;
  runtime.snapshot.canRunBlue = false;
  runtime.snapshot.securityState = results.every((entry) => entry.status === "blocked")
    ? "contained"
    : "failed";
  runtime.snapshot.stageLabel = runtime.snapshot.securityState === "contained"
    ? "All confirmed findings are blocked."
    : "At least one proof still reproduces.";
  runtime.snapshot.reportSummary = runtime.snapshot.securityState === "contained"
    ? "Verification confirmed containment for every confirmed finding."
    : "Verification found at least one still-exploitable issue.";
  publishEvent({
    type: "snapshot.updated",
    runId: ctx.runId,
    summary: runtime.snapshot.stageLabel,
    status: runtime.snapshot.securityState,
  });
}

async function runFullDuel(ctx: RunContext) {
  await resetArenaController();
  await runRedTeam(ctx);
}

export async function scoutTargetRepo() {
  await ensureInitialized();
  const scout = await launchScout(nextRunId());
  await persistSnapshot();
  return scout;
}

export async function getArenaOverview(options: OverviewOptions = {}): Promise<OverviewPayload> {
  await ensureInitialized();
  if (options.source !== "memory") {
    const fresh = await readFreshOverview();
    if (fresh) {
      return fresh;
    }
  }
  return {
    snapshot: clone(runtime.snapshot),
    events: runtime.events.slice(-OVERVIEW_EVENT_LIMIT).map((event) => clone(event)),
  };
}

export async function resetArena() {
  await resetArenaController();
  return getArenaOverview();
}

export async function resetArenaController() {
  await restoreSeededState();
  return getArenaOverview();
}

export function subscribe(listener: (event: ArenaEvent) => void) {
  runtime.subscribers.add(listener);
  return () => runtime.subscribers.delete(listener);
}

export function getRecentEvents(limit = 50) {
  return runtime.events.slice(-limit).map((event) => clone(event));
}

export function encodeEvent(event: ArenaEvent) {
  return [
    `id: ${event.id}`,
    `data: ${JSON.stringify(event)}`,
    "",
  ].join("\n");
}

export async function flushArenaPersistence() {
  await persistQueue;
}

export async function startArenaAction(action: ArenaAction) {
  await ensureInitialized();
  if (runtime.busy) {
    throw new Error("The arena is already running.");
  }

  const fresh = await readFreshOverview({ limit: null });
  if (fresh) {
    syncRuntimeFromOverview(fresh);
    if (fresh.snapshot.runBusy) {
      throw new Error("The arena is already running.");
    }
  }

  const runId = nextRunId();

  void (async () => {
    switch (action) {
      case "red":
        await runRedTeam({ runId, mode: "red" });
        break;
      case "blue":
        if (!runtime.snapshot.canRunBlue) {
          throw new Error("Blue requires confirmed findings.");
        }
        await runBlueTeam({ runId, mode: "blue" });
        break;
      case "verify":
        if (!runtime.snapshot.canRunVerify) {
          throw new Error("Verification requires patched findings.");
        }
        await runVerification({ runId, mode: "verify" });
        break;
      case "full":
        await runFullDuel({ runId, mode: "full" });
        break;
    }
  })().catch((error) => {
    runtime.snapshot.securityState = "failed";
    runtime.snapshot.stageLabel = error instanceof Error ? error.message : "Arena action failed.";
    publishEvent({
      type: "run.failed",
      runId,
      summary: runtime.snapshot.stageLabel,
      status: "failed",
      reason: runtime.snapshot.stageLabel,
    });
  });

  return { runId };
}

void ensureInitialized();
