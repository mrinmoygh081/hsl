-- 2026-12-23  Material bill retention release to SAP (zovms_ret_rele)
-- Finance releases, fully or partly, the retentions kept on an approved bill against its F-41 retention
-- document (btn_do.sap_f41_doc / sap_f41_fiscal_year):
--   BG_RETENTION, ANY_OTHER_RETENTION (Dealing Officer, btn_do)
--   PF_ESI, SECURITY_DEPOSIT_CONTRACTORS, ADVANCE_ADJUSTMENT (Finance, btn_deduction)
-- GL account per retention comes from btn_deduction_gl.
-- Idempotent: safe to run more than once on dev / OVMS LAN / OVMS NIC.

-- One row per successful SAP release call
CREATE TABLE IF NOT EXISTS public.btn_retention_release (
    id serial PRIMARY KEY,
    btn_num character varying(30) NOT NULL,
    purchasing_doc_no character varying(30) NOT NULL,
    vendor_code character varying(20),
    ref_doc character varying(20) NOT NULL,
    ref_fiscal_year character varying(4) NOT NULL,
    total_amount numeric(15,2) NOT NULL,
    remarks text,
    sap_retention_doc_no character varying(20),
    sap_retention_fiscal_year character varying(4),
    sap_messages text,
    sap_response text,
    released_by character varying(20),
    released_at bigint
);
CREATE INDEX IF NOT EXISTS btn_retention_release_btn_idx
    ON public.btn_retention_release (btn_num, purchasing_doc_no);

-- The retentions (gl_items) released in that call
CREATE TABLE IF NOT EXISTS public.btn_retention_release_line (
    id serial PRIMARY KEY,
    release_id integer NOT NULL REFERENCES public.btn_retention_release (id),
    btn_num character varying(30) NOT NULL,
    purchasing_doc_no character varying(30) NOT NULL,
    deduction_key character varying(50) NOT NULL,
    gl_account character varying(20) NOT NULL,
    amount numeric(15,2) NOT NULL,
    item_text character varying(100)
);
CREATE INDEX IF NOT EXISTS btn_retention_release_line_btn_idx
    ON public.btn_retention_release_line (btn_num, purchasing_doc_no, deduction_key);

-- GL accounts of the retentions (already present on dev; only added where missing)
INSERT INTO public.btn_deduction_gl (deduction_key, account_no, remarks) VALUES
    ('SECURITY_DEPOSIT_CONTRACTORS', '20800010', 'Security Deposit From Contractors')
ON CONFLICT (deduction_key) DO NOTHING;
