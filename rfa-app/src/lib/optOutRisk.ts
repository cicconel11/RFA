import { getDefaultModel, getOpenAIClient } from "./openai";

export async function scoreOptOutRisk(params: {
  classActionSummary: string;
  companyName: string;
  companyIndustry?: string | null;
  companyEmployees?: string | number | null;
  companyRevenue?: string | number | null;
  companyLocation?: string | null;
  contactTitle?: string | null;
}): Promise<number> {
  const {
    classActionSummary,
    companyName,
    companyIndustry,
    companyEmployees,
    companyRevenue,
    companyLocation,
    contactTitle,
  } = params;

  const prompt = `
You are analyzing a potential lead for a class action refund campaign. Your task is to assess the likelihood that this organization would withdraw from the class action and pursue individual litigation instead.

Score the opt-out risk on a scale of 1-5:
- 1: Very unlikely to withdraw and sue individually (small org < 200 employees, limited legal resources, prefers class participation)
- 2: Unlikely to withdraw (mid-market org 200-1,000 employees, class participation is economically rational)
- 3: Moderate risk (could go either way, borderline size/resources)
- 4: Likely to withdraw (large org 1,000-10,000 employees with strong legal team, history of individual litigation, or global mega-cap tech firm)
- 5: Very likely to withdraw (very large enterprise > 10,000 employees, aggressive litigation history, massive claims, sophisticated legal department)

CRITICAL: If the company is:
- A global mega-cap tech firm (e.g., Google, Amazon, Microsoft, Apple, Meta)
- A large bank with > 10,000 employees
- Has > 10,000 employees AND a sophisticated legal team
→ Assign opt_out_risk = 4 or 5 (high likelihood to opt out and sue individually)

Output ONLY a JSON object with this exact format:
{"opt_out_risk": <number between 1 and 5>}

CLASS ACTION SUMMARY:
${classActionSummary}

COMPANY:
Name: ${companyName}
Industry: ${companyIndustry ?? "Unknown"}
Revenue/Employees: ${companyRevenue ?? "Unknown"}, ${companyEmployees ?? "Unknown"}
Location: ${companyLocation ?? "Unknown"}

CONTACT:
Title: ${contactTitle ?? "Unknown"}

`.trim();

  try {
    const openai = getOpenAIClient();
    const response = await openai.chat.completions.create({
      model: getDefaultModel(),
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "You are a lead qualification analyst. Output only valid JSON, no commentary.",
        },
        { role: "user", content: prompt },
      ],
    });

    const content = response.choices[0]?.message?.content?.trim() ?? "";
    const jsonMatch = content.match(/\{[\s\S]*\}/);

    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        const risk = Number(parsed.opt_out_risk);

        if (Number.isInteger(risk) && risk >= 1 && risk <= 5) {
          return risk;
        }
      } catch (err) {
        console.warn("Failed to parse opt-out risk JSON", err);
      }
    }

    // Default to moderate risk if parsing fails
    console.warn("Opt-out risk scoring failed, defaulting to 3");
    return 3;
  } catch (error) {
    console.error("Opt-out risk scoring error", error);
    // Default to moderate risk on error
    return 3;
  }
}

