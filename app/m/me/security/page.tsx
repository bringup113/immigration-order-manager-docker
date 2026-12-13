"use client";

import { MobileSecurity } from "@/components/mobile/mobile-security";
import { MobileShell } from "@/components/mobile/mobile-shell";

export default function MobileSecurityPage() {
  return <MobileShell title="我的" backHref="/m/me"><h1 className="mb-3 text-2xl font-bold">登录与安全</h1><MobileSecurity /></MobileShell>;
}
