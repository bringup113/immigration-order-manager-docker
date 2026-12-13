"use client";

import { AccountMenu } from "@/components/account-menu";
import { useCurrentUser } from "@/components/current-user-provider";
import { appLogo } from "@/lib/brand";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BriefcaseBusiness,
  ClipboardList,
  ContactRound,
  FolderKanban,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldCheck,
  ScrollText,
  UserRoundCog,
  UsersRound,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import type { GlobalSearchResponse } from "@/lib/api-contracts";
import { fetchApiJson, isAbortError } from "@/lib/api-client";
import { orderDetailHref } from "@/lib/order-navigation";
import { safeReturnPath } from "@/lib/safe-return-path";

const sidebarKey = "migra.sidebar.collapsed";
let sidebarFallback: boolean | undefined;

function isSidebarCollapsed() {
  if (sidebarFallback !== undefined) return sidebarFallback;
  try {
    return localStorage.getItem(sidebarKey) === "1";
  } catch {
    return false;
  }
}

function subscribeSidebar(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener(sidebarKey, refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(sidebarKey, refresh);
  };
}

function toggleSidebar() {
  const next = !isSidebarCollapsed();
  try {
    localStorage.setItem(sidebarKey, next ? "1" : "0");
    sidebarFallback = undefined;
  } catch {
    sidebarFallback = next;
  }
  window.dispatchEvent(new Event(sidebarKey));
}

const nav = [
  {
    href: "/",
    label: "工作台",
    icon: LayoutDashboard,
    permission: "dashboard.read",
  },
  {
    href: "/orders",
    label: "订单管理",
    icon: BriefcaseBusiness,
    permission: "orders.read",
  },
  {
    href: "/projects",
    label: "项目管理",
    icon: FolderKanban,
    permission: "projects.read",
  },
  {
    href: "/agents",
    label: "代理管理",
    icon: ContactRound,
    permission: "agents.read",
  },
  {
    href: "/channels",
    label: "渠道商",
    icon: UsersRound,
    permission: "channels.read",
  },
];

const settingsNav = [
  { href: "/settings/profile", label: "登录与安全", icon: ShieldCheck, permission: "" },
  { href: "/settings/users", label: "用户与角色", icon: UserRoundCog, permission: "users.read" },
  { href: "/settings/currencies", label: "币种与参考汇率", icon: Settings, permission: "currencies.read" },
  { href: "/settings/materials", label: "材料管理", icon: ClipboardList, permission: "material_catalog.read" },
  { href: "/settings/system", label: "运行状态", icon: Settings, permission: "audit.read" },
  { href: "/settings/audit", label: "操作日志", icon: ScrollText, permission: "audit.read" },
];

const emptySearch: GlobalSearchResponse = {
  orders: [],
  projects: [],
  agents: [],
  pagination: {
    orders: { page: 1, pageSize: 12, hasMore: false, loaded: true },
    projects: { page: 1, pageSize: 8, hasMore: false, loaded: true },
    agents: { page: 1, pageSize: 8, hasMore: false, loaded: true },
  },
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const collapsed = useSyncExternalStore(subscribeSidebar, isSidebarCollapsed, () => false);
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchData, setSearchData] = useState<GlobalSearchResponse>(emptySearch);
  const [searchNotice, setSearchNotice] = useState("");
  const [selectedResult, setSelectedResult] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const savedScroll = useRef<number | null>(null);
  useLayoutEffect(() => {
    const top = savedScroll.current;
    savedScroll.current = null;
    if (top === null) return;
    if (listRef.current) listRef.current.scrollTop = top;
    let second = 0;
    const frame = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        if (listRef.current) listRef.current.scrollTop = top;
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(second);
    };
  }, [searchData]);
  const { user: currentUser } = useCurrentUser();
  useEffect(() => {
    if (pathname === "/settings/profile") return;
    const returnTo = safeReturnPath(
      `${window.location.pathname}${window.location.search}`,
    );
    if (currentUser.mustChangePassword)
      router.replace(
        `/settings/profile?required=1&return_to=${encodeURIComponent(returnTo)}`,
      );
    else if (currentUser.mfaRequired)
      router.replace(
        `/settings/profile?mfa_required=1&return_to=${encodeURIComponent(returnTo)}`,
      );
  }, [currentUser, pathname, router]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const canSearch = Boolean(
        currentUser?.permissions.includes("*") ||
          currentUser?.permissions.includes("orders.read"),
      );
      if (
        canSearch &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setSearchOpen((value) => !value);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [currentUser]);

  useEffect(() => {
    if (!searchOpen) return;
    let controller: AbortController | undefined;
    let timer: number | undefined;
    let disposed = false;
    let needsRefresh = true;
    let initial = true;
    let attempt = 0;
    const deadline = Date.now() + 60000;
    const expire = () => {
      window.clearTimeout(timer);
      controller?.abort();
      if (!disposed && needsRefresh) {
        setSearching(false);
        setSearchNotice("自动刷新已暂停，请稍后重新搜索。");
      }
      needsRefresh = false;
    };
    const deadlineTimer = window.setTimeout(expire, 60000);
    const search = async () => {
      if (disposed || document.hidden || !needsRefresh) return;
      if (Date.now() >= deadline) {
        expire();
        return;
      }
      const request = new AbortController();
      controller = request;
      const wasInitial = initial;
      if (wasInitial) {
        setSearching(true);
        setSearchNotice("");
      }
      try {
        const result = await fetchApiJson<GlobalSearchResponse>(
          `/api/data/search?q=${encodeURIComponent(searchQuery)}`,
          { cache: "no-store", signal: request.signal },
        );
        if (disposed || request.signal.aborted) return;
        if (!wasInitial)
          savedScroll.current = listRef.current?.scrollTop ?? null;
        const values = [
          ...result.orders.map((row) => `order-${row.order_no}`),
          ...result.projects.map((row) => `project-${row.id}`),
          ...result.agents.map((row) => `agent-${row.id}`),
        ];
        setSelectedResult((current) =>
          values.includes(current) ? current : values[0] || "",
        );
        setSearchData(result);
        initial = false;
        needsRefresh = Boolean(searchQuery.trim() && result.indexing);
        if (needsRefresh) {
          const delay = Math.min(8000, 1000 * 2 ** Math.min(attempt++, 3));
          if (Date.now() + delay < deadline)
            timer = window.setTimeout(() => void search(), delay);
        } else window.clearTimeout(deadlineTimer);
      } catch (reason) {
        if (!disposed && !request.signal.aborted && !isAbortError(reason)) {
          needsRefresh = false;
          window.clearTimeout(deadlineTimer);
          setSearchNotice("搜索更新失败，已保留原有结果，请稍后重新搜索。");
        }
      } finally {
        if (!disposed && !request.signal.aborted) setSearching(false);
      }
    };
    const onVisibility = () => {
      window.clearTimeout(timer);
      if (document.hidden) {
        controller?.abort();
        setSearching(false);
      } else if (needsRefresh && Date.now() < deadline)
        timer = window.setTimeout(() => void search(), 300);
      else if (needsRefresh) expire();
    };
    document.addEventListener("visibilitychange", onVisibility);
    timer = window.setTimeout(() => void search(), 300);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.clearTimeout(deadlineTimer);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [searchOpen, searchQuery]);

  function closeSearch() {
    setSearchOpen(false);
    setSearchQuery("");
  }

  function goTo(href: string) {
    closeSearch();
    router.push(href);
  }

  const resultCount =
    searchData.orders.length +
    searchData.projects.length +
    searchData.agents.length;
  const can = (permission: string) =>
    Boolean(
      currentUser?.permissions.includes("*") ||
        currentUser?.permissions.includes(permission),
    );

  const inSettings = pathname.startsWith("/settings/");
  const visibleSettings = settingsNav.filter((item) => !item.permission || can(item.permission));
  const title = inSettings
    ? settingsNav.find((item) => item.href === pathname)?.label
    : nav.find((item) => item.href === pathname || item.href !== "/" && pathname.startsWith(item.href + "/"))?.label;

  return (
    <div className="desktop-shell min-h-screen bg-background text-foreground" data-collapsed={collapsed}>
      {open && (
        <button
          className="fixed inset-0 z-40 bg-slate-950/30 lg:hidden"
          onClick={() => setOpen(false)}
          aria-label="关闭导航"
        />
      )}
      <aside
        id="desktop-sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex w-[212px] flex-col border-r border-border bg-[#f2f5ff] text-foreground transition-transform lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="sidebar-brand flex h-16 items-center justify-between px-5">
          <Link href="/" aria-label="MIGRA 首页" className="flex items-center gap-3">
            <Image src={appLogo} alt="" width={36} height={36} unoptimized className="size-9 shrink-0 mix-blend-multiply" />
            <span className="sidebar-label">
              <b className="block text-[15px] tracking-wide">MIGRA</b>
              <small className="block text-[10px] text-slate-400">
                移民订单管理
              </small>
            </span>
          </Link>
          <button className="lg:hidden" onClick={() => setOpen(false)}>
            <X size={20} />
          </button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          <p className="sidebar-label px-3 pb-2 text-[10px] font-semibold tracking-[.18em] text-slate-500">
            工作空间
          </p>
          {nav
            .filter((item) => can(item.permission))
            .map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={`nav-item ${active ? "active" : ""}`}
                >
                  <item.icon size={18} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
        </nav>
      </aside>
      <div className="desktop-content lg:pl-[212px]">
        <header className="sticky top-0 z-30 flex h-16 items-center border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur sm:px-7">
          <button
            type="button"
            aria-expanded={!collapsed}
            aria-controls="desktop-sidebar"
            aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}
            title={collapsed ? "展开侧边栏" : "收起侧边栏"}
            className="mr-3 hidden size-9 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-primary lg:grid"
            onClick={toggleSidebar}
          >
            {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
          </button>
          <button aria-label="打开导航" className="mr-3 lg:hidden" onClick={() => setOpen(true)}>
            <Menu size={22} />
          </button>
          <span className="hidden min-w-24 flex-1 truncate text-sm font-semibold text-slate-700 lg:block">{title}</span>
          {can("orders.read") && (
            <>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="mr-auto grid size-10 place-items-center rounded-xl bg-slate-100 text-slate-500 sm:hidden"
                aria-label="全局搜索"
              >
                <Search size={18} />
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="hidden w-full max-w-sm shrink items-center gap-2 rounded-xl border border-border bg-secondary px-3 py-2 text-left text-slate-600 transition-colors hover:bg-slate-200/70 sm:flex"
              >
                <Search size={17} />
                <span className="text-sm">全局搜索订单、项目、代理</span>
                <kbd className="ml-auto rounded border bg-white px-1.5 py-0.5 text-[10px]">
                  ⌘ K
                </kbd>
              </button>
            </>
          )}
          <div className="ml-auto flex flex-1 items-center justify-end gap-3">
            {can("dashboard.read") && (
              <Link
                href="/#reminders"
                className="relative grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                title="查看近期提醒"
                aria-label="查看近期提醒"
              >
                <Bell size={18} />
              </Link>
            )}
            <div className="hidden h-8 w-px bg-slate-200 sm:block" />
            <div className="hidden shrink-0 text-right lg:block">
              <p className="text-sm font-semibold" suppressHydrationWarning>
                {new Intl.DateTimeFormat("zh-CN", {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                }).format(new Date())}
              </p>
            </div>
            <AccountMenu
              pathname={pathname}
              settingsHref={visibleSettings.find((item) => item.permission)?.href}
              mobileHref={can("dashboard.read") ? "/m" : can("orders.read") ? "/m/orders" : "/m/me"}
            />
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] p-4 sm:p-6 lg:p-7">
          {inSettings ? (
            <div className="grid items-start gap-4 lg:grid-cols-[190px_minmax(0,1fr)]">
              <nav aria-label="系统设置" className="panel flex flex-wrap gap-1 p-2 lg:sticky lg:top-20 lg:block">
                {visibleSettings.map(({ href, label, icon: Icon }) => (
                  <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}
                    className={`nav-item ${pathname === href ? "active" : ""}`}>
                    <Icon size={16} /> {label}
                  </Link>
                ))}
              </nav>
              <div className="min-w-0">{children}</div>
            </div>
          ) : children}
        </main>
      </div>
      <CommandDialog
        open={searchOpen}
        onOpenChange={(value) => (value ? setSearchOpen(true) : closeSearch())}
        commandValue={selectedResult}
        onCommandValueChange={setSelectedResult}
        title="全局搜索"
        description="姓名、拼音、金额、收付款、材料和文件均可搜索；使用 + 组合多个条件"
        shouldFilter={false}
        className="sm:max-w-2xl"
      >
        <CommandInput
          value={searchQuery}
          onValueChange={setSearchQuery}
          placeholder="例如：zhangsan+USD+15000 或 张三+护照"
        />
        <CommandList ref={listRef} className="max-h-[440px]">
          {searching && (
            <div className="px-4 py-8 text-center text-sm text-slate-400">
              正在搜索…
            </div>
          )}
          {searchNotice && (
            <p role="status" className="px-4 py-2 text-xs text-amber-700">
              {searchNotice}
            </p>
          )}
          {!searchNotice && searchData.indexing && (
            <p className="px-4 py-2 text-xs text-slate-500">
              索引同步中，结果会自动更新；若长时间未完成，请稍后重新搜索。
            </p>
          )}
          {!searching && resultCount === 0 && (
            <CommandEmpty>
              {searchQuery ? "没有找到匹配内容" : "暂无可搜索的数据"}
            </CommandEmpty>
          )}
          {!searching && searchData.orders.length > 0 && (
            <CommandGroup heading={searchQuery ? "订单" : "最近订单"}>
              {searchData.orders.map((row) => (
                <CommandItem
                  key={row.order_no}
                  value={`order-${row.order_no}`}
                  onSelect={() =>
                    goTo(orderDetailHref(row.order_no, row.target_tab))
                  }
                >
                  <BriefcaseBusiness />
                  <div className="min-w-0">
                    <p className="font-medium">{row.order_no}</p>
                    <p className="truncate text-xs text-slate-500">
                      {row.agent_name} · {row.project_name}
                      {row.main_applicant ? ` · ${row.main_applicant}` : ""}
                    </p>
                    {row.match_summary && (
                      <p className="mt-0.5 truncate text-xs font-medium text-teal-700">
                        命中：{row.match_summary}
                      </p>
                    )}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {!searching && searchData.projects.length > 0 && (
            <CommandGroup heading={searchQuery ? "项目" : "最近项目"}>
              {searchData.projects.map((row) => (
                <CommandItem
                  key={row.id}
                  value={`project-${row.id}`}
                  onSelect={() => goTo(`/projects/${row.id}`)}
                >
                  <FolderKanban />
                  <div className="min-w-0">
                    <p className="font-medium">{row.name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {row.country} · {row.code}
                    </p>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {!searching && searchData.agents.length > 0 && (
            <CommandGroup heading={searchQuery ? "代理" : "最近代理"}>
              {searchData.agents.map((row) => (
                <CommandItem
                  key={row.id}
                  value={`agent-${row.id}`}
                  onSelect={() => goTo(`/agents#agent-${row.id}`)}
                >
                  <ContactRound />
                  <div className="min-w-0">
                    <p className="font-medium">{row.name}</p>
                    <p className="truncate text-xs text-slate-500">
                      代理来源{row.contact_name ? ` · ${row.contact_name}` : ""}
                      {row.phone ? ` · ${row.phone}` : ""}
                    </p>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </div>
  );
}
