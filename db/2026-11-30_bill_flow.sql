-- =====================================================================================
-- OVMS - Updated material bill flow (2026-11-30)
--   Simple / Advance bill, GRN picker with SAP invoice no. (mkpf.bktxt), Finance Nodal ->
--   Dealing Finance Officer -> approve / return to DO -> re-forward to the same Finance Officer.
-- Idempotent: safe to run more than once. Run on every DB (dev, OVMS LAN, OVMS NIC).
-- Needs: 2026-11-27_tobe_phase1.sql (btn.invoice_entry_mode) already applied.
-- mkpf.bktxt already exists in the schema; SAP fills it with the vendor invoice no. on the GRN.
-- =====================================================================================

BEGIN;

-- SIMPLE = vendor uploads the invoice only, DO selects GRNs; ADVANCE = vendor selects GRNs (values must match)
ALTER TABLE btn ADD COLUMN IF NOT EXISTS bill_mode character varying(10);

-- Mails ({{vendor}} / {{do}} / {{finance_staff}} = e-mail of the PO vendor / Dealing Officer / Finance Officer)
INSERT INTO email_body (email_body_name, email_subject, email_body)
SELECT v.name, v.subject, v.body
  FROM (VALUES
    ('BTN_FINANCE_APPROVED',
     'Bill processed by Finance - BTN {{btn_num}} / PO {{purchasing_doc_no}}',
     'Dear Sir/Madam,<br/><br/>BTN <b>{{btn_num}}</b> against PO <b>{{purchasing_doc_no}}</b> has been processed by Finance.<br/>Remarks: {{remarks}}<br/><br/>Regards,<br/>Hindustan Shipyard Limited'),
    ('BTN_REFORWARDED_FINANCE',
     'Rectified bill re-forwarded - BTN {{btn_num}} / PO {{purchasing_doc_no}}',
     'Dear Sir/Madam,<br/><br/>The Dealing Officer has rectified BTN <b>{{btn_num}}</b> (PO <b>{{purchasing_doc_no}}</b>) and re-forwarded it to you.<br/>Remarks: {{remarks}}<br/><br/>Regards,<br/>OVMS')
  ) AS v(name, subject, body)
 WHERE NOT EXISTS (SELECT 1 FROM email_body e WHERE e.email_body_name = v.name);

INSERT INTO email_send_info (event_name, u_type, email_body_name, u_email)
SELECT ev, ut, ev, ue
  FROM (VALUES ('BTN_FINANCE_APPROVED',    'vendor',        '{{vendor}}'),
               ('BTN_FINANCE_APPROVED',    'do',            '{{do}}'),
               ('BTN_REFORWARDED_FINANCE', 'finance_staff', '{{finance_staff}}')) AS v(ev, ut, ue)
 WHERE NOT EXISTS (SELECT 1 FROM email_send_info e WHERE e.event_name = v.ev AND e.u_type = v.ut);

COMMIT;
