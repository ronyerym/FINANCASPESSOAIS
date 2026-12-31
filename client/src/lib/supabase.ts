import { createClient } from "@supabase/supabase-js";

const config = typeof window !== "undefined" ? window.__MANUS_CONFIG__ : undefined;
const supabaseUrl = config?.supabaseUrl ?? "";
const supabasePublishableKey = config?.supabasePublishableKey ?? "";

export const supabase = supabaseUrl && supabasePublishableKey
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

export const isSupabaseConfigured = Boolean(supabase);
