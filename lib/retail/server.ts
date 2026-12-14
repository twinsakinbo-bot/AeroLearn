import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { RetailPlan } from "./contracts";
export async function loadRetailCatalog(): Promise<RetailPlan[]> {
  const { data, error } = await getSupabaseAdmin().rpc("retail_catalog");
  if (error || !Array.isArray(data) || data.length !== 5)
    throw new Error("Catalog unavailable");
  return data as RetailPlan[];
}
