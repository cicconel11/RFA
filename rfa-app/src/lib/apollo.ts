import { loadEnv } from "./env";
import type { TargetPersona } from "./prompts";

// Configurable limits for Apollo search
const MAX_ORGS = 10;           // reduced to stay within rate limits (50 enrichment calls/min)
const ORGS_PER_PAGE = 10;      // how many orgs per Apollo request
const MAX_ORG_PAGES = 1;       // single page to keep org count manageable

const MAX_PEOPLE_PER_ORG = 3;  // reduced to stay within rate limits
const PEOPLE_PER_PAGE = 5;     // people per Apollo request
const MAX_PEOPLE_PAGES = 1;    // pages per org (keep small to avoid explosion)

// Delay between enrichment calls to avoid rate limiting (50 calls/min = ~1.2s per call)
const ENRICHMENT_DELAY_MS = 1500;

// Set to true to skip enrichment entirely (useful when free tier doesn't provide email/phone)
export const SKIP_ENRICHMENT = true;

export type ApolloOrganization = {
  id: string;
  name: string;
  website_url?: string | null;
  domain?: string | null;
  industry?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  estimated_num_employees?: number | null;
  annual_revenue?: number | null;
};

export type ApolloPerson = {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  name?: string | null;
  title?: string | null;
  email?: string | null;
  phone?: string | null;
  linkedin_url?: string | null;
  organization?: ApolloOrganization | null;
};

// Enriched person data from Apollo People Match API
export interface ApolloEnrichedPerson {
  id: string | null;
  first_name: string | null;
  last_name: string | null;
  title: string | null;
  organization?: {
    name?: string | null;
    website_url?: string | null;
  } | null;
  email?: string | null;
  emails?: { email: string | null }[] | null;
  phone_numbers?: {
    raw_number?: string | null;
    number?: string | null;
    type?: string | null;
  }[] | null;
  linkedin_url?: string | null;
}

const employeeRanges = [
  { label: "1-10", min: 1, max: 10 },
  { label: "11-50", min: 11, max: 50 },
  { label: "51-200", min: 51, max: 200 },
  { label: "201-500", min: 201, max: 500 },
  { label: "501-1000", min: 501, max: 1000 },
  { label: "1001-5000", min: 1001, max: 5000 },
  { label: "5001-10000", min: 5001, max: 10000 },
  { label: "10000+", min: 10001, max: Number.MAX_SAFE_INTEGER },
];

// Blocklist of mega-enterprises that typically opt out of class actions
const BLOCKLISTED_ORG_NAMES = new Set([
  "google",
  "alphabet inc.",
  "amazon",
  "amazon.com",
  "amazon.com, inc.",
  "microsoft",
  "apple",
  "meta",
  "meta platforms, inc.",
  "facebook",
]);

// Maximum acceptable employee count for targeting (soft guard for ridiculous orgs)
const MAX_EMPLOYEES = 10000;

// Default employee ranges for mid-market targeting
const DEFAULT_EMPLOYEE_RANGES = [
  "11-50",
  "51-200",
  "201-500",
  "501-1000",
  "1001-5000",
];

const revenueRanges = [
  { label: "0-1M", min: 0, max: 1_000_000 },
  { label: "1-10M", min: 1_000_000, max: 10_000_000 },
  { label: "10-50M", min: 10_000_000, max: 50_000_000 },
  { label: "50-100M", min: 50_000_000, max: 100_000_000 },
  { label: "100-250M", min: 100_000_000, max: 250_000_000 },
  { label: "250-500M", min: 250_000_000, max: 500_000_000 },
  { label: "500M-1B", min: 500_000_000, max: 1_000_000_000 },
  { label: "1B-10B", min: 1_000_000_000, max: 10_000_000_000 },
  { label: "10B+", min: 10_000_000_000, max: Number.MAX_SAFE_INTEGER },
];

const pickRanges = (
  min: number | null | undefined,
  max: number | null | undefined,
  buckets: { label: string; min: number; max: number }[],
) => {
  if (min == null && max == null) return [];

  // Cap max_employee_count at 5000 to prefer small/mid-market but allow some flexibility
  const cappedMax = max != null ? Math.min(max, 5000) : 5000;

  const ranges = buckets
    .filter((bucket) => {
      // Exclude very large enterprise ranges (> 5000 employees)
      if (bucket.min > 5000) return false;
      if (min != null && bucket.max < min) return false;
      if (cappedMax != null && bucket.min > cappedMax) return false;
      return true;
    })
    .map((bucket) => bucket.label);

  return ranges;
};

// Apollo industry keyword mapping - map our industry names to Apollo-compatible search terms
const INDUSTRY_KEYWORDS: Record<string, string[]> = {
  "Banking": ["bank", "banking", "financial institution"],
  "Financial Services": ["financial services", "finance", "fintech"],
  "Credit Unions": ["credit union", "credit unions"],
  "Retail": ["retail", "retailer", "store"],
  "Ecommerce": ["ecommerce", "e-commerce", "online retail"],
  "Hospitality": ["hospitality", "hotel", "restaurant"],
  "Mobile App Development": ["mobile app", "app developer", "software"],
  "Software Publishing": ["software", "saas", "technology"],
};

const buildOrganizationSearchPayload = (
  persona: TargetPersona,
  options?: { relaxed?: boolean; page?: number; skipIndustries?: boolean },
) => {
  const payload: Record<string, unknown> = {
    per_page: ORGS_PER_PAGE,
    page: options?.page ?? 1,
  };

  // For relaxed mode, skip employee filters entirely
  if (!options?.relaxed) {
    let employeeFilters = pickRanges(
      persona.min_employee_count,
      persona.max_employee_count,
      employeeRanges,
    );
    // If no ranges matched, use defaults
    if (employeeFilters.length === 0) {
      employeeFilters = DEFAULT_EMPLOYEE_RANGES;
    }
    payload.q_organization_num_employees_ranges = employeeFilters;
  }

  const revenueFilters = pickRanges(
    persona.revenue_min,
    persona.revenue_max,
    revenueRanges,
  );
  if (revenueFilters.length) {
    payload.q_organization_annual_revenue_ranges = revenueFilters;
  }

  // Add industries unless skipped (Apollo may not match exact industry names)
  if (!options?.skipIndustries && persona.industries.length) {
    payload.q_organization_industries = persona.industries;
    
    // Also add keyword search for better matching
    const keywords = persona.industries
      .flatMap((ind) => INDUSTRY_KEYWORDS[ind] || [ind.toLowerCase()])
      .slice(0, 3); // Limit keywords
    if (keywords.length > 0) {
      payload.q_organization_keyword_tags = keywords;
    }
  }

  if (persona.geos.length) {
    payload.organization_locations = persona.geos;
  }

  return payload;
};

const apolloFetch = async (url: string, body: unknown) => {
  const env = loadEnv();
  if (!env.APOLLO_API_KEY) {
    throw new Error("APOLLO_API_KEY is not configured.");
  }

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": env.APOLLO_API_KEY,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    
    // Handle rate limiting gracefully - return empty results instead of throwing
    if (response.status === 429) {
      console.warn(`[RFA] Apollo rate limit hit: ${errorBody}`);
      return { organizations: [], people: [], results: [] };
    }
    
    throw new Error(
      `Apollo request failed (${response.status}): ${errorBody || response.statusText}`,
    );
  }

  return response.json();
};

const passesBlocklist = (name: string | undefined | null): boolean => {
  if (!name) return true;
  const lower = name.toLowerCase().trim();
  return !Array.from(BLOCKLISTED_ORG_NAMES).some((blocked) => lower === blocked);
};

const filterOrganizations = (
  orgs: ApolloOrganization[],
): ApolloOrganization[] => {
  return orgs.filter((org) => {
    // Check blocklist
    if (!passesBlocklist(org.name)) {
      console.log(`RFA: Filtered blocklisted organization: ${org.name}`);
      return false;
    }

    // Check employee count (soft guard for very large orgs)
    const employees = org.estimated_num_employees;
    if (employees != null && employees > MAX_EMPLOYEES) {
      console.log(
        `RFA: Filtered organization ${org.name} due to size: ${employees} employees`,
      );
      return false;
    }

    return true;
  });
};

export const searchApolloOrganizations = async (
  persona: TargetPersona,
): Promise<ApolloOrganization[]> => {
  const allOrgs: ApolloOrganization[] = [];

  // First attempt: targeted search with employee filters and industries
  for (let page = 1; page <= MAX_ORG_PAGES; page++) {
    const payload = buildOrganizationSearchPayload(persona, { page });
    console.log(`[RFA] Apollo org search page ${page}`, JSON.stringify(payload));

    const json = await apolloFetch(
      "https://api.apollo.io/api/v1/mixed_companies/search",
      payload,
    );

    const pageOrgs: ApolloOrganization[] =
      json.organizations ??
      json.companies ??
      json.results ??
      json.data ??
      [];

    console.log(`[RFA] orgsTotal page ${page}: ${pageOrgs.length}`);
    
    // Log the industries we got back for debugging
    if (pageOrgs.length > 0) {
      const industries = pageOrgs.slice(0, 3).map((o) => `${o.name}: ${o.industry}`);
      console.log(`[RFA] Sample org industries:`, industries);
    }
    
    allOrgs.push(...pageOrgs);

    // Stop if we got fewer results than requested (no more pages) or hit our cap
    if (pageOrgs.length < ORGS_PER_PAGE || allOrgs.length >= MAX_ORGS) {
      break;
    }
  }

  console.log(`[RFA] orgsTotal (all pages): ${allOrgs.length}`);

  // Fallback 1: if no orgs found, try without industry filter
  if (allOrgs.length === 0) {
    console.log("[RFA] org search empty; running fallback without industries");
    const noIndustryPayload = buildOrganizationSearchPayload(persona, {
      skipIndustries: true,
      page: 1,
    });
    console.log(
      "[RFA] Apollo org no-industry payload",
      JSON.stringify(noIndustryPayload),
    );

    const noIndustryJson = await apolloFetch(
      "https://api.apollo.io/api/v1/mixed_companies/search",
      noIndustryPayload,
    );

    const noIndustryOrgs: ApolloOrganization[] =
      noIndustryJson.organizations ??
      noIndustryJson.companies ??
      noIndustryJson.results ??
      noIndustryJson.data ??
      [];

    console.log(`[RFA] orgsTotal (no-industry fallback): ${noIndustryOrgs.length}`);
    allOrgs.push(...noIndustryOrgs);
  }

  // Fallback 2: if still no orgs, try relaxed search (no employee filter either)
  if (allOrgs.length === 0) {
    console.log("[RFA] org search still empty; running fully relaxed fallback");
    const relaxedPayload = buildOrganizationSearchPayload(persona, {
      relaxed: true,
      skipIndustries: true,
      page: 1,
    });
    console.log(
      "[RFA] Apollo org relaxed payload",
      JSON.stringify(relaxedPayload),
    );

    const relaxedJson = await apolloFetch(
      "https://api.apollo.io/api/v1/mixed_companies/search",
      relaxedPayload,
    );

    const relaxedOrgs: ApolloOrganization[] =
      relaxedJson.organizations ??
      relaxedJson.companies ??
      relaxedJson.results ??
      relaxedJson.data ??
      [];

    console.log(`[RFA] orgsTotal (relaxed fallback): ${relaxedOrgs.length}`);
    allOrgs.push(...relaxedOrgs);
  }

  // Apply filters to remove mega-enterprises, then cap at MAX_ORGS
  const filteredOrgs = filterOrganizations(allOrgs).slice(0, MAX_ORGS);
  console.log(`[RFA] orgsAfterFilters: ${filteredOrgs.length}`);

  return filteredOrgs;
};

const extractPhoneFromPerson = (person: Record<string, unknown>): string | null => {
  // Prefer mobile phone, then direct, then main
  if (person.mobile_phone_number && typeof person.mobile_phone_number === "string") {
    return person.mobile_phone_number;
  }

  if (person.phone_numbers && Array.isArray(person.phone_numbers)) {
    // Look for mobile or direct first
    for (const phoneEntry of person.phone_numbers) {
      if (typeof phoneEntry === "object" && phoneEntry !== null) {
        const entry = phoneEntry as Record<string, unknown>;
        const rawNumber = entry.raw_number || entry.number;
        const sanitized = entry.sanitized_number;
        const type = entry.type;

        if (type === "mobile" || type === "direct") {
          return (sanitized || rawNumber) as string | null;
        }
      }
    }
    // Fall back to first available phone
    const firstPhone = person.phone_numbers[0];
    if (typeof firstPhone === "object" && firstPhone !== null) {
      const entry = firstPhone as Record<string, unknown>;
      return (entry.sanitized_number || entry.raw_number || entry.number) as string | null;
    }
  }

  if (person.phone_number && typeof person.phone_number === "string") {
    return person.phone_number;
  }

  return null;
};

export const searchApolloPeople = async (
  organizationId: string,
  titles: string[],
): Promise<ApolloPerson[]> => {
  const allPeople: ApolloPerson[] = [];

  for (let page = 1; page <= MAX_PEOPLE_PAGES; page++) {
    const payload = {
      organization_ids: [organizationId],
      person_titles: titles,
      per_page: PEOPLE_PER_PAGE,
      page,
    };

    const json = await apolloFetch(
      "https://api.apollo.io/api/v1/mixed_people/api_search",
      payload,
    );

    const rawPeople = json.people ?? json.results ?? [];

    const pagePeople: ApolloPerson[] = rawPeople.map(
      (person: Record<string, unknown>) => {
        const email = (person.email as string | null) ?? null;
        const phone = extractPhoneFromPerson(person);
        
        return {
          id: String(person.id ?? ""),
          first_name: (person.first_name as string | null) ?? null,
          last_name: (person.last_name as string | null) ?? null,
          name: (person.name as string | null) ?? null,
          title: (person.title as string | null) ?? null,
          email,
          phone,
          linkedin_url: (person.linkedin_url as string | null) ?? null,
          organization: person.organization as ApolloOrganization | null,
        };
      },
    );

    allPeople.push(...pagePeople);

    // Stop if we got fewer results than requested or hit our cap
    if (pagePeople.length < PEOPLE_PER_PAGE || allPeople.length >= MAX_PEOPLE_PER_ORG) {
      break;
    }
  }

  return allPeople.slice(0, MAX_PEOPLE_PER_ORG);
};

// Extract primary email from enriched person data
export function extractPrimaryEmail(
  enriched: ApolloEnrichedPerson,
): string | null {
  // Try direct email first
  if (enriched.email) {
    return enriched.email;
  }

  // Then try emails array
  if (enriched.emails && enriched.emails.length > 0) {
    const firstEmail = enriched.emails[0]?.email;
    if (firstEmail) return firstEmail;
  }

  return null;
}

// Extract primary phone from enriched person data
export function extractPrimaryPhone(
  enriched: ApolloEnrichedPerson,
): string | null {
  if (!enriched.phone_numbers || enriched.phone_numbers.length === 0) {
    return null;
  }

  // Prefer mobile or direct first
  for (const phone of enriched.phone_numbers) {
    if (phone.type === "mobile" || phone.type === "direct") {
      return phone.raw_number || phone.number || null;
    }
  }

  // Fall back to first available
  const firstPhone = enriched.phone_numbers[0];
  return firstPhone?.raw_number || firstPhone?.number || null;
}

// Simple delay helper for rate limiting
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Enrich a person with Apollo People Match API to get email/phone
export async function enrichPersonWithApollo(
  person: {
    id: string;
    first_name?: string | null;
    last_name?: string | null;
    email?: string | null;
    linkedin_url?: string | null;
  },
  org?: { name?: string | null; website_url?: string | null },
): Promise<ApolloEnrichedPerson | null> {
  const env = loadEnv();
  if (!env.APOLLO_API_KEY) {
    throw new Error("APOLLO_API_KEY is not configured.");
  }

  // Rate limiting: add delay before each enrichment call
  await delay(ENRICHMENT_DELAY_MS);

  // Build query params with available identifiers
  const params = new URLSearchParams();

  if (person.email) params.append("email", person.email);
  if (person.first_name) params.append("first_name", person.first_name);
  if (person.last_name) params.append("last_name", person.last_name);
  if (org?.name) params.append("organization_name", org.name);
  if (org?.website_url) params.append("domain", org.website_url);
  if (person.linkedin_url) params.append("linkedin_url", person.linkedin_url);

  // Request email reveal only (phone reveal requires webhook_url which we don't have)
  params.append("reveal_personal_emails", "true");
  // Note: reveal_phone_number requires a webhook_url parameter, so we skip it

  const url = `https://api.apollo.io/api/v1/people/match?${params.toString()}`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-cache",
        "X-Api-Key": env.APOLLO_API_KEY,
      },
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(
        `RFA: Apollo enrichment error (${response.status}):`,
        errorBody,
      );
      return null;
    }

    const json = (await response.json().catch(() => null)) as {
      person?: ApolloEnrichedPerson;
    } | null;

    if (!json?.person) {
      return null;
    }

    return json.person;
  } catch (error) {
    console.error("RFA: Apollo enrichment fetch error:", error);
    return null;
  }
}
