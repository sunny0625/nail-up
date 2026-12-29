/**
 * TEMPORARY PLACEHOLDER (nail-up-supabase-foundation, Task 10.1; decision D10.1-A).
 *
 * This is not the database schema. It exists only so the Supabase client
 * factories can be typed before real types exist. Task 28.1 replaces this whole
 * file with the generated database types; after that it is never edited by hand.
 *
 * `Tables`, `Views` and `Functions` are empty records because the installed
 * `@supabase/supabase-js` requires all three for a schema to be recognised.
 */
export type Database = {
  public: {
    Tables: Record<string, never>;
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
};
