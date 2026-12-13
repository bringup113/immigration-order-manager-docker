"use client";

import Link from "next/link";
import { ChevronRight, LogOut, Monitor, ShieldCheck, Smartphone } from "lucide-react";
import { useCurrentUser } from "@/components/current-user-provider";
import { MobileInstallCard } from "@/components/mobile/mobile-pwa";
import { MobileShell } from "@/components/mobile/mobile-shell";

export default function MobileMePage() {
  const { user } = useCurrentUser();
  const can = (permission: string) => user.permissions.includes("*") || user.permissions.includes(permission);
  const desktopHref = can("dashboard.read") ? "/" : can("orders.read") ? "/orders" : "/settings/profile";
  return <MobileShell title="我的" subtitle="账户">
    <div className="ios-group">
      <div className="ios-row">
        <div className="ios-row-body">
          <strong>{user.displayName}</strong>
          <p>{user.username} · {user.roleName}</p>
        </div>
        <span className="ios-tag ios-blue">{user.orderScope === "ALL" ? "全部订单" : "仅负责的订单"}</span>
      </div>
      <Link href="/m/me/security" className="ios-row">
        <span className="ios-icon-tile"><ShieldCheck size={17} /></span>
        <div className="ios-row-body"><strong>登录与安全</strong><p>密码、双重验证和登录设备</p></div>
        <ChevronRight size={15} className="ios-chev" />
      </Link>
    </div>
    <div className="ios-section-head"><h2>使用偏好</h2></div>
    <div className="ios-group">
      <details className="group">
        <summary className="ios-row list-none cursor-pointer">
          <span className="ios-icon-tile"><Smartphone size={17} /></span>
          <span className="ios-row-body"><strong>添加到主屏幕</strong></span>
          <ChevronRight size={15} className="ios-chev group-open:rotate-90" />
        </summary>
        <MobileInstallCard />
      </details>
      <Link href={desktopHref} className="ios-row">
        <span className="ios-icon-tile"><Monitor size={17} /></span>
        <div className="ios-row-body"><strong>切换到桌面版</strong><p>完整建单、项目、代理和系统管理</p></div>
        <ChevronRight size={15} className="ios-chev" />
      </Link>
    </div>
    <form method="post" action="/api/auth/logout?return_to=%2Fm" className="ios-group mt-6">
      <button type="submit" className="flex w-full items-center justify-center gap-2 py-3.5 text-sm font-semibold text-rose-700"><LogOut size={16} />退出登录</button>
    </form>
  </MobileShell>;
}
