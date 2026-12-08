// Rama demo: no hay base de datos, se lee la copia incluida en la app.
import type { SupabaseClient } from '@supabase/supabase-js';
import { fakeSupabase } from '../demo/fakeSupabase';

export const supabase = fakeSupabase as unknown as SupabaseClient | null;
