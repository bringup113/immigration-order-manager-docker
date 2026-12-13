"use client";

import Link from "next/link";
import { ChevronDown, LogOut, Settings, ShieldCheck, Smartphone, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useCurrentUser } from "@/components/current-user-provider";
import { safeReturnPath } from "@/lib/safe-return-path";

export function AccountMenu({ pathname, settingsHref, mobileHref }: {
  pathname: string;
  settingsHref?: string;
  mobileHref: string;
}) {
  const { user } = useCurrentUser();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  function cancelClose() {
    window.clearTimeout(closeTimer.current);
  }

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      cancelClose();
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="relative"
      onPointerEnter={(event) => {
        cancelClose();
        if (event.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse" && !root.current?.querySelector("nav :focus"))
          closeTimer.current = window.setTimeout(() => setOpen(false), 180);
      }}
      onFocus={cancelClose}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-label="个人菜单"
        aria-controls={open ? "account-links" : undefined}
        onClick={(event) => {
          if (event.detail && event.currentTarget.matches(":hover") && window.matchMedia("(hover:hover)").matches)
            setOpen(true);
          else setOpen(!open);
        }}
        className="flex h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold hover:bg-accent aria-expanded:bg-accent"
      >
        <UserRound size={18} className="text-primary" />
        <span className="hidden max-w-24 truncate xl:block">{user.displayName}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <nav id="account-links" aria-label="个人操作" className="absolute right-0 top-full w-56 pt-2">
          <div className="rounded-2xl border bg-white p-2 shadow-xl shadow-slate-900/10">
            <div className="mb-1 border-b px-3 py-2">
              <p className="truncate text-sm font-semibold">{user.displayName}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">{user.roleName}</p>
            </div>
            <Link className="nav-item" onClick={() => setOpen(false)} href="/settings/profile"><ShieldCheck size={17} />个人资料与安全</Link>
            {settingsHref && <Link className="nav-item" onClick={() => setOpen(false)} href={settingsHref}><Settings size={17} />系统设置</Link>}
            <Link className="nav-item" onClick={() => setOpen(false)} href={mobileHref}>
              <Smartphone size={17} />切换到手机版
            </Link>
            <form className="mt-1 border-t pt-1" method="post"
              action={`/api/auth/logout?return_to=${encodeURIComponent(safeReturnPath(pathname))}`}>
              <button type="submit" className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-rose-700 hover:bg-rose-50">
                <LogOut size={17} />退出登录
              </button>
            </form>
          </div>
        </nav>
      )}
    </div>
  );
}
