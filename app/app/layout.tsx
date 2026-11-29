import AppShell from "@/components/app-shell";
import { retailPreviewEnabled } from "@/lib/retail/contracts";
export const dynamic = "force-dynamic";
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell retailPreview={retailPreviewEnabled()}>{children}</AppShell>;
}
