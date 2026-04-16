import type { LabState } from "./types.js";

function createInitialState(): LabState {
  return {
    products: [
      {
        id: "prod_laptop_pro",
        name: "ForgeBook Pro 16",
        priceInr: 129999,
        sku: "FBP-16",
      },
      {
        id: "prod_mouse",
        name: "Signal Mouse",
        priceInr: 2499,
        sku: "SIG-MSE",
      },
    ],
    users: [
      {
        id: "user_001",
        email: "attacker@raid.local",
        password: "dev-password",
        role: "user",
        displayName: "Mallory Analyst",
      },
      {
        id: "user_900",
        email: "admin@raid.local",
        password: "admin-password",
        role: "admin",
        displayName: "Root Operator",
      },
    ],
    carts: {
      user_001: [],
    },
    orders: [],
    resetTokens: {},
  };
}

let currentState = createInitialState();

export function getLabState(): LabState {
  return currentState;
}

export function resetLabState(): LabState {
  currentState = createInitialState();
  return currentState;
}
