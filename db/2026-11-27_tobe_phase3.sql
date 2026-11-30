-- =====================================================================================
-- OVMS To-Be - Phase 3 (6.15 statutory deductions on material bills, 6.16 TReDS flag)
-- Idempotent: safe to run more than once. Run on every DB (dev, OVMS LAN, OVMS NIC).
-- btn_deduction is in the LAN<->NIC sync lists (backend/config/configTable.js).
-- =====================================================================================

BEGIN;

-- -------------------------------------------------------------------------------------
-- 6.15 Deductions entered by the Dealing Officer on a material bill (one row per type;
-- OTHER_RECOVERY may repeat). Types: BG_INTEREST, GST_TDS, IT_TDS, BUILDER_CESS, PF_ESI,
-- GST_NOT_PAID, TCS, ADVANCE_ADJUSTMENT, OTHER_RECOVERY.
-- -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS btn_deduction (
    id                serial PRIMARY KEY,
    btn_num           character varying(30) NOT NULL,
    purchasing_doc_no character varying(20) NOT NULL,
    deduction_type    character varying(30) NOT NULL,
    base_amount       numeric(15,2),
    rate              numeric(9,4),
    amount            numeric(15,2) NOT NULL,
    remarks           text,
    created_by        character varying(20),
    created_at        bigint NOT NULL,
    sync_id           uuid DEFAULT gen_random_uuid() NOT NULL UNIQUE,
    sync              boolean DEFAULT false NOT NULL,
    sync_updated_at   timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_btn_deduction_btn ON btn_deduction (btn_num, purchasing_doc_no);

DROP TRIGGER IF EXISTS before_update_trigger ON btn_deduction;
CREATE TRIGGER before_update_trigger BEFORE UPDATE ON btn_deduction
    FOR EACH ROW EXECUTE FUNCTION public.update_sync_fields();

-- -------------------------------------------------------------------------------------
-- 6.16 Payment through the regular route or the TReDS platform, flagged by Finance
-- -------------------------------------------------------------------------------------
ALTER TABLE btn ADD COLUMN IF NOT EXISTS payment_mode    character varying(10);  -- REGULAR / TREDS
ALTER TABLE btn ADD COLUMN IF NOT EXISTS payment_mode_by character varying(20);
ALTER TABLE btn ADD COLUMN IF NOT EXISTS payment_mode_at bigint;

COMMIT;
