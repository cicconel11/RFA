-- Add contact_phone column to leads table
ALTER TABLE leads
ADD COLUMN IF NOT EXISTS contact_phone text;

