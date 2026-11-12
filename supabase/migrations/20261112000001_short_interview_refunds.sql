-- Interviews that end within their first 15 seconds return their credits automatically, on both
-- sites. The clock starts when Clara starts: the interview brain's first write to the session.
--
-- Medicine: charges already belong to a session (charge_medicine_session). The automatic refund,
-- which used to cover only sessions that ended before Clara spoke, now also covers sessions that
-- ended within 15 seconds of her starting.
--
-- 11+: credits are taken in the browser (consume_credit) before the session row exists. Each
-- charge is now recorded and attached to the next interview session the account opens, so it can
-- be returned the same way. A charge whose session never reached Clara is detached again, so
-- retrying the same interview uses it instead of being free or charged twice.
--
-- The rule the candidate sees is 15 seconds. The server allows 20, because the end request
-- arrives a few seconds after the candidate presses End (the call is closed first).

ALTER TABLE public.interview_sessions ADD COLUMN IF NOT EXISTS engine_started_at timestamptz;

-- When the interview brain first writes the session, record the time. Browsers cannot set it.
CREATE OR REPLACE FUNCTION public.stamp_interview_engine_start()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user IN ('anon', 'authenticated') THEN NEW.engine_started_at := NULL; END IF;
    RETURN NEW;
  END IF;
  IF current_user IN ('anon', 'authenticated') THEN
    NEW.engine_started_at := OLD.engine_started_at;
  ELSIF OLD.engine_state IS NULL AND NEW.engine_state IS NOT NULL AND OLD.engine_started_at IS NULL THEN
    NEW.engine_started_at := now();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.stamp_interview_engine_start() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS stamp_interview_engine_start ON public.interview_sessions;
CREATE TRIGGER stamp_interview_engine_start BEFORE INSERT OR UPDATE ON public.interview_sessions
  FOR EACH ROW EXECUTE FUNCTION public.stamp_interview_engine_start();

-- Clara never started, or the interview ended within its first 15 seconds (20 on the server).
CREATE OR REPLACE FUNCTION public.interview_refund_due(p_engine_state jsonb, p_engine_started_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT p_engine_state IS NULL
    OR (p_engine_started_at IS NOT NULL AND now() - p_engine_started_at <= interval '20 seconds')
$$;
REVOKE ALL ON FUNCTION public.interview_refund_due(jsonb, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.interview_refund_due(jsonb, timestamptz) TO service_role;

-- Medicine: refund a charged session that ends before Clara speaks or within its first 15 seconds.
CREATE OR REPLACE FUNCTION public.refund_unstarted_medicine_session()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_charge public.medicine_credit_ledger%ROWTYPE; v_balance integer;
BEGIN
  IF OLD.status <> 'active' OR NEW.status = 'active' THEN RETURN NEW; END IF;
  IF NOT public.interview_refund_due(NEW.engine_state, NEW.engine_started_at) THEN RETURN NEW; END IF;
  SELECT * INTO v_charge FROM public.medicine_credit_ledger
    WHERE session_id = NEW.id AND reason = 'interview' AND refunded_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;
  INSERT INTO public.medicine_credit_balances(user_id) VALUES (v_charge.user_id) ON CONFLICT DO NOTHING;
  UPDATE public.medicine_credit_balances SET credits = credits - v_charge.delta, updated_at = now()
    WHERE user_id = v_charge.user_id RETURNING credits INTO v_balance;
  UPDATE public.medicine_credit_ledger SET refunded_at = now() WHERE id = v_charge.id;
  INSERT INTO public.medicine_credit_ledger(user_id, delta, reason, balance_after, session_id, interview_type, note)
    VALUES (v_charge.user_id, -v_charge.delta, 'refund', v_balance, NEW.id, v_charge.interview_type,
      CASE WHEN NEW.engine_state IS NULL
        THEN 'Returned automatically: the interview ended before it started'
        ELSE 'Returned automatically: the interview ended within its first 15 seconds' END);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.refund_unstarted_medicine_session() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS refund_unstarted_medicine_session ON public.interview_sessions;
CREATE TRIGGER refund_unstarted_medicine_session AFTER UPDATE OF status ON public.interview_sessions
  FOR EACH ROW EXECUTE FUNCTION public.refund_unstarted_medicine_session();

-- 11+: every credit charge, which session it paid for and whether it was returned.
CREATE TABLE IF NOT EXISTS public.school_credit_charges (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount integer NOT NULL CHECK (amount > 0),
  session_id uuid REFERENCES public.interview_sessions(id) ON DELETE SET NULL,
  refunded_at timestamptz,
  note text CHECK (note IS NULL OR char_length(note) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS school_credit_charges_one_per_session
  ON public.school_credit_charges(session_id) WHERE session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS school_credit_charges_unattached
  ON public.school_credit_charges(user_id, created_at DESC) WHERE session_id IS NULL AND refunded_at IS NULL;
ALTER TABLE public.school_credit_charges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users read their own 11+ charges" ON public.school_credit_charges;
CREATE POLICY "Users read their own 11+ charges" ON public.school_credit_charges
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_current_user_admin());
REVOKE ALL ON public.school_credit_charges FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.school_credit_charges TO authenticated;
GRANT ALL ON public.school_credit_charges TO service_role;

-- consume_credit keeps its signature and behaviour; a successful charge is now also recorded.
CREATE OR REPLACE FUNCTION public.consume_credit(p_amount integer DEFAULT 1)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  updated_rows integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'p_amount must be a positive integer';
  END IF;

  UPDATE public.credits_balance
  SET credits = credits - p_amount
  WHERE user_id = auth.uid()
    AND credits >= p_amount;

  GET DIAGNOSTICS updated_rows = ROW_COUNT;

  IF updated_rows = 1 THEN
    INSERT INTO public.school_credit_charges(user_id, amount) VALUES (auth.uid(), p_amount);
    RETURN true;
  ELSE
    RETURN false;
  END IF;
END;
$function$;

-- A new 11+ session takes the account's latest unattached charge from the last two hours (the
-- browser charges just before opening the interview). Medicine sessions are charged separately.
CREATE OR REPLACE FUNCTION public.attach_school_credit_charge()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.user_id IS NULL OR NEW.interview_type LIKE 'medicine-%' THEN RETURN NEW; END IF;
  UPDATE public.school_credit_charges SET session_id = NEW.id
    WHERE id = (
      SELECT id FROM public.school_credit_charges
      WHERE user_id = NEW.user_id AND session_id IS NULL AND refunded_at IS NULL
        AND created_at > now() - interval '2 hours'
      ORDER BY created_at DESC LIMIT 1
      FOR UPDATE SKIP LOCKED);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.attach_school_credit_charge() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS attach_school_credit_charge ON public.interview_sessions;
CREATE TRIGGER attach_school_credit_charge AFTER INSERT ON public.interview_sessions
  FOR EACH ROW EXECUTE FUNCTION public.attach_school_credit_charge();

-- When an 11+ session ends: a charge whose session never reached Clara waits for the retry;
-- one whose session ended within its first 15 seconds goes back to the balance once.
CREATE OR REPLACE FUNCTION public.settle_school_credit_charge()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_charge public.school_credit_charges%ROWTYPE;
BEGIN
  IF OLD.status <> 'active' OR NEW.status = 'active' OR NEW.interview_type LIKE 'medicine-%' THEN RETURN NEW; END IF;
  SELECT * INTO v_charge FROM public.school_credit_charges
    WHERE session_id = NEW.id AND refunded_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF NEW.engine_state IS NULL THEN
    UPDATE public.school_credit_charges SET session_id = NULL WHERE id = v_charge.id;
    RETURN NEW;
  END IF;
  IF NOT public.interview_refund_due(NEW.engine_state, NEW.engine_started_at) THEN RETURN NEW; END IF;
  INSERT INTO public.credits_balance AS b (user_id, credits) VALUES (v_charge.user_id, v_charge.amount)
    ON CONFLICT (user_id) DO UPDATE SET credits = b.credits + EXCLUDED.credits, updated_at = now();
  UPDATE public.school_credit_charges
    SET refunded_at = now(), note = 'Returned automatically: the interview ended within its first 15 seconds'
    WHERE id = v_charge.id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.settle_school_credit_charge() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS settle_school_credit_charge ON public.interview_sessions;
CREATE TRIGGER settle_school_credit_charge AFTER UPDATE OF status ON public.interview_sessions
  FOR EACH ROW EXECUTE FUNCTION public.settle_school_credit_charge();
