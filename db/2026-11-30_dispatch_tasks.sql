-- =====================================================================================
-- OVMS - Dispatch documents: officer replies + mails (2026-11-30)
--   Inspection Call Letter : vendor uploads -> PO's Dealing Officer replies
--   Dispatch Clearance     : vendor uploads and picks a Design Officer (inspection_release_note.action_to)
--                            -> the selected Design Officer / Dealing Officer replies
--   Both appear in the officer's My Task (no schema change: action_to already exists).
-- This file only adds the mail templates; the three events had no recipients configured,
-- so their mails were silently skipped.
-- Idempotent: safe to run more than once. Run on every DB (dev, OVMS LAN, OVMS NIC).
-- =====================================================================================

BEGIN;

-- {{do}} / {{vendor}} / {{drawing_assingee}} = e-mail of the Dealing Officer / PO vendor / selected Design Officer
INSERT INTO email_body (email_body_name, email_subject, email_body)
SELECT v.name, v.subject, v.body
  FROM (VALUES
    ('INSP_CALL_LETTER_UPLOAD',
     'Inspection call letter uploaded - PO {{purchasing_doc_no}}',
     'Dear Sir/Madam,<br/><br/>The vendor has uploaded <b>{{action_type}}</b> against PO <b>{{purchasing_doc_no}}</b> for your reply.<br/>Remarks: {{remarks}}<br/><br/>Regards,<br/>OVMS'),
    ('INSP_RELEASE_NOTE_UPLOAD',
     'Dispatch clearance document uploaded - PO {{purchasing_doc_no}}',
     'Dear Sir/Madam,<br/><br/>The vendor has uploaded <b>{{action_type}}</b> against PO <b>{{purchasing_doc_no}}</b> on Dispatch Clearance for your reply.<br/>Remarks: {{remarks}}<br/><br/>Regards,<br/>OVMS'),
    ('DISPATCH_DOC_REPLY',
     'Reply on {{document}} - PO {{purchasing_doc_no}}',
     'Dear {{vendor_name}},<br/><br/>HSL has replied on <b>{{document}}</b> against PO <b>{{purchasing_doc_no}}</b>.<br/>Remarks: {{remarks}}<br/><br/>Regards,<br/>Hindustan Shipyard Limited')
  ) AS v(name, subject, body)
 WHERE NOT EXISTS (SELECT 1 FROM email_body e WHERE e.email_body_name = v.name);

INSERT INTO email_send_info (event_name, u_type, email_body_name, u_email)
SELECT ev, ut, ev, ue
  FROM (VALUES ('INSP_CALL_LETTER_UPLOAD',  'do',               '{{do}}'),
               ('INSP_RELEASE_NOTE_UPLOAD', 'do',               '{{do}}'),
               ('INSP_RELEASE_NOTE_UPLOAD', 'drawing_assingee', '{{drawing_assingee}}'),
               ('DISPATCH_DOC_REPLY',       'vendor',           '{{vendor}}')) AS v(ev, ut, ue)
 WHERE NOT EXISTS (SELECT 1 FROM email_send_info e WHERE e.event_name = v.ev AND e.u_type = v.ut);

COMMIT;
