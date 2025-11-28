import OpenAI from "openai";
import { loadEnv } from "./env";

let cachedOpenAI: OpenAI | null = null;

export const getOpenAIClient = (): OpenAI => {
  if (cachedOpenAI) return cachedOpenAI;

  const env = loadEnv();
  if (!env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not configured.");
  }

  cachedOpenAI = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  return cachedOpenAI;
};

export const getDefaultModel = (): string => {
  const env = loadEnv();
  return env.OPENAI_MODEL || "gpt-4o-mini";
};
