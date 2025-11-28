import { getOpenAIClient } from "./openai";

export const embedText = async (text: string): Promise<number[]> => {
  const client = getOpenAIClient();

  const response = await client.embeddings.create({
    model: "text-embedding-3-small",
    input: text,
  });

  const embedding = response.data[0]?.embedding;
  if (!embedding) {
    throw new Error("Failed to compute embedding for provided text.");
  }

  return embedding;
};
