import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Gerenciador de Cliente Supabase (Singleton / POO).
 *
 * Encapsula a instância única do cliente Supabase e a referência ao bucket de fotos.
 */
export class SupabaseService {
  public static readonly photoBucket =
    process.env.EXPO_PUBLIC_SUPABASE_PHOTOS_BUCKET || 'photos';

  private static client: SupabaseClient | null = null;

  public static getClient(): SupabaseClient {
    if (SupabaseService.client) {
      return SupabaseService.client;
    }

    const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error(
        'Configure EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY antes de enviar fotos.'
      );
    }

    SupabaseService.client = createClient(supabaseUrl, supabaseAnonKey);
    return SupabaseService.client;
  }
}
