-- 2026-12-14  Material bill: GST compliance retention, BG retention, separate Any Other Deduction / Retention
-- Idempotent: safe to run more than once on dev / OVMS LAN / OVMS NIC.

-- BG value is a rupee amount retained when the BG is not submitted and approved; numeric(5,2) caps it at 999.99
ALTER TABLE public.ekko ALTER COLUMN bg_value TYPE numeric(15,2);

-- Vendor submission: result of the GST return check and the retentions shown to the vendor
ALTER TABLE public.btn ADD COLUMN IF NOT EXISTS gst_filed boolean;
ALTER TABLE public.btn ADD COLUMN IF NOT EXISTS bg_retention_amt numeric(15,2);

-- Dealing Officer: BG retention amount (auto, from ekko.bg_value) and Any Other Retention kept apart from Any Other Deduction
ALTER TABLE public.btn_do ADD COLUMN IF NOT EXISTS bg_retention_amt numeric(15,2);
ALTER TABLE public.btn_do ADD COLUMN IF NOT EXISTS any_other_retension_amount character varying(50);
ALTER TABLE public.btn_do ADD COLUMN IF NOT EXISTS any_other_retension_rate character varying(50);
ALTER TABLE public.btn_do ADD COLUMN IF NOT EXISTS any_other_retension_remarks character varying(500);
ALTER TABLE public.btn_do ADD COLUMN IF NOT EXISTS any_other_retension_filename text;
ALTER TABLE public.btn_do ADD COLUMN IF NOT EXISTS any_other_retension_file_path text;

-- Lookup used by the GST compliance check (invoice no + GSTIN + financial year)
CREATE INDEX IF NOT EXISTS idx_gst_records_gstin_invoice
    ON public.gst_records (UPPER(TRIM(gstin)), UPPER(TRIM(invoice_number)));
