-- =====================================================================================
-- OVMS - LD calculation of material bills from SAP dates (2026-11-30)
--   LD is worked out per GRN line: contractual delivery date = ekpo.eindt of the PO line,
--   actual date = GRN document date mseg.cpudt_mkpf (falls back to mkpf.cpudt / mkpf.budat).
--   The Dealing Officer can no longer change the contractual delivery date.
-- Idempotent: safe to run more than once. Run on every DB (dev, OVMS LAN, OVMS NIC).
-- Run BEFORE deploying the backend: the LD query reads mseg.cpudt_mkpf as a date.
-- =====================================================================================

BEGIN;

-- mseg.cpudt_mkpf was created as integer and never filled (the SAP sync line was commented out).
-- SAP sends it as a date; convert the column (YYYYMMDD integers, if any, are kept).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_name = 'mseg' AND column_name = 'cpudt_mkpf' AND data_type = 'integer') THEN
    ALTER TABLE mseg ALTER COLUMN cpudt_mkpf TYPE date
      USING CASE WHEN cpudt_mkpf BETWEEN 19000101 AND 99991231 THEN to_date(cpudt_mkpf::text, 'YYYYMMDD') END;
  END IF;
END $$;

-- Per line LD breakdown saved with the Dealing Officer's entries (JSON)
ALTER TABLE btn_do ADD COLUMN IF NOT EXISTS ld_details text;

COMMIT;
