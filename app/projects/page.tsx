"use client";

import Link from "next/link";
import { ArrowRight, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import {
  CurrencySelect,
  type CurrencyOption,
} from "@/components/currency-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { ProjectPackageActions } from "@/components/project-package-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiPost, useApiList } from "@/lib/use-api";
import { usePermissions } from "@/lib/use-permissions";

type Project = {
  id: string;
  code: string;
  name: string;
  country: string;
  status: string;
  revision_no: number;
  default_receivable_currency: string;
  provider_currency: string;
  channel_name: string | null;
  order_count: number;
  step_count: number;
  receipt_stages: number;
  payment_stages: number;
};
type Catalogs = {
  channels: { id: string; name: string }[];
  rates: CurrencyOption[];
};
const blank = {
  name: "",
  code: "",
  country: "",
  receivableCurrency: "USD",
  providerCurrency: "USD",
  defaultChannelId: "",
};
export default function ProjectsPage() {
  const { rows, loading, error, reload } = useApiList<Project>("projects");
  const can = usePermissions();
  const [catalogs, setCatalogs] = useState<Catalogs>({
    channels: [],
    rates: [],
  });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const visible = useMemo(
    () =>
      rows.filter((r) =>
        `${r.name} ${r.country} ${r.code}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [rows, query],
  );
  async function showCreate() {
    setOpen(true);
    const response = await fetch("/api/data/catalogs");
    if (response.ok) setCatalogs(await response.json());
  }
  async function save() {
    setSaving(true);
    setMessage("");
    try {
      await apiPost("projects", form);
      setOpen(false);
      setForm(blank);
      await reload();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }
  return (
    <AppShell>
      <PageHeader
        eyebrow="基础资料"
        title="项目管理"
        description="维护可复用的流程、收付款、材料和渠道模板"
        action={
          <div className="flex flex-wrap gap-2">
            <ProjectPackageActions onImported={reload} />
            {can("projects.write") && (
              <Button onClick={showCreate} className="bg-primary">
                <Plus size={16} /> 新建项目
              </Button>
            )}
          </div>
        }
      />
      <div className="mb-5 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <b>项目是模板，不是办理实例：</b>
        创建订单时会复制当前版本；之后修改项目，不会改变已经创建的订单。
      </div>
      {error && <ErrorState message={error} />}{" "}
      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState
          title="还没有项目"
          description="先新建项目或导入项目包，再设置办理流程、收付款方案和材料清单。"
        />
      ) : (
        <section className="panel overflow-hidden">
          <div className="flex items-center gap-3 border-b p-5">
            <div className="relative max-w-sm flex-1">
              <Search
                size={17}
                className="absolute left-3 top-2.5 text-slate-400"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索项目名称、国家或简称"
                className="h-10 bg-slate-50 pl-9"
              />
            </div>
            <Badge variant="outline" className="ml-auto">
              共 {rows.length} 个项目
            </Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="table-head"><th>项目名称</th><th>国家／地区</th><th>默认渠道商</th><th>模板内容</th><th>状态</th><th>操作</th></tr></thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id} className="table-row">
                    <td><Link href={`/projects/${row.id}`} className="font-semibold text-primary hover:underline">{row.name}</Link>
                      <p className="mt-1 text-xs text-muted-foreground">{row.code} · V{row.revision_no}</p></td>
                    <td>{row.country}</td><td>{row.channel_name || "未设置"}</td>
                    <td className="text-xs text-muted-foreground">{row.step_count || 0} 个步骤 · {(row.receipt_stages || 0) + (row.payment_stages || 0)} 项收付</td>
                    <td><Badge variant="outline" className={`status ${row.status === "ACTIVE" ? "green" : "amber"}`}>{row.status === "ACTIVE" ? "启用" : "停用"}</Badge></td>
                    <td><Link href={`/projects/${row.id}`} className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-primary">
                      {can("projects.write") ? "配置模板" : "查看模板"} <ArrowRight size={14} />
                    </Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visible.length && <p className="p-5 text-sm text-muted-foreground">没有匹配的项目。</p>}
          </div>
        </section>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新建项目</DialogTitle>
            <DialogDescription>
              保存后进入项目详情设置流程、收付款、渠道和材料。
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="项目名称">
              <Input
                className="mt-2"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="项目简称">
              <Input
                className="mt-2"
                value={form.code}
                onChange={(e) =>
                  setForm({ ...form, code: e.target.value.toUpperCase() })
                }
                placeholder="例如：PTGV"
              />
            </Field>
            <Field label="国家/地区">
              <Input
                className="mt-2"
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
              />
            </Field>
            <Field label="默认渠道商">
              <Select
                value={form.defaultChannelId || "NONE"}
                onValueChange={(value) =>
                  setForm({
                    ...form,
                    defaultChannelId: value === "NONE" ? "" : value,
                  })
                }
              >
                <SelectTrigger className="mt-2 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">暂不设置</SelectItem>
                  {catalogs.channels.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="默认应收币种">
              <CurrencySelect
                value={form.receivableCurrency}
                onChange={(value) =>
                  setForm({ ...form, receivableCurrency: value })
                }
                currencies={catalogs.rates}
              />
            </Field>
            <Field label="项目方币种">
              <CurrencySelect
                value={form.providerCurrency}
                onChange={(value) =>
                  setForm({ ...form, providerCurrency: value })
                }
                currencies={catalogs.rates}
              />
            </Field>
          </div>
          {message && <p className="text-sm text-rose-700">{message}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button
              disabled={
                saving ||
                !form.name.trim() ||
                !form.code.trim() ||
                !form.country.trim() ||
                catalogs.rates.length === 0
              }
              onClick={save}
              className="bg-primary"
            >
              {saving ? "正在保存…" : "保存项目"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Label>{label}</Label>
      {children}
    </div>
  );
}
