-- Track whether the owner explicitly removed the built-in default shop logo
ALTER TABLE shop_settings
  ADD COLUMN IF NOT EXISTS logo_removed BOOLEAN NOT NULL DEFAULT false;
