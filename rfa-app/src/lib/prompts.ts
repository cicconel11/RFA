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

CRITICAL OBJECTIVE: Identify organizations and contacts who are more likely to remain part of the class action rather than withdrawing to sue individually. This is the primary lens through which you should define the target persona.

When defining the ideal target persona, prioritize:
- Small to mid-market organizations (typically 50-5,000 employees) with limited in-house litigation capacity
- Companies with meaningful but not massive claims (where class participation is economically rational rather than pursuing bespoke litigation)
- Entities that typically resolve disputes via reimbursements or settlements rather than complex lawsuits
- Organizations without dedicated legal departments or aggressive litigation histories
- Companies in industries where class action participation is common and efficient

De-emphasize or exclude:
- Very large enterprises (10,000+ employees) with robust legal departments
- Organizations with a history of opting out of class actions to pursue individual settlements
- Companies with massive claims that might justify bespoke litigation
- Contacts at organizations known for aggressive litigation strategies

Given the following class action case description, do two things:
1. Write a 3–5 sentence explanation of who may qualify and why, using business language. Explicitly reason about why these types of organizations are more likely to stay in the class.
2. Output ONLY a JSON object with this schema:
{
  "industries": ["string"],
  "min_employee_count": 0,
  "max_employee_count": null,
  "revenue_min": null,
  "revenue_max": null,
  "geos": ["string"],
  "contact_titles": ["string"]
}

When selecting contact_titles, prioritize operational and finance/compliance stakeholders who are likely to coordinate class participation rather than global legal executives at mega-enterprises. Prefer titles like:
- "Controller", "Director of Finance", "Head of Compliance", "VP Tax", "CFO"
- "General Counsel" or "Legal Director" ONLY at small to mid-market organizations (< 1,000 employees)
- Avoid "Global General Counsel", "Chief Legal Officer", or similar titles that suggest large enterprise legal departments

These titles should reflect contacts at organizations that prefer efficient class participation over individual litigation. The persona JSON should reflect companies unlikely to opt out of class actions.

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

Write 2–3 sentences that:
1. Explain hypothetically why this company might qualify for this class action refund, referencing the class action criteria.
2. Explicitly reason about why this contact and organization are more likely to prefer class participation rather than individual litigation. Consider factors such as:
   - Organization size and in-house legal resources
   - Economic rationality of class participation vs. bespoke litigation
   - Typical approach to dispute resolution (settlements vs. aggressive litigation)
   - Historical patterns of class action participation

Use language like "may qualify", "likely impacted", "potentially affected", "may prefer class participation", "likely to find it more efficient to remain in the class", or "unlikely to withdraw and pursue individual litigation". Do not promise eligibility or predict legal outcomes.
`.trim();
};
