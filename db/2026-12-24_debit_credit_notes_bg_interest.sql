-- 2026-12-24  Debit / Credit notes on vendor bills, and BG interest recovery
-- 1. btn_debit_credit_note: one row per Debit / Credit note of a material or service bill (amounts in rupees).
--    btn / btn_service_hybrid debit_note and credit_note keep the total BASIC of the notes.
--    The table is in the LAN<->NIC sync lists (backend/config/configTable.js).
-- 2. btn_service_certify_authority.note_gst_retention_amt: GST of unfiled Debit notes retained on a service bill.
-- 3. BG interest (8.75% p.a. from PO date + 15 days to the BG date):
--    - the first BG date / amount are kept when an approved BG extension overwrites them;
--    - interest recovered on a BG retention release claim is kept on the claim line;
--    - GL account of BG interest, only where it is still empty.
-- Idempotent: safe to run more than once on dev / OVMS LAN / OVMS NIC. Run BEFORE deploying the new code.

BEGIN;

CREATE TABLE IF NOT EXISTS public.btn_debit_credit_note (
    id                  serial PRIMARY KEY,
    btn_num             character varying(30) NOT NULL,
    purchasing_doc_no   character varying(20) NOT NULL,
    sl_no               integer NOT NULL,
    note_type           character varying(15) NOT NULL CHECK (note_type IN ('DEBIT_NOTE', 'CREDIT_NOTE')),
    original_invoice_no character varying(50) NOT NULL,
    note_no             character varying(50) NOT NULL,
    note_date           date NOT NULL,
    basic_amount        numeric(15,2) NOT NULL,
    cgst_amount         numeric(15,2) DEFAULT 0 NOT NULL,
    sgst_amount         numeric(15,2) DEFAULT 0 NOT NULL,
    igst_amount         numeric(15,2) DEFAULT 0 NOT NULL,
    total_amount        numeric(15,2) NOT NULL,
    gst_filed           boolean DEFAULT false NOT NULL,
    gst_retention_amt   numeric(15,2) DEFAULT 0 NOT NULL,
    created_by          character varying(20),
    created_at          bigint NOT NULL,
    sync_id             uuid DEFAULT gen_random_uuid() NOT NULL UNIQUE,
    sync                boolean DEFAULT false NOT NULL,
    sync_updated_at     timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_btn_debit_credit_note_btn
    ON public.btn_debit_credit_note (btn_num, purchasing_doc_no);

DROP TRIGGER IF EXISTS before_update_trigger ON public.btn_debit_credit_note;
CREATE TRIGGER before_update_trigger BEFORE UPDATE ON public.btn_debit_credit_note
    FOR EACH ROW EXECUTE FUNCTION public.update_sync_fields();

ALTER TABLE public.btn_service_certify_authority ADD COLUMN IF NOT EXISTS note_gst_retention_amt numeric(15,2) DEFAULT 0;

ALTER TABLE public.sdbg_entry ADD COLUMN IF NOT EXISTS first_bg_date bigint;
ALTER TABLE public.sdbg_entry ADD COLUMN IF NOT EXISTS first_bg_amount numeric;

ALTER TABLE public.btn_bg_retention_line ADD COLUMN IF NOT EXISTS bg_interest_recovered numeric(15,2) DEFAULT 0;

INSERT INTO public.btn_deduction_gl (deduction_key, account_no, remarks) VALUES
    ('BG_INTEREST', '40200500', 'BG interest')
ON CONFLICT (deduction_key) DO UPDATE SET account_no = EXCLUDED.account_no, remarks = EXCLUDED.remarks
    WHERE COALESCE(TRIM(btn_deduction_gl.account_no), '') = '';

COMMIT;
