export type TargetPersona = {
  industries: string[];
  min_employee_count: number | null;
  max_employee_count: number | null;
  revenue_min: number | null;
  revenue_max: number | null;
  geos: string[];
  contact_titles: string[];
};

export const defaultPersona: TargetPersona = {
  industries: [],
  min_employee_count: null,
  max_employee_count: null,
  revenue_min: null,
  revenue_max: null,
  geos: [],
  contact_titles: [],
};

export const buildPersonaPrompt = (context: string) => `
You are helping build a B2B lead-generation system for law firms running class action refund campaigns.
Given the following class action case description, do two things:
Write a 3–5 sentence explanation of who may qualify and why, using business language.
Output ONLY a JSON object with this schema:
{
  "industries": ["string"],
  "min_employee_count": 0,
  "max_employee_count": null,
  "revenue_min": null,
  "revenue_max": null,
  "geos": ["string"],
  "contact_titles": ["string"]
}
Make contact_titles roles like “General Counsel”, “CFO”, “VP Tax”, or “Director of Compliance” where appropriate.

Format your response exactly as:
SUMMARY:
<3-5 sentence summary>
JSON:
<json object>

CLASS ACTION DESCRIPTION:
${context}
`.trim();

export const parsePersonaResponse = (
  content: string | null,
): { summary: string; persona: TargetPersona } => {
  if (!content) return { summary: "", persona: defaultPersona };

  const jsonMatch = content.match(/\{[\s\S]*\}/);
  let persona: TargetPersona = defaultPersona;

  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      persona = { ...defaultPersona, ...parsed };
    } catch (err) {
      console.warn("Failed to parse persona JSON", err);
    }
  }

  const summarySection = content.split("JSON:")[0] ?? "";
  const summary = summarySection.replace(/SUMMARY:/i, "").trim();

  return { summary, persona };
};

export const buildJustificationPrompt = (params: {
  classActionSummary: string;
  companyName: string;
  companyIndustry?: string | null;
  companyEmployees?: string | number | null;
  companyRevenue?: string | number | null;
  companyLocation?: string | null;
  contactName: string;
  contactTitle?: string | null;
}) => {
  const {
    classActionSummary,
    companyName,
    companyIndustry,
    companyEmployees,
    companyRevenue,
    companyLocation,
    contactName,
    contactTitle,
  } = params;

  return `
You help a legal intake team identify potential companies that might qualify for a class action refund.
You are not giving legal advice, only a lead-generation hypothesis.

CLASS ACTION SUMMARY:
${classActionSummary}

COMPANY:
Name: ${companyName}
Industry: ${companyIndustry ?? "Unknown"}
Revenue/Employees: ${companyRevenue ?? "Unknown"}, ${companyEmployees ?? "Unknown"}
Location: ${companyLocation ?? "Unknown"}

CONTACT:
Name: ${contactName}
Title: ${contactTitle ?? "Unknown"}

In 2–3 sentences, explain hypothetically why this company might qualify for this class action refund, referencing the class action criteria. Do not promise eligibility; use language like “may qualify”, “likely impacted”, or “potentially affected”.
`.trim();
};
