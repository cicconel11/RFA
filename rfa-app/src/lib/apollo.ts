import { loadEnv } from "./env";
import type { TargetPersona } from "./prompts";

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
  linkedin_url?: string | null;
  organization?: ApolloOrganization | null;
};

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

  return buckets
    .filter((bucket) => {
      if (min != null && bucket.max < min) return false;
      if (max != null && bucket.min > max) return false;
      return true;
    })
    .map((bucket) => bucket.label);
};

const buildOrganizationSearchPayload = (persona: TargetPersona) => {
  const payload: Record<string, unknown> = {
    per_page: 10,
    page: 1,
  };

  const employeeFilters = pickRanges(
    persona.min_employee_count,
    persona.max_employee_count,
    employeeRanges,
  );
  if (employeeFilters.length) {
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

  if (persona.industries.length) {
    payload.q_organization_industries = persona.industries;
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
    throw new Error(
      `Apollo request failed (${response.status}): ${errorBody || response.statusText}`,
    );
  }

  return response.json();
};

export const searchApolloOrganizations = async (
  persona: TargetPersona,
): Promise<ApolloOrganization[]> => {
  const payload = buildOrganizationSearchPayload(persona);
  const json = await apolloFetch(
    "https://api.apollo.io/api/v1/mixed_companies/search",
    payload,
  );

  return (
    json.organizations ??
    json.companies ??
    json.results ??
    json.data ??
    []
  );
};

export const searchApolloPeople = async (
  organizationId: string,
  titles: string[],
): Promise<ApolloPerson[]> => {
  const payload = {
    organization_ids: [organizationId],
    person_titles: titles,
    per_page: 3,
  };

  const json = await apolloFetch(
    "https://api.apollo.io/api/v1/mixed_people/api_search",
    payload,
  );

  return json.people ?? json.results ?? [];
};
