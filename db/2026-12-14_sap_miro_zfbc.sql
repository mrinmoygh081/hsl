-- 2026-12-14  Material bill posting to SAP on Finance approval: MIRO (zovms_miro) then ZFBC (zovms_zfbc)
-- Idempotent: safe to run more than once on dev / OVMS LAN / OVMS NIC.

-- Which GL account (gl_records.account_no) each bill deduction is posted to in the MIRO gl_items.
-- The item text is gl_records.description. account_no NULL = no account yet: approval is blocked
-- on prod LAN if such a deduction is on the bill.
CREATE TABLE IF NOT EXISTS public.btn_deduction_gl (
    deduction_key character varying(50) PRIMARY KEY,
    account_no character varying(20),
    remarks character varying(255),
    last_changed_at bigint
);

INSERT INTO public.btn_deduction_gl (deduction_key, account_no, remarks) VALUES
    ('LD',                         '40200050', 'Liquidated damages (Dealing Officer)'),
    ('PENALTY',                    '40200500', 'Drawing / QAP / ILMS penalty (Dealing Officer)'),
    ('BG_RETENTION',               '20600200', 'BG retention - BG not submitted and approved'),
    ('ANY_OTHER_DEDUCTION',        '40200500', 'Any Other Deduction (Dealing Officer)'),
    ('ANY_OTHER_RETENTION',        '20600200', 'Any Other Retention (Dealing Officer)'),
    ('GST_NOT_PAID',               '20600201', 'GST not paid by vendor'),
    ('GST_TDS_CGST',               '20806020', 'GST TDS - CGST half (intra-state bill)'),
    ('GST_TDS_SGST',               '20806010', 'GST TDS - SGST half (intra-state bill)'),
    ('GST_TDS_IGST',               '20806030', 'GST TDS - inter-state bill'),
    ('IT_TDS',                     '20805060', 'IT TDS'),
    ('BUILDER_CESS',               '20805070', 'Builder CESS'),
    ('PF_ESI',                     NULL,       'PF / ESI - no GL account in gl_records yet'),
    ('BG_INTEREST',                NULL,       'BG interest - no GL account in gl_records yet'),
    ('TCS',                        '30905090', 'TCS'),
    ('ADVANCE_ADJUSTMENT',         '30200000', 'Advance adjustment'),
    ('OTHER_RECOVERY_WATER',       '40200200', 'Other recovery - Water'),
    ('OTHER_RECOVERY_ELECTRICITY', '40200190', 'Other recovery - Electricity'),
    ('OTHER_RECOVERY',             '40200500', 'Other recovery - Rent / Buy-back / Other')
ON CONFLICT (deduction_key) DO NOTHING;

-- MIRO document kept even if ZFBC fails, so a retry posts ZFBC only (no duplicate MIRO in SAP)
ALTER TABLE public.btn_do ADD COLUMN IF NOT EXISTS sap_miro_no character varying(20);
ALTER TABLE public.btn_do ADD COLUMN IF NOT EXISTS sap_miro_fiscal_year character varying(4);
ALTER TABLE public.btn_do ADD COLUMN IF NOT EXISTS sap_miro_response text;
ALTER TABLE public.btn_do ADD COLUMN IF NOT EXISTS sap_miro_at bigint;
