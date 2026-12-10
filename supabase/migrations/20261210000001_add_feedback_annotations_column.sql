-- The feedback-generation edge function writes an `annotations` field on every insert
-- (supabase/functions/generate-interview-feedback/index.ts), but no migration ever added
-- the column to public.feedback. Every insert has been failing with PGRST204
-- ("Could not find the 'annotations' column of 'feedback' in the schema cache").
ALTER TABLE public.feedback
  ADD COLUMN IF NOT EXISTS annotations jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.feedback.annotations IS
  'Grounded transcript annotations: array of {quote, category, explanation, suggestion, start, end}.';
