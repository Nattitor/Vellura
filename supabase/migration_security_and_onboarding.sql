-- ==============================================================================
-- Vellura | Migration: Security Hardening, Onboarding Flag & Account Deletion
-- ==============================================================================
-- Safe to run multiple times in Supabase SQL Editor.
-- ==============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS has_completed_onboarding BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    avatar_url,
    ui_language,
    output_language,
    daily_limit,
    last_generation_date
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture'),
    COALESCE(NEW.raw_user_meta_data->>'ui_language', 'Spanish'),
    COALESCE(NEW.raw_user_meta_data->>'output_language', NEW.raw_user_meta_data->>'ui_language', 'English'),
    5,
    CURRENT_DATE
  )
  ON CONFLICT (id) DO UPDATE SET
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
    updated_at = NOW();

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.protect_profile_quota_columns()
RETURNS TRIGGER AS $$
BEGIN
  IF (NEW.daily_limit IS DISTINCT FROM OLD.daily_limit OR NEW.last_generation_date IS DISTINCT FROM OLD.last_generation_date)
     AND COALESCE(current_setting('vellura.quota_rpc', true), '') <> '1'
     AND current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'Quota columns are managed by server transactions only';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS protect_profiles_quota ON public.profiles;
CREATE TRIGGER protect_profiles_quota
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_quota_columns();

CREATE OR REPLACE FUNCTION public.consume_limit_and_save_document(
  p_company_name TEXT,
  p_job_description TEXT,
  p_generated_content TEXT,
  p_ai_model_used TEXT,
  p_is_using_own_key BOOLEAN
)
RETURNS JSONB AS $$
DECLARE
  v_user_id UUID;
  v_current_limit INT;
  v_last_date DATE;
  v_byok_key TEXT;
  v_effective_own_key BOOLEAN;
  v_new_limit INT;
  v_doc_id UUID;
  v_today DATE := CURRENT_DATE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT daily_limit, last_generation_date, byok_key
  INTO v_current_limit, v_last_date, v_byok_key
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;

  v_effective_own_key := COALESCE(p_is_using_own_key, false)
    AND v_byok_key IS NOT NULL
    AND length(trim(v_byok_key)) > 0;

  IF NOT v_effective_own_key THEN
    IF v_last_date IS NULL OR v_last_date < v_today THEN
      v_current_limit := 5;
    END IF;

    IF v_current_limit <= 0 THEN
      RAISE EXCEPTION 'Daily limit reached';
    END IF;

    v_new_limit := v_current_limit - 1;

    PERFORM set_config('vellura.quota_rpc', '1', true);

    UPDATE public.profiles
    SET daily_limit = v_new_limit,
        last_generation_date = v_today,
        updated_at = NOW()
    WHERE id = v_user_id;
  ELSE
    v_new_limit := v_current_limit;
  END IF;

  INSERT INTO public.documents (
    user_id,
    company_name,
    job_description,
    generated_content,
    ai_model_used
  )
  VALUES (
    v_user_id,
    COALESCE(p_company_name, ''),
    COALESCE(p_job_description, ''),
    p_generated_content,
    p_ai_model_used
  )
  RETURNING id INTO v_doc_id;

  RETURN jsonb_build_object(
    'success', true,
    'document_id', v_doc_id,
    'remaining_limit', v_new_limit
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS VOID AS $$
DECLARE
  v_user_id UUID;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  DELETE FROM public.documents WHERE user_id = v_user_id;
  DELETE FROM public.profiles WHERE id = v_user_id;
  DELETE FROM auth.users WHERE id = v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;
