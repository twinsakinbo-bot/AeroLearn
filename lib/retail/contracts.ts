export type RetailPlan = {
  id: "basic" | "weekly" | "monthly" | "term" | "annual";
  name: string;
  amount: number;
  days: number | null;
  recommended: boolean;
  questionLimit: number;
  mockLimit: number;
  mockPeriod: "day" | "week";
};
export type RetailContext = {
  enabled: boolean;
  entitlement: {
    tier: "basic" | "pro";
    planId: string;
    name: string;
    grandfathered: boolean;
    expiresAt: unknown;
    questionLimit: number | null;
    mockLimit: number | null;
    mockPeriod: "day" | "week";
  };
  day: string;
  week: string;
  timezone: "Africa/Lagos";
  questionsUsed: number;
  mocksUsed: number;
  questionResetsAt: string;
  mockResetsAt: string;
};
export const naira = (amount: number) =>
  amount === 0 ? "Free" : `₦${amount.toLocaleString("en-NG")}`;

/** Server switch only. No query string, cookie or NEXT_PUBLIC flag can open it. */
export function retailPreviewEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return (
    env.RETAIL_ENTITLEMENTS_PREVIEW_ENABLED === "true" &&
    env.RETAIL_PREVIEW_MODE === "synthetic" &&
    !env.VERCEL_ENV &&
    !env.VERCEL_URL &&
    env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:59321"
  );
}

export function expiryText(raw: unknown): string {
  if (raw == null) return "No expiry";
  const value =
    typeof raw === "object" && raw && "__ts" in raw
      ? Number((raw as { __ts: { s: number } }).__ts.s) * 1000
      : typeof raw === "object" && raw && "seconds" in raw
        ? Number((raw as { seconds: number }).seconds) * 1000
        : String(raw);
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString("en-NG", {
        timeZone: "Africa/Lagos",
        dateStyle: "medium",
        timeStyle: "short",
      }) + " WAT"
    : "Check your existing grant";
}
