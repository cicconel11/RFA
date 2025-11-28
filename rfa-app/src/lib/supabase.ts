import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadEnv } from "./env";
import type { Database } from "@/types/supabase";

let cachedClient: SupabaseClient<Database> | null = null;

export const getServiceSupabaseClient = (): SupabaseClient<Database> => {
  if (cachedClient) return cachedClient;

  const env = loadEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase service credentials are not configured.");
  }

  cachedClient = createClient<Database>(
    env.SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  );

  return cachedClient;
};
