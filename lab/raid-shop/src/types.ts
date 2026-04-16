export interface Product {
  id: string;
  name: string;
  priceInr: number;
  sku: string;
}

export interface UserRecord {
  id: string;
  email: string;
  password: string;
  role: "user" | "admin";
  displayName: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
  unitPriceInr: number;
}

export interface OrderRecord {
  id: string;
  userId: string;
  totalInr: number;
  items: CartItem[];
}

export interface ResetTokenRecord {
  token: string;
  expiresAt: number;
}

export interface LabState {
  products: Product[];
  users: UserRecord[];
  carts: Record<string, CartItem[]>;
  orders: OrderRecord[];
  resetTokens: Record<string, ResetTokenRecord>;
}
