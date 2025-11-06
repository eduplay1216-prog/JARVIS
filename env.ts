// IMPORTANT: For a real application, this file should be in your .gitignore
// to prevent exposing your keys in version control.

interface Environment {
  GEMINI_API_KEY: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

export const env: Environment = {
  GEMINI_API_KEY: 'AIzaSyCdm7sHMVtk5dgTGZd9QAgMqVf-RTB3eCA',
  SUPABASE_URL: 'https://xshwoyexbpbnnyljizfj.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhzaHdveWV4YnBibm55bGppemZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjIxNTc4NjEsImV4cCI6MjA3NzczMzg2MX0.nJA2_HVaYpjbUZUY3l0ki695TVZxde_AWs88RwsEcmI',
};
