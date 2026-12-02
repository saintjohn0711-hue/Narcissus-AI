-- Dream mode: hidden rolled profile + discovered ids per Muse (additive, nullable).
ALTER TABLE "partners" ADD COLUMN IF NOT EXISTS "dream" jsonb;
