// ==========================================
// Master Models
// ==========================================

export interface Agent {
  id: string;
  is_default?: boolean;
  is_pinned?: boolean;
  agent_name: string;
  office_address: string;
  aadhaar_no: string;
  pan_no: string;
  phone_no: string;
  mobile_no: string;
  email: string;
  bank_name: string;
  account_no: string;
  branch: string;
  ifsc_code: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface BagType {
  id: string;
  is_default?: boolean;
  is_pinned?: boolean;
  bag_type_name: string;
  bag_size_kg?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface BagTypeConfiguration {
  id: string;
  is_default?: boolean;
  is_pinned?: boolean;
  bag_type_id: string;
  grade_id: string;
  bag_size_kg: number;
  bag_weight: number;
}

export interface CategoryMaster {
  id: string;
  category_id: string;
  category_name: string;
  is_active: boolean;
}

export interface Company {
  id: string;
  is_default?: boolean;
  is_pinned?: boolean;
  company_name: string;
  office_address: string;
  factory_address: string;
  date_of_establishment: string;
  gst_no: string;
  pan_no: string;
  challan_prefix: string;
  challan_series: number;
  email: string;
  mobile_no: string[];
  bank_name: string;
  bank_account_no: string;
  bank_branch: string;
  ifsc_code: string;
}

export interface CompanyGroup {
  id: string;
  is_default?: boolean;
  is_pinned?: boolean;
  group_name: string;
  company_ids: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface Commodity {
  id: string;
  is_default?: boolean;
  is_pinned?: boolean;
  commodity_name: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Grade {
  id: string;
  is_default?: boolean;
  is_pinned?: boolean;
  grade_name: string;
  commodity_id: string;
  rate?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface SourceLocation {
  id: string;
  is_default?: boolean;
  is_pinned?: boolean;
  source_location_name: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Vendor {
  id: string;
  is_default?: boolean;
  is_pinned?: boolean;
  category: string[];
  vendor_name: string;
  pan_no: string;
  gst_no: string;
  office_address: string;
  factory_address: string;
  other_addresses: { label: string; address: string }[];
  state: string;
  contact_details: { person: string; mobile_no: string }[];
  landline_no: string;
  email: string[];
}

export interface VendorBankDetails {
  id: string;
  vendor_id: string;
  banks: {
    bank_name: string;
    branch: string;
    account_no: string;
    ifsc_code: string;
  }[];
  createdAt?: string;
  updatedAt?: string;
}

export interface WarehouseLocation {
  id: string;
  is_default?: boolean;
  is_pinned?: boolean;
  location_name: string;
  sub_locations: { id: string; name: string }[];
  createdAt?: string;
  updatedAt?: string;
}

export interface Machine {
  id: string;
  is_default?: boolean;
  is_pinned?: boolean;
  machine_name: string;
  remark?: string;
  locked_in_lot?: string;
  locked_in_lot_data?: {
    _id: string;
    lot_no: string;
  };
}

// ==========================================
// Operational Models (Inward Pipeline)
// ==========================================

export interface InwardWeighBridgeEntry {
  id: string;
  wbi_id: string;
  vehicle_no: string;
  driver_name: string;
  mobile_no: string;
  drivers_license_no: string;
  rc_copy_no: string;
  weight_fully_loaded: number;
  empty_weight: number;
  net_weight: number;
  source_location_id: string;
  commodity_ids: string[];
  total_bags: number;
  images: string[];
  is_mutable:boolean;
  is_deletable:boolean;
  no_weighbridge?: boolean;
}

export interface GenerateGrnEntryItem {
  id: string;
  commodity_id: string;
  grade_id: string;
  bag_type_id: string;
  bags_used: number;
  sample_collected: boolean;
  location_id: string;
  sub_location_id: string;
  remarks: string;
  vehicle_photo: string;
}

export interface GenerateGrnEntry {
  id: string;
  grn_id: string;
  wbi_id: string;
  total_bags: number;

  is_mutable:boolean;
  is_deletable:boolean;
  entries: GenerateGrnEntryItem[];
}

export interface InwardEntry {
  id: string;
  entry_no: number;
  grn_id: string;
  wbi_id: string;
  commodity_id: string;
  company_ids: string[];
  agent_id: string;
  party_id: string;
  bill_no: string;
  bill_date: string;
  eway_no: string;
  grade_id: string;
  bag_type_id: string;
  total_bags: number;
  bill_weight: number;
  rate: number;
  amount: number;
  other_exp1: number;
  other_exp2: number;
  other_exp3: number;
  adhat_exp: number;
  dalali: number;
  kkc: number;
  mandi_tax: number;
  labour_exp: number;
  amount_before_gst: number;
  cgst: number;
  sgst: number;
  igst: number;
  amount_after_gst: number;
  discount: number;
  net_amount: number;
  baradana_type_id: string;
  transport_amount: number;
  freight_type_id: string;
  remarks: string;
  lot_number: string;
  warehouse_loc_id: string;
}

export interface InwardEntryGrade {
  id: string;
  inward_entry_id: string;
  grade_id: string;
  bags: number;
  avg_weight: number;
  avg_rate: number;
}

export interface InwardBag {
  id: string;
  inward_entry_id: string;
  bag_no: number;
  weight: number;
  warehouse_location_id: string;
}

// ==========================================
// Stock & Lot Management Models
// ==========================================

export type StockOriginType = "INWARD" | "LOT_OUTPUT" | "TRANSFER";

export interface StockBatch {
  id: string;
  origin_type: StockOriginType;
  origin_id: string;
  company_ids: string[];
  commodity_id: string;
  grade_id: string;
  bag_type_id: string;
  warehouse_loc_id: string;
  total_bags: number;
  total_weight: number;
  available_bags: number;
  available_weight: number;
  rate: number;
  created_at: string;
}

export type StockOperationType =
  | "INWARD"
  | "OUTWARD"
  | "TRANSFER"
  | "LOT_LOCK"
  | "LOT_RELEASE"
  | "LOT_OUTPUT";

export interface StockLedger {
  id: string;
  tx_date: string;
  operation_type: StockOperationType;
  stock_batch_id: string;
  company_ids: string[];
  commodity_id: string;
  grade_id: string;
  bag_type_id: string;
  bags: number;
  weight: number;
  warehouse_loc_id: string;
  rate: number;
  amount: number;
  ref_type: string;
  ref_id: string;
  lot_id: string;
  remarks: string;
}

export interface PreLot {
  id: string;
  stock_batch_id: string;
  company_ids: string[];
  commodity_id: string;
  grade_id: string;
  bag_type_id: string;
  warehouse_loc_id: string;
  total_bags: number;
  total_weight: number;
  available_bags: number;
  available_weight: number;
  rate: number;
  created_at: string;
}

export type LotStatus = "pending" | "in_progress" | "completed" | "cancelled";

export interface LotCreation {
  id: string;
  lot_name: string;
  lot_number: string;
  total_bags: number;
  total_weight: number;
  status: LotStatus;
  created_at: string;
  completed_at: string;
}

export interface LotCreationDetail {
  id: string;
  lot_id: string;
  prelot_id: string;
  stock_batch_id: string;
  company_ids: string[];
  commodity_id: string;
  grade_id: string;
  bag_type_id: string;
  bags: number;
  weight: number;
  avg_rate: number;
  amount: number;
  warehouse_loc_id: string;
}

export interface LotCreationOutput {
  id: string;
  lot_id: string;
  commodity_id: string;
  grade_id: string;
  bag_type_id: string;
  bags: number;
  avg_weight: number;
  weight: number;
  market_rate: number;
  new_market_rate: number;
  amount: number;
  warehouse_loc_id: string;
  used_bags: number;
  lot_number: string;
}







export interface BillEntry {
  id: string;
  bill_number: number;
  grn_id: string;
  grn_entry_item_id:string
  commodity_id: string;
  company_id: string;
  agent_id: string;
  party_id: string;
  bill_no: string;
  bill_date: string;
  eway_no: string;
  grade_id: string;
  total_bags: number;
  bill_weight: number;
  rate: number;
  amount: number;
  other_exp1: number;
  other_exp2: number;
  other_exp3: number;
  adhat_exp: number;
  dalali: number;
  kkc: number;
  mandi_tax: number;
  labour_exp: number;
  amount_before_gst: number;
  cgst: number;
  sgst: number;
  igst: number;
  amount_after_gst: number;
  discount: number;
  net_amount: number;
  baradana_type_id: string;
  transport_amount: number;
  freight_type_id: string;
  remarks: string;
}


export interface NewInwardEntry{
  id:string
  entry_no:number
  grn_entry_item_id:string
  bill_entry_ids:string[]
}