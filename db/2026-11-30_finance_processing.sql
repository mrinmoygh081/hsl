-- =====================================================================================
-- OVMS - Finance processing of material bills (2026-11-30)
--   The Dealing Officer fills LD / penalties / retention / other deductions and forwards the bill.
--   Finance (the Nodal Officer, or the Dealing Finance Officer he assigns) fills the statutory
--   deductions (btn_deduction), arrives at the final net payable and submits to SAP (ZFBC).
-- Idempotent: safe to run more than once. Run on every DB (dev, OVMS LAN, OVMS NIC).
-- Needs: 2026-11-27_tobe_phase*.sql and 2026-11-30_bill_flow.sql already applied.
-- =====================================================================================

BEGIN;

-- Finance figures, kept on the bill's processing row next to the Dealing Officer's figures.
-- btn_do.total_deduction / net_payable_amount = Dealing Officer's figures (before statutory deductions).
ALTER TABLE btn_do ADD COLUMN IF NOT EXISTS statutory_deduction character varying;   -- total of btn_deduction rows
ALTER TABLE btn_do ADD COLUMN IF NOT EXISTS final_net_payable character varying;     -- DO net payable - statutory deductions
ALTER TABLE btn_do ADD COLUMN IF NOT EXISTS finance_remarks text;
ALTER TABLE btn_do ADD COLUMN IF NOT EXISTS finance_by character varying;            -- Finance user who submitted
ALTER TABLE btn_do ADD COLUMN IF NOT EXISTS finance_at bigint;
-- SAP ZFBC posting: PENDING (API not configured yet) / SENT
ALTER TABLE btn_do ADD COLUMN IF NOT EXISTS sap_zfbc_status character varying(20);
ALTER TABLE btn_do ADD COLUMN IF NOT EXISTS sap_zfbc_response text;

COMMIT;
