import {
  flushArenaPersistence,
  getArenaOverview,
  resetArena,
  startArenaAction,
} from "../src/lib/arena/orchestrator";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  await resetArena();
  const { runId } = await startArenaAction("full");

  const startedAt = Date.now();
  while (Date.now() - startedAt < 600_000) {
    const { snapshot } = await getArenaOverview();
    if (!snapshot.runBusy && snapshot.securityState !== "idle") {
      await flushArenaPersistence();
      const { snapshot: finalSnapshot } = await getArenaOverview();
      console.log(
        JSON.stringify(
          {
            runId,
            securityState: finalSnapshot.securityState,
            stageLabel: finalSnapshot.stageLabel,
            findings: finalSnapshot.findings.map((finding) => ({
              id: finding.id,
              title: finding.title,
              verificationStatus: finding.verificationStatus,
            })),
            verification: finalSnapshot.verification,
            artifactDirectory: finalSnapshot.artifactDirectory,
          },
          null,
          2,
        ),
      );

      if (finalSnapshot.securityState === "contained") {
        return;
      }
      throw new Error(`Full duel finished in unexpected state: ${finalSnapshot.securityState}`);
    }
    await sleep(250);
  }

  throw new Error("Timed out waiting for the full duel to finish.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
