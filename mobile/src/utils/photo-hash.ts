/**
 * Photo Deduplication Utility
 * Uses perceptual hashing to detect duplicate photos
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';

class PhotoHashService {
    /**
     * Generate hash for photo file
     * Using MD5 for simplicity - in production, consider perceptual hashing
     */
    async generatePhotoHash(fileUri: string): Promise<string> {
        try {
            // Read file as base64
            const fileContent = await FileSystem.readAsStringAsync(fileUri, {
                encoding: FileSystem.EncodingType.Base64
            });

            // Generate hash
            const hash = await Crypto.digestStringAsync(
                Crypto.CryptoDigestAlgorithm.MD5,
                fileContent
            );

            return hash;
        } catch (error) {
            console.error('Error generating photo hash:', error);
            throw error;
        }
    }

    /**
     * Check if photo is duplicate based on hash
     */
    async isDuplicate(fileUri: string, existingHashes: string[]): Promise<boolean> {
        const newHash = await this.generatePhotoHash(fileUri);
        return existingHashes.includes(newHash);
    }

    /**
     * Get file size in bytes
     */
    async getFileSize(fileUri: string): Promise<number> {
        try {
            const fileInfo = await FileSystem.getInfoAsync(fileUri);
            return fileInfo.exists && 'size' in fileInfo ? fileInfo.size : 0;
        } catch (error) {
            console.error('Error getting file size:', error);
            return 0;
        }
    }

    /**
     * Validate photo file
     */
    async validatePhoto(fileUri: string): Promise<{
        isValid: boolean;
        error?: string;
        size?: number;
    }> {
        try {
            const fileInfo = await FileSystem.getInfoAsync(fileUri);

            if (!fileInfo.exists) {
                return { isValid: false, error: 'File does not exist' };
            }

            const size = 'size' in fileInfo ? fileInfo.size : 0;

            // Check file size (max 10MB)
            if (size > 10 * 1024 * 1024) {
                return { isValid: false, error: 'File too large (max 10MB)', size };
            }

            // Check minimum size (10KB)
            if (size < 10 * 1024) {
                return { isValid: false, error: 'File too small (min 10KB)', size };
            }

            return { isValid: true, size };
        } catch (error) {
            return { isValid: false, error: 'File validation failed' };
        }
    }
}

export const photoHashService = new PhotoHashService();
