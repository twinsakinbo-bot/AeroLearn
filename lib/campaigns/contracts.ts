import { retailPreviewEnabled } from "@/lib/retail/contracts";
export const campaignStates = [
  "draft",
  "scheduled",
  "active",
  "paused",
  "closed",
  "completed",
] as const;
export type CampaignState = (typeof campaignStates)[number];
export type CampaignTerms = {
  slug: string;
  name: string;
  description: string;
  opens_at: string;
  closes_at: string;
  duration_days: number;
  cap: number;
  batches: number[];
  unit_estimate: number;
  budget: number;
};
export type CampaignSummary = CampaignTerms & {
  id: string;
  state: CampaignState;
  phase: number;
  invitations: number;
  claims: number;
  activeGrants: number;
  expirations: number;
  remaining: number;
  admissionLimit: number;
  committedEstimate: number;
  maximumEstimate: number;
};
export type PromotionalGrant = {
  id: string;
  campaignId?: string;
  name?: string;
  startsAt: string;
  expiresAt: string;
};
/** No hosted activation path: explicit local switches + fixed disposable backend. */
export function campaignsEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  let local = false;
  try {
    const u = new URL(env.NEXT_PUBLIC_SITE_URL || "");
    local =
      u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname);
  } catch {
    return false;
  }
  return (
    local &&
    retailPreviewEnabled(env) &&
    env.CAMPAIGN_PREVIEW_ENABLED === "true" &&
    env.CAMPAIGN_PREVIEW_MODE === "synthetic" &&
    !env.NETLIFY &&
    !env.DEPLOY_URL &&
    !env.CONTEXT &&
    !env.RENDER &&
    !env.RAILWAY_ENVIRONMENT &&
    !env.FLY_APP_NAME
  );
}
export function validTerms(
  value: unknown,
  create = true,
): value is CampaignTerms {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as CampaignTerms;
  const fields = [
    "name",
    "description",
    "opens_at",
    "closes_at",
    "duration_days",
    "cap",
    "batches",
    "unit_estimate",
    "budget",
    ...(create ? ["slug"] : []),
  ];
  if (
    Object.keys(v).some((k) => !fields.includes(k)) ||
    Object.keys(v).length !== fields.length
  )
    return false;
  if (
    create &&
    (typeof v.slug !== "string" || !/^[a-z0-9-]{3,60}$/.test(v.slug))
  )
    return false;
  if (
    typeof v.name !== "string" ||
    v.name.trim().length < 3 ||
    v.name.length > 100 ||
    typeof v.description !== "string" ||
    v.description.trim().length < 10 ||
    v.description.length > 1000
  )
    return false;
  if (
    ![v.opens_at, v.closes_at].every(
      (x) =>
        typeof x === "string" &&
        /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(x) &&
        Number.isFinite(Date.parse(x)),
    )
  )
    return false;
  const interval = Date.parse(v.closes_at) - Date.parse(v.opens_at);
  return (
    interval > 0 &&
    interval <= 365 * 86400000 &&
    Number.isInteger(v.duration_days) &&
    v.duration_days >= 1 &&
    v.duration_days <= 365 &&
    Number.isInteger(v.cap) &&
    v.cap >= 1 &&
    v.cap <= 1000 &&
    Array.isArray(v.batches) &&
    v.batches.length > 0 &&
    v.batches.length <= 12 &&
    v.batches.every((x) => Number.isInteger(x) && x > 0) &&
    v.batches.reduce((a, b) => a + b, 0) === v.cap &&
    Number.isInteger(v.unit_estimate) &&
    v.unit_estimate >= 0 &&
    v.unit_estimate <= 12000 &&
    Number.isInteger(v.budget) &&
    v.budget >= 0 &&
    v.budget <= 12000 &&
    v.cap * v.unit_estimate <= v.budget &&
    (!create ||
      v.slug !== "student-early-access" ||
      (v.duration_days === 30 && v.cap <= 25))
  );
}
export function initialCampaign(now = Date.now()): CampaignTerms {
  return {
    slug: "student-early-access",
    name: "Student Early Access",
    description:
      "A free, synthetic learning preview: core Pro practice and lessons for 30 days. No card, receipt, renewal or automatic charge. Billed AI is excluded.",
    opens_at: new Date(now - 60000).toISOString(),
    closes_at: new Date(now + 30 * 86400000).toISOString(),
    duration_days: 30,
    cap: 25,
    batches: [5, 10, 10],
    unit_estimate: 480,
    budget: 12000,
  };
}
export function remainingDuration(expiresAt: string, now = Date.now()): string {
  const ms = Date.parse(expiresAt) - now;
  return ms <= 0
    ? "Expired"
    : ms < 86400000
      ? "Less than a day remaining"
      : `${Math.ceil(ms / 86400000)} days remaining`;
}
