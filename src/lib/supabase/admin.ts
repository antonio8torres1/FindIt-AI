import "server-only";

import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./env";

export function createSupabaseAdminClient() {
  const key = process.env.SUPABASE_SERVER_KEY;
  if (!key || !supabaseUrl) {
    throw new Error("Supabase server configuration is missing");
  }
  return createClient(supabaseUrl, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
