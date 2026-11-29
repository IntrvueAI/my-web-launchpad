-- Preserve station runtime metadata in the editable question bank.
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS roleplay jsonb;
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS format text;
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS current_affairs_expiry text;
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS clinical_review_required boolean;

-- Optimistic concurrency: a late request may not overwrite a newer answer or a stopped session.
ALTER TABLE public.interview_sessions ADD COLUMN IF NOT EXISTS engine_revision integer NOT NULL DEFAULT 0;

-- The new Cloud database contains no existing Medicine rows to backfill.
WITH authored AS (
  SELECT value AS q FROM jsonb_array_elements('[]'::jsonb)
)
UPDATE public.questions AS existing SET
  roleplay = COALESCE(existing.roleplay, NULLIF(authored.q->'roleplay', 'null'::jsonb)),
  format = COALESCE(existing.format, authored.q->>'format'),
  current_affairs_expiry = COALESCE(existing.current_affairs_expiry, authored.q->>'currentAffairsExpiry'),
  clinical_review_required = COALESCE(existing.clinical_review_required, (authored.q->>'clinicalReviewRequired')::boolean)
FROM authored
WHERE existing.subject = 'medicine'
  AND existing.id = authored.q->>'id'
  AND existing.question = authored.q->>'question';