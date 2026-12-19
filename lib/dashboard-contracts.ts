import type { OrderDetailTab } from "@/lib/api-contracts";

export type ReminderType =
  | "STEP"
  | "FOLLOW_UP"
  | "TASK";

export type DashboardReminder = {
  source: string;
  source_id: string;
  reminder_type: ReminderType;
  target_tab: OrderDetailTab;
  due_date: string;
  order_no: string;
  title: string;
  project_name: string;
  main_applicant: string | null;
};

export type ReminderOrderGroup = {
  order_no: string;
  project_name: string;
  main_applicant: string | null;
  reminder_count: number;
  reminders: DashboardReminder[];
  owner_name?: string;
  order_version?: number;
  latest_follow_up?: string | null;
  latest_follow_up_date?: string | null;
};

export type Dashboard = {
  recentFollowUps?: {
    order_no: string;
    main_applicant: string | null;
    progress_date: string;
    title: string;
  }[];
  activeOrders: number;
  totalOrders: number;
  effectiveOrders: number;
  expectedProfitMinor: number;
  receiptsMinor: number;
  paymentsMinor: number;
  receivableMinor: number;
  payableMinor: number;
  balanceMinor: number;
  reminders: DashboardReminder[];
  reminderGroups?: ReminderOrderGroup[];
  reminderOrderTotal?: number;
  reminderItemTotal?: number;
  reminderCounts?: { multipleOwners?: boolean; todayKey: string; overdue: number; today: number; week: number };
  reminderPagination?: { page: number; pageSize: number; hasMore: boolean };
  trend: { month: string; income_minor: number; expense_minor: number }[];
  access: {
    orders: boolean;
    finance: boolean;
    materials: boolean;
    tasks: boolean;
    ordersWrite: boolean;
  };
};

export type DashboardSummary = Pick<
  Dashboard,
  "recentFollowUps" | "activeOrders"
  | "totalOrders" | "effectiveOrders" | "expectedProfitMinor" | "receiptsMinor" | "paymentsMinor"
  | "receivableMinor" | "payableMinor" | "balanceMinor" | "trend" | "access"
>;
