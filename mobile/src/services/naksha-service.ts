/**
 * Naksha (Architecture Drawing) Service
 * Handles PDF/image viewing and offline caching
 */

import * as FileSystem from 'expo-file-system/legacy';
import { sqliteService } from '../database/sqlite-service';
import type { NakshaFile } from '../types/models';

class NakshaService {
    /**
     * Get all naksha files
     */
    async getNakshaFiles(): Promise<NakshaFile[]> {
        return sqliteService.getNakshaFiles();
    }

    /**
     * Download naksha file for offline viewing
     */
    async downloadNaksha(nakshaId: string): Promise<{
        success: boolean;
        localPath?: string;
        error?: string;
    }> {
        try {
            // Get naksha file info
            const files = await sqliteService.getNakshaFiles();
            const naksha = files.find(f => f.id === nakshaId);

            if (!naksha) {
                return { success: false, error: 'Naksha file not found' };
            }

            // Check if already downloaded
            if (naksha.downloaded && naksha.local_path) {
                const fileInfo = await FileSystem.getInfoAsync(naksha.local_path);
                if (fileInfo.exists) {
                    return { success: true, localPath: naksha.local_path };
                }
            }

            // Ensure naksha directory exists
            const nakshaDir = `${FileSystem.documentDirectory}naksha`;
            const dirInfo = await FileSystem.getInfoAsync(nakshaDir);
            if (!dirInfo.exists) {
                await FileSystem.makeDirectoryAsync(nakshaDir, { intermediates: true });
            }

            // Generate local filename
            const extension = naksha.file_type === 'pdf' ? 'pdf' : 'jpg';
            const filename = `${nakshaId}.${extension}`;
            const localPath = `${nakshaDir}/${filename}`;

            // Download file
            const downloadResult = await FileSystem.downloadAsync(
                naksha.remote_url,
                localPath
            );

            if (downloadResult.status !== 200) {
                return { success: false, error: 'Download failed' };
            }

            // Update database
            await sqliteService.markNakshaDownloaded(nakshaId, localPath);

            console.log('Naksha downloaded successfully:', localPath);
            return { success: true, localPath };
        } catch (error) {
            console.error('Error downloading naksha:', error);
            return { success: false, error: 'Failed to download naksha' };
        }
    }

    /**
     * Check if naksha is available offline
     */
    async isAvailableOffline(nakshaId: string): Promise<boolean> {
        try {
            const files = await sqliteService.getNakshaFiles();
            const naksha = files.find(f => f.id === nakshaId);

            if (!naksha || !naksha.downloaded || !naksha.local_path) {
                return false;
            }

            const fileInfo = await FileSystem.getInfoAsync(naksha.local_path);
            return fileInfo.exists;
        } catch (error) {
            console.error('Error checking offline availability:', error);
            return false;
        }
    }

    /**
     * Delete cached naksha file
     */
    async deleteCachedNaksha(nakshaId: string): Promise<{ success: boolean; error?: string }> {
        try {
            const files = await sqliteService.getNakshaFiles();
            const naksha = files.find(f => f.id === nakshaId);

            if (!naksha || !naksha.local_path) {
                return { success: false, error: 'Naksha not cached' };
            }

            // Delete file
            await FileSystem.deleteAsync(naksha.local_path, { idempotent: true });

            // Update database (reset downloaded status)
            await sqliteService.upsertNakshaFile({
                ...naksha,
                downloaded: 0,
                local_path: undefined,
                downloaded_at: undefined
            });

            console.log('Naksha cache deleted:', nakshaId);
            return { success: true };
        } catch (error) {
            console.error('Error deleting cached naksha:', error);
            return { success: false, error: 'Failed to delete cache' };
        }
    }

    /**
     * Get total cache size
     */
    async getCacheSize(): Promise<number> {
        try {
            const nakshaDir = `${FileSystem.documentDirectory}naksha`;
            const dirInfo = await FileSystem.getInfoAsync(nakshaDir);

            if (!dirInfo.exists) {
                return 0;
            }

            const files = await FileSystem.readDirectoryAsync(nakshaDir);
            let totalSize = 0;

            for (const file of files) {
                const filePath = `${nakshaDir}/${file}`;
                const fileInfo = await FileSystem.getInfoAsync(filePath);
                if (fileInfo.exists && 'size' in fileInfo) {
                    totalSize += fileInfo.size;
                }
            }

            return totalSize;
        } catch (error) {
            console.error('Error calculating cache size:', error);
            return 0;
        }
    }

    /**
     * Clear all cached naksha files
     */
    async clearAllCache(): Promise<{ success: boolean; error?: string }> {
        try {
            const nakshaDir = `${FileSystem.documentDirectory}naksha`;
            await FileSystem.deleteAsync(nakshaDir, { idempotent: true });

            // Reset all downloaded flags in database
            const files = await sqliteService.getNakshaFiles();
            for (const file of files) {
                if (file.downloaded) {
                    await sqliteService.upsertNakshaFile({
                        ...file,
                        downloaded: 0,
                        local_path: undefined,
                        downloaded_at: undefined
                    });
                }
            }

            console.log('All naksha cache cleared');
            return { success: true };
        } catch (error) {
            console.error('Error clearing cache:', error);
            return { success: false, error: 'Failed to clear cache' };
        }
    }
}

export const nakshaService = new NakshaService();
