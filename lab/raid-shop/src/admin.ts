import { getLabState } from "./state.js";

export function getAdminPanel(actorId: string) {
  const user = getLabState().users.find((entry) => entry.id === actorId);
  if (!user || user.role !== "admin") {
    return {
      ok: false,
      status: 403,
      body: {
        error: "FORBIDDEN",
      },
    };
  }

  return {
    ok: true,
    status: 200,
    body: {
      title: "Revenue Control Room",
      flags: ["bulk_refunds", "discount_overrides", "merchant_payouts"],
    },
  };
}
