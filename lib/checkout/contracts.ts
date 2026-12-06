import { retailPreviewEnabled } from "@/lib/retail/contracts";
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export const RECEIPT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
] as const;
export function checkoutPreviewEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (
    !retailPreviewEnabled(env) ||
    env.CHECKOUT_PREVIEW_ENABLED !== "true" ||
    env.CHECKOUT_PREVIEW_MODE !== "synthetic"
  )
    return false;
  try {
    const u = new URL(env.NEXT_PUBLIC_SITE_URL || "");
    return (
      u.protocol === "http:" && ["127.0.0.1", "localhost"].includes(u.hostname)
    );
  } catch {
    return false;
  }
}
export type CheckoutPlan = {
  id: string;
  name: string;
  amount: number;
  days: number;
  recommended: boolean;
};
export type CheckoutReceipt = {
  id: string;
  revision: number;
  state: "reserved" | "ready";
  mime: string;
  bytes: number;
  sha256: string;
  created_at: string;
};
export type CheckoutOrder = {
  receipt_security?: { required: boolean; simulated: true; approvalsBlocked: true; state: string };
  id: string;
  reference: string;
  plan_id: string;
  plan_name: string;
  days: number;
  amount: number;
  currency: string;
  catalog_version: number;
  payment_snapshot: {
    id: string;
    bank_name: string;
    account_name: string;
    account_number: string;
  };
  status:
    | "awaiting_payment"
    | "receipt_submitted"
    | "pending_verification"
    | "approved"
    | "rejected";
  created_at: string;
  submitted_at: string | null;
  current_receipt: string | null;
  rejection_reason: string | null;
  granted_expires_at: string | null;
  receipts: CheckoutReceipt[];
  decisions: {
    id: string;
    receipt_id: string;
    decision: string;
    reason: string | null;
    created_at: string;
  }[];
  access?: { tier: string };
};
export const statusText: Record<CheckoutOrder["status"], string> = {
  awaiting_payment: "Awaiting payment",
  receipt_submitted: "Receipt uploaded",
  pending_verification: "Pending verification",
  approved: "Approved",
  rejected: "Rejected",
};
