import { checkoutPreviewEnabled } from "../checkout/contracts";
export function receiptSecurityEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return !["NETLIFY", "DEPLOY_URL", "CONTEXT", "RENDER", "RAILWAY_ENVIRONMENT", "FLY_APP_NAME"].some((key) => Boolean(env[key])) && checkoutPreviewEnabled(env) && env.RECEIPT_SECURITY_FOUNDATIONS_ENABLED === "true" && env.RECEIPT_SECURITY_MODE === "synthetic";
}
export const SIMULATED_NOTICE = "Simulated screening fixture only. No malware screening or receipt rendering has occurred. Payment decisions remain blocked.";

export function receiptScreeningText(state: string): string {
  const labels: Record<string, string> = {
    not_registered: "Awaiting receipt",
    uploading: "Upload reserved",
    quarantined: "Original quarantined",
    processing: "Simulated check in progress",
    simulated_clear: "Simulated fixture available",
    simulated_reject: "Simulated fixture rejected",
    failed: "Processing unavailable",
  };
  return labels[state] || "Screening unavailable";
}
