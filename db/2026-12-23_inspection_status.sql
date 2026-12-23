-- Inspection Status page (class inspection / FAT visit reports).
-- Same columns and sync fields as inspection_call_letter; the vendor uploads, the PO's Dealing Officer / Design reply.
-- Idempotent: safe to run more than once on dev, LAN and NIC.

CREATE TABLE IF NOT EXISTS inspection_status (
    id                serial PRIMARY KEY,
    purchasing_doc_no character varying(11) NOT NULL,
    file_name         character varying(500) DEFAULT NULL,
    action_type       character varying(60) DEFAULT NULL,
    vendor_code       character varying(100) NOT NULL,
    file_path         character varying(500) DEFAULT NULL,
    remarks           text,
    updated_by        character varying(30) NOT NULL,
    created_at        bigint NOT NULL,
    created_by_id     character varying(200) NOT NULL,
    sync_id           uuid NOT NULL DEFAULT gen_random_uuid(),
    sync              boolean NOT NULL DEFAULT false,
    sync_updated_at   timestamp with time zone NOT NULL DEFAULT now(),
    reference_no      character varying(100),
    action_from       character varying(50),
    action_to         character varying(50),
    inspection_type   character varying(100),
    from_date         date,
    to_date           date
);

CREATE INDEX IF NOT EXISTS idx_inspection_status_po ON inspection_status (purchasing_doc_no);

-- keep sync_updated_at / sync in step on update, like the other PO document tables
DROP TRIGGER IF EXISTS before_update_trigger ON inspection_status;
CREATE TRIGGER before_update_trigger BEFORE UPDATE ON inspection_status
    FOR EACH ROW EXECUTE FUNCTION update_sync_fields();
