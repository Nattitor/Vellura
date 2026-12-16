export interface GeneratedDocumentInput {
  p_company_name: string;
  p_job_description: string;
  p_generated_content: string;
  p_ai_model_used: string;
  p_is_using_own_key: boolean;
  p_document_id?: string;
  p_output_language?: string;
}

interface PersistenceClient {
  rpc: (
    name: "consume_limit_and_save_document",
    args: GeneratedDocumentInput,
  ) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;
}

export class GenerationPersistenceError extends Error {
  readonly code?: string;

  constructor(code?: string) {
    super("No se pudo confirmar el guardado. Revisa el historial antes de volver a generar.");
    this.name = "GenerationPersistenceError";
    this.code = code;
  }
}

export class GenerationCapabilityError extends Error {
  constructor() {
    super("No se pudo comprobar el guardado. Inténtalo de nuevo antes de generar.");
    this.name = "GenerationCapabilityError";
  }
}

interface CapabilityClient {
  from: (table: string) => {
    select: (columns: string) => {
      limit: (count: number) => PromiseLike<{ error: { code?: string } | null }>;
    };
  };
}

// Read-only preflight before contacting any model. Only explicit missing-schema
// codes enable legacy mode; auth, RLS and network failures must fail closed.
export async function supportsDocumentRevisions(client: CapabilityClient): Promise<boolean> {
  const missingSchema = new Set(["42P01", "42703", "PGRST204", "PGRST205"]);
  try {
    for (const [table, columns] of [["documents", "revision, output_language"], ["document_revisions", "document_id, revision, output_language"]]) {
      const { error } = await client.from(table).select(columns).limit(0);
      if (error) {
        if (error.code && missingSchema.has(error.code)) return false;
        throw new GenerationCapabilityError();
      }
    }
    return true;
  } catch {
    throw new GenerationCapabilityError();
  }
}

export async function saveGeneratedDocument(client: PersistenceClient, input: GeneratedDocumentInput) {
  const { data, error } = await client.rpc("consume_limit_and_save_document", input);
  // Fail closed: a quota, authorization, network or missing-RPC error must NEVER
  // trigger separate profile updates/inserts that bypass the atomic transaction.
  if (error) throw new GenerationPersistenceError(error.code);
  if (typeof data !== "object" || data === null ||
      !("success" in data) || data.success !== true ||
      !("document_id" in data) || typeof data.document_id !== "string" || !data.document_id ||
      !("remaining_limit" in data) || typeof data.remaining_limit !== "number" ||
       !Number.isFinite(data.remaining_limit) || data.remaining_limit < 0 ||
       (input.p_document_id !== undefined && data.document_id !== input.p_document_id)) {
    throw new GenerationPersistenceError("INVALID_RPC_RESULT");
  }
  return { documentId: data.document_id, remainingLimit: data.remaining_limit };
}
