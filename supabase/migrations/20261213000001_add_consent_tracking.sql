-- Record which Terms/Privacy version a parent accepted at sign-up, and their marketing choice,
-- per the VC's compliance review (required for a service used by children).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS terms_accepted_version text,
  ADD COLUMN IF NOT EXISTS privacy_accepted_version text,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS marketing_opt_in boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.profiles.terms_accepted_version IS 'The Terms of Service "Last updated" date the parent accepted (COMPANY.termsDate at the time).';
COMMENT ON COLUMN public.profiles.privacy_accepted_version IS 'The Privacy Policy "Last updated" date the parent accepted (COMPANY.privacyPolicyDate at the time).';

-- Email sign-up passes consent via auth.signUp's options.data, which lands in
-- raw_user_meta_data; capture it the same way full_name already is. Google sign-up cannot pass
-- custom metadata through the OAuth round-trip, so AuthContext applies it via a direct update
-- immediately after the first sign-in instead — these columns stay null until then for that path.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (
    id, email, full_name,
    terms_accepted_version, privacy_accepted_version, terms_accepted_at, marketing_opt_in
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'terms_accepted_version',
    NEW.raw_user_meta_data->>'privacy_accepted_version',
    CASE WHEN NEW.raw_user_meta_data->>'terms_accepted_version' IS NOT NULL THEN now() END,
    COALESCE((NEW.raw_user_meta_data->>'marketing_opt_in')::boolean, false)
  );
  RETURN NEW;
END;
$function$;
