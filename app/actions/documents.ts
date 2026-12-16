"use server";

import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";
import { documentActionError, isDocumentId, isDocumentLanguage, isSaveDocumentRevisionInput, type SaveDocumentRevisionInput, type SaveDocumentRevisionResult, type GetDocumentRevisionsResult } from "@/utils/document-revisions";

export async function saveDocumentRevision(input: SaveDocumentRevisionInput): Promise<SaveDocumentRevisionResult> {
  if (!isSaveDocumentRevisionInput(input)) return documentActionError("INVALID");
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return documentActionError("AUTH");
    // Ownership is derived exclusively from auth.uid() by the locked RPC.
    const { data, error } = await supabase.rpc("save_document_revision", {
      p_document_id: input.documentId,
      p_content: input.content,
      p_expected_revision: input.expectedRevision,
      p_output_language: input.outputLanguage,
    });
    if (error) return documentActionError(error.code === "VR409" ? "CONFLICT" : error.code === "VR401" ? "AUTH" : error.code === "VR400" ? "INVALID" : "UNAVAILABLE");
    if (!data || data.documentId !== input.documentId || data.revision !== input.expectedRevision + 1 ||
        data.content !== input.content || !isDocumentLanguage(data.outputLanguage) || data.outputLanguage !== input.outputLanguage) {
      return documentActionError("UNAVAILABLE");
    }
    revalidatePath("/dashboard/history");
    return { success: true, documentId: data.documentId, revision: data.revision, content: data.content, outputLanguage: data.outputLanguage };
  } catch {
    return documentActionError("UNAVAILABLE");
  }
}

export async function getDocumentRevisions(documentId: string): Promise<GetDocumentRevisionsResult> {
  if (!isDocumentId(documentId)) return documentActionError("INVALID");
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return documentActionError("AUTH");
    const { data: document, error: documentError } = await supabase.from("documents")
      .select("id").eq("id", documentId).eq("user_id", user.id).maybeSingle();
    if (documentError || !document) return documentActionError("UNAVAILABLE");
    const { data, error } = await supabase.from("document_revisions")
      .select("document_id, revision, content, output_language, ai_model_used, created_at")
      .eq("document_id", documentId).eq("user_id", user.id).order("revision", { ascending: false });
    if (error || !Array.isArray(data)) return documentActionError("UNAVAILABLE");
    const revisions = [];
    for (const row of data) {
      if (row.document_id !== documentId || !Number.isSafeInteger(row.revision) || row.revision < 1 ||
          typeof row.content !== "string" || (row.output_language !== null && !isDocumentLanguage(row.output_language)) ||
          typeof row.ai_model_used !== "string" || typeof row.created_at !== "string") return documentActionError("UNAVAILABLE");
      revisions.push({ documentId, revision: row.revision, content: row.content, outputLanguage: row.output_language, model: row.ai_model_used, createdAt: row.created_at });
    }
    return { success: true, revisions };
  } catch {
    return documentActionError("UNAVAILABLE");
  }
}

export async function getDocuments() {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new Error("Unauthorized");
  }

  const { data, error } = await supabase
    .from("documents")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching documents:", error);
    throw new Error("Failed to fetch history");
  }

  return data;
}

export async function deleteDocument(documentId: string) {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();

  if (userError || !user) {
    return { error: "Unauthorized" };
  }

  const { error } = await supabase
    .from("documents")
    .delete()
    .eq("id", documentId)
    .eq("user_id", user.id);

  if (error) {
    console.error("Error deleting document:", error);
    return { error: error.message };
  }

  revalidatePath("/dashboard/history");
  return { success: true };
}
