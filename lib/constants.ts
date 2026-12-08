export const CONTACT_STATUSES = ["new", "contacted", "quoted", "won", "lost"] as const;
export const JOB_STATUSES = ["estimate", "scheduled", "in_progress", "completed", "cancelled"] as const;
export const EXPENSE_CATEGORIES = ["materials", "labor", "subcontractor", "permits", "equipment", "other"] as const;
export const PAYMENT_METHODS = ["cash", "check", "card", "transfer", "financing", "other"] as const;
export const PROJECT_TYPES = ["Storage shed", "Workshop", "Office / studio", "Pool house / patio", "Other"] as const;
export const SOURCES = ["website", "phone", "referral", "manual"] as const;

export const label = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export type Contact = {
  id: string; created_at: string; name: string; phone: string | null; email: string | null; city: string | null;
  address: string | null; project: string | null; details: string | null; timeline: string | null; design: string | null;
  message: string | null; source: string; status: string; opted_in: boolean; opted_in_at: string | null;
  opted_out_at: string | null; notes: string | null;
  reached_out_at: string | null; reached_out_by: string | null; crossed_off_at: string | null; crossed_off_by: string | null;
};
export type Job = {
  id: string; created_at: string; contact_id: string | null; title: string; project_type: string | null;
  address: string | null; status: string; start_date: string | null; end_date: string | null;
  quoted_amount: number; notes: string | null; calendar_event_id: string | null;
};
export type Expense = { id: string; job_id: string; spent_on: string; category: string; description: string | null; amount: number };
export type Payment = { id: string; job_id: string; paid_on: string; method: string; note: string | null; amount: number };
