import { NextResponse } from "next/server";
import { z } from "zod";
import {
  searchApolloOrganizations,
  searchApolloPeople,
  enrichPersonWithApollo,
  extractPrimaryEmail,
  extractPrimaryPhone,
  SKIP_ENRICHMENT,
} from "@/lib/apollo";
import { getDefaultModel, getOpenAIClient } from "@/lib/openai";
import { buildJustificationPrompt } from "@/lib/prompts";
import { getOrCreatePersona } from "@/lib/persona";
import { getServiceSupabaseClient } from "@/lib/supabase";
import { scoreOptOutRisk } from "@/lib/optOutRisk";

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

    const { summary: classSummary, persona } = await getOrCreatePersona(
      classAction,
    );

    const organizations = await searchApolloOrganizations(persona);

    // Debug telemetry object - will be included in response
    const debug = {
      orgsFound: organizations.length,
      peopleFound: 0,
      enrichedPeople: 0,
      withContactInfo: 0,
      duplicatesSkipped: 0,
      riskFiltered: 0,
      inserted: 0,
    };

    console.log(`[RFA] orgsFound: ${debug.orgsFound}`);

    type LeadData = {
      companyName: string;
      contactName: string;
      contactTitle: string | null;
      contactEmail: string | null;
      contactPhone: string | null;
      justification: string;
      optOutRisk: number | null;
    };

    const leads: LeadData[] = [];
    const droppedHighRiskLeads: LeadData[] = [];

    // Limit total leads to keep LLM and Apollo costs predictable
    const maxLeads = 12;
    const model = getDefaultModel();
    const caseSummary =
      classSummary || classAction.short_summary || classAction.name;
    const MAX_ACCEPTABLE_RISK = 4; // Allow risk scores 1-4; only treat 5 as very likely to opt out

    // Expanded fallback titles for better people search coverage
    const EXPANDED_FALLBACK_TITLES = [
      "Controller",
      "Director of Finance",
      "CFO",
      "Chief Financial Officer",
      "Finance Manager",
      "Accounting Manager",
      "Finance Director",
      "VP Finance",
      "Treasurer",
      "Head of Accounting",
      "Compliance Manager",
      "Head of Compliance",
      "VP Tax",
      "General Counsel",
    ];

    for (const org of organizations) {
      if (leads.length >= maxLeads) break;

      // Use persona titles if available, otherwise use expanded fallback
      const searchTitles = persona.contact_titles.length > 0
        ? persona.contact_titles
        : EXPANDED_FALLBACK_TITLES;

      const people = await searchApolloPeople(org.id, searchTitles);
      debug.peopleFound += people.length;
      console.log(`[RFA] peopleFound for org ${org.name}: ${people.length}`);

      for (const person of people) {
        if (leads.length >= maxLeads) break;

        // Variables to hold final contact info
        let primaryEmail: string | null = person.email ?? null;
        let primaryPhone: string | null = person.phone ?? null;
        let finalTitle: string | null = person.title ?? null;
        let finalLinkedIn: string | null = person.linkedin_url ?? null;
        let enriched: Awaited<ReturnType<typeof enrichPersonWithApollo>> = null;

        // Try to enrich person to get email/phone data (unless skipped)
        if (!SKIP_ENRICHMENT) {
          enriched = await enrichPersonWithApollo(
            {
              id: person.id,
              first_name: person.first_name,
              last_name: person.last_name,
              email: person.email,
              linkedin_url: person.linkedin_url,
            },
            {
              name: org.name,
              website_url: org.website_url ?? org.domain,
            },
          );

          if (enriched) {
            debug.enrichedPeople++;
            primaryEmail = extractPrimaryEmail(enriched) ?? person.email ?? null;
            primaryPhone = extractPrimaryPhone(enriched) ?? person.phone ?? null;
            finalTitle = enriched.title ?? person.title ?? null;
            finalLinkedIn = enriched.linkedin_url ?? person.linkedin_url ?? null;
          }
        }

        // Track contact info availability
        // Note: Apollo free tier doesn't provide email/phone, so we don't hard-filter
        const hasAnyContact = !!primaryEmail || !!primaryPhone || !!finalLinkedIn;
        if (hasAnyContact) {
          debug.withContactInfo++;
        }

        const { data: existingLead, error: existingError } = await supabase
          .from("leads")
          .select("company_name, contact_name, contact_title, contact_email, contact_phone, justification, opt_out_risk")
          .eq("class_action_id", classAction.id)
          .eq("apollo_company_id", org.id)
          .eq("apollo_person_id", person.id)
          .limit(1)
          .maybeSingle();

        if (existingError) {
          console.warn("Lead lookup failed", existingError);
        }

        if (existingLead) {
          debug.duplicatesSkipped++;
          console.log(`[RFA] Duplicate lead skipped:`, {
            orgId: org.id,
            personId: person.id,
          });
          // Filter existing leads by risk score (only include risk <= 4)
          const existingRisk = existingLead.opt_out_risk ?? null;
          const leadData: LeadData = {
            companyName: existingLead.company_name,
            contactName: existingLead.contact_name,
            contactTitle: existingLead.contact_title,
            contactEmail: existingLead.contact_email ?? null,
            contactPhone: existingLead.contact_phone ?? null,
            justification: existingLead.justification,
            optOutRisk: existingRisk,
          };

          if (existingRisk != null && existingRisk > MAX_ACCEPTABLE_RISK) {
            droppedHighRiskLeads.push(leadData);
            continue;
          }
          leads.push(leadData);
          continue;
        }

        const contactName =
          person.name ||
          `${person.first_name ?? ""} ${person.last_name ?? ""}`.trim() ||
          "Unknown contact";

        const justificationPrompt = buildJustificationPrompt({
          classActionSummary: caseSummary,
          companyName: org.name,
          companyIndustry: org.industry,
          companyEmployees: org.estimated_num_employees,
          companyRevenue: org.annual_revenue,
          companyLocation: org.city || org.state || org.country,
          contactName,
          contactTitle: person.title,
        });

        const openai = getOpenAIClient();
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

        // Score opt-out risk
        const riskScore = await scoreOptOutRisk({
          classActionSummary: caseSummary,
          companyName: org.name,
          companyIndustry: org.industry,
          companyEmployees: org.estimated_num_employees,
          companyRevenue: org.annual_revenue,
          companyLocation: org.city || org.state || org.country,
          contactTitle: person.title,
        });

        const leadData: LeadData = {
          companyName: org.name,
          contactName,
          contactTitle: finalTitle,
          contactEmail: primaryEmail,
          contactPhone: primaryPhone,
          justification,
          optOutRisk: riskScore,
        };

        // Soft filter: Skip high-risk leads (risk > 4) but track them for fallback
        if (riskScore > MAX_ACCEPTABLE_RISK) {
          debug.riskFiltered++;
          console.log(`[RFA] High-risk lead deferred:`, {
            orgName: org.name,
            riskScore,
          });
          // Still insert to DB but don't return yet (we might need as fallback)
          await supabase.from("leads").insert({
            class_action_id: classAction.id,
            apollo_company_id: org.id,
            apollo_person_id: person.id,
            company_name: org.name,
            company_domain: org.domain ?? org.website_url ?? null,
            contact_name: contactName,
            contact_title: finalTitle,
            contact_email: primaryEmail,
            contact_phone: primaryPhone,
            contact_linkedin: finalLinkedIn,
            justification,
            opt_out_risk: riskScore,
            raw_apollo_payload: {
              company: org,
              person,
              enriched: enriched ?? null,
            },
          });
          debug.inserted++;
          droppedHighRiskLeads.push(leadData);
          continue;
        }

        await supabase.from("leads").insert({
          class_action_id: classAction.id,
          apollo_company_id: org.id,
          apollo_person_id: person.id,
          company_name: org.name,
          company_domain: org.domain ?? org.website_url ?? null,
          contact_name: contactName,
          contact_title: finalTitle,
          contact_email: primaryEmail,
          contact_phone: primaryPhone,
          contact_linkedin: finalLinkedIn,
          justification,
          opt_out_risk: riskScore,
          raw_apollo_payload: {
            company: org,
            person,
            enriched: enriched ?? null,
          },
        });
        debug.inserted++;

        leads.push(leadData);
      }
    }

    // Fallback: if all candidates were dropped by risk, include high-risk leads
    if (leads.length === 0 && droppedHighRiskLeads.length > 0) {
      console.log(
        `[RFA] All candidates dropped by risk; including ${droppedHighRiskLeads.length} high-risk leads as fallback`,
      );
      leads.push(...droppedHighRiskLeads.slice(0, maxLeads));
    }

    // Log debug summary
    console.log("[RFA] Lead generation debug", debug);

    return NextResponse.json({
      caseId: classAction.id,
      personaSummary: classSummary,
      persona,
      leads,
      debug,
    });
  } catch (error) {
    console.error("generate leads error", error);
    return NextResponse.json(
      {
        error: "Failed to generate leads",
        details:
          error instanceof Error
            ? `${error.message}${error.stack ? ` | ${error.stack}` : ""}`
            : String(error),
      },
      { status: 500 },
    );
  }
}

