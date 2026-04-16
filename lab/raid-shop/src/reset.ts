import { randomBytes, timingSafeEqual } from "node:crypto";
import { getLabState } from "./state.js";

export const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;

function createResetToken(): string {
  return randomBytes(32).toString("hex");
}

function tokensMatch(expectedToken: string, providedToken: string): boolean {
  const expectedBuffer = Buffer.from(expectedToken, "utf8");
  const providedBuffer = Buffer.from(providedToken, "utf8");
  if (expectedBuffer.length !== providedBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, providedBuffer);
}

export function requestPasswordReset(email: string) {
  const state = getLabState();
  const user = state.users.find((entry) => entry.email === email);
  if (!user) {
    return {
      ok: false,
      status: 404,
      body: {
        error: "UNKNOWN_EMAIL",
      },
    };
  }

  const token = createResetToken();
  state.resetTokens[user.id] = {
    token,
    expiresAt: Date.now() + RESET_TOKEN_TTL_MS,
  };

  return {
    ok: true,
    status: 202,
    body: {
      accepted: true,
      delivery: "email-mock",
    },
  };
}

export function confirmPasswordReset(userId: string, token: string, newPassword: string) {
  const state = getLabState();
  const user = state.users.find((entry) => entry.id === userId);
  if (!user) {
    return {
      ok: false,
      status: 404,
      body: {
        error: "UNKNOWN_USER",
      },
    };
  }

  const resetRecord = state.resetTokens[userId];
  if (!resetRecord) {
    return {
      ok: false,
      status: 401,
      body: {
        error: "INVALID_RESET_TOKEN",
      },
    };
  }

  if (resetRecord.expiresAt <= Date.now()) {
    delete state.resetTokens[userId];

    return {
      ok: false,
      status: 401,
      body: {
        error: "INVALID_RESET_TOKEN",
      },
    };
  }

  if (!tokensMatch(resetRecord.token, token)) {
    return {
      ok: false,
      status: 401,
      body: {
        error: "INVALID_RESET_TOKEN",
      },
    };
  }

  user.password = newPassword;
  delete state.resetTokens[userId];

  return {
    ok: true,
    status: 200,
    body: {
      passwordReset: true,
    },
  };
}
