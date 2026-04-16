import { NextResponse } from "next/server";
import { resetArena } from "@/lib/arena/orchestrator";

export const dynamic = "force-dynamic";

export async function POST() {
  return NextResponse.json(await resetArena());
}
