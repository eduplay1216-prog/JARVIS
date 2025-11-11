import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = "https://xshwoyexbpbnnyljizfj.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhzaHdveWV4YnBibm55bGppemZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjIxNTc4NjEsImV4cCI6MjA3NzczMzg2MX0.nJA2_HVaYpjbUZUY3l0ki695TVZxde_AWs88RwsEcmI";

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error("Supabase URL and Anon Key must be provided.");
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
