-- 2026-12-28  TDS on vendor bills chosen by Finance from the SAP withholding tax list
-- 1. tds_tax_code: the tax list from "Tax Code 28.12.2026 1441.xlsx" (rates as in the Excel).
--    rate is in %; NULL = "Case to Case Basis": Finance enters the rate on the bill.
--    gl_key = btn_deduction_gl.deduction_key, the account the TDS is posted to in the MIRO gl_items.
--    Set is_active = false to hide a tax. Re-running this file keeps rates changed later.
-- 2. btn_deduction: tax type / code / description of the TDS rows (deduction_type 'TDS').
--    Bills approved earlier keep their GST_TDS / IT_TDS rows.
-- Idempotent: safe to run more than once on dev / OVMS LAN / OVMS NIC. Run on BOTH before deploying the new
-- code (btn_deduction is in the LAN<->NIC sync lists).

BEGIN;

CREATE TABLE IF NOT EXISTS public.tds_tax_code (
    id              integer PRIMARY KEY,
    tax_type        character varying(2) NOT NULL,
    tax_code        character varying(2) NOT NULL,
    description     character varying(100) NOT NULL,
    rate            numeric(9,4),
    payee_status    character varying(50),
    remarks         character varying(100),
    threshold_limit character varying(150),
    gl_key          character varying(50) NOT NULL,
    is_active       boolean DEFAULT true NOT NULL
);

INSERT INTO public.tds_tax_code (id, tax_type, tax_code, description, rate, payee_status, remarks, threshold_limit, gl_key) VALUES
    (1, '1H', 'C1', '194C to Contractors', 1, 'Individual & HUF', 'Advance Payment', 'RS 30,000 in single payment or Rs 1,00,000 in a Financial Year', 'IT_TDS'),
    (2, '1H', 'C2', '194C to Contractors', 2, 'Other than Individual & HUF', 'Advance Payment', 'RS 30,000 in single payment or Rs 1,00,000 in a Financial Year', 'IT_TDS'),
    (3, '1H', 'NP', '194C to Contractors', 20, 'No PAN', 'Advance Payment', 'RS 30,000 in single payment or Rs 1,00,000 in a Financial Year', 'IT_TDS'),
    (4, '2H', 'M1', '94IA - Rent (Plant & Mach) - Payment', 2, NULL, 'Advance Payment', '50000 per month', 'IT_TDS'),
    (5, '2H', 'NP', '94IA - Rent (Plant & Mach) - Payment', 20, 'No PAN', 'Advance Payment', '50000 per month', 'IT_TDS'),
    (6, '3H', 'B1', '94IB - Rent (Other P&M) - payment', 10, NULL, 'Advance Payment', '50000 per month', 'IT_TDS'),
    (7, '3H', 'NP', '94IB - Rent (Other P&M) - payment', 20, 'No PAN', 'Advance Payment', '50000 per month', 'IT_TDS'),
    (8, '1Q', 'AQ', '194Q - Income Tax TDS - Payment', 0.1, NULL, 'Advance Payment', '50,00,000(Aggregate FY)', 'IT_TDS'),
    (9, '4H', 'J1', '194J - Tech Fees', 2, NULL, 'Advance Payment', '50,000', 'IT_TDS'),
    (10, '4H', 'J1', '194J - Proff', 10, NULL, 'Advance Payment', '50,000', 'IT_TDS'),
    (11, '4H', 'NP', '194J - Proff/Tech Fees', 20, 'No PAN', 'Advance Payment', '50,000', 'IT_TDS'),
    (12, '5H', 'P1', '195- TDS on Foriegn Services payment', NULL, NULL, 'Advance Payment', NULL, 'IT_TDS'),
    (13, '5H', 'NP', '195- TDS on Foriegn Services payment', NULL, 'No PAN', 'Advance Payment', NULL, 'IT_TDS'),
    (14, 'CG', 'CG', 'TDS on CGST Payment', 1, NULL, 'Advance Payment', '200000', 'GST_TDS_CGST'),
    (15, 'SG', 'SG', 'TDS on SGST Payment', 1, NULL, 'Advance Payment', '200000', 'GST_TDS_SGST'),
    (16, 'IG', 'IG', 'TDS on IGST Payment', 2, NULL, 'Advance Payment', '200000', 'GST_TDS_IGST'),
    (17, 'A1', 'AA', '194A Interst Other Than Interst on Secur', 10, NULL, 'Advance Payment', '10000', 'IT_TDS'),
    (18, 'GC', 'GC', 'TDS on CGST Invoice', 1, NULL, NULL, '200000', 'GST_TDS_CGST'),
    (19, 'GI', 'GI', 'TDS on IGST Invoice', 1, NULL, NULL, '200000', 'GST_TDS_IGST'),
    (20, 'GS', 'GS', 'TDS on SGST Invoice', 2, NULL, NULL, '200000', 'GST_TDS_SGST'),
    (21, '5J', 'J5', '194J to Invoice_2.5%_Tech services', 2, NULL, NULL, '50000', 'IT_TDS'),
    (22, '5J', 'J5', '194J to Invoice_2.5%_Prof services', 10, NULL, NULL, '50000', 'IT_TDS'),
    (23, 'H1', 'CA', '194C to Contractors', 1, 'Individual & HUF', NULL, 'RS 30,000 in single payment or Rs 1,00,000 in a Financial Year', 'IT_TDS'),
    (24, 'H1', 'CB', '194C to Contractors', 2, 'Other than Individual & HUF', NULL, 'RS 30,000 in single payment or Rs 1,00,000 in a Financial Year', 'IT_TDS'),
    (25, 'H1', 'NP', '194C to Contractors', 20, 'No PAN', NULL, 'RS 30,000 in single payment or Rs 1,00,000 in a Financial Year', 'IT_TDS'),
    (26, 'H2', 'MA', '94IA - Rent (Plant & Mach) - All', 2, NULL, NULL, '50000 per month', 'IT_TDS'),
    (27, 'H2', 'NP', '94IA - Rent (Plant & Mach) - All', 20, 'No PAN', NULL, '50000 per month', 'IT_TDS'),
    (28, 'H3', 'BA', '94IB - Rent (Other than Mach) - All', 10, NULL, NULL, '50000 per month', 'IT_TDS'),
    (29, 'H3', 'NP', '94IB - Rent (Other than Mach) - All', 20, 'No PAN', NULL, '50000 per month', 'IT_TDS'),
    (30, 'H4', 'JA', '194J - Tech Fees - All', 2, NULL, NULL, '50,000', 'IT_TDS'),
    (31, 'H4', 'JA', '194J - Proff Fees - All', 10, NULL, NULL, '50,000', 'IT_TDS'),
    (32, 'H4', 'NP', '194J - Proff/Tech Fees - All', 20, 'No PAN', NULL, '50,000', 'IT_TDS'),
    (33, 'H5', 'PA', '195- TDS on Foriegn Services', NULL, NULL, NULL, NULL, 'IT_TDS'),
    (34, 'H5', 'NP', '195- TDS on Foriegn Services', NULL, 'No PAN', NULL, NULL, 'IT_TDS'),
    (35, 'Q1', 'QA', '194Q - Income Tax TDS - Invoice', 0.1, NULL, NULL, '50,00,000(Aggregate FY)', 'IT_TDS'),
    (36, 'A2', 'AB', '194A Interst other then interest on secu', 10, NULL, NULL, '10000', 'IT_TDS')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.btn_deduction ADD COLUMN IF NOT EXISTS tds_id integer;
ALTER TABLE public.btn_deduction ADD COLUMN IF NOT EXISTS tax_type character varying(2);
ALTER TABLE public.btn_deduction ADD COLUMN IF NOT EXISTS tax_code character varying(2);
ALTER TABLE public.btn_deduction ADD COLUMN IF NOT EXISTS tax_desc character varying(100);
ALTER TABLE public.btn_deduction ADD COLUMN IF NOT EXISTS gl_key character varying(50);

COMMIT;
