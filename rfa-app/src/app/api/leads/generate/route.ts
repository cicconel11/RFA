import { NextResponse } from "next/server";
import { z } from "zod";
import { searchApolloOrganizations, searchApolloPeople } from "@/lib/apollo";
import { getDefaultModel, getOpenAIClient } from "@/lib/openai";
import { buildJustificationPrompt, buildPersonaPrompt, parsePersonaResponse } from "@/lib/prompts";
import { fetchClassActionContext } from "@/lib/rag";
import { getServiceSupabaseClient } from "@/lib/supabase";

const requestSchema = z.object({
  caseName: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request body" },
        { status: 400 },
      );
    }

    const caseName = parsed.data.caseName.trim();
    const supabase = getServiceSupabaseClient();

    const slugFromName = caseName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const { data: caseMatches, error: caseError } = await supabase
      .from("class_actions")
      .select("*")
      .or(`slug.eq.${slugFromName},name.ilike.%${caseName}%`)
      .limit(1);

    if (caseError) {
      throw caseError;
    }

    const classAction = caseMatches?.[0];
    if (!classAction) {
      return NextResponse.json(
        { error: "Case not supported yet" },
        { status: 404 },
      );
    }

    const { chunks } = await fetchClassActionContext(
      classAction.id,
      `${classAction.name} ${classAction.short_summary}`,
    );
    const ragContext =
      chunks.join("\n\n") || classAction.short_summary || classAction.name;

    const openai = getOpenAIClient();
    const personaResponse = await openai.chat.completions.create({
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

    const personaContent = personaResponse.choices[0]?.message?.content ?? "";
    const { summary: classSummary, persona } = parsePersonaResponse(
      personaContent,
    );

    const organizations = await searchApolloOrganizations(persona);
    const leads: {
      companyName: string;
      contactName: string;
      contactTitle: string | null;
      justification: string;
    }[] = [];

    // Limit total leads to keep LLM and Apollo costs predictable
    const maxLeads = 12;
    const model = getDefaultModel();

    for (const org of organizations) {
      if (leads.length >= maxLeads) break;

      const people = await searchApolloPeople(
        org.id,
        persona.contact_titles.length
          ? persona.contact_titles
          : ["General Counsel", "Chief Financial Officer", "Head of Tax"],
      );

      for (const person of people) {
        if (leads.length >= maxLeads) break;

        const contactName =
          person.name ||
          `${person.first_name ?? ""} ${person.last_name ?? ""}`.trim() ||
          "Unknown contact";

        const justificationPrompt = buildJustificationPrompt({
          classActionSummary: classSummary || ragContext,
          companyName: org.name,
          companyIndustry: org.industry,
          companyEmployees: org.estimated_num_employees,
          companyRevenue: org.annual_revenue,
          companyLocation: org.city || org.state || org.country,
          contactName,
          contactTitle: person.title,
        });

        const justificationResponse = await openai.chat.completions.create({
          model,
          temperature: 0.4,
          messages: [
            {
              role: "system",
              content:
                "You help a legal intake team identify potential companies that might qualify for a class action refund. You provide concise, non-committal justifications.",
            },
            { role: "user", content: justificationPrompt },
          ],
        });

        const justification =
          justificationResponse.choices[0]?.message?.content?.trim() ?? "";

        await supabase.from("leads").insert({
          class_action_id: classAction.id,
          apollo_company_id: org.id,
          apollo_person_id: person.id,
          company_name: org.name,
          company_domain: org.domain ?? org.website_url ?? null,
          contact_name: contactName,
          contact_title: person.title ?? null,
          contact_email: person.email ?? null,
          contact_linkedin: person.linkedin_url ?? null,
          justification,
          raw_apollo_payload: {
            company: org,
            person,
          },
        });

        leads.push({
          companyName: org.name,
          contactName,
          contactTitle: person.title ?? null,
          justification,
        });
      }
    }

    return NextResponse.json({
      caseId: classAction.id,
      leads,
    });
  } catch (error) {
    console.error("generate leads error", error);
    return NextResponse.json(
      { error: "Failed to generate leads", details: `${error}` },
      { status: 500 },
    );
  }
}
