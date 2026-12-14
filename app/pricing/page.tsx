import LegacyPricing from "@/components/retail/legacy-pricing";
import { metadata as legacyMetadata } from "@/components/retail/legacy-pricing";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { RetailPricing } from "@/components/retail/pricing";
import { retailPreviewEnabled } from "@/lib/retail/contracts";
import { loadRetailCatalog } from "@/lib/retail/server";
export const dynamic = "force-dynamic";
export function generateMetadata() {
  return retailPreviewEnabled()
    ? {
        title: "Personal learning plans",
        description:
          "Compare free Basic and four Pro durations for approved learning, bank practice and saved worked review.",
        robots: { index: false, follow: false },
      }
    : legacyMetadata;
}
export default async function PricingPage() {
  if (!retailPreviewEnabled()) return <LegacyPricing />;
  try {
    const plans = await loadRetailCatalog();
    return (
      <MarketingShell compactHeader>
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
          <p className="text-overline uppercase tracking-wider text-accent">
            Personal learning
          </p>
          <h1 className="mt-4 max-w-3xl text-h1 font-bold">
            Keep learning. Choose your pace.
          </h1>
          <p className="mb-10 mt-5 max-w-2xl text-lg text-muted">
            Basic is free forever. Pro adds more approved learning and practice,
            with one core entitlement across four durations.
          </p>
          <RetailPricing plans={plans} />
        </div>
      </MarketingShell>
    );
  } catch {
    return (
      <MarketingShell compactHeader>
        <div className="mx-auto max-w-3xl px-5 py-16">
          <h1 className="text-h1">Pricing preview unavailable</h1>
          <p role="alert" className="mt-5">
            The approved catalog could not be loaded. Please return later; no
            payment can be submitted.
          </p>
        </div>
      </MarketingShell>
    );
  }
}
