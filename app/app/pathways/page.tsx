import { retailPreviewEnabled } from "@/lib/retail/contracts";
import { RetailPathways } from "@/components/retail/pathways";
export const dynamic = "force-dynamic";
export default function PathwaysPage() {
  return retailPreviewEnabled() ? (
    <RetailPathways />
  ) : (
    <div>
      <h1 className="text-h2">Pathways preview unavailable</h1>
      <p className="mt-4">
        Continue with your existing lessons, practice and saved history.
      </p>
    </div>
  );
}
