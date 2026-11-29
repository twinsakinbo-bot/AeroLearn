import AppShell from "@/components/app-shell";
import { retailPreviewEnabled } from "@/lib/retail/contracts";
import { campaignsEnabled } from "@/lib/campaigns/contracts";
export const dynamic = "force-dynamic";
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell retailPreview={retailPreviewEnabled()} campaignsPreview={campaignsEnabled()}>{children}</AppShell>;
}
