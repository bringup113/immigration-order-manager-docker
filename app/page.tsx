import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { LoadingState } from "@/components/data-state";
import { DesktopWorkbench } from "@/components/desktop-workbench";

export default function Home() {
  return (
    <Suspense fallback={<AppShell><LoadingState /></AppShell>}>
      <DesktopWorkbench />
    </Suspense>
  );
}
