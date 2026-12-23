-- SAP MIRO and retention (F-41) reversal document tracking.
-- Run on each database that hosts the OVMS application.

ALTER TABLE public.btn_do
    ADD COLUMN IF NOT EXISTS sap_f41_doc character varying(20),
    ADD COLUMN IF NOT EXISTS sap_f41_fiscal_year character varying(4),
    ADD COLUMN IF NOT EXISTS miro_reversal_status character varying(1) NOT NULL DEFAULT 'N',
    ADD COLUMN IF NOT EXISTS f41_reversal_status character varying(1) NOT NULL DEFAULT 'N',
    ADD COLUMN IF NOT EXISTS sap_miro_reversal_doc_no character varying(20),
    ADD COLUMN IF NOT EXISTS sap_miro_reversal_fiscal_year character varying(4),
    ADD COLUMN IF NOT EXISTS sap_f41_reversal_doc_no character varying(20),
    ADD COLUMN IF NOT EXISTS sap_f41_reversal_fiscal_year character varying(4);
