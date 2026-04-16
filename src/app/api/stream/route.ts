import { encodeEvent, getArenaOverview, subscribe } from "@/lib/arena/orchestrator";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const encoder = new TextEncoder();
  let closed = false;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let syncLoop: ReturnType<typeof setInterval> | null = null;
  let unsubscribe: (() => void) | null = null;
  const seenIds = new Set<string>();
  let lastSnapshotSignature = "";
  let syncInFlight = false;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (chunk: string) => {
        if (closed) {
          return;
        }
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const cleanup = () => {
        if (closed) {
          return;
        }
        closed = true;
        if (heartbeat) {
          clearInterval(heartbeat);
          heartbeat = null;
        }
        if (syncLoop) {
          clearInterval(syncLoop);
          syncLoop = null;
        }
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
        try {
          controller.close();
        } catch {
          // Ignore close races when the client disconnects.
        }
      };

      send(": arena-stream\n\n");

      const syncFromDisk = async () => {
        if (syncInFlight || closed) {
          return;
        }
        syncInFlight = true;
        try {
          const overview = await getArenaOverview({ source: "disk" });
          for (const event of overview.events) {
            if (seenIds.has(event.id)) {
              continue;
            }
            seenIds.add(event.id);
            if (event.snapshot) {
              lastSnapshotSignature = JSON.stringify(event.snapshot);
            }
            send(encodeEvent(event));
          }

          const nextSnapshotSignature = JSON.stringify(overview.snapshot);
          if (nextSnapshotSignature !== lastSnapshotSignature) {
            lastSnapshotSignature = nextSnapshotSignature;
            send(
              encodeEvent({
                id: `snapshot-sync-${Date.now()}`,
                type: "snapshot.updated",
                timestamp: new Date().toISOString(),
                summary: overview.snapshot.stageLabel,
                snapshot: overview.snapshot,
              }),
            );
          }
        } finally {
          syncInFlight = false;
        }
      };

      await syncFromDisk();

      unsubscribe = subscribe((event) => {
        if (seenIds.has(event.id)) {
          return;
        }
        seenIds.add(event.id);
        if (event.snapshot) {
          lastSnapshotSignature = JSON.stringify(event.snapshot);
        }
        send(encodeEvent(event));
      });

      heartbeat = setInterval(() => {
        send(": heartbeat\n\n");
      }, 15000);
      syncLoop = setInterval(() => {
        void syncFromDisk();
      }, 900);

      if (request.signal.aborted) {
        cleanup();
        return;
      }
      request.signal.addEventListener("abort", cleanup, { once: true });
    },
    cancel() {
      if (heartbeat) {
        clearInterval(heartbeat);
      }
      if (syncLoop) {
        clearInterval(syncLoop);
      }
      if (unsubscribe) {
        unsubscribe();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
