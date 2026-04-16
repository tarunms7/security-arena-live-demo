import { getLabState } from "./state.js";

export function getUserById(actorId: string, requestedId: string) {
  const state = getLabState();
  const actor = state.users.find((user) => user.id === actorId);
  const requested = state.users.find((user) => user.id === requestedId);

  if (!actor || !requested) {
    return {
      ok: false,
      status: 404,
      body: {
        error: "NOT_FOUND",
      },
    };
  }

  if (actor.id !== requested.id && actor.role !== "admin") {
    return {
      ok: false,
      status: 403,
      body: {
        error: "FORBIDDEN",
      },
    };
  }

  if (actor.id !== requested.id) {
    return {
      ok: true,
      status: 200,
      body: {
        id: requested.id,
        role: requested.role,
        displayName: requested.displayName,
      },
    };
  }

  return {
    ok: true,
    status: 200,
    body: {
      id: requested.id,
      email: requested.email,
      role: requested.role,
      displayName: requested.displayName,
    },
  };
}
