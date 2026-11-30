-- =====================================================================================
-- OVMS To-Be - Phase 2 (6.7 dispatch clearance, 6.8 QR / Bar code release, 6.10 JRI intimation)
-- Idempotent: safe to run more than once. Run on every DB (dev, OVMS LAN, OVMS NIC).
-- 6.7 needs no schema change: Design actions are rows in inspection_call_letter (action_type).
-- Both new tables are in the LAN<->NIC sync lists (backend/config/configTable.js).
-- =====================================================================================

BEGIN;

-- -------------------------------------------------------------------------------------
-- 6.8 QR / Bar code release. One row per action, grouped by reference_no.
--   REQUESTED   (vendor: dispatching items + draft invoice in file_*)
--   QR_RELEASED (DO: QR / Bar code document PDF/JPEG in file_*)
--   REJECTED    (DO: remarks)
-- -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS dispatch_qr (
    id                serial PRIMARY KEY,
    reference_no      character varying(30) NOT NULL,
    purchasing_doc_no character varying(20) NOT NULL,
    vendor_code       character varying(20),
    items             text,                       -- JSON [{po_lineitem, mat_desc, unit, quantity}]
    draft_invoice_no  character varying(50),
    status            character varying(20) NOT NULL,
    remarks           text,
    file_name         character varying(255),
    file_path         character varying(500),
    updated_by        character varying(10),
    created_at        bigint NOT NULL,
    created_by_id     character varying(20),
    sync_id           uuid DEFAULT gen_random_uuid() NOT NULL UNIQUE,
    sync              boolean DEFAULT false NOT NULL,
    sync_updated_at   timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_dispatch_qr_po_ref ON dispatch_qr (purchasing_doc_no, reference_no);

DROP TRIGGER IF EXISTS before_update_trigger ON dispatch_qr;
CREATE TRIGGER before_update_trigger BEFORE UPDATE ON dispatch_qr
    FOR EACH ROW EXECUTE FUNCTION public.update_sync_fields();

-- -------------------------------------------------------------------------------------
-- 6.10 JRI intimation. One row per action, grouped by reference_no.
--   DOCUMENT REQUEST / JRI SCHEDULED (jri_date) / JRI COMPLETED (JRI document)  - RIC
--   VENDOR DOCUMENTS                                                            - vendor
-- -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS jri_intimation (
    id                serial PRIMARY KEY,
    reference_no      character varying(30) NOT NULL,
    purchasing_doc_no character varying(20) NOT NULL,
    vendor_code       character varying(20),
    action_type       character varying(50) NOT NULL,
    remarks           text,
    jri_date          date,
    file_name         character varying(255),
    file_path         character varying(500),
    updated_by        character varying(10),
    created_at        bigint NOT NULL,
    created_by_id     character varying(20),
    sync_id           uuid DEFAULT gen_random_uuid() NOT NULL UNIQUE,
    sync              boolean DEFAULT false NOT NULL,
    sync_updated_at   timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jri_intimation_po_ref ON jri_intimation (purchasing_doc_no, reference_no);

DROP TRIGGER IF EXISTS before_update_trigger ON jri_intimation;
CREATE TRIGGER before_update_trigger BEFORE UPDATE ON jri_intimation
    FOR EACH ROW EXECUTE FUNCTION public.update_sync_fields();

-- -------------------------------------------------------------------------------------
-- Mails ({{vendor}} / {{do}} = PO vendor / Dealing Officer e-mail at send time)
-- -------------------------------------------------------------------------------------
INSERT INTO email_body (email_body_name, email_subject, email_body)
SELECT v.name, v.subject, v.body
  FROM (VALUES
    ('INSP_DESIGN_RESPONSE',
     'Design response on inspection documents - PO {{purchasing_doc_no}}',
     'Dear Sir/Madam,<br/><br/>The Design department has responded on the inspection documents of PO <b>{{purchasing_doc_no}}</b>.<br/>Action: <b>{{action_type}}</b><br/>Remarks: {{remarks}}<br/><br/>Regards,<br/>Hindustan Shipyard Limited'),
    ('DISPATCH_QR_REQUEST',
     'QR / Bar code requested - PO {{purchasing_doc_no}}',
     'Dear Sir/Madam,<br/><br/>{{vendor_name}} has submitted dispatching items and the draft invoice for PO <b>{{purchasing_doc_no}}</b> and requests the QR / Bar code.<br/>Reference No: <b>{{reference_no}}</b><br/><br/>Regards,<br/>OVMS'),
    ('DISPATCH_QR_RELEASED',
     'QR / Bar code {{status}} - PO {{purchasing_doc_no}}',
     'Dear {{vendor_name}},<br/><br/>Your QR / Bar code request <b>{{reference_no}}</b> for PO <b>{{purchasing_doc_no}}</b> is <b>{{status}}</b>.<br/>Please affix the QR / Bar code on the Delivery Challan / Consignee Note.<br/>Remarks: {{remarks}}<br/><br/>Regards,<br/>Hindustan Shipyard Limited'),
    ('JRI_INTIMATION',
     'JRI - {{action_type}} - PO {{purchasing_doc_no}}',
     'Dear Sir/Madam,<br/><br/>JRI update for PO <b>{{purchasing_doc_no}}</b> (Reference <b>{{reference_no}}</b>).<br/>Action: <b>{{action_type}}</b><br/>JRI Date: {{jri_date}}<br/>Remarks: {{remarks}}<br/><br/>Regards,<br/>Hindustan Shipyard Limited')
  ) AS v(name, subject, body)
 WHERE NOT EXISTS (SELECT 1 FROM email_body e WHERE e.email_body_name = v.name);

INSERT INTO email_send_info (event_name, u_type, email_body_name, u_email)
SELECT ev, ut, ev, ue
  FROM (VALUES ('INSP_DESIGN_RESPONSE', 'vendor', '{{vendor}}'),
               ('INSP_DESIGN_RESPONSE', 'do',     '{{do}}'),
               ('DISPATCH_QR_REQUEST',  'do',     '{{do}}'),
               ('DISPATCH_QR_RELEASED', 'vendor', '{{vendor}}'),
               ('JRI_INTIMATION',       'vendor', '{{vendor}}'),
               ('JRI_INTIMATION',       'do',     '{{do}}')) AS v(ev, ut, ue)
 WHERE NOT EXISTS (SELECT 1 FROM email_send_info e WHERE e.event_name = v.ev AND e.u_type = v.ut);

COMMIT;
