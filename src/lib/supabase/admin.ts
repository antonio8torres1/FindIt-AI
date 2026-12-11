import "server-only";

import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";
import { supabaseUrl } from "./env";

type PublicSchema = Database["public"];
type Functions = PublicSchema["Functions"];
type ReportMutation = "create_report" | "edit_report";

// PostgreSQL RPC parameters accept null unless the function validates otherwise.
// The generated argument types describe the SQL types without that nullability.
type DatabaseWithNullablePhoto = Omit<Database, "public"> & {
  public: Omit<PublicSchema, "Functions"> & {
    Functions: Omit<Functions, ReportMutation> & {
      [Name in ReportMutation]: Omit<Functions[Name], "Args"> & {
        Args: Omit<Functions[Name]["Args"], "p_photo_path"> & { p_photo_path: string | null };
      };
    };
  };
};

export function createSupabaseAdminClient() {
  const key = process.env.SUPABASE_SERVER_KEY;
  if (!key || !supabaseUrl) {
    throw new Error("Supabase server configuration is missing");
  }
  return createClient<DatabaseWithNullablePhoto>(supabaseUrl, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
