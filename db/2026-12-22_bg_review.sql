-- 2026-12-22  BG review points (vendor / commercial / finance)
-- 1. Three bank email ids on a BG: issuing bank (existing bank_email), confirming bank, invocation/claim.
--    bank_addr1/2/3 now mean issuing bank / confirming branch / invocation-claim branch address (no DDL needed).
-- 2. New claim date on a BG extension request.
-- 3. The confirming bank also gets the bank mails (acceptance, extension/release confirmation):
--    one {{confirming_bank}} recipient row next to every {{bank}} row of those two events.
-- Idempotent: safe to run more than once on dev / OVMS LAN / OVMS NIC.

ALTER TABLE public.sdbg_entry ADD COLUMN IF NOT EXISTS confirm_bank_email character varying(255);
ALTER TABLE public.sdbg_entry ADD COLUMN IF NOT EXISTS claim_bank_email character varying(255);

ALTER TABLE public.sdbg_save ADD COLUMN IF NOT EXISTS confirm_bank_email character varying(255);
ALTER TABLE public.sdbg_save ADD COLUMN IF NOT EXISTS claim_bank_email character varying(255);

ALTER TABLE public.sdbg_extension ADD COLUMN IF NOT EXISTS claim_date date;

INSERT INTO public.email_send_info (event_name, u_id, u_name, u_type, email_body_name, u_email)
SELECT b.event_name, NULL, 'Confirming Bank', 'confirming_bank', b.email_body_name, '{{confirming_bank}}'
FROM public.email_send_info AS b
WHERE b.event_name IN ('BG_APPROVED_BANK_CONFIRM', 'BG_EXTENSION_RELEASE_BANK')
  AND b.u_email = '{{bank}}'
  AND NOT EXISTS (
    SELECT 1 FROM public.email_send_info AS c
    WHERE c.event_name = b.event_name AND c.u_email = '{{confirming_bank}}'
  );
