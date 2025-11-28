"use client";

import { FormEvent, useMemo, useState } from "react";
import type { TargetPersona } from "@/lib/prompts";

type Lead = {
  companyName: string;
  contactName: string;
  contactTitle: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  optOutRisk?: number | null;
  justification: string;
};

const emptyPersona: TargetPersona = {
  industries: [],
  min_employee_count: null,
  max_employee_count: null,
  revenue_min: null,
  revenue_max: null,
  geos: [],
  contact_titles: [],
};

const supportedCases = [
  {
    label: "Visa/Mastercard Interchange Fee Litigation",
    value: "Visa/Mastercard Interchange Fee Litigation",
  },
  {
    label: "Google Play Store Antitrust Settlement",
    value: "Google Play Store Antitrust Settlement",
  },
  {
    label: "Bank Overdraft Fee Class Actions",
    value: "Bank Overdraft Fee Class Actions",
  },
];

export default function Home() {
  const [caseName, setCaseName] = useState(supportedCases[0]?.value ?? "");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [caseId, setCaseId] = useState<string | null>(null);
  const [personaSummary, setPersonaSummary] = useState<string>("");
  const [persona, setPersona] = useState<TargetPersona>(emptyPersona);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const caseOptions = useMemo(
    () => supportedCases.map((item) => item.value),
    [],
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    setLeads([]);
    setCaseId(null);
    setPersonaSummary("");
    setPersona(emptyPersona);

    try {
      const response = await fetch("/api/leads/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseName }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Failed to generate leads");
      } else {
        setCaseId(data.caseId ?? null);
        setPersonaSummary(data.personaSummary ?? "");
        setPersona(data.persona ?? emptyPersona);
        setLeads(data.leads ?? []);
      }
    } catch (error) {
      console.error(error);
      setError("Unexpected error while contacting the server.");
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    if (!caseId) return;
    window.location.href = `/api/leads/export?classActionId=${caseId}`;
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 text-slate-50">
      <div className="pointer-events-none absolute inset-0 opacity-70">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,#6ee7b7,transparent_25%),radial-gradient(circle_at_80%_0%,#60a5fa,transparent_25%),radial-gradient(circle_at_40%_80%,#fbbf24,transparent_20%)]" />
      </div>

      <main className="relative mx-auto flex max-w-5xl flex-col gap-10 px-6 py-12">
        <header className="flex flex-col gap-3">
          <span className="w-fit rounded-full bg-white/10 px-3 py-1 text-xs uppercase tracking-[0.4em] text-emerald-100">
            RFA MVP
          </span>
          <div className="flex flex-col gap-2">
            <h1 className="text-4xl font-semibold leading-tight text-white sm:text-5xl">
              Class action lead finder
            </h1>
            <p className="max-w-3xl text-lg text-slate-200">
              Turn a supported class action into an ideal outreach list by
              combining Supabase, pgvector, Apollo, and OpenAI. Start with one
              of the seeded cases below or type the exact name.
            </p>
          </div>
        </header>

        <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-6 shadow-2xl backdrop-blur-md">
          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <label className="text-sm font-medium text-slate-200">
              Class action case name
            </label>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                type="text"
                value={caseName}
                onChange={(e) => setCaseName(e.target.value)}
                placeholder="Visa/Mastercard Interchange Fee Litigation"
                className="h-12 w-full rounded-xl border border-white/10 bg-white/5 px-4 text-base text-white outline-none transition focus:border-emerald-300 focus:ring-2 focus:ring-emerald-300/40"
              />
              <button
                type="submit"
                disabled={loading || !caseName.trim()}
                className="h-12 min-w-[150px] rounded-xl bg-emerald-400 px-4 text-base font-semibold text-slate-950 transition hover:bg-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? "Generating..." : "Find Leads"}
              </button>
            </div>

            <div className="flex flex-wrap gap-2 text-sm text-slate-200">
              {supportedCases.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setCaseName(item.value)}
                  className={`rounded-full border px-3 py-1 transition ${
                    caseName === item.value
                      ? "border-emerald-300 bg-emerald-400/20 text-white"
                      : "border-white/10 bg-white/5 hover:border-emerald-200 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </form>

          {error && (
            <div className="mt-4 rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-100">
              {error}
            </div>
          )}

          {(personaSummary || persona.contact_titles.length || persona.industries.length) && (
            <div className="mt-5 grid gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-white">
                    Who this case targets
                  </p>
                  <p className="text-sm text-slate-200">{personaSummary}</p>
                </div>
                <button
                  type="button"
                  onClick={handleExport}
                  disabled={!caseId || !leads.length}
                  className="h-10 rounded-lg border border-emerald-200/70 bg-emerald-400/10 px-3 text-sm font-semibold text-emerald-50 transition hover:border-emerald-100 hover:bg-emerald-300/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Export CSV
                </button>
              </div>
              <div className="flex flex-wrap gap-2 text-xs text-slate-100">
                {persona.industries.map((industry) => (
                  <span
                    key={industry}
                    className="rounded-full border border-white/10 bg-white/10 px-3 py-1"
                  >
                    {industry}
                  </span>
                ))}
                {persona.contact_titles.map((title) => (
                  <span
                    key={title}
                    className="rounded-full border border-white/10 bg-white/10 px-3 py-1"
                  >
                    {title}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Leads</h2>
              <span className="text-sm text-slate-300">
                {loading
                  ? "Generating..."
                  : leads.length
                    ? `${leads.length} results`
                    : "No results yet"}
              </span>
            </div>

            <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-white/5">
              <div className="grid grid-cols-7 gap-4 border-b border-white/5 bg-white/10 px-4 py-3 text-sm font-semibold text-white">
                <span>Company</span>
                <span>Contact</span>
                <span>Title</span>
                <span>Email</span>
                <span>Phone</span>
                <span>Risk</span>
                <span>Justification</span>
              </div>
              <div className="divide-y divide-white/5">
                {loading && (
                  <div className="px-4 py-4 text-sm text-slate-200">
                    Running RAG + Apollo queries...
                  </div>
                )}
                {!loading && leads.length === 0 && (
                  <div className="px-4 py-5 text-sm text-slate-300">
                    Submit a supported case to see matched organizations and POCs
                    with LLM-generated reasoning.
                  </div>
                )}
                {!loading &&
                  leads.map((lead, idx) => {
                    const riskScore = lead.optOutRisk;
                    const riskColor =
                      riskScore === null
                        ? "text-slate-400"
                        : riskScore <= 2
                          ? "text-emerald-300"
                          : riskScore === 3
                            ? "text-yellow-300"
                            : "text-red-300";

                    return (
                      <div
                        key={`${lead.companyName}-${lead.contactName}-${idx}`}
                        className="grid grid-cols-7 gap-4 px-4 py-3 text-sm text-slate-100"
                      >
                        <div className="font-semibold text-white">
                          {lead.companyName}
                        </div>
                        <div>{lead.contactName}</div>
                        <div className="text-slate-200">
                          {lead.contactTitle || "—"}
                        </div>
                        <div className="text-slate-200">
                          {lead.contactEmail ? (
                            <a
                              href={`mailto:${lead.contactEmail}`}
                              className="text-emerald-300 hover:text-emerald-200 hover:underline"
                            >
                              {lead.contactEmail}
                            </a>
                          ) : (
                            "—"
                          )}
                        </div>
                        <div className="text-slate-200">
                          {lead.contactPhone ? (
                            <a
                              href={`tel:${lead.contactPhone}`}
                              className="text-emerald-300 hover:text-emerald-200 hover:underline"
                            >
                              {lead.contactPhone}
                            </a>
                          ) : (
                            "—"
                          )}
                        </div>
                        <div className={`font-semibold ${riskColor}`}>
                          {riskScore === null ? "—" : riskScore}
                        </div>
                        <div className="text-slate-100/90">
                          {lead.justification}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-white/5 bg-white/5 px-5 py-4 text-sm text-slate-100">
          <div className="flex flex-wrap gap-4">
            <div>
              <p className="font-semibold text-white">Supported cases</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-200">
                {caseOptions.map((value) => (
                  <li key={value}>{value}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-semibold text-white">Pipeline steps</p>
              <p className="mt-1 max-w-lg text-slate-200">
                RAG on stored case docs → persona JSON → Apollo org + people
                search → LLM justification → persist to Supabase → render table.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
