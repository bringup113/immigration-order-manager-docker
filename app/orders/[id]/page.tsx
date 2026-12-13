import Link from "next/link";
import { safeReturnPath } from "@/lib/safe-return-path";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { OrderDetail } from "@/components/order-detail";

type OrderDetailTab =
  | "workflow"
  | "finance"
  | "people"
  | "common";

type SearchParams = {
  tab?: string | string[];
  returnTo?: string | string[];
};

function isOrderDetailTab(
  value: unknown,
): value is OrderDetailTab {
  return (
    value === "workflow" ||
    value === "finance" ||
    value === "people" ||
    value === "common"
  );
}

function safeReturnTo(
  value: string | string[] | undefined,
) {
  if (typeof value !== "string") {
    return "/orders";
  }

  const path = safeReturnPath(value, "/orders");
  const pathname = path.split(/[?#]/u)[0];
  return pathname === "/" || pathname === "/orders" ? path : "/orders";
}

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const { tab, returnTo } = await searchParams;

  const initialTab: OrderDetailTab =
    isOrderDetailTab(tab)
      ? tab
      : "workflow";

  const ordersReturnUrl =
    safeReturnTo(returnTo);

  return (
    <AppShell>
      <Link href={ordersReturnUrl} className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-primary">
        <ArrowLeft size={16} />
        {ordersReturnUrl.startsWith("/orders") ? "返回订单列表" : "返回工作台"}
      </Link>
      <OrderDetail
        key={id}
        orderNo={id}
        initialTab={initialTab}
      />
    </AppShell>
  );
}