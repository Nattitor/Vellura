-- ==============================================================================
-- ✦ Vellura | Complete Production Database Schema & Security Policies (schema.sql)
-- ==============================================================================
-- Run this script in the Supabase SQL Editor (Dashboard > SQL Editor > New query).
-- This sets up the complete schema, RLS policies, automated triggers, indexes,
-- and atomic RPC functions for quota management and document persistence.
-- ==============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------------------------
-- 2. Table: profiles
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  resume_text TEXT DEFAULT '',
  daily_limit INTEGER NOT NULL DEFAULT 5,
  last_generation_date DATE NOT NULL DEFAULT CURRENT_DATE,
  byok_key TEXT,
  output_language TEXT NOT NULL DEFAULT 'English',
  ui_language TEXT NOT NULL DEFAULT 'Spanish',
  avatar_url TEXT,
  has_completed_onboarding BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Comments for documentation
COMMENT ON TABLE public.profiles IS 'User profiles storing global context, quota limits, encrypted BYOK keys and preferences.';
COMMENT ON COLUMN public.profiles.byok_key IS 'Encrypted AES-256-GCM envelope (v1:iv:tag:ciphertext) storing user API keys.';
COMMENT ON COLUMN public.profiles.daily_limit IS 'Remaining generations for the current day (default 5/day reset daily at UTC midnight).';

-- ------------------------------------------------------------------------------
-- 3. Table: documents
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  company_name TEXT DEFAULT '',
  job_description TEXT DEFAULT '',
  generated_content TEXT NOT NULL,
  ai_model_used TEXT NOT NULL,
  output_language TEXT CHECK (output_language IN ('Spanish', 'English', 'French', 'Portuguese')),
  revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.documents IS 'History of all generated cover letters and pitch documents.';

CREATE TABLE IF NOT EXISTS public.document_revisions (
  document_id UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  revision BIGINT NOT NULL CHECK (revision > 0),
  content TEXT NOT NULL,
  output_language TEXT CHECK (output_language IN ('Spanish', 'English', 'French', 'Portuguese')),
  ai_model_used TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (document_id, revision)
);
ALTER TABLE public.document_revisions ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'document_revisions' AND policyname = 'Users can view own revisions') THEN
    CREATE POLICY "Users can view own revisions" ON public.document_revisions
      FOR SELECT TO authenticated USING (auth.uid() = user_id AND EXISTS (
        SELECT 1 FROM public.documents d WHERE d.id = document_id AND d.user_id = auth.uid()
      ));
  END IF;
END $$;
REVOKE ALL ON public.document_revisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.document_revisions TO authenticated;
-- All writes must go through the atomic RPCs, never bypass revision history.
REVOKE INSERT, UPDATE ON public.documents FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. High-Performance Indexes
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_documents_user_id_created ON public.documents(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_last_generation ON public.profiles(id, last_generation_date);

-- ------------------------------------------------------------------------------
-- 5. Row Level Security (RLS)
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

-- Profiles policies
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Users can view own profile') THEN
    CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT USING (auth.uid() = id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Users can update own profile') THEN
    CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Users can insert own profile') THEN
    CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
  END IF;
END $$;

-- Documents policies
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'documents' AND policyname = 'Users can view own documents') THEN
    CREATE POLICY "Users can view own documents" ON public.documents FOR SELECT USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'documents' AND policyname = 'Users can insert own documents') THEN
    CREATE POLICY "Users can insert own documents" ON public.documents FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'documents' AND policyname = 'Users can delete own documents') THEN
    CREATE POLICY "Users can delete own documents" ON public.documents FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 6. Trigger: Automatically Create Profile on Signup
-- ------------------------------------------------------------------------------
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

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ------------------------------------------------------------------------------
-- 6b. Trigger: Protect quota columns from direct authenticated client updates
-- ------------------------------------------------------------------------------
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

-- ------------------------------------------------------------------------------
-- 7. Atomic RPC Function: Consume Limit and Save Document (Race-condition free)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_limit_and_save_document(
  p_company_name TEXT,
  p_job_description TEXT,
  p_generated_content TEXT,
  p_ai_model_used TEXT,
  p_is_using_own_key BOOLEAN,
  p_document_id UUID DEFAULT NULL,
  p_output_language TEXT DEFAULT NULL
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
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::date;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_generated_content IS NULL OR length(btrim(p_generated_content)) = 0 OR length(p_generated_content) > 60000
     OR (p_output_language IS NOT NULL AND p_output_language NOT IN ('Spanish', 'English', 'French', 'Portuguese')) THEN
    RAISE EXCEPTION USING ERRCODE = 'VR400', MESSAGE = 'Invalid document';
  END IF;

  SELECT daily_limit, last_generation_date, byok_key
  INTO v_current_limit, v_last_date, v_byok_key
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;

  -- Server-side boundary: BYOK exemption applies only if encrypted credentials exist
  v_effective_own_key := COALESCE(p_is_using_own_key, false)
    AND v_byok_key IS NOT NULL
    AND length(trim(v_byok_key)) > 0;

  -- 1. Quota Verification & Atomicity
  IF NOT v_effective_own_key THEN
    -- Reset limit if day has crossed (UTC)
    IF v_last_date IS NULL OR v_last_date < v_today THEN
      v_current_limit := 5;
    END IF;

    IF v_current_limit <= 0 THEN
      RAISE EXCEPTION 'Daily limit reached';
    END IF;

    v_new_limit := v_current_limit - 1;

    PERFORM set_config('vellura.quota_rpc', '1', true);

    -- Decrement limit atomically
    UPDATE public.profiles
    SET daily_limit = v_new_limit,
        last_generation_date = v_today,
        updated_at = NOW()
    WHERE id = v_user_id;
  ELSE
    -- BYOK users do not consume platform quota
    v_new_limit := v_current_limit;
  END IF;

  -- 2. Insert document in the exact same transaction
  INSERT INTO public.documents (
    id,
    user_id,
    company_name,
    job_description,
    generated_content,
    ai_model_used,
    output_language
  )
  VALUES (
    COALESCE(p_document_id, gen_random_uuid()),
    v_user_id,
    COALESCE(p_company_name, ''),
    COALESCE(p_job_description, ''),
    p_generated_content,
    p_ai_model_used,
    p_output_language
  )
  RETURNING id INTO v_doc_id;

  INSERT INTO public.document_revisions (document_id, user_id, revision, content, output_language, ai_model_used)
  VALUES (v_doc_id, v_user_id, 1, p_generated_content, p_output_language, p_ai_model_used);

  RETURN jsonb_build_object(
    'success', true,
    'document_id', v_doc_id,
    'remaining_limit', v_new_limit
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.consume_limit_and_save_document(TEXT, TEXT, TEXT, TEXT, BOOLEAN, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_limit_and_save_document(TEXT, TEXT, TEXT, TEXT, BOOLEAN, UUID, TEXT) TO authenticated;

-- Saves/restores are compare-and-swap edits, not generations: no quota writes.
CREATE OR REPLACE FUNCTION public.save_document_revision(
  p_document_id UUID,
  p_content TEXT,
  p_expected_revision BIGINT,
  p_output_language TEXT
)
RETURNS JSONB AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_document public.documents%ROWTYPE;
  v_revision BIGINT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'VR401', MESSAGE = 'Authentication required';
  END IF;
  IF p_document_id IS NULL OR p_content IS NULL OR length(btrim(p_content)) = 0 OR length(p_content) > 60000
     OR p_expected_revision IS NULL OR p_expected_revision < 1 OR p_expected_revision >= 9007199254740991
     OR p_output_language IS NULL OR p_output_language NOT IN ('Spanish', 'English', 'French', 'Portuguese') THEN
    RAISE EXCEPTION USING ERRCODE = 'VR400', MESSAGE = 'Invalid revision';
  END IF;
  SELECT * INTO v_document FROM public.documents
    WHERE id = p_document_id AND user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    -- Missing and foreign documents are deliberately indistinguishable.
    RAISE EXCEPTION USING ERRCODE = 'VR404', MESSAGE = 'Document unavailable';
  END IF;
  IF v_document.revision <> p_expected_revision THEN
    RAISE EXCEPTION USING ERRCODE = 'VR409', MESSAGE = 'Revision conflict';
  END IF;
  v_revision := v_document.revision + 1;
  UPDATE public.documents SET generated_content = p_content, output_language = p_output_language, revision = v_revision
    WHERE id = p_document_id AND user_id = v_user_id;
  INSERT INTO public.document_revisions (document_id, user_id, revision, content, output_language, ai_model_used)
    VALUES (p_document_id, v_user_id, v_revision, p_content, p_output_language, v_document.ai_model_used);
  RETURN jsonb_build_object('documentId', p_document_id, 'revision', v_revision, 'content', p_content, 'outputLanguage', p_output_language);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.save_document_revision(UUID, TEXT, BIGINT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_document_revision(UUID, TEXT, BIGINT, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 8. RPC Function: Self-Service Account & Data Deletion
-- ------------------------------------------------------------------------------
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
