import { NextResponse } from "next/server";
import { getArenaOverview, startArenaAction } from "@/lib/arena/orchestrator";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await startArenaAction("red");
    return NextResponse.json(await getArenaOverview({ source: "memory" }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to start red run";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
