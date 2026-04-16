import { NextResponse } from "next/server";
import { getArenaOverview, startArenaAction } from "@/lib/arena/orchestrator";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await startArenaAction("full");
    return NextResponse.json(await getArenaOverview({ source: "memory" }));
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to start full duel";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
