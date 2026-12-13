"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Home, Search, UserRound, BriefcaseBusiness, ChevronLeft } from "lucide-react";
import { useCurrentUser } from "@/components/current-user-provider";
import { MobilePwaRegistration } from "@/components/mobile/mobile-pwa";

const items = [
  { href: "/m", label: "工作台", icon: Home, permission: "dashboard.read" },
  { href: "/m/orders", label: "订单", icon: BriefcaseBusiness, permission: "orders.read" },
  { href: "/m/search", label: "搜索", icon: Search, permission: "orders.read" },
  { href: "/m/me", label: "我的", icon: UserRound, permission: "" },
];

export function MobileShell({
  title,
  subtitle,
  children,
  backHref,
  action,
  hideNavigation = false,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  backHref?: string;
  action?: React.ReactNode;
  hideNavigation?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useCurrentUser();
  const can = (permission: string) =>
    !permission || user.permissions.includes("*") || user.permissions.includes(permission);

  useEffect(() => {
    if (!user.mustChangePassword && !user.mfaRequired) return;
    if (pathname !== "/m/me/security") router.replace("/m/me/security");
  }, [pathname, router, user.mustChangePassword, user.mfaRequired]);

  if ((user.mustChangePassword || user.mfaRequired) && pathname !== "/m/me/security") {
    return <div className="grid min-h-dvh place-items-center bg-background px-6 text-center text-sm text-slate-500">正在进入登录与安全设置…</div>;
  }

  return (
    <div className="min-h-dvh bg-secondary text-slate-900">
      <MobilePwaRegistration />
      <div className="mobile-app mx-auto min-h-dvh max-w-[520px] bg-background">
        {backHref ? (
          <header className="ios-bar sticky z-20 bg-background">
            <Link href={backHref} aria-label={`返回${title}`} className="ios-back">
              <ChevronLeft size={17} /> {title}
            </Link>
            {action}
          </header>
        ) : (
          <header className="ios-heading">
            <div>
              {subtitle && <small>{subtitle}</small>}
              <h1>{title}</h1>
            </div>
            {action}
          </header>
        )}
        <main className={`min-h-[calc(100dvh-150px)] px-4 ${hideNavigation ? "pb-[env(safe-area-inset-bottom)]" : "pb-[calc(80px+env(safe-area-inset-bottom))]"}`}>
          {children}
        </main>
        {!hideNavigation && <nav aria-label="手机端主导航" className="ios-bottom-nav fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[520px]">
          {items.map(({ href, label, icon: Icon, permission }) => {
            if (!can(permission)) return <span key={href} />;
            const active = href === "/m" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
              >
                <Icon size={21} strokeWidth={active ? 2.3 : 1.8} />
                {label}
              </Link>
            );
          })}
        </nav>}
      </div>
    </div>
  );
}
