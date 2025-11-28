import path from "path";
import fs from "fs";
import * as dotenv from "dotenv";

const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config();
}

import { embedText } from "../src/lib/embeddings";
import { getServiceSupabaseClient } from "../src/lib/supabase";

const supabase = getServiceSupabaseClient();

async function backfill() {
  const { data: rows, error } = await supabase
    .from("class_action_docs")
    .select("id, content")
    .is("embedding", null);

  if (error) {
    throw error;
  }

  if (!rows?.length) {
    console.log("No rows to backfill; all embeddings are present.");
    return;
  }

  console.log(`Found ${rows.length} rows without embeddings. Processing...`);

  for (const row of rows) {
    try {
      const embedding = await embedText(row.content);
      const { error: updateError } = await supabase
        .from("class_action_docs")
        .update({ embedding })
        .eq("id", row.id);

      if (updateError) {
        console.error(`Failed to update row ${row.id}:`, updateError);
      } else {
        console.log(`Updated embedding for row ${row.id}`);
      }
    } catch (err) {
      console.error(`Embedding failed for row ${row.id}:`, err);
    }
  }

  console.log("Backfill complete.");
}

backfill().catch((err) => {
  console.error("Backfill failed", err);
  process.exit(1);
});
