// Server-only Supabase (Lovable Cloud) client for ingestion/chat persistence.
// Uses the publishable key with the opaque-key fetch shim; RLS allows anon.

import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

let client: ReturnType<typeof createClient<Database>> | null = null;

export function getServerSupabase() {
  if (client) return client;
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY missing on server");
  client = createClient<Database>(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
  return client;
}
