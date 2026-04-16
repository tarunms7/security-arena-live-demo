"use client";

import { useEffect, useRef, useState } from "react";
import type { ArenaEvent, ArenaSnapshot } from "@/types/arena";

type ControlAction = "red" | "blue" | "verify" | "reset" | "full";
type StreamStatus = "connecting" | "live" | "reconnecting" | "offline";

interface ControlResponse {
  snapshot?: ArenaSnapshot;
  events?: ArenaEvent[];
  error?: string;
  runId?: string;
}

function isEvent(value: unknown): value is ArenaEvent {
  return typeof value === "object" && value !== null && "id" in value;
}

export function useArenaLiveData() {
  const [snapshot, setSnapshot] = useState<ArenaSnapshot | null>(null);
  const [events, setEvents] = useState<ArenaEvent[]>([]);
  const [streamStatus, setStreamStatus] =
    useState<StreamStatus>("connecting");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pendingAction, setPendingAction] = useState<ControlAction | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const streamRef = useRef<EventSource | null>(null);
  const lastLiveEventAtRef = useRef<number>(0);
  const streamStatusRef = useRef<StreamStatus>("connecting");
  const snapshotRef = useRef<ArenaSnapshot | null>(null);

  async function fetchSnapshotData() {
    const response = await fetch("/api/overview", {
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`Arena state request failed with ${response.status}`);
    }
    const payload = (await response.json()) as {
      snapshot: ArenaSnapshot;
      events: ArenaEvent[];
    };
    return payload;
  }

  function applySnapshot(payload: {
    snapshot: ArenaSnapshot;
    events: ArenaEvent[];
  }) {
    setSnapshot(payload.snapshot);
    seenIdsRef.current = new Set();
    const normalizedEvents = payload.events.filter(isEvent);
    for (const event of normalizedEvents) {
      seenIdsRef.current.add(event.id);
    }
    setEvents(normalizedEvents);
    setError(null);
  }

  useEffect(() => {
    streamStatusRef.current = streamStatus;
  }, [streamStatus]);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    let cancelled = false;

    async function refreshOverview(options?: { silent?: boolean }) {
      if (!options?.silent) {
        setIsRefreshing(true);
      }
      try {
        if (cancelled) {
          return;
        }
        const payload = await fetchSnapshotData();
        if (cancelled) {
          return;
        }
        applySnapshot(payload);
      } catch (nextError) {
        if (!cancelled) {
          setError(
            nextError instanceof Error
              ? nextError.message
              : "Unable to load arena state.",
          );
        }
      } finally {
        if (!cancelled && !options?.silent) {
          setIsRefreshing(false);
        }
      }
    }

    void refreshOverview();

    if (typeof window === "undefined" || !("EventSource" in window)) {
      setStreamStatus("offline");
      return () => {
        cancelled = true;
      };
    }

    const source = new EventSource("/api/stream");
    streamRef.current = source;

    source.onopen = () => {
      lastLiveEventAtRef.current = Date.now();
      setStreamStatus("live");
    };

    source.onerror = () => {
      setStreamStatus((current) =>
        current === "offline" ? "offline" : "reconnecting",
      );
    };

    source.onmessage = (message) => {
      try {
        const parsed = JSON.parse(message.data) as ArenaEvent;
        if (!isEvent(parsed)) {
          return;
        }
        lastLiveEventAtRef.current = Date.now();
        setStreamStatus("live");
        if (seenIdsRef.current.has(parsed.id)) {
          if (parsed.type === "snapshot.updated" && parsed.snapshot) {
            setSnapshot(parsed.snapshot);
          }
          return;
        }
        seenIdsRef.current.add(parsed.id);
        setEvents((current) => [...current, parsed]);
        if (parsed.snapshot) {
          setSnapshot(parsed.snapshot);
        }
      } catch {
        setError("A live event could not be parsed.");
      }
    };

    const fallbackRefresh = window.setInterval(() => {
      const shouldRefresh =
        streamStatusRef.current !== "live" ||
        snapshotRef.current?.runBusy === true ||
        Date.now() - lastLiveEventAtRef.current > 5000;
      if (shouldRefresh) {
        void refreshOverview({ silent: true });
      }
    }, 2500);

    const handleVisibility = () => {
      if (!document.hidden) {
        void refreshOverview({ silent: true });
      }
    };

    window.addEventListener("focus", handleVisibility);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(fallbackRefresh);
      window.removeEventListener("focus", handleVisibility);
      document.removeEventListener("visibilitychange", handleVisibility);
      source.close();
      streamRef.current = null;
    };
  }, []);

  const refresh = async () => {
    setIsRefreshing(true);
    try {
      const payload = await fetchSnapshotData();
      applySnapshot(payload);
    } finally {
      setIsRefreshing(false);
    }
  };

  const runAction = async (action: ControlAction) => {
    setPendingAction(action);
    setError(null);
    try {
      const response = await fetch(`/api/control/${action}`, {
        method: "POST",
      });
      const payload = (await response.json()) as ControlResponse;
      if (!response.ok) {
        throw new Error(payload.error ?? `Failed to run ${action}`);
      }
      if (payload.snapshot && payload.events) {
        applySnapshot({
          snapshot: payload.snapshot,
          events: payload.events,
        });
      } else if (payload.snapshot) {
        setSnapshot(payload.snapshot);
      }
    } catch (nextError) {
      setError(
        nextError instanceof Error
          ? nextError.message
          : `Failed to run ${action}.`,
      );
    } finally {
      setPendingAction(null);
    }
  };

  return {
    snapshot,
    events,
    error,
    streamStatus,
    isRefreshing,
    pendingAction,
    refresh,
    runAction,
    liveSource: streamRef.current,
  };
}
