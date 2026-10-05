/** Synthetic preview contract. The API validates every field at runtime. */
export type DocumentType = "application" | "enrollment" | "transcript";
export type PreviewRequest = {
  role: "intake" | "review";
  documents: DocumentType[];
  ai_mode: "metadata_only" | "read_organize";
};
export type PreviewResponse = PreviewRequest & {
  data_mode: "synthetic";
  status: "draft";
  organization_name: string;
  missing_documents: DocumentType[];
  suggested_steps: string[];
  allowed_actions: string[];
  blocked_actions: string[];
  notice: string;
};
