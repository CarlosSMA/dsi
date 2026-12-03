import { Platform } from 'react-native';

import { SecureStorageService } from './secureStorage';

/**
 * Preferências simples guardadas no aparelho (POO).
 *
 * O SecureStore não funciona na web; lá usamos o localStorage.
 */
export class PreferencesService {
  public static async get(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        return globalThis.localStorage?.getItem(key) ?? null;
      } catch {
        return null;
      }
    }
    return SecureStorageService.get(key);
  }

  public static async set(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        globalThis.localStorage?.setItem(key, value);
      } catch {
        // Sem armazenamento disponível (ex.: navegação privada): a preferência só não fica salva.
      }
      return;
    }
    await SecureStorageService.set(key, value);
  }

  public static async remove(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        globalThis.localStorage?.removeItem(key);
      } catch {
        // ignora
      }
      return;
    }
    await SecureStorageService.remove(key);
  }

  // A preferência de pular as instruções da câmera vale por conta, neste aparelho.
  // O SecureStore só aceita letras, números, ".", "-" e "_" na chave.
  public static ocultarInstrucoesFotoKey(userId: string): string {
    return `ocultar_instrucoes_foto_${userId.replace(/[^\w.-]/g, '_')}`;
  }
}
