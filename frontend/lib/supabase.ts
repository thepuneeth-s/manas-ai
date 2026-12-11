import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const hasSupabaseConfig = Boolean(supabaseUrl && supabaseAnonKey);

const isValidSupabaseUrl = (value?: string) => {
	if (!value) {
		return false;
	}

	try {
		const url = new URL(value);
		return url.protocol === 'http:' || url.protocol === 'https:';
	} catch {
		return false;
	}
};

const canCreateSupabaseClient = hasSupabaseConfig && isValidSupabaseUrl(supabaseUrl);

export const supabase: SupabaseClient | null = canCreateSupabaseClient
	? createClient(supabaseUrl!, supabaseAnonKey!, {
			auth: {
				autoRefreshToken: true,
				persistSession: true,
				detectSessionInUrl: true,
			},
		})
	: null;

export const isSupabaseConfigured = canCreateSupabaseClient;
