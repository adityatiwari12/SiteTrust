import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

console.log(`Supabase Client initialized with URL: ${supabaseUrl || 'MISSING'}`);

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
        persistSession: false, // We handle persistence manually via SQLite for offline-first control
        autoRefreshToken: true,
        detectSessionInUrl: false,
    },
});
