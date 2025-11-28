-- Add opt_out_risk column to leads table
ALTER TABLE leads
ADD COLUMN IF NOT EXISTS opt_out_risk integer;

