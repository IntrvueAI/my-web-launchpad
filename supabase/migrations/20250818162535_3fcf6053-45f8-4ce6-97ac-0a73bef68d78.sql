-- This migration originally duplicated the previous one (20250818162449, applied 46 seconds
-- earlier): same column add, same constraint drops/re-adds — which fails with "column/constraint
-- already exists" on top of that migration. Trimmed to this one's actual unique contribution: the
-- one-time rescale of any logic-puzzle scores already stored under the old 0-7 scale (a no-op on a
-- database with no such rows yet, which is harmless either way).
UPDATE public.feedback
SET
  pattern_recognition_score = ROUND((pattern_recognition_score::decimal / 7) * 5),
  logical_deduction_score = ROUND((logical_deduction_score::decimal / 7) * 5),
  mathematical_logic_score = ROUND((mathematical_logic_score::decimal / 7) * 5),
  total_score = ROUND(((pattern_recognition_score::decimal + logical_deduction_score::decimal + mathematical_logic_score::decimal) / 21) * 15)
WHERE interview_type = 'logic-puzzles'
AND (pattern_recognition_score IS NOT NULL OR logical_deduction_score IS NOT NULL OR mathematical_logic_score IS NOT NULL);