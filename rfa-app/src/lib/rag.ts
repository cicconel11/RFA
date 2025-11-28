import { embedText } from "./embeddings";
import { getServiceSupabaseClient } from "./supabase";

export const fetchClassActionContext = async (
  classActionId: string,
  query: string,
): Promise<{ chunks: string[]; usedFallback: boolean }> => {
  const supabase = getServiceSupabaseClient();

  let chunks: string[] = [];
  let usedFallback = false;

  try {
    const queryEmbedding = await embedText(query);
    const { data, error } = await supabase.rpc("match_class_action_docs", {
      query_embedding: queryEmbedding,
      match_count: 8,
      target_class_action_id: classActionId,
    });

    if (error) {
      console.warn("match_class_action_docs error", error);
    } else if (data?.length) {
      chunks = data.map((row) => row.content);
    }
  } catch (err) {
    console.warn("Embedding/RAG query failed; falling back to raw docs", err);
  }

  if (!chunks.length) {
    const { data, error } = await supabase
      .from("class_action_docs")
      .select("content")
      .eq("class_action_id", classActionId)
      .order("chunk_index", { ascending: true })
      .limit(8);

    if (error) {
      throw error;
    }

    chunks = data?.map((row) => row.content) ?? [];
    usedFallback = true;
  }

  return { chunks, usedFallback };
};
