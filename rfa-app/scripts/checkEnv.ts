/**
 * Environment variable and connectivity test harness for RFA Lead Finder
 *
 * Run with: npm run check:env
 *
 * This script verifies that required environment variables are present and
 * that external services (Supabase, OpenAI, Apollo) are accessible.
 */

import path from "path";
import fs from "fs";
import * as dotenv from "dotenv";

// Load environment variables - prioritize .env.local like Next.js
const envLocalPath = path.resolve(process.cwd(), ".env.local");
const envPath = path.resolve(process.cwd(), ".env");

if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath });
} else if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config();
}

import { getServiceSupabaseClient } from "../src/lib/supabase";
import { getOpenAIClient } from "../src/lib/openai";

function maskSecret(value: string): string {
  if (value.length <= 8) return `${value.slice(0, 2)}****`;
  return `${value.slice(0, 4)}****${value.slice(-4)}`;
}

function maskUrl(url: string): string {
  // For Supabase URLs like https://rytsziwekhtjdqzzpdso.supabase.co
  const match = url.match(/^https:\/\/([^.]+)\.(.+)$/);
  if (match) {
    return `https://${match[1].slice(0, 4)}****.${match[2]}`;
  }
  return maskSecret(url);
}

async function checkEnvironment(): Promise<void> {
  const requiredVars = [
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "OPENAI_API_KEY",
    "APOLLO_API_KEY",
  ] as const;

  let hasErrors = false;
  const env: Record<string, string | undefined> = {};

  console.log("🔍 Checking environment variables...\n");

  // Check environment variables
  for (const varName of requiredVars) {
    const value = process.env[varName];

    if (!value) {
      console.error(`❌ ${varName}: MISSING`);
      hasErrors = true;
      continue;
    }

    env[varName] = value;

    // Mask the value based on type
    let maskedValue: string;
    if (varName === "SUPABASE_URL") {
      maskedValue = maskUrl(value);
    } else {
      maskedValue = maskSecret(value);
    }

    console.log(`✅ ${varName}: ${maskedValue}`);
  }

  if (hasErrors) {
    console.error("\n❌ Missing required environment variables. Please check your .env file.");
    process.exit(1);
  }

  console.log("\n🔌 Testing service connectivity...\n");

  // Test Supabase connectivity
  try {
    const supabase = getServiceSupabaseClient();
    const { data, error } = await supabase.from("class_actions").select("id").limit(1);

    if (error) {
      throw error;
    }

    const count = Array.isArray(data) ? data.length : 0;
    console.log(`✅ Supabase test: OK (found ${count} class_actions)`);
  } catch (error) {
    console.error(`❌ Supabase test: FAILED: ${error instanceof Error ? error.message : String(error)}`);
    hasErrors = true;
  }

  // Test OpenAI connectivity
  try {
    const client = getOpenAIClient();
    await client.embeddings.create({
      model: "text-embedding-3-small",
      input: "env check",
    });
    console.log("✅ OpenAI test: OK");
  } catch (error) {
    console.error(`❌ OpenAI test: FAILED: ${error instanceof Error ? error.message : String(error)}`);
    hasErrors = true;
  }

  // Test Apollo connectivity (organizations)
  try {
    const response = await fetch("https://api.apollo.io/api/v1/mixed_companies/search", {
      method: "POST",
      headers: {
        "X-Api-Key": env.APOLLO_API_KEY!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        per_page: 1,
        page: 1,
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();

    // Check if response has expected structure
    if (data && typeof data === "object") {
      console.log("✅ Apollo organizations test: OK");
    } else {
      throw new Error("Unexpected response format");
    }
  } catch (error) {
    console.error(`❌ Apollo organizations test: FAILED: ${error instanceof Error ? error.message : String(error)}`);
    hasErrors = true;
  }

  // Test Apollo connectivity (people search)
  try {
    const response = await fetch("https://api.apollo.io/api/v1/mixed_people/api_search", {
      method: "POST",
      headers: {
        "X-Api-Key": env.APOLLO_API_KEY!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        organization_ids: ["test-org-id"],
        person_titles: ["CEO"],
        per_page: 1,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`HTTP ${response.status}: ${errorBody || response.statusText}`);
    }

    const data = await response.json();

    // Check if response has expected structure
    if (data && typeof data === "object") {
      console.log("✅ Apollo people test: OK");
    } else {
      throw new Error("Unexpected response format");
    }
  } catch (error) {
    console.error(`❌ Apollo people test: FAILED: ${error instanceof Error ? error.message : String(error)}`);
    hasErrors = true;
  }

  console.log("");

  if (hasErrors) {
    console.error("❌ Some connectivity tests failed. Please check your API keys and network connection.");
    process.exit(1);
  } else {
    console.log("🎉 All environment checks passed!");
    process.exit(0);
  }
}

// Run the check
checkEnvironment().catch((error) => {
  console.error("💥 Unexpected error during environment check:", error);
  process.exit(1);
});
