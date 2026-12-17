-- 2026-12-17  WCC (Work Completion Certificate) data pushed by SAP (table ZMM_WCC) to POST /api/v1/sap/wcc
-- One row per WCC line: key is WCCID + EBLEN (PO number) + ITEMID (PO line).
-- Every SAP field is stored as text, exactly as SAP sends it (the payload sheet types them all as String).
-- The two REMARKS fields of the sheet are HEADER_REMARKS (WCC level) and ITEM_REMARKS (line level).
-- Idempotent: safe to run more than once on dev / OVMS LAN / OVMS NIC.

CREATE TABLE IF NOT EXISTS public.zmm_wcc (
    wccid character varying(10) NOT NULL,
    eblen character varying(10) NOT NULL,
    itemid character varying(10) NOT NULL,

    -- WCC level
    extension text,
    ext_date text,
    delay_reason text,
    annexure1 text,
    annexure2 text,
    ld text,
    ld_reason text,
    add_del_sow text,
    sow_reason text,
    growth_work text,
    growth_reason text,
    service text,
    service_details text,
    fine text,
    fine_remarks text,
    pbg_amount text,
    gurantee_date text,
    header_remarks text,

    -- Line level
    activity_code text,
    text text,
    uom text,
    actual_quantity text,
    allocated_quantity text,
    percent_comp text,
    schd_comp_date text,
    act_start_date text,
    act_comp_date text,
    item_remarks text,

    -- Approvers
    approver1 text,
    name1 text,
    approver2 text,
    name2 text,
    approver3 text,
    name3 text,
    approver4 text,
    name4 text,
    approver5 text,
    name5 text,
    approver6 text,
    name6 text,
    approver7 text,
    name7 text,
    approver8 text,
    name8 text,
    approver9 text,
    name9 text,
    approver10 text,
    name10 text,

    -- Who created the WCC in SAP, and when (as SAP sends them; not the OVMS audit columns below)
    created_by text,
    created_on text,

    created_at bigint,
    last_changed_at bigint,
    sync_id uuid DEFAULT gen_random_uuid() NOT NULL,
    sync boolean DEFAULT false NOT NULL,
    sync_updated_at timestamp with time zone DEFAULT now() NOT NULL,

    CONSTRAINT zmm_wcc_pkey PRIMARY KEY (wccid, eblen, itemid),
    CONSTRAINT zmm_wcc_sync_id_key UNIQUE (sync_id)
);

-- For a database where an earlier copy of this file already made the table
ALTER TABLE public.zmm_wcc ADD COLUMN IF NOT EXISTS created_by text;
ALTER TABLE public.zmm_wcc ADD COLUMN IF NOT EXISTS created_on text;

-- WCCs of a PO
CREATE INDEX IF NOT EXISTS idx_zmm_wcc_eblen ON public.zmm_wcc (eblen);

COMMENT ON TABLE  public.zmm_wcc IS 'WCC data from SAP (ZMM_WCC)';
COMMENT ON COLUMN public.zmm_wcc.wccid IS 'WCC Identification';
COMMENT ON COLUMN public.zmm_wcc.eblen IS 'Purchasing Document Number';
COMMENT ON COLUMN public.zmm_wcc.itemid IS 'Line Number';
COMMENT ON COLUMN public.zmm_wcc.extension IS 'Extension';
COMMENT ON COLUMN public.zmm_wcc.ext_date IS 'Extension Date';
COMMENT ON COLUMN public.zmm_wcc.delay_reason IS 'Delay Reason';
COMMENT ON COLUMN public.zmm_wcc.annexure1 IS 'Delay Remarks 1';
COMMENT ON COLUMN public.zmm_wcc.annexure2 IS 'Delay Remarks 2';
COMMENT ON COLUMN public.zmm_wcc.ld IS 'LD';
COMMENT ON COLUMN public.zmm_wcc.ld_reason IS 'LD Reason';
COMMENT ON COLUMN public.zmm_wcc.add_del_sow IS 'SOW';
COMMENT ON COLUMN public.zmm_wcc.sow_reason IS 'SOW Reason';
COMMENT ON COLUMN public.zmm_wcc.growth_work IS 'GOW';
COMMENT ON COLUMN public.zmm_wcc.growth_reason IS 'GOW Reason';
COMMENT ON COLUMN public.zmm_wcc.service IS 'Service';
COMMENT ON COLUMN public.zmm_wcc.service_details IS 'Service Remarks';
COMMENT ON COLUMN public.zmm_wcc.fine IS 'Fine';
COMMENT ON COLUMN public.zmm_wcc.fine_remarks IS 'Fine Remarks';
COMMENT ON COLUMN public.zmm_wcc.pbg_amount IS 'PBG Amount';
COMMENT ON COLUMN public.zmm_wcc.gurantee_date IS 'Guarantee Date';
COMMENT ON COLUMN public.zmm_wcc.header_remarks IS 'Remarks (WCC level)';
COMMENT ON COLUMN public.zmm_wcc.activity_code IS 'Activity Number';
COMMENT ON COLUMN public.zmm_wcc.text IS 'Short Text';
COMMENT ON COLUMN public.zmm_wcc.uom IS 'Base Unit of Measure';
COMMENT ON COLUMN public.zmm_wcc.actual_quantity IS 'Actual Quantity With UOM';
COMMENT ON COLUMN public.zmm_wcc.allocated_quantity IS 'Allocated Quantity With UOM';
COMMENT ON COLUMN public.zmm_wcc.percent_comp IS 'Condition amount or percentage';
COMMENT ON COLUMN public.zmm_wcc.schd_comp_date IS 'Schedule Date';
COMMENT ON COLUMN public.zmm_wcc.act_start_date IS 'Actual Start Date';
COMMENT ON COLUMN public.zmm_wcc.act_comp_date IS 'Actual Completion Date';
COMMENT ON COLUMN public.zmm_wcc.item_remarks IS 'Remarks (line level)';
COMMENT ON COLUMN public.zmm_wcc.created_by IS 'Created By (SAP user ID)';
COMMENT ON COLUMN public.zmm_wcc.created_on IS 'Created On (SAP date)';

-- Keep sync_updated_at current on update, as the other synced tables do
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_sync_fields')
       AND NOT EXISTS (SELECT 1 FROM pg_trigger
                       WHERE tgname = 'before_update_trigger' AND tgrelid = 'public.zmm_wcc'::regclass) THEN
        CREATE TRIGGER before_update_trigger BEFORE UPDATE ON public.zmm_wcc
            FOR EACH ROW EXECUTE FUNCTION public.update_sync_fields();
    END IF;
END $$;
