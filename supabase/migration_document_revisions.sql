-- Review and apply manually. This migration has NOT been applied by the application.
BEGIN;
-- Unknown legacy output languages stay NULL; never infer them from current preferences.
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS output_language TEXT CHECK (output_language IN ('Spanish', 'English', 'French', 'Portuguese'));
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0);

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
REVOKE INSERT, UPDATE ON public.documents FROM PUBLIC, anon, authenticated;

-- Existing letters become their initial snapshot. No profile/quota changes.
INSERT INTO public.document_revisions (document_id, user_id, revision, content, output_language, ai_model_used, created_at)
SELECT id, user_id, revision, generated_content, output_language, ai_model_used, created_at FROM public.documents
ON CONFLICT (document_id, revision) DO NOTHING;

-- Avoid ambiguous PostgREST overloads with default parameters.
DROP FUNCTION IF EXISTS public.consume_limit_and_save_document(TEXT, TEXT, TEXT, TEXT, BOOLEAN);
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
    FROM public.profiles WHERE id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;
  v_effective_own_key := COALESCE(p_is_using_own_key, false)
    AND v_byok_key IS NOT NULL AND length(trim(v_byok_key)) > 0;
  IF NOT v_effective_own_key THEN
    IF v_last_date IS NULL OR v_last_date < v_today THEN
      v_current_limit := 5;
    END IF;
    IF v_current_limit <= 0 THEN
      RAISE EXCEPTION 'Daily limit reached';
    END IF;
    v_new_limit := v_current_limit - 1;
    PERFORM set_config('vellura.quota_rpc', '1', true);
    UPDATE public.profiles SET daily_limit = v_new_limit, last_generation_date = v_today, updated_at = NOW()
      WHERE id = v_user_id;
  ELSE
    v_new_limit := v_current_limit;
  END IF;
  INSERT INTO public.documents (id, user_id, company_name, job_description, generated_content, ai_model_used, output_language)
    VALUES (COALESCE(p_document_id, gen_random_uuid()), v_user_id, COALESCE(p_company_name, ''), COALESCE(p_job_description, ''), p_generated_content, p_ai_model_used, p_output_language)
    RETURNING id INTO v_doc_id;
  INSERT INTO public.document_revisions (document_id, user_id, revision, content, output_language, ai_model_used)
    VALUES (v_doc_id, v_user_id, 1, p_generated_content, p_output_language, p_ai_model_used);
  RETURN jsonb_build_object('success', true, 'document_id', v_doc_id, 'remaining_limit', v_new_limit);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.consume_limit_and_save_document(TEXT, TEXT, TEXT, TEXT, BOOLEAN, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_limit_and_save_document(TEXT, TEXT, TEXT, TEXT, BOOLEAN, UUID, TEXT) TO authenticated;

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
COMMIT;
