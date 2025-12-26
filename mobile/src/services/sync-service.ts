import { supabase } from '../lib/supabase';
import { sqliteService } from '../database/sqlite-service';
import * as FileSystem from 'expo-file-system/legacy';
import NetInfo from '@react-native-community/netinfo';
import { decode } from 'base64-arraybuffer';
import type { SyncQueueItem, MediaFile } from '../types/models';

class SyncService {
    private isSyncing = false;

    /**
     * Initialize the sync service and listen for network changes
     */
    init() {
        console.log('Initializing Sync Service...');
        NetInfo.addEventListener(state => {
            if (state.isConnected && state.isInternetReachable) {
                console.log('Network is back online, triggering sync...');
                this.startSync();
            }
        });
    }

    /**
     * Start the sync process
     */
    async startSync() {
        if (this.isSyncing) return;

        // Ensure database is ready
        if (!sqliteService.isInitialized()) {
            console.log('Sync postponed: Database not yet initialized');
            return;
        }

        const state = await NetInfo.fetch();
        if (!state.isConnected || !state.isInternetReachable) return;

        this.isSyncing = true;
        console.log('Starting sync process...');

        try {
            await this.processSyncQueue();
        } catch (error) {
            console.error('Sync process failed:', error);
        } finally {
            this.isSyncing = false;
        }
    }

    /**
     * Process all items in the sync queue
     */
    private async processSyncQueue() {
        const queue = await sqliteService.getPendingSyncQueue();
        console.log(`Found ${queue.length} items to sync`);

        for (const item of queue) {
            try {
                await this.processQueueItem(item);
            } catch (error) {
                console.error(`Failed to process item ${item.id}:`, error);
                await sqliteService.updateSyncQueueStatus(
                    item.id,
                    'failed',
                    error instanceof Error ? error.message : 'Unknown error'
                );
            }
        }
    }

    /**
     * Process a single queue item
     */
    private async processQueueItem(item: SyncQueueItem) {
        // 1. Check for associated media files
        const mediaFiles = await sqliteService.getMediaFilesForRecord(
            item.table_name,
            item.record_id
        );

        // 2. Upload pending media
        for (const media of mediaFiles) {
            if (!media.uploaded) {
                await this.uploadMedia(media);
            }
        }

        // 3. Sync the record itself
        if (item.operation === 'insert' || item.operation === 'update') {
            await this.syncRecord(item.table_name, item.record_id);
        } else if (item.operation === 'delete') {
            await this.deleteRemoteRecord(item.table_name, item.record_id);
        }

        // 4. Mark queue item as completed
        await sqliteService.removeFromSyncQueue(item.id);

        // 5. Update local record sync status
        if (item.operation !== 'delete') {
            await sqliteService.markRecordAsSynced(item.table_name, item.record_id);
        }
    }

    /**
     * Delete a record from Supabase
     */
    private async deleteRemoteRecord(tableName: string, recordId: string) {
        console.log(`Deleting record on remote: ${tableName} / ${recordId}`);
        const { error } = await supabase
            .from(tableName)
            .delete()
            .eq('id', recordId);

        if (error) throw error;
    }

    /**
     * Upload a media file to Supabase Storage
     */
    private async uploadMedia(media: MediaFile) {
        console.log(`Uploading media: ${media.local_path}`);

        try {
            // Read file as Base64
            const base64 = await FileSystem.readAsStringAsync(media.local_path, {
                encoding: FileSystem.EncodingType.Base64
            });

            // Determine bucket based on related table
            const bucketName = this.getBucketName(media.related_table);
            const fileName = `${media.related_record_id}/${media.id}.jpg`;

            // Upload
            const { data, error } = await supabase.storage
                .from(bucketName)
                .upload(fileName, decode(base64), {
                    contentType: media.mime_type || 'image/jpeg',
                    upsert: true
                });

            if (error) throw error;

            // Get Public URL
            const { data: { publicUrl } } = supabase.storage
                .from(bucketName)
                .getPublicUrl(fileName);

            // Update local media record
            await sqliteService.updateMediaFileStatus(media.id, true, publicUrl);

            console.log('Media uploaded:', publicUrl);

        } catch (error) {
            const isNetworkError = error instanceof Error && error.message.includes('Network request failed');
            console.error(`Media upload failed (${isNetworkError ? 'Network Error' : 'Storage Error'}):`, error);
            throw error;
        }
    }

    /**
     * Sync a specific record to Supabase
     */
    private async syncRecord(tableName: string, recordId: string) {
        console.log(`Syncing record: ${tableName} / ${recordId}`);

        // Get fresh record from SQLite
        const record = await sqliteService.getRecord(tableName, recordId);
        if (!record) throw new Error(`Record not found: ${tableName} / ${recordId}`);

        // Clean record for upload (remove local-only fields)
        const payload = { ...record };
        delete payload.synced;
        delete payload.sync_attempted_at;

        // Specific mapping for Photo URLs in Supabase
        if (tableName === 'dpr_entries' || tableName === 'attendance_logs') {
            const mediaFiles = await sqliteService.getMediaFilesForRecord(tableName, recordId);
            if (mediaFiles.length > 0 && mediaFiles[0].remote_url) {
                // Supabase expects 'photo_url', SQLite uses 'photo_remote_url'
                payload.photo_url = mediaFiles[0].remote_url;
                // Delete the local-only field name to avoid Supabase errors
                delete payload.photo_remote_url;
                delete payload.photo_local_path;
            }
        }

        // Perform Upsert (Insert or Update on Conflict ID)
        const { error } = await supabase
            .from(tableName)
            .upsert(payload, { onConflict: 'id' });

        if (error) throw error;

        console.log(`Record synced: ${recordId}`);
    }

    private getBucketName(tableName: string): string {
        switch (tableName) {
            case 'dpr_entries': return 'dpr-photos';
            case 'attendance_logs': return 'attendance-photos';
            default: return 'misc-files';
        }
    }
}

export const syncService = new SyncService();
