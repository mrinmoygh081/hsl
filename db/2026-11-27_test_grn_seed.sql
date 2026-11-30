-- =====================================================================================
-- TEST DATA ONLY (dev DB) - GRNs for testing GRN based material bill submission.
-- Do NOT run on production. Idempotent (ON CONFLICT DO NOTHING).
--
-- PO 1700026721 (vendor 0090007545, DO 990001), PO lines 10/20/30 at 10,000 per EA.
--   GRN 5100000001  gate entry 90001  line 10 x5 + line 20 x5      = 100,000
--   GRN 5100000002  gate entry 90002  line 30 x8                   =  80,000
--   GRN 5100000003  gate entry 90002  line 10 x3, 1 EA returned    =  20,000 (122 return 5100000013)
--   GRN 5100000004  gate entry 90003  line 20 x2, reversed by 102  -> not billable (102 = 5100000014)
-- =====================================================================================

BEGIN;

-- Gate entry headers
INSERT INTO zmm_gate_entry_h (entry_no, w_year, entry_date, chalan_no, chalan_date)
VALUES ('90001', 2026, '2026-11-02', 'DC-TST-001', '2026-11-01'),
       ('90002', 2026, '2026-11-09', 'DC-TST-002', '2026-11-08'),
       ('90003', 2026, '2026-11-16', 'DC-TST-003', '2026-11-15')
ON CONFLICT DO NOTHING;

-- Gate entry lines (zmblnr = GRN no)
INSERT INTO zmm_gate_entry_d (entry_no, ebeln, ebelp, w_year, ch_qty, matnr, txz01, zmblnr, invno, inv_date)
VALUES ('90001', '1700026721', 10, 2026, 5, '9807050F0001', 'Refilling of CO2 Extinguishers', '5100000001', 'TST-INV-001', '2026-11-01'),
       ('90001', '1700026721', 20, 2026, 5, '9807050F0002', 'Refilling of CO2 Extinguishers', '5100000001', 'TST-INV-001', '2026-11-01'),
       ('90002', '1700026721', 30, 2026, 8, '9807050F0001', 'Refilling of CO2 Extinguishers', '5100000002', 'TST-INV-002', '2026-11-08'),
       ('90002', '1700026721', 10, 2026, 3, '9807050F0001', 'Refilling of CO2 Extinguishers', '5100000003', 'TST-INV-002', '2026-11-08'),
       ('90003', '1700026721', 20, 2026, 2, '9807050F0002', 'Refilling of CO2 Extinguishers', '5100000004', 'TST-INV-003', '2026-11-15')
ON CONFLICT DO NOTHING;

-- Material document headers (GRN date = budat)
INSERT INTO mkpf (mblnr, mjahr, bldat, budat, usnam, tcode)
VALUES ('5100000001', 2026, '2026-11-03', '2026-11-03', 'TEST', 'MIGO'),
       ('5100000002', 2026, '2026-11-10', '2026-11-10', 'TEST', 'MIGO'),
       ('5100000003', 2026, '2026-11-10', '2026-11-10', 'TEST', 'MIGO'),
       ('5100000004', 2026, '2026-11-17', '2026-11-17', 'TEST', 'MIGO'),
       ('5100000013', 2026, '2026-11-12', '2026-11-12', 'TEST', 'MIGO'),
       ('5100000014', 2026, '2026-11-18', '2026-11-18', 'TEST', 'MIGO')
ON CONFLICT DO NOTHING;

-- Material document lines: 101 = GR, 102 = GR reversal, 122 = return to vendor (lfbnr = referenced GRN)
INSERT INTO mseg (mblnr, mjahr, zeile, bwart, matnr, lifnr, menge, erfmg, meins, ebeln, ebelp, lfbnr, dmbtr, budat_mkpf)
VALUES ('5100000001', 2026, 1, '101', '9807050F0001', '0090007545', 5, 5, 'EA', '1700026721', 10, '5100000001', 50000, '2026-11-03'),
       ('5100000001', 2026, 2, '101', '9807050F0002', '0090007545', 5, 5, 'EA', '1700026721', 20, '5100000001', 50000, '2026-11-03'),
       ('5100000002', 2026, 1, '101', '9807050F0001', '0090007545', 8, 8, 'EA', '1700026721', 30, '5100000002', 80000, '2026-11-10'),
       ('5100000003', 2026, 1, '101', '9807050F0001', '0090007545', 3, 3, 'EA', '1700026721', 10, '5100000003', 30000, '2026-11-10'),
       ('5100000004', 2026, 1, '101', '9807050F0002', '0090007545', 2, 2, 'EA', '1700026721', 20, '5100000004', 20000, '2026-11-17'),
       ('5100000013', 2026, 1, '122', '9807050F0001', '0090007545', 1, 1, 'EA', '1700026721', 10, '5100000003', 10000, '2026-11-12'),
       ('5100000014', 2026, 1, '102', '9807050F0002', '0090007545', 2, 2, 'EA', '1700026721', 20, '5100000004', 20000, '2026-11-18')
ON CONFLICT DO NOTHING;

COMMIT;

-- 2026-11-30: SAP invoice no. on the GRN header (mkpf.bktxt) for the GRN picker. TEST DATA ONLY.
UPDATE mkpf SET bktxt = 'TST-INV-001' WHERE mblnr = '5100000001' AND mjahr = 2026 AND bktxt IS DISTINCT FROM 'TST-INV-001';
UPDATE mkpf SET bktxt = 'TST-INV-002' WHERE mblnr IN ('5100000002', '5100000003') AND mjahr = 2026 AND bktxt IS DISTINCT FROM 'TST-INV-002';

-- GRN document date (LD basis) on the test GRN lines. Needs 2026-11-30_ld_calculation.sql (cpudt_mkpf as date).
UPDATE mseg SET cpudt_mkpf = budat_mkpf
 WHERE mblnr IN ('5100000001','5100000002','5100000003','5100000004','5100000013','5100000014') AND cpudt_mkpf IS NULL;
