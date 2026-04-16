export type AgentFamily =
  | "TrustBoundaryAgent"
  | "AuthorizationAgent"
  | "IdentityFlowAgent";

export type AgentStatus =
  | "idle"
  | "queued"
  | "running"
  | "confirmed"
  | "no-finding"
  | "repairing"
  | "patched"
  | "blocked";

export type SecurityState =
  | "idle"
  | "scouting"
  | "under-attack"
  | "compromised"
  | "handoff"
  | "repairing"
  | "ready-to-verify"
  | "contained"
  | "failed";

export type ArtifactKind =
  | "agent"
  | "scout"
  | "finding"
  | "proof"
  | "contract"
  | "patch"
  | "test"
  | "summary"
  | "snapshot"
  | "timeline";

export type ChainId = string;

export type ChainStatus =
  | "idle"
  | "recon"
  | "armed"
  | "attacking"
  | "compromised"
  | "repairing"
  | "patched"
  | "blocked";

export interface ArenaChain {
  id: ChainId;
  title: string;
  subtitle: string;
  impact: string;
  status: ChainStatus;
  confidence?: number;
  summary?: string;
  blockedReason?: string;
  files: string[];
}

export interface CodeEvidence {
  kind: "code";
  summary: string;
  file: string;
  snippet: string;
}

export interface HttpEvidence {
  kind: "http";
  summary: string;
  request: {
    method: string;
    path: string;
    body?: unknown;
  };
  response: {
    status: number;
    body?: unknown;
  };
}

export interface RuntimeEvidence {
  kind: "runtime";
  summary: string;
  command: string;
  output: string;
}

export interface PatchEvidence {
  kind: "patch";
  summary: string;
  files: string[];
  diff: string;
}

export interface TestEvidence {
  kind: "test";
  summary: string;
  testName: string;
  output: string;
}

export type ArenaEvidence =
  | CodeEvidence
  | HttpEvidence
  | RuntimeEvidence
  | PatchEvidence
  | TestEvidence;

export interface ArtifactRecord {
  kind: ArtifactKind;
  label: string;
  relativePath: string;
  updatedAt: string;
}

export interface ScoutFeature {
  id: string;
  title: string;
  category: string;
  files: string[];
  signals: string[];
}

export interface ScoutRiskArea {
  id: string;
  title: string;
  family: AgentFamily;
  reason: string;
  files: string[];
}

export type ScoutCandidateMap = Record<AgentFamily, string[]>;

export interface ScoutOutput {
  generatedAt: string;
  target: string;
  repoPath: string;
  routesOrFeatures: ScoutFeature[];
  riskAreas: ScoutRiskArea[];
  recommendedAgentFamilies: AgentFamily[];
  candidateFilesByFamily: ScoutCandidateMap;
}

export interface AgentRun {
  id: string;
  family: AgentFamily;
  title: string;
  summary: string;
  status: AgentStatus;
  candidateFiles: string[];
  findings: string[];
  hypothesis?: string;
}

export interface Finding {
  id: string;
  chainId: ChainId;
  title: string;
  severity: "medium" | "high" | "critical";
  confidence: number;
  summary: string;
  family: AgentFamily;
  capability: string;
  files: string[];
  agentId: string;
  agentFamily: AgentFamily;
  hypothesis: string;
  proofScript: string;
  proofDocument: string;
  findingDocument: string;
  evidence: CodeEvidence | HttpEvidence | RuntimeEvidence;
  repairGoal: string;
  regressionGoal: string;
  verificationStatus?: "pending" | "blocked" | "still-exploitable";
}

export interface PatchArtifact {
  chainId: ChainId;
  findingId: string;
  title: string;
  files: string[];
  diff: string;
  testName: string;
  summary: string;
  suiteOutput?: string;
}

export interface VerificationResult {
  findingId: string;
  status: "blocked" | "still-exploitable";
  summary: string;
  proofPath: string;
}

export interface ArenaSnapshot {
  securityState: SecurityState;
  stageLabel: string;
  runBusy: boolean;
  canRunRed: boolean;
  canRunBlue: boolean;
  canRunVerify: boolean;
  canReset: boolean;
  timerStartedAt: string | null;
  survivalMs: number | null;
  lastRunId: string | null;
  prUrl: string | null;
  artifactDirectory: string | null;
  artifacts: ArtifactRecord[];
  chains: ArenaChain[];
  orders: {
    id: string;
    userEmail: string;
    totalInr: number;
    items: string[];
  }[];
  scout: ScoutOutput | null;
  agents: AgentRun[];
  findings: Finding[];
  patches: PatchArtifact[];
  verification: VerificationResult[];
  reportSummary: string;
  targetSummary: {
    name: string;
    repoPath: string;
    languages: string[];
    attackSurface: string[];
    seededForDemo: boolean;
    attackerUser: string;
    adminUser: string;
    resetModel: string;
  };
}

export interface ArenaEvent {
  id: string;
  type: string;
  runId?: string;
  chainId?: ChainId;
  agentId?: string;
  findingId?: string;
  family?: AgentFamily;
  title?: string;
  label?: string;
  summary?: string;
  status?: string;
  reason?: string;
  impact?: string;
  files?: string[];
  confidence?: number;
  evidence?: ArenaEvidence;
  testName?: string;
  timestamp: string;
  snapshot?: ArenaSnapshot;
}
