import "server-only"

import { isProUser, isUnverifiedTrustPass } from "@/lib/plan-access"
import { getSupabaseAdmin } from "@/lib/supabase/admin"

/** Legacy feature checks use current enrollment, never an old JWT/UI marker.
 * Core retail grants authorize their own bank/lesson rules, not new AI rights.
 */
export async function isServerProUser(uid: string, profile: Parameters<typeof isProUser>[0]): Promise<boolean> {
  if (!isProUser(profile)) return false
  if (!isUnverifiedTrustPass(profile)) return true
  const { data, error } = await getSupabaseAdmin().rpc("retail_preview_enrolled", { p_uid: uid })
  if (error || typeof data !== "boolean") throw new Error("Enrollment decision unavailable")
  return !data
}
