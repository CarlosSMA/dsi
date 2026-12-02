import { File } from 'expo-file-system';

import { SupabaseService } from './supabase';

export interface UploadPhotoParams {
  uri: string;
  userId: string;
  reportId: string;
  fileName?: string | null;
  mimeType?: string | null;
}

export interface UploadedPhoto {
  path: string;
  url: string;
}

export interface PhotoToUpload {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
}

/**
 * Serviço de Armazenamento de Evidências Fotográficas (POO).
 *
 * Encapsula o ciclo de upload individual e em lote no Supabase Storage,
 * geração de URLs assinadas e limpeza transacional (rollback) de arquivos órfãos.
 */
export class PhotoStorageService {
  private static readonly SIGNED_URL_EXPIRATION_SECONDS = 60 * 60 * 24 * 365;

  private static getFileExtension(fileName?: string | null, mimeType?: string | null): string {
    const originalExtension = fileName?.match(/\.[a-z0-9]+$/i)?.[0];
    if (originalExtension) {
      return originalExtension.toLowerCase();
    }

    const mimeExtension = mimeType?.split('/')[1];
    return mimeExtension ? `.${mimeExtension.replace('jpeg', 'jpg')}` : '.jpg';
  }

  public static async uploadReportPhoto({
    uri,
    userId,
    reportId,
    fileName,
    mimeType,
  }: UploadPhotoParams): Promise<UploadedPhoto> {
    const file = await new File(uri).arrayBuffer();
    const extension = PhotoStorageService.getFileExtension(fileName, mimeType);
    const path = `reports/${userId}/${reportId}/${Date.now()}${extension}`;

    const supabase = SupabaseService.getClient();
    const { error: uploadError } = await supabase.storage
      .from(SupabaseService.photoBucket)
      .upload(path, file, {
        contentType: mimeType || 'image/jpeg',
        upsert: false,
      });

    if (uploadError) {
      throw uploadError;
    }

    const { data: signedUrlData, error: signedUrlError } = await supabase.storage
      .from(SupabaseService.photoBucket)
      .createSignedUrl(path, PhotoStorageService.SIGNED_URL_EXPIRATION_SECONDS);

    if (signedUrlError || !signedUrlData?.signedUrl) {
      await PhotoStorageService.removeReportPhoto(path);
      throw signedUrlError || new Error('Não foi possível gerar o endereço da foto.');
    }

    return { path, url: signedUrlData.signedUrl };
  }

  /**
   * Realiza o upload assíncrono em lote de múltiplas fotos comprobatórias da denúncia para o Supabase Storage.
   */
  public static async uploadMultipleReportPhotos(
    photos: PhotoToUpload[],
    userId: string,
    reportId: string
  ): Promise<UploadedPhoto[]> {
    if (!photos || photos.length === 0) {
      return [];
    }

    const uploadPromises = photos.map((photo, index) =>
      PhotoStorageService.uploadReportPhoto({
        uri: photo.uri,
        userId,
        reportId: `${reportId}_${index + 1}`,
        fileName: photo.fileName,
        mimeType: photo.mimeType,
      })
    );

    return Promise.all(uploadPromises);
  }

  public static async removeReportPhoto(path: string): Promise<void> {
    const supabase = SupabaseService.getClient();
    const { error } = await supabase.storage.from(SupabaseService.photoBucket).remove([path]);
    if (error) {
      console.error('Erro ao remover foto órfã do Supabase:', error);
    }
  }

  public static async removeMultipleReportPhotos(paths: string[]): Promise<void> {
    if (!paths || paths.length === 0) return;
    await Promise.all(paths.map((p) => PhotoStorageService.removeReportPhoto(p)));
  }
}
