import { keepPreviousData, useQuery } from "@tanstack/react-query";
import request from "./request";

/** Bags, kg and ₹ of one figure. */
export interface Qty {
  bags: number;
  weight: number;
  amount: number;
}

// ------------------------------------------------------------------ pending

export interface PendingWbi {
  _id: string;
  wbi_id: string;
  date: string;
  vehicle_no: string;
  driver_name: string;
  source_location: string;
  commodities: string[];
  total_bags: number;
  net_weight: number;
  /** Empty weight recorded (or no weigh bridge used). */
  weighed_empty: boolean;
}

export type PendingGrnStage = "NEEDS_BILLS" | "NEEDS_ASSIGNMENT" | "READY_FOR_INWARD";

export interface PendingGrn {
  _id: string;
  grn_id: string;
  date: string;
  wbi_id: string;
  vehicle_no: string;
  total_bags: number;
  bills: { count: number; bags: number; weight: number; net_amount: number };
  assigned_bags: number;
  suppliers: string[];
  stage: PendingGrnStage;
  lines: { _id: string; commodity: string; grade: string; bags: number; location: string; sub_location_id: string }[];
}

export interface PendingInward {
  wbi_without_grn: PendingWbi[];
  grn_without_inward: PendingGrn[];
  totals: { wbi_count: number; wbi_bags: number; wbi_weight: number; grn_count: number; grn_bags: number };
}

export const usePendingInward = () =>
  useQuery({
    queryKey: ["inventory-reports", "pending"],
    queryFn: () => request.get<PendingInward>("/api/inventory-reports/pending").then((r) => r.data),
  });

// ------------------------------------------------------------------ vendors

export interface SupplierSummary {
  vendor_id: string;
  vendor_name: string;
  bills: { count: number; pending_count: number; bags: number; weight: number; amount: number; amount_before_gst: number; gst: number; net_amount: number };
  received: Qty;
  consumed: Qty;
  dispatched: Qty;
  transferred: Qty;
  /** Physically on hand: received less consumed, dispatched and transferred. */
  in_stock: Qty;
  /** Of what is on hand, how much is held for a pre-lot or pre-outward. */
  reserved: Qty;
}

export interface SupplierEntry {
  vendor_id: string;
  vendor_name: string;
  stock_ledger_id: string;
  entry_no: string;
  grn_id: string;
  grn_date: string;
  vehicle_no: string;
  bill_nos: string[];
  commodity_id: string;
  grade_id: string;
  company_id: string;
  location_id: string;
  sub_location_id: string;
  /** This supplier's share of the stock row, 0–1. */
  share: number;
  received_bags: number;
  received_weight: number;
  amount: number;
  rate_per_kg: number;
  consumed_bags: number;
  dispatched_bags: number;
  transferred_bags: number;
  in_stock_bags: number;
  in_stock_weight: number;
  in_stock_amount: number;
}

export interface BuyerSummary {
  vendor_id: string;
  vendor_name: string;
  outwards: number;
  /** Amount is the stock's cost, not the sale price. */
  dispatched: Qty;
  bills: { count: number; weight: number; amount: number; net_amount: number };
}

export interface BuyerEntry {
  vendor_id: string;
  vendor_name: string;
  outward_id: string;
  outward_no: number;
  date: string;
  stock_ledger_id: string;
  entry_no: string;
  commodity_id: string;
  grade_id: string;
  company_id: string;
  bags: number;
  weight: number;
  cost_amount: number;
}

export interface VendorReport {
  range: { from: string | null; to: string | null };
  suppliers: SupplierSummary[];
  supplier_entries: SupplierEntry[];
  buyers: BuyerSummary[];
  buyer_entries: BuyerEntry[];
}

export interface VendorReportQuery {
  from?: string;
  to?: string;
  vendor_id?: string;
}

const params = (q: object) =>
  Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== ""));

export const useVendorReport = (query: VendorReportQuery) =>
  useQuery({
    queryKey: ["inventory-reports", "vendors", query],
    queryFn: () => request.get<VendorReport>("/api/inventory-reports/vendors", { params: params(query) }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });

// ------------------------------------------------------------ financial year

export const FY_MOVEMENTS = ["inward", "opening_entry", "lot_output", "transfer_in", "consumed", "dispatched", "transfer_out"] as const;
export type FyMovement = (typeof FY_MOVEMENTS)[number];

export type FyLine = {
  commodity_id: string;
  commodity_name: string;
  grade_id: string;
  grade_name: string;
  opening: Qty;
  closing: Qty;
} & Record<FyMovement, Qty>;

export interface FinancialYearReport {
  fy: number;
  label: string;
  from: string;
  to: string;
  company_group_name: string | null;
  /** Years with any stock movement, newest first, for the picker. */
  years: number[];
  lines: FyLine[];
  totals: { opening: Qty; closing: Qty } & Record<FyMovement, Qty>;
}

export interface FinancialYearQuery {
  fy: number;
  company_group_id?: string;
  commodity_id?: string;
}

export const useFinancialYearReport = (query: FinancialYearQuery) =>
  useQuery({
    queryKey: ["inventory-reports", "financial-year", query],
    queryFn: () =>
      request.get<FinancialYearReport>("/api/inventory-reports/financial-year", { params: params(query) }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });

// ------------------------------------------------------------------ years

/** The financial year (named by its start year) that an IST day falls in: 1 Apr – 31 Mar. */
export function financialYearOfDay(day: string): number {
  const y = Number(day.slice(0, 4));
  return Number(day.slice(5, 7)) >= 4 ? y : y - 1;
}

export const fyLabel = (fy: number) => `FY ${fy}-${String((fy + 1) % 100).padStart(2, "0")}`;
export const fyRange = (fy: number) => ({ from: `${fy}-04-01`, to: `${fy + 1}-03-31` });
