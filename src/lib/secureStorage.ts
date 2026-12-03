import * as SecureStore from 'expo-secure-store';

/**
 * Armazenamento seguro do aparelho (POO). Só funciona no celular; na web use PreferencesService.
 */
export class SecureStorageService {
  public static get(key: string): Promise<string | null> {
    return SecureStore.getItemAsync(key);
  }

  public static set(key: string, value: string): Promise<void> {
    return SecureStore.setItemAsync(key, value);
  }

  public static remove(key: string): Promise<void> {
    return SecureStore.deleteItemAsync(key);
  }
}
