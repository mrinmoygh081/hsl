-- =====================================================================================
-- OVMS To-Be - Phase 1 (DO on behalf of vendor, MSME filter, GRN based material bill)
-- Idempotent: safe to run more than once. Run on every DB (dev, OVMS LAN, OVMS NIC).
-- =====================================================================================

BEGIN;

-- -------------------------------------------------------------------------------------
-- 1. MSME vendors: SAP vendor category MICRO, SMALL and MEDIUM are all MSME.
--    (Sync mapping in backend/services/sap.masterData.services.js does this for new data.)
-- -------------------------------------------------------------------------------------
UPDATE lfa1
   SET vendor_type = 'msme'
 WHERE UPPER(TRIM(zzvend_cat)) IN ('MICRO', 'SMALL', 'MEDIUM')
   AND vendor_type IS DISTINCT FROM 'msme';

-- -------------------------------------------------------------------------------------
-- 2. Material bill: how the invoice was entered (MANUAL = typed, EXTRACT = read from file)
-- -------------------------------------------------------------------------------------
ALTER TABLE btn ADD COLUMN IF NOT EXISTS invoice_entry_mode character varying(10);

-- -------------------------------------------------------------------------------------
-- 3. Mails: Dealing Officer submitted a bill / BG on behalf of the vendor.
--    {{vendor}} / {{do}} are replaced with the PO vendor's and DO's e-mail at send time.
-- -------------------------------------------------------------------------------------
INSERT INTO email_body (email_body_name, email_subject, email_body)
SELECT 'BTN_SUBMITTED_ON_BEHALF',
       'Bill submitted on your behalf - PO {{purchasing_doc_no}}',
       'Dear {{vendor_name}},<br/><br/>The Dealing Officer has submitted a bill on your behalf against PO <b>{{purchasing_doc_no}}</b>.<br/>'
       || 'BTN No: <b>{{btn_num}}</b><br/>Invoice No: <b>{{invoice_no}}</b><br/><br/>You can view the bill in OVMS.<br/><br/>Regards,<br/>Hindustan Shipyard Limited'
WHERE NOT EXISTS (SELECT 1 FROM email_body WHERE email_body_name = 'BTN_SUBMITTED_ON_BEHALF');

INSERT INTO email_body (email_body_name, email_subject, email_body)
SELECT 'BG_SUBMITTED_ON_BEHALF',
       'Bank Guarantee submitted on your behalf - PO {{purchasing_doc_no}}',
       'Dear {{vendor_name}},<br/><br/>The Dealing Officer has submitted a Bank Guarantee on your behalf against PO <b>{{purchasing_doc_no}}</b>.<br/>'
       || 'Reference No: <b>{{reference_no}}</b><br/>BG No: <b>{{bg_no}}</b><br/><br/>You can view it in OVMS.<br/><br/>Regards,<br/>Hindustan Shipyard Limited'
WHERE NOT EXISTS (SELECT 1 FROM email_body WHERE email_body_name = 'BG_SUBMITTED_ON_BEHALF');

INSERT INTO email_send_info (event_name, u_type, email_body_name, u_email)
SELECT ev, ut, ev, ue
  FROM (VALUES ('BTN_SUBMITTED_ON_BEHALF', 'vendor', '{{vendor}}'),
               ('BTN_SUBMITTED_ON_BEHALF', 'do',     '{{do}}'),
               ('BG_SUBMITTED_ON_BEHALF',  'vendor', '{{vendor}}'),
               ('BG_SUBMITTED_ON_BEHALF',  'do',     '{{do}}')) AS v(ev, ut, ue)
 WHERE NOT EXISTS (SELECT 1 FROM email_send_info e WHERE e.event_name = v.ev AND e.u_type = v.ut);

COMMIT;
