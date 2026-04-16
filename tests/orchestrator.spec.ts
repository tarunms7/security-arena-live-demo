import { beforeEach, describe, expect, it } from "vitest";
import {
  encodeEvent,
  getArenaOverview,
  resetArena,
} from "../src/lib/arena/orchestrator";

describe("local arena orchestrator", () => {
  beforeEach(async () => {
    await resetArena();
  });

  it("starts from a ready state with the local target repo configured", async () => {
    const { snapshot } = await getArenaOverview();

    expect(snapshot.canRunRed).toBe(true);
    expect(snapshot.canRunBlue).toBe(false);
    expect(snapshot.canRunVerify).toBe(false);
    expect(snapshot.targetSummary.name).toBe("Raid Shop");
    expect(snapshot.targetSummary.repoPath).toContain("lab/raid-shop");
    expect(snapshot.targetSummary.attackSurface).toContain("src/cart.ts");
  });

  it("resets into an idle arena with the expected specialist families armed for scout", async () => {
    const { snapshot } = await getArenaOverview();

    expect(snapshot.securityState).toBe("idle");
    expect(snapshot.scout).toBeNull();
    expect(snapshot.findings).toEqual([]);
    expect(snapshot.chains.map((chain) => chain.id)).toEqual([
      "TrustBoundaryAgent",
      "AuthorizationAgent",
      "IdentityFlowAgent",
    ]);
    expect(snapshot.chains[0]?.files).toContain("src/cart.ts");
    expect(snapshot.chains[1]?.files).toContain("src/users.ts");
    expect(snapshot.chains[2]?.files).toContain("src/reset.ts");
  });

  it("encodes SSE events in the expected format", () => {
    const payload = encodeEvent({
      id: "event_0001",
      type: "run.started",
      timestamp: "2026-04-16T00:00:00.000Z",
      summary: "hello",
    });

    expect(payload).toContain("id: event_0001");
    expect(payload).toContain('"summary":"hello"');
    expect(payload).not.toContain("event:");
  });
});
