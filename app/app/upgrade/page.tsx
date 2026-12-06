import { checkoutPreviewEnabled } from "@/lib/checkout/contracts";
import LegacyUpgrade from "@/components/retail/legacy-upgrade";
import { RetailPricing } from "@/components/retail/pricing";
import {
  RetailAccount,
  AccessCodeDisclosure,
} from "@/components/retail/account";
import { retailPreviewEnabled } from "@/lib/retail/contracts";
import { loadRetailCatalog } from "@/lib/retail/server";
export const dynamic = "force-dynamic";
export default async function UpgradePage() {
  if (!retailPreviewEnabled()) return <LegacyUpgrade />;
  try {
    const plans = await loadRetailCatalog();
    return (
      <div className="space-y-8">
        <header>
          <p className="text-overline uppercase text-accent">
            Personal learning
          </p>
          <h1 className="mt-3 text-h1 font-bold">Your plan, your pace</h1>
          <p className="mt-4 text-muted">
            Keep your progress. Compare the same core Pro learning across four
            durations.
          </p>
        </header>
        <RetailAccount />
        <AccessCodeDisclosure />
        <RetailPricing plans={plans} showComparison={false} checkoutEnabled={checkoutPreviewEnabled()} />
      </div>
    );
  } catch {
    return (
      <div>
        <h1 className="text-h2">Pricing preview unavailable</h1>
        <p role="alert" className="mt-4">
          The catalog could not be loaded. No payment can be submitted. Your
          saved learning remains available.
        </p>
        <AccessCodeDisclosure />
      </div>
    );
  }
}
