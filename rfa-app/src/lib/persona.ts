import { getDefaultModel, getOpenAIClient } from "./openai";
import {
  TargetPersona,
  buildPersonaPrompt,
  defaultPersona,
  parsePersonaResponse,
} from "./prompts";
import { fetchClassActionContext } from "./rag";
import { getServiceSupabaseClient } from "./supabase";

type ClassActionLite = {
  id: string;
  name: string;
  short_summary: string;
};

export const getOrCreatePersona = async (
  classAction: ClassActionLite,
): Promise<{ summary: string; persona: TargetPersona }> => {
  const supabase = getServiceSupabaseClient();

  const { data: cachedPersona, error: personaError } = await supabase
    .from("class_action_personas")
    .select("summary, persona_json")
    .eq("class_action_id", classAction.id)
    .limit(1)
    .maybeSingle();

  if (personaError) {
    console.warn("Failed to load cached persona", personaError);
  }

  if (cachedPersona?.persona) {
    const cached = (cachedPersona.persona_json || defaultPersona) as TargetPersona;
    return {
      summary: cachedPersona.summary,
      persona: cached,
    };
  }

  const { chunks } = await fetchClassActionContext(
    classAction.id,
    `${classAction.name} ${classAction.short_summary}`,
  );
  const ragContext =
    chunks.join("\n\n") || classAction.short_summary || classAction.name;

  const openai = getOpenAIClient();
  const response = await openai.chat.completions.create({
    model: getDefaultModel(),
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content: "You are an expert B2B lead-generation researcher for law firms.",
      },
      { role: "user", content: buildPersonaPrompt(ragContext) },
    ],
  });

  const content = response.choices[0]?.message?.content ?? "";
  const { summary, persona } = parsePersonaResponse(content);

  const toStore = {
    summary: summary || ragContext,
    persona: persona ?? defaultPersona,
  };

  const { error: upsertError } = await supabase
    .from("class_action_personas")
    .upsert(
      {
        class_action_id: classAction.id,
        summary: toStore.summary,
        persona_json: toStore.persona as unknown as Record<string, unknown>,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "class_action_id" },
    );

  if (upsertError) {
    console.warn("Failed to persist persona cache", upsertError);
  }

  return {
    summary: toStore.summary,
    persona: toStore.persona,
  };
};
