-- One-off: the CONTRACT step of "contact information is a form of its own" (Jason, 2026-12-15).
--
-- A site's phone, fax, email, address and office hours are kept in `contact_info`. The expand step
-- (PR #180) hid the old fields on `settings` and copied them across. This drops what is left: the
-- `contact_*` columns and `school_card_office_hours`.
--
-- WHAT IS LOST: the old values. The site stopped showing them when its own record was published.
--
-- RUN BEFORE Payload next starts on a database that still has these columns (`pnpm dev`, seed,
-- `payload run`, `next start`): Payload pushes the schema without them, and drizzle stops at an
-- interactive data-loss prompt, which hangs.
--
--     psql -v ON_ERROR_STOP=1 -d dd2_dev -f scripts/retire-settings-contact.sql
--
-- REFUSES, changing nothing, while a site has old details and no PUBLISHED record of its own.
-- Idempotent: a second run changes nothing. A fresh database (CI, a new seed) never had them.

BEGIN;

DO $$
DECLARE
  left_behind text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'settings' AND column_name = 'contact_phone'
  ) THEN
    -- EXECUTE, so a database without the columns never parses this.
    EXECUTE $q$
      SELECT string_agg(t.name, ', ' ORDER BY t.name)
      FROM settings s
      JOIN tenants t ON t.id = s.tenant_id
      WHERE trim(concat(
        s.contact_address, s.contact_street, s.contact_city, s.contact_state, s.contact_zip,
        s.contact_phone, s.contact_fax, s.contact_email, s.school_card_office_hours
      )) <> ''
      AND NOT EXISTS (
        SELECT 1 FROM contact_info c WHERE c.tenant_id = s.tenant_id AND c._status = 'published'
      )
    $q$ INTO left_behind;
    IF left_behind IS NOT NULL THEN
      RAISE EXCEPTION 'No published contact information for: %. Publish it first.', left_behind;
    END IF;
  END IF;
END $$;

ALTER TABLE settings
  DROP COLUMN IF EXISTS contact_address,
  DROP COLUMN IF EXISTS contact_street,
  DROP COLUMN IF EXISTS contact_city,
  DROP COLUMN IF EXISTS contact_state,
  DROP COLUMN IF EXISTS contact_zip,
  DROP COLUMN IF EXISTS contact_phone,
  DROP COLUMN IF EXISTS contact_fax,
  DROP COLUMN IF EXISTS contact_email,
  DROP COLUMN IF EXISTS school_card_office_hours;

COMMIT;
