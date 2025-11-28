import { NextResponse } from "next/server";
import { z } from "zod";
import { getServiceSupabaseClient } from "@/lib/supabase";

const querySchema = z.object({
  classActionId: z.string().uuid(),
});

const escapeCsv = (value: unknown): string => {
  if (value === null || value === undefined) return '""';
  const str = String(value).replace(/"/g, '""');
  return `"${str}"`;
};

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const params = Object.fromEntries(url.searchParams.entries());
    const parsed = querySchema.safeParse(params);

    if (!parsed.success) {
      return NextResponse.json({ error: "Missing or invalid classActionId" }, { status: 400 });
    }

    const supabase = getServiceSupabaseClient();
    const { data, error } = await supabase
      .from("leads")
      .select(
        "company_name, company_domain, contact_name, contact_title, contact_email, contact_phone, contact_linkedin, opt_out_risk, justification",
      )
      .eq("class_action_id", parsed.data.classActionId)
      .order("created_at", { ascending: false });

    if (error) {
      throw error;
    }

    const headers = [
      "company_name",
      "company_domain",
      "contact_name",
      "contact_title",
      "contact_email",
      "contact_phone",
      "contact_linkedin",
      "opt_out_risk",
      "justification",
    ];

    const rows = (data ?? []).map((row) =>
      [
        escapeCsv(row.company_name),
        escapeCsv(row.company_domain),
        escapeCsv(row.contact_name),
        escapeCsv(row.contact_title),
        escapeCsv(row.contact_email),
        escapeCsv(row.contact_phone),
        escapeCsv(row.contact_linkedin),
        escapeCsv(row.opt_out_risk),
        escapeCsv(row.justification),
      ].join(","),
    );

    const csv = [headers.join(","), ...rows].join("\n");

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="leads-${parsed.data.classActionId}.csv"`,
      },
    });
  } catch (error) {
    console.error("export leads error", error);
    return NextResponse.json({ error: "Failed to export leads" }, { status: 500 });
  }
}
