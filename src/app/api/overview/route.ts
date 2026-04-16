import { NextResponse } from "next/server";
import { getArenaOverview } from "@/lib/arena/orchestrator";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getArenaOverview());
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load arena overview.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
