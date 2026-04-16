"use client";

import { useEffect, useState, type ReactNode } from "react";
import type {
  AgentFamily,
  AgentRun,
  ArenaEvidence,
  ArenaEvent,
  ArenaSnapshot,
  ArtifactKind,
  Finding,
  VerificationResult,
} from "@/types/arena";
import { useArenaLiveData } from "@/components/arena/useArenaLiveData";

function formatDuration(ms: number | null | undefined) {
  if (ms == null || Number.isNaN(ms)) {
    return "00:00";
  }
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function timeLabel(timestamp: string) {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(timestamp));
}

function relativeTimeLabel(timestamp: string, now: number) {
  const deltaSeconds = Math.max(
    0,
    Math.floor((now - new Date(timestamp).getTime()) / 1000),
  );

  if (deltaSeconds < 5) {
    return "just now";
  }

  if (deltaSeconds < 60) {
    return `${deltaSeconds}s ago`;
  }

  const minutes = Math.floor(deltaSeconds / 60);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

function formatShortDate(timestamp?: string | null) {
  if (!timestamp) {
    return "Pending";
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

function familyLabel(family: AgentFamily) {
  switch (family) {
    case "TrustBoundaryAgent":
      return "Trust boundary";
    case "AuthorizationAgent":
      return "Authorization";
    case "IdentityFlowAgent":
      return "Identity flow";
    default:
      return family;
  }
}

function familyTone(family: AgentFamily) {
  switch (family) {
    case "TrustBoundaryAgent":
      return "alert";
    case "AuthorizationAgent":
      return "staged";
    case "IdentityFlowAgent":
      return "repair";
    default:
      return "neutral";
  }
}

function securityTone(state: string) {
  switch (state) {
    case "scouting":
      return "scan";
    case "under-attack":
      return "alert";
    case "compromised":
      return "critical";
    case "handoff":
      return "staged";
    case "repairing":
      return "repair";
    case "ready-to-verify":
      return "staged";
    case "contained":
      return "calm";
    case "failed":
      return "critical";
    default:
      return "neutral";
  }
}

function agentStatusTone(status: string) {
  switch (status) {
    case "running":
      return "alert";
    case "queued":
      return "staged";
    case "confirmed":
      return "calm";
    case "no-finding":
      return "neutral";
    case "repairing":
      return "repair";
    case "patched":
      return "calm";
    case "blocked":
      return "staged";
    default:
      return "neutral";
  }
}

function findingSeverityTone(severity: Finding["severity"]) {
  switch (severity) {
    case "critical":
      return "critical";
    case "high":
      return "alert";
    case "medium":
      return "staged";
    default:
      return "neutral";
  }
}

function verificationTone(status?: VerificationResult["status"]) {
  switch (status) {
    case "blocked":
      return "calm";
    case "still-exploitable":
      return "critical";
    default:
      return "staged";
  }
}

function artifactLabel(kind: ArtifactKind) {
  switch (kind) {
    case "agent":
      return "Agent";
    case "scout":
      return "Scout";
    case "finding":
      return "Finding";
    case "proof":
      return "Proof";
    case "contract":
      return "Contract";
    case "patch":
      return "Patch";
    case "test":
      return "Test";
    case "summary":
      return "Summary";
    case "snapshot":
      return "Snapshot";
    case "timeline":
      return "Timeline";
    default:
      return kind;
  }
}

function eventBadge(event: ArenaEvent) {
  if (event.type.startsWith("scout")) return "Scout";
  if (event.type.startsWith("agent")) return "Red";
  if (
    event.type.startsWith("proof") ||
    event.type.startsWith("finding") ||
    event.type.startsWith("handoff")
  ) {
    return "Red";
  }
  if (event.type.startsWith("repair") || event.type.startsWith("test")) {
    return "Blue";
  }
  if (event.type.startsWith("verify") || event.type.startsWith("reattack")) {
    return "Verify";
  }
  return "System";
}

function compactEventLabel(event: ArenaEvent) {
  switch (event.type) {
    case "scout.started":
      return event.title ?? "Scout started";
    case "scout.completed":
      return event.summary ?? "Scout completed";
    case "agent.dispatched":
      return event.summary ?? "Specialist dispatched";
    case "hypothesis.created":
      return event.title ?? "Hypothesis created";
    case "proof.started":
      return event.summary ?? "Proof started";
    case "finding.confirmed":
      return event.title ?? "Finding confirmed";
    case "handoff.started":
      return event.summary ?? "Handed to Blue";
    case "patch.started":
      return event.summary ?? "Patch work started";
    case "test.passed":
      return event.summary ?? "Regression passed";
    case "reattack.blocked":
      return event.summary ?? "Re-attack blocked";
    case "duel.completed":
      return event.summary ?? "Duel completed";
    case "run.started":
      return event.title ?? "Run started";
    case "run.completed":
      return event.summary ?? "Run completed";
    case "run.failed":
      return event.summary ?? "Run failed";
    case "arena.reset":
      return event.summary ?? "Arena reset";
    default:
      return event.summary ?? event.label ?? event.type;
  }
}

function eventDetail(event: ArenaEvent) {
  return (
    event.summary ??
    event.label ??
    event.title ??
    event.status ??
    "Live arena event."
  );
}

function formatCountLabel(count: number, singular: string, plural?: string) {
  return `${count} ${count === 1 ? singular : plural ?? `${singular}s`}`;
}

function compactPath(value: string, maxSegments = 4) {
  const normalized = value.replace(/\\/g, "/");
  const segments = normalized.split("/").filter(Boolean);
  if (segments.length <= maxSegments) {
    return value;
  }
  return `${segments.slice(0, 2).join("/")}/…/${segments.slice(-2).join("/")}`;
}

function basename(value: string) {
  return value.replace(/\\/g, "/").split("/").filter(Boolean).pop() ?? value;
}

function buildPhaseSummary(snapshot: ArenaSnapshot | null) {
  if (!snapshot) {
    return [
      { label: "Scout", detail: "waiting", tone: "neutral" },
      { label: "Red", detail: "waiting", tone: "neutral" },
      { label: "Blue", detail: "waiting", tone: "neutral" },
      { label: "Verify", detail: "waiting", tone: "neutral" },
    ] as const;
  }

  return [
    {
      label: "Scout",
      detail: snapshot.scout ? "mapped" : snapshot.securityState === "scouting" ? "running" : "ready",
      tone: snapshot.scout ? "scan" : snapshot.securityState === "scouting" ? "scan" : "neutral",
    },
    {
      label: "Red",
      detail: snapshot.findings.length
        ? `${snapshot.findings.length} confirmed`
        : snapshot.agents.length
          ? `${snapshot.agents.length} active`
          : "waiting",
      tone: snapshot.findings.length ? "alert" : snapshot.agents.length ? "alert" : "neutral",
    },
    {
      label: "Blue",
      detail: snapshot.patches.length
        ? `${snapshot.patches.length} patched`
        : snapshot.securityState === "repairing"
          ? "running"
          : "waiting",
      tone:
        snapshot.patches.length || snapshot.securityState === "repairing" ? "repair" : "neutral",
    },
    {
      label: "Verify",
      detail: snapshot.verification.length
        ? snapshot.verification.every((entry) => entry.status === "blocked")
          ? "contained"
          : "failed"
        : snapshot.securityState === "ready-to-verify"
          ? "ready"
          : "waiting",
      tone: snapshot.verification.length
        ? snapshot.verification.every((entry) => entry.status === "blocked")
          ? "calm"
          : "critical"
        : snapshot.securityState === "ready-to-verify"
          ? "staged"
          : "neutral",
    },
  ] as const;
}

function summarizeArtifacts(records: ArenaSnapshot["artifacts"]) {
  const counts = new Map<ArtifactKind, number>();
  for (const record of records) {
    counts.set(record.kind, (counts.get(record.kind) ?? 0) + 1);
  }
  return [...counts.entries()].sort((left, right) => right[1] - left[1]);
}

function findArtifactsByPrefix(
  records: ArenaSnapshot["artifacts"],
  kind: ArtifactKind,
  prefix: string,
) {
  const normalizedPrefix = prefix.toLowerCase();
  return records.filter(
    (record) =>
      record.kind === kind && record.label.toLowerCase().startsWith(normalizedPrefix),
  );
}

function Panel({
  eyebrow,
  title,
  subtitle,
  children,
  className = "",
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`arena-panel ${className}`}>
      <div className="arena-panel-head">
        <span className="arena-panel-eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

function StatePill({
  state,
  label,
}: {
  state: string;
  label: string;
}) {
  return <span className={`arena-pill ${securityTone(state)}`}>{label}</span>;
}

function StatusPill({
  tone,
  label,
}: {
  tone: string;
  label: string;
}) {
  return <span className={`arena-pill compact ${tone}`}>{label}</span>;
}

function ActionButton({
  className,
  title,
  subtitle,
  onClick,
  disabled,
  pending,
}: {
  className: string;
  title: string;
  subtitle: string;
  onClick: () => void;
  disabled?: boolean;
  pending?: boolean;
}) {
  return (
    <button
      type="button"
      className={`arena-control ${className} ${pending ? "is-busy" : ""}`}
      onClick={onClick}
      disabled={disabled}
    >
      <span>{pending ? `${title}...` : title}</span>
      <small>{subtitle}</small>
    </button>
  );
}

function SignalCard({
  event,
  now,
  featured = false,
}: {
  event: ArenaEvent;
  now: number;
  featured?: boolean;
}) {
  return (
    <article className={`arena-signal-card ${featured ? "is-featured" : ""}`}>
      <div className="arena-signal-head">
        <span className={`arena-pill compact ${eventBadge(event).toLowerCase()}`}>
          {eventBadge(event)}
        </span>
        <span className="arena-signal-time">{relativeTimeLabel(event.timestamp, now)}</span>
      </div>
      <strong>{compactEventLabel(event)}</strong>
      <p>{eventDetail(event)}</p>
    </article>
  );
}

function AgentCard({
  agent,
  selected,
  onClick,
}: {
  agent: AgentRun;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`arena-agent-card ${selected ? "is-selected" : ""}`}
      onClick={onClick}
    >
      <div className="arena-agent-head">
        <div>
          <span className="arena-agent-family">{familyLabel(agent.family)}</span>
          <span className="arena-agent-title">{agent.title}</span>
        </div>
        <StatusPill tone={agentStatusTone(agent.status)} label={agent.status} />
      </div>
      <p className="arena-agent-summary">{agent.summary}</p>
      {agent.hypothesis ? (
        <p className="arena-agent-hypothesis">{agent.hypothesis}</p>
      ) : null}
      <div className="arena-metric-row">
        <span>{formatCountLabel(agent.candidateFiles.length, "file")}</span>
        <span>{formatCountLabel(agent.findings.length, "finding")}</span>
      </div>
      <div className="arena-file-row">
        {agent.candidateFiles.slice(0, 4).map((file) => (
          <span key={file} className="arena-file-chip">
            {file}
          </span>
        ))}
      </div>
    </button>
  );
}

function EvidenceBlock({ evidence }: { evidence: ArenaEvidence }) {
  switch (evidence.kind) {
    case "code":
      return (
        <div className="arena-evidence-block">
          <p className="arena-evidence-summary">{evidence.summary}</p>
          <p className="arena-evidence-meta">{evidence.file}</p>
          <pre>{evidence.snippet}</pre>
        </div>
      );
    case "http":
      return (
        <div className="arena-evidence-block">
          <p className="arena-evidence-summary">{evidence.summary}</p>
          <div className="arena-http-grid">
            <div>
              <span className="arena-kicker">Request</span>
              <pre>{JSON.stringify(evidence.request, null, 2)}</pre>
            </div>
            <div>
              <span className="arena-kicker">Response</span>
              <pre>{JSON.stringify(evidence.response, null, 2)}</pre>
            </div>
          </div>
        </div>
      );
    case "runtime":
      return (
        <div className="arena-evidence-block">
          <p className="arena-evidence-summary">{evidence.summary}</p>
          <p className="arena-evidence-meta">{evidence.command}</p>
          <pre>{evidence.output}</pre>
        </div>
      );
    case "patch":
      return (
        <div className="arena-evidence-block">
          <p className="arena-evidence-summary">{evidence.summary}</p>
          <p className="arena-evidence-meta">{evidence.files.join(" • ")}</p>
          <pre>{evidence.diff}</pre>
        </div>
      );
    case "test":
      return (
        <div className="arena-evidence-block">
          <p className="arena-evidence-summary">{evidence.summary}</p>
          <p className="arena-evidence-meta">{evidence.testName}</p>
          <pre>{evidence.output}</pre>
        </div>
      );
    default:
      return null;
  }
}

function FindingCard({
  finding,
  selected,
  onClick,
}: {
  finding: Finding;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`arena-finding-card ${selected ? "is-selected" : ""}`}
      onClick={onClick}
    >
      <div className="arena-finding-head">
        <div>
          <span className="arena-finding-title">{finding.title}</span>
          <span className="arena-finding-meta">
            {familyLabel(finding.family)} • {finding.capability}
          </span>
        </div>
        <StatusPill
          tone={findingSeverityTone(finding.severity)}
          label={finding.severity}
        />
      </div>
      <p className="arena-finding-summary">{finding.summary}</p>
      <div className="arena-metric-row">
        <span>{Math.round(finding.confidence * 100)}% confidence</span>
        <span>{finding.verificationStatus ?? "pending"}</span>
      </div>
      <div className="arena-file-row">
        {finding.files.map((file) => (
          <span key={file} className="arena-file-chip">
            {file}
          </span>
        ))}
      </div>
    </button>
  );
}

function PatchCard({
  finding,
  diff,
  testName,
  summary,
  suiteOutput,
  files,
}: {
  finding: string;
  diff: string;
  testName: string;
  summary: string;
  suiteOutput?: string;
  files: string[];
}) {
  return (
    <article className="arena-patch-card">
      <div className="arena-patch-head">
        <span>{finding}</span>
        <StatusPill tone="calm" label="patched" />
      </div>
      <p>{summary}</p>
      <p className="arena-evidence-meta">{testName}</p>
      <div className="arena-file-row">
        {files.map((file) => (
          <span key={file} className="arena-file-chip">
            {file}
          </span>
        ))}
      </div>
      <details className="arena-disclosure">
        <summary>View patch diff</summary>
        <pre>{diff}</pre>
      </details>
      {suiteOutput ? (
        <details className="arena-disclosure">
          <summary>View test output</summary>
          <pre>{suiteOutput}</pre>
        </details>
      ) : null}
    </article>
  );
}

function VerificationCard({
  verification,
}: {
  verification: VerificationResult;
}) {
  return (
    <article className="arena-verification-card">
      <div className="arena-patch-head">
        <span>{verification.findingId}</span>
        <StatusPill tone={verificationTone(verification.status)} label={verification.status} />
      </div>
      <p>{verification.summary}</p>
      <p className="arena-evidence-meta">{verification.proofPath}</p>
    </article>
  );
}

function ArtifactCard({
  kind,
  label,
  path,
  updatedAt,
}: {
  kind: ArtifactKind;
  label: string;
  path: string;
  updatedAt: string;
}) {
  return (
    <article className="arena-proof-card">
      <span className="arena-kicker">{artifactLabel(kind)}</span>
      <strong>{label}</strong>
      <p>{basename(path)}</p>
      <code className="arena-inline-code">{compactPath(path)}</code>
      <p className="arena-evidence-meta">{formatShortDate(updatedAt)}</p>
    </article>
  );
}

function CollapsibleSection({
  title,
  subtitle,
  children,
  open = false,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details className="arena-disclosure arena-collapsible" open={open}>
      <summary>
        <div>
          <span className="arena-kicker">{title}</span>
          <strong>{subtitle}</strong>
        </div>
        <span className="arena-disclosure-arrow">+</span>
      </summary>
      <div className="arena-disclosure-body">{children}</div>
    </details>
  );
}

export function ArenaDashboard() {
  const {
    snapshot,
    events,
    error,
    streamStatus,
    isRefreshing,
    pendingAction,
    runAction,
  } = useArenaLiveData();
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!snapshot) {
      return;
    }

    if (snapshot.findings.length === 0) {
      setSelectedFindingId(null);
      return;
    }

    const hasSelectedFinding =
      selectedFindingId != null &&
      snapshot.findings.some((finding) => finding.id === selectedFindingId);

    if (!hasSelectedFinding) {
      setSelectedFindingId(snapshot.findings[0].id);
    }
  }, [selectedFindingId, snapshot]);

  useEffect(() => {
    if (!snapshot) {
      return;
    }

    if (snapshot.agents.length === 0) {
      setSelectedAgentId(null);
      return;
    }

    const hasSelectedAgent =
      selectedAgentId != null &&
      snapshot.agents.some((agent) => agent.id === selectedAgentId);

    if (!hasSelectedAgent) {
      setSelectedAgentId(snapshot.agents[0].id);
    }
  }, [selectedAgentId, snapshot]);

  const selectedFinding =
    selectedFindingId != null
      ? snapshot?.findings.find((finding) => finding.id === selectedFindingId) ?? null
      : snapshot?.findings[0] ?? null;

  const selectedAgent =
    selectedAgentId != null
      ? snapshot?.agents.find((agent) => agent.id === selectedAgentId) ?? null
      : snapshot?.agents[0] ?? null;

  const selectedVerification =
    selectedFinding != null
      ? snapshot?.verification.find(
          (verification) => verification.findingId === selectedFinding.id,
        ) ?? null
      : snapshot?.verification[0] ?? null;
  const scout = snapshot?.scout ?? null;
  const targetSummary = snapshot?.targetSummary ?? null;

  const survivalMs =
    snapshot?.timerStartedAt != null
      ? (snapshot.survivalMs ?? now - new Date(snapshot.timerStartedAt).getTime())
      : null;

  const visibleEvents = [...events].slice(-10).reverse();
  const recentSignals = visibleEvents.slice(0, 3);
  const latestEvent = recentSignals[0] ?? null;
  const recentArtifacts = [...(snapshot?.artifacts ?? [])].slice(-4).reverse();
  const artifactSummary = summarizeArtifacts(snapshot?.artifacts ?? []);
  const selectedAgentArtifacts =
    selectedAgent != null
      ? findArtifactsByPrefix(snapshot?.artifacts ?? [], "agent", selectedAgent.title)
      : [];
  const scoutArtifacts = findArtifactsByPrefix(snapshot?.artifacts ?? [], "agent", "Scout");

  const liveAgentCount =
    snapshot?.agents.filter((agent) =>
      ["queued", "running", "repairing"].includes(agent.status),
    ).length ?? 0;
  const totalAgentCount = snapshot?.agents.length ?? 0;
  const findingCount = snapshot?.findings.length ?? 0;
  const patchCount = snapshot?.patches.length ?? 0;
  const blockedCount =
    snapshot?.verification.filter((entry) => entry.status === "blocked").length ?? 0;
  const totalVerifications = snapshot?.verification.length ?? 0;
  const selectedFindingStatus =
    selectedFinding?.verificationStatus ?? selectedVerification?.status ?? "pending";
  const liveRibbonLabel = latestEvent
    ? `${compactEventLabel(latestEvent)} • ${timeLabel(latestEvent.timestamp)}`
    : "Waiting for the first arena event";
  const liveRibbonSummary = latestEvent
    ? `${eventDetail(latestEvent)} • ${relativeTimeLabel(latestEvent.timestamp, now)}`
    : "Scout, red-team proofs, blue-team repair, and proof replay will stream here as the duel runs.";
  const containmentLabel = totalVerifications
    ? `${blockedCount}/${totalVerifications} blocked on replay`
    : patchCount
      ? "Repair wave completed"
      : "Verification pending";

  return (
    <main className="arena-page">
      <div className="arena-shell">
        <div className="arena-glow arena-glow-red" />
        <div className="arena-glow arena-glow-blue" />

        <header className="arena-topbar">
          <div className="arena-brand">
            <span className="arena-brand-mark" />
            <div>
              <p>Security Arena</p>
              <h1>Live agents, confirmed findings, and real repairs.</h1>
            </div>
          </div>

          <div className="arena-status-strip">
            <StatePill state={snapshot?.securityState ?? "connecting"} label={snapshot?.securityState ?? "connecting"} />
            <span className="arena-timer">{formatDuration(survivalMs)} live</span>
            <span className="arena-connection">{streamStatus}</span>
          </div>
        </header>

        <section className="arena-hero">
          <div className="arena-hero-copy">
            <span className="arena-kicker">Demo-first security arena</span>
            <h2>{snapshot?.stageLabel ?? "Waiting for the duel to start"}</h2>
            <p>
              {snapshot?.reportSummary ??
                "The arena streams scout output, live agent activity, confirmed findings, blue-team repair, and verification in one deterministic run."}
            </p>
            <div className="arena-live-ribbon">
              <div className="arena-live-ribbon-head">
                <div className="arena-live-ribbon-copy">
                  <span
                    className={`arena-live-dot ${
                      streamStatus === "live" && !isRefreshing ? "is-live" : ""
                    }`}
                  />
                  <div>
                    <span className="arena-kicker">Live feed</span>
                    <strong>{liveRibbonLabel}</strong>
                  </div>
                </div>
                <span className="arena-meta-line">{streamStatus}</span>
              </div>
              <p>{liveRibbonSummary}</p>
            </div>

            <div className="arena-inline-stats">
              <article className="arena-inline-stat">
                <span className="arena-kicker">Target</span>
                <strong>{targetSummary?.name ?? "Raid Shop"}</strong>
                <small>{targetSummary?.repoPath ?? "lab/raid-shop"}</small>
              </article>
              <article className="arena-inline-stat">
                <span className="arena-kicker">Live agents</span>
                <strong>{liveAgentCount}</strong>
                <small>
                  {totalAgentCount
                    ? `${totalAgentCount} dispatched so far`
                    : "Scout will decide what to launch"}
                </small>
              </article>
              <article className="arena-inline-stat">
                <span className="arena-kicker">Confirmed</span>
                <strong>{findingCount}</strong>
                <small>
                  {scout
                    ? `${scout.riskAreas.length} risk areas mapped`
                    : "Scout map pending"}
                </small>
              </article>
              <article className="arena-inline-stat">
                <span className="arena-kicker">Containment</span>
                <strong>{totalVerifications ? `${blockedCount}/${totalVerifications}` : "Pending"}</strong>
                <small>{containmentLabel}</small>
              </article>
            </div>
          </div>

          <div className="arena-command-card">
            <div className="arena-command-head">
              <span className="arena-kicker">Run controls</span>
              <h3>Lead with one clean demo path.</h3>
              <p>
                Run the full duel for the smooth story. Manual controls stay available for
                rehearsing individual beats.
              </p>
            </div>
            <ActionButton
              className="spotlight primary"
              title="Run Full Duel"
              subtitle="Scout, dispatch, prove, patch, test, and re-attack"
              onClick={() => void runAction("full")}
              disabled={
                isRefreshing ||
                pendingAction !== null ||
                !snapshot?.canRunRed ||
                snapshot?.runBusy === true
              }
              pending={pendingAction === "full"}
            />
            <div className="arena-manual-controls">
              <span className="arena-kicker">Manual beats</span>
              <div className="arena-control-rail">
                <ActionButton
                  className="minor red"
                  title="Launch Red"
                  subtitle="Scout and confirm"
                  onClick={() => void runAction("red")}
                  disabled={
                    isRefreshing ||
                    pendingAction !== null ||
                    !snapshot?.canRunRed ||
                    snapshot?.runBusy === true
                  }
                  pending={pendingAction === "red"}
                />
                <ActionButton
                  className="minor blue"
                  title="Send Blue"
                  subtitle="Patch and test"
                  onClick={() => void runAction("blue")}
                  disabled={
                    isRefreshing ||
                    pendingAction !== null ||
                    !snapshot?.canRunBlue ||
                    snapshot?.runBusy === true
                  }
                  pending={pendingAction === "blue"}
                />
                <ActionButton
                  className="minor verify"
                  title="Verify"
                  subtitle="Replay proofs"
                  onClick={() => void runAction("verify")}
                  disabled={
                    isRefreshing ||
                    pendingAction !== null ||
                    !snapshot?.canRunVerify ||
                    snapshot?.runBusy === true
                  }
                  pending={pendingAction === "verify"}
                />
                <ActionButton
                  className="minor ghost"
                  title="Reset"
                  subtitle="Restore lab"
                  onClick={() => void runAction("reset")}
                  disabled={
                    isRefreshing || pendingAction !== null || snapshot?.runBusy === true
                  }
                  pending={pendingAction === "reset"}
                />
              </div>
            </div>
            <div className="arena-command-foot">
              <div>
                <span className="arena-kicker">Target repo</span>
                <strong>{targetSummary?.name ?? "Raid Shop"}</strong>
                <code className="arena-inline-code">
                  {targetSummary?.repoPath ?? "lab/raid-shop"}
                </code>
              </div>
              <div>
                <span className="arena-kicker">Artifacts</span>
                <strong>{snapshot?.artifactDirectory ?? "artifacts/current-run"}</strong>
                <p>
                  {snapshot?.runBusy
                    ? "Run outputs are being written now."
                    : "Proofs, patches, and verification outputs land here."}
                </p>
              </div>
            </div>
          </div>
        </section>

        {error ? <p className="arena-banner error">{error}</p> : null}

        <section className="arena-primary-grid">
          <Panel
            eyebrow="Live Agents"
            title={
              liveAgentCount > 1
                ? `${liveAgentCount} specialists running in parallel`
                : liveAgentCount === 1
                  ? "1 specialist on the board"
                  : "Awaiting specialist dispatch"
            }
            subtitle="These are the real specialist Codex workers for this run. The board stays focused on who is live, what they are touching, and what they confirmed."
            className="arena-panel-red"
          >
            <div className="arena-stat-row arena-stat-row-compact">
              <div className="arena-stat-chip">
                <span>Confirmed</span>
                <strong>{findingCount}</strong>
              </div>
              <div className="arena-stat-chip">
                <span>Blue patches</span>
                <strong>{patchCount}</strong>
              </div>
              <div className="arena-stat-chip">
                <span>Containment</span>
                <strong>{totalVerifications ? `${blockedCount}/${totalVerifications}` : "Pending"}</strong>
              </div>
            </div>

            {recentSignals.length ? (
              <div className="arena-signal-grid">
                {recentSignals.map((event, index) => (
                  <SignalCard
                    key={event.id}
                    event={event}
                    now={now}
                    featured={index === 0}
                  />
                ))}
              </div>
            ) : (
              <div className={`arena-empty ${snapshot?.runBusy ? "arena-empty-live" : ""}`}>
                The latest scout, proof, patch, and verify events will appear here.
              </div>
            )}

            <div className="arena-card-stack arena-agent-grid">
              {snapshot?.agents.length ? (
                snapshot.agents.map((agent) => (
                  <AgentCard
                    key={agent.id}
                    agent={agent}
                    selected={selectedAgent?.id === agent.id}
                    onClick={() => setSelectedAgentId(agent.id)}
                  />
                ))
              ) : (
                <div className={`arena-empty ${snapshot?.runBusy ? "arena-empty-live" : ""}`}>
                  Scout has not dispatched a specialist yet.
                </div>
              )}
            </div>

            {selectedAgent ? (
              <div className="arena-selected-panel arena-focus-card">
                <div className="arena-panel-head-tight">
                  <span className="arena-kicker">Selected agent</span>
                  <h3>{selectedAgent.title}</h3>
                  <p>{selectedAgent.summary}</p>
                </div>
                <div className="arena-contract-metrics">
                  <div>
                    <span className="arena-kicker">Status</span>
                    <strong>{selectedAgent.status}</strong>
                  </div>
                  <div>
                    <span className="arena-kicker">Candidate files</span>
                    <strong>{selectedAgent.candidateFiles.length}</strong>
                  </div>
                  <div>
                    <span className="arena-kicker">Findings</span>
                    <strong>{selectedAgent.findings.length}</strong>
                  </div>
                </div>
                {selectedAgent.hypothesis ? (
                  <div className="arena-contract-block">
                    <span className="arena-kicker">Hypothesis</span>
                    <p>{selectedAgent.hypothesis}</p>
                  </div>
                ) : null}
                <div className="arena-file-row">
                  {selectedAgent.candidateFiles.map((file) => (
                    <span key={file} className="arena-file-chip">
                      {file}
                    </span>
                  ))}
                </div>
                {selectedAgentArtifacts.length ? (
                  <div className="arena-contract-block">
                    <span className="arena-kicker">Agent run artifacts</span>
                    <div className="arena-reference-list">
                      {selectedAgentArtifacts.map((artifact) => (
                        <code key={artifact.relativePath}>{compactPath(artifact.relativePath)}</code>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </Panel>

          <Panel
            eyebrow="Confirmed Findings"
            title={selectedFinding?.title ?? "No finding selected"}
            subtitle="Only confirmed findings are handed off. The detail view keeps the proof, evidence, repair goal, and regression goal visible."
            className="arena-panel-center"
          >
            <div className="arena-card-stack">
              {snapshot?.findings.length ? (
                snapshot.findings.map((finding) => (
                  <FindingCard
                    key={finding.id}
                    finding={finding}
                    selected={selectedFinding?.id === finding.id}
                    onClick={() => setSelectedFindingId(finding.id)}
                  />
                ))
              ) : (
                <div className={`arena-empty ${snapshot?.runBusy ? "arena-empty-live" : ""}`}>
                  No findings have been confirmed yet.
                </div>
              )}
            </div>

            {selectedFinding ? (
              <div className="arena-selected-panel arena-focus-card">
                <div className="arena-panel-head-tight">
                  <span className="arena-kicker">Finding detail</span>
                  <h3>{selectedFinding.title}</h3>
                  <p>{selectedFinding.summary}</p>
                </div>
                <div className="arena-contract-metrics">
                  <div>
                    <span className="arena-kicker">Severity</span>
                    <strong>{selectedFinding.severity}</strong>
                  </div>
                  <div>
                    <span className="arena-kicker">Confidence</span>
                    <strong>{Math.round(selectedFinding.confidence * 100)}%</strong>
                  </div>
                  <div>
                    <span className="arena-kicker">State</span>
                    <strong>{selectedFindingStatus}</strong>
                  </div>
                </div>
                <div className="arena-contract-grid">
                  <div className="arena-contract-block">
                    <span className="arena-kicker">Repair goal</span>
                    <p>{selectedFinding.repairGoal}</p>
                  </div>
                  <div className="arena-contract-block">
                    <span className="arena-kicker">Regression goal</span>
                    <p>{selectedFinding.regressionGoal}</p>
                  </div>
                </div>
                <EvidenceBlock evidence={selectedFinding.evidence} />
              </div>
            ) : null}
          </Panel>

          <Panel
            eyebrow="Blue Team"
            title="Repair and verify"
            subtitle="Blue patches the real files, adds one regression test, and proves the same path is blocked on replay."
            className="arena-panel-blue"
          >
            <div className="arena-containment-banner">
              <div>
                <span className="arena-kicker">Containment status</span>
                <strong>{containmentLabel}</strong>
              </div>
              <StatusPill
                tone={
                  totalVerifications && blockedCount === totalVerifications
                    ? "calm"
                    : patchCount
                      ? "repair"
                      : "staged"
                }
                label={
                  totalVerifications && blockedCount === totalVerifications
                    ? "contained"
                    : patchCount
                      ? "repairing"
                      : "waiting"
                }
              />
            </div>

            <div className="arena-card-stack">
              {snapshot?.patches.length ? (
                snapshot.patches.map((patch) => (
                  <PatchCard
                    key={`${patch.findingId}-${patch.testName}`}
                    finding={patch.title}
                    summary={patch.summary}
                    testName={patch.testName}
                    files={patch.files}
                    diff={patch.diff}
                    suiteOutput={patch.suiteOutput}
                  />
                ))
              ) : (
                <div className={`arena-empty ${snapshot?.runBusy ? "arena-empty-live" : ""}`}>
                  Blue is waiting for a confirmed finding.
                </div>
              )}
            </div>

            <div className="arena-contract-block arena-verify-summary">
              <span className="arena-kicker">Verification</span>
              <strong>
                {totalVerifications
                  ? `${blockedCount}/${totalVerifications} blocked on replay`
                  : "Not run yet"}
              </strong>
              <p>
                {selectedVerification
                  ? selectedVerification.summary
                  : "The same proof will run again after Blue repairs the target repo."}
              </p>
            </div>

            <p className="arena-main-note">
              Blue workers patch disjoint findings in parallel, then the real target suite and proof
              replay decide whether containment is real.
            </p>

            <div className="arena-card-stack">
              {snapshot?.verification.length ? (
                snapshot.verification.map((verification) => (
                  <VerificationCard
                    key={verification.findingId}
                    verification={verification}
                  />
                ))
              ) : null}
            </div>
          </Panel>
        </section>

        <section className="arena-secondary-grid">
          <CollapsibleSection title="Scout map" subtitle="Attack-surface detail">
            <div className="arena-artifact-summary-grid">
              <article className="arena-artifact-summary-card">
                <span className="arena-kicker">Features</span>
                <strong>{scout?.routesOrFeatures.length ?? 0}</strong>
                <p>Surfaced routes, flows, or handlers in the target repo.</p>
              </article>
              <article className="arena-artifact-summary-card">
                <span className="arena-kicker">Risk areas</span>
                <strong>{scout?.riskAreas.length ?? 0}</strong>
                <p>Capability families chosen from real repo signals.</p>
              </article>
              <article className="arena-artifact-summary-card">
                <span className="arena-kicker">Dispatched</span>
                <strong>{scout?.recommendedAgentFamilies.length ?? 0}</strong>
                <p>Only scout-relevant specialists are launched.</p>
              </article>
            </div>

            {scout ? (
              <div className="arena-proof-stack">
                <article className="arena-proof-card arena-proof-card-highlight">
                  <span className="arena-kicker">Recommended families</span>
                  <strong>
                    {scout.recommendedAgentFamilies.length
                      ? scout.recommendedAgentFamilies.map((family) => familyLabel(family)).join(" • ")
                      : "None"}
                  </strong>
                  <p>{scout.target}</p>
                </article>

                {scout.routesOrFeatures.slice(0, 3).map((feature) => (
                  <article key={feature.id} className="arena-proof-card">
                    <span className="arena-kicker">{feature.category}</span>
                    <strong>{feature.title}</strong>
                    <div className="arena-file-row">
                      {feature.files.map((file) => (
                        <span key={file} className="arena-file-chip">
                          {file}
                        </span>
                      ))}
                    </div>
                  </article>
                ))}

                {scoutArtifacts.length ? (
                  <article className="arena-proof-card">
                    <span className="arena-kicker">Scout artifacts</span>
                    <strong>Prompt, log, and structured output</strong>
                    <div className="arena-reference-list">
                      {scoutArtifacts.map((artifact) => (
                        <code key={artifact.relativePath}>{compactPath(artifact.relativePath)}</code>
                      ))}
                    </div>
                  </article>
                ) : null}
              </div>
            ) : (
              <div className="arena-empty">Scout has not produced the repo map yet.</div>
            )}
          </CollapsibleSection>

          <CollapsibleSection title="Run traces" subtitle="Timeline and artifacts">
            <div className="arena-trace-grid">
              <div className="arena-card-stack">
                <article className="arena-proof-card arena-proof-card-highlight">
                  <span className="arena-kicker">Current run</span>
                  <strong>{snapshot?.artifactDirectory ?? "Waiting"}</strong>
                  <p>
                    {snapshot?.artifacts.length ?? 0} artifact records •{" "}
                    {artifactSummary.length
                      ? artifactSummary
                          .map(([kind, count]) => `${artifactLabel(kind)} ${count}`)
                          .join(" • ")
                      : "No artifacts written yet"}
                  </p>
                </article>

                <div className="arena-timeline">
                  {visibleEvents.length ? (
                    visibleEvents.map((event) => (
                      <article key={event.id} className="arena-timeline-item">
                        <div className="arena-timeline-meta">
                          <span className={`arena-pill compact ${eventBadge(event).toLowerCase()}`}>
                            {eventBadge(event)}
                          </span>
                          <span>{timeLabel(event.timestamp)}</span>
                        </div>
                        <strong>{compactEventLabel(event)}</strong>
                        <p>{eventDetail(event)}</p>
                      </article>
                    ))
                  ) : (
                    <div className="arena-empty">Awaiting the first scout event.</div>
                  )}
                </div>
              </div>

              <div className="arena-proof-stack">
                {recentArtifacts.map((artifact) => (
                  <ArtifactCard
                    key={artifact.relativePath}
                    kind={artifact.kind}
                    label={artifact.label}
                    path={artifact.relativePath}
                    updatedAt={artifact.updatedAt}
                  />
                ))}
              </div>
            </div>
          </CollapsibleSection>
        </section>
      </div>
    </main>
  );
}
