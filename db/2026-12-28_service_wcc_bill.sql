-- 2026-12-28  Service PO: draft WCC documents, uploaded approved WCC, and service bills made against GRNs
-- 1. service_wcc: one thread (reference_no) per stage / part of the work, one row per action:
--      vendor  SUBMITTED     draft WCC, draft invoice, hindrance register, growth of work + work dates (again after REJECTED)
--      CA      ACCEPTED / APPROVED / REJECTED
--      CA      WCC_UPLOADED  approved WCC + approved growth of work when SAP has no WCC of that kind (any number of times)
--    The vendor writes on NIC and the Certifying Authority on LAN, and the sync copies every column, so the key is
--    the uuid sync_id and not a serial id (two serials would clash). seq_no orders the actions of a thread.
--    The table is in both sync lists and zmm_wcc in the LAN -> NIC list (backend/config/configTable.js).
-- 2. btn.bill_category: SERVICE for bills of a service PO; NULL / MATERIAL for material bills.
-- 3. Mail to the Certifying Authority (documents submitted) and to the vendor (action taken). Saved as already
--    synced with fixed sync_ids, because this file is run on both LAN and NIC.
-- Idempotent: safe to run more than once on dev / OVMS LAN / OVMS NIC. Run BEFORE deploying the new code.

BEGIN;

CREATE TABLE IF NOT EXISTS public.service_wcc (
    sync_id                      uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    reference_no                 character varying(60) NOT NULL,
    seq_no                       integer NOT NULL,
    purchasing_doc_no            character varying(20) NOT NULL,
    vendor_code                  character varying(20) NOT NULL,
    certifying_authority         character varying(20) NOT NULL,
    status                       character varying(20) NOT NULL
        CHECK (status IN ('SUBMITTED', 'ACCEPTED', 'APPROVED', 'REJECTED', 'WCC_UPLOADED')),
    work_start_date              date,
    work_completion_date         date,
    draft_wcc_path               text,
    draft_invoice_path           text,
    hindrance_register_path      text,
    growth_of_work_path          text,
    approved_wcc_path            text,
    approved_growth_of_work_path text,
    remarks                      text,
    updated_by                   character varying(10) NOT NULL,
    created_by_id                character varying(20) NOT NULL,
    created_at                   bigint NOT NULL,
    sync                         boolean DEFAULT false NOT NULL,
    sync_updated_at              timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT service_wcc_dates_check CHECK (work_completion_date >= work_start_date)
);
CREATE INDEX IF NOT EXISTS idx_service_wcc_po ON public.service_wcc (purchasing_doc_no);
CREATE INDEX IF NOT EXISTS idx_service_wcc_reference ON public.service_wcc (reference_no, seq_no);

DROP TRIGGER IF EXISTS before_update_trigger ON public.service_wcc;
CREATE TRIGGER before_update_trigger BEFORE UPDATE ON public.service_wcc
    FOR EACH ROW EXECUTE FUNCTION public.update_sync_fields();

ALTER TABLE public.btn ADD COLUMN IF NOT EXISTS bill_category character varying(10);

INSERT INTO public.email_body (email_body_name, email_subject, email_body, sync_id, sync)
SELECT v.name, v.subject, v.body, v.sync_id::uuid, true
FROM (VALUES
    ('SERVICE_WCC_SUBMITTED',
     'WCC documents submitted - PO {{purchasing_doc_no}}',
     'Dear Sir/Madam,<br/><br/>The vendor has submitted the draft WCC, draft invoice, hindrance register and growth of work for PO <b>{{purchasing_doc_no}}</b> (Reference <b>{{reference_no}}</b>). You are the Certifying Authority.<br/>Work period: {{work_start_date}} to {{work_completion_date}}<br/>Remarks: {{remarks}}<br/><br/>Please review them in OVMS.<br/><br/>Regards,<br/>Hindustan Shipyard Limited',
     '5e1c0a10-0001-4c28-9a51-202612280001'),
    ('SERVICE_WCC_ACTION',
     'WCC documents {{action}} - PO {{purchasing_doc_no}}',
     'Dear Sir/Madam,<br/><br/>Update on the WCC documents for PO <b>{{purchasing_doc_no}}</b> (Reference <b>{{reference_no}}</b>).<br/>Status: <b>{{action}}</b><br/>Remarks: {{remarks}}<br/><br/>Regards,<br/>Hindustan Shipyard Limited',
     '5e1c0a10-0002-4c28-9a51-202612280002')
) AS v(name, subject, body, sync_id)
WHERE NOT EXISTS (SELECT 1 FROM public.email_body b WHERE b.email_body_name = v.name);

INSERT INTO public.email_send_info (event_name, u_type, email_body_name, u_email, sync_id, sync)
SELECT v.event_name, v.u_type, v.event_name, v.u_email, v.sync_id::uuid, true
FROM (VALUES
    ('SERVICE_WCC_SUBMITTED', 'certifying_authority', '{{certifying_authority}}', '5e1c0a10-0003-4c28-9a51-202612280003'),
    ('SERVICE_WCC_ACTION',    'vendor',               '{{vendor}}',               '5e1c0a10-0004-4c28-9a51-202612280004')
) AS v(event_name, u_type, u_email, sync_id)
WHERE NOT EXISTS (
    SELECT 1 FROM public.email_send_info i WHERE i.event_name = v.event_name AND i.u_email = v.u_email
);

COMMIT;
