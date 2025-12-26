/**
 * Supabase Sync Service
 * Handles synchronization of local data to Supabase backend
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import * as FileSystem from 'expo-file-system/legacy';
import { sqliteService } from '../database/sqlite-service';
import { offlineDetector } from '../utils/offline-detector';
import type { DPREntry, AttendanceLog, MaterialTransaction, MediaFile } from '../types/models';

// Supabase configuration
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

class SupabaseSyncService {
    private supabase: SupabaseClient;
    private isSyncing: boolean = false;
    private syncListeners: ((status: SyncStatus) => void)[] = [];

    constructor() {
        this.supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }

    /**
     * Start sync process
     */
    async startSync(): Promise<{ success: boolean; synced: number; failed: number; error?: string }> {
        if (this.isSyncing) {
            return { success: false, synced: 0, failed: 0, error: 'Sync already in progress' };
        }

        // Check network connectivity
        const isOnline = await offlineDetector.checkConnection();
        if (!isOnline) {
            return { success: false, synced: 0, failed: 0, error: 'No internet connection' };
        }

        this.isSyncing = true;
        this.notifyListeners({ is_syncing: true, pending_count: 0, failed_count: 0 });

        let syncedCount = 0;
        let failedCount = 0;

        try {
            // 1. Upload media files first
            const mediaResult = await this.syncMediaFiles();
            syncedCount += mediaResult.synced;
            failedCount += mediaResult.failed;

            // 2. Sync DPR entries
            const dprResult = await this.syncDPREntries();
            syncedCount += dprResult.synced;
            failedCount += dprResult.failed;

            // 3. Sync attendance logs
            const attendanceResult = await this.syncAttendanceLogs();
            syncedCount += attendanceResult.synced;
            failedCount += attendanceResult.failed;

            // 4. Sync material transactions
            const materialResult = await this.syncMaterialTransactions();
            syncedCount += materialResult.synced;
            failedCount += materialResult.failed;

            // Update last sync time
            await sqliteService.setMetadata('last_sync_at', Date.now().toString());

            console.log(`Sync completed: ${syncedCount} synced, ${failedCount} failed`);

            this.notifyListeners({
                is_syncing: false,
                last_sync_at: Date.now(),
                pending_count: failedCount,
                failed_count: failedCount
            });

            return { success: true, synced: syncedCount, failed: failedCount };
        } catch (error) {
            console.error('Sync error:', error);
            this.notifyListeners({
                is_syncing: false,
                pending_count: 0,
                failed_count: failedCount,
                last_error: error instanceof Error ? error.message : 'Unknown error'
            });
            return { success: false, synced: syncedCount, failed: failedCount, error: 'Sync failed' };
        } finally {
            this.isSyncing = false;
        }
    }

    /**
     * Sync media files to Supabase Storage
     */
    private async syncMediaFiles(): Promise<{ synced: number; failed: number }> {
        const unuploadedMedia = await sqliteService.getUnuploadedMedia();
        let synced = 0;
        let failed = 0;

        for (const media of unuploadedMedia) {
            try {
                // Read file as base64
                const fileContent = await FileSystem.readAsStringAsync(media.local_path, {
                    encoding: FileSystem.EncodingType.Base64
                });

                // Convert base64 to blob
                const blob = this.base64ToBlob(fileContent, media.mime_type || 'image/jpeg');

                // Determine storage bucket based on related table
                const bucket = media.related_table === 'dpr_entries' ? 'dpr-photos' : 'attendance-photos';
                const filename = `${media.related_record_id}_${Date.now()}.jpg`;

                // Upload to Supabase Storage
                const { data, error } = await this.supabase.storage
                    .from(bucket)
                    .upload(filename, blob, {
                        contentType: media.mime_type || 'image/jpeg',
                        upsert: false
                    });

                if (error) {
                    console.error('Media upload error:', error);
                    failed++;
                    continue;
                }

                // Get public URL
                const { data: urlData } = this.supabase.storage
                    .from(bucket)
                    .getPublicUrl(filename);

                // Mark as uploaded
                await sqliteService.markMediaUploaded(media.id, urlData.publicUrl);
                synced++;
            } catch (error) {
                console.error('Error syncing media:', error);
                failed++;
            }
        }

        return { synced, failed };
    }

    /**
     * Sync DPR entries
     */
    private async syncDPREntries(): Promise<{ synced: number; failed: number }> {
        const unsyncedDPRs = await sqliteService.getUnsyncedDPRs();
        let synced = 0;
        let failed = 0;

        for (const dpr of unsyncedDPRs) {
            try {
                // Get photo URL from media files
                const mediaFiles = await sqliteService.getUnuploadedMedia();
                const mediaFile = mediaFiles.find(m => m.related_record_id === dpr.id);
                const photoUrl = mediaFile?.remote_url || dpr.photo_remote_url;

                // Insert to Supabase
                const { error } = await this.supabase
                    .from('dpr_entries')
                    .insert({
                        id: dpr.id,
                        device_id: dpr.device_id,
                        captured_at: new Date(dpr.captured_at).toISOString(),
                        captured_by_role: dpr.captured_by_role,
                        photo_url: photoUrl,
                        latitude: dpr.latitude,
                        longitude: dpr.longitude,
                        gps_accuracy: dpr.gps_accuracy,
                        work_zone_id: dpr.work_zone_id,
                        task_id: dpr.task_id,
                        notes: dpr.notes,
                        created_at: new Date(dpr.created_at).toISOString()
                    });

                if (error) {
                    console.error('DPR sync error:', error);
                    failed++;
                    continue;
                }

                // Mark as synced
                await sqliteService.markDPRSynced(dpr.id, photoUrl || '');
                synced++;
            } catch (error) {
                console.error('Error syncing DPR:', error);
                failed++;
            }
        }

        return { synced, failed };
    }

    /**
     * Sync attendance logs
     */
    private async syncAttendanceLogs(): Promise<{ synced: number; failed: number }> {
        const unsyncedAttendance = await sqliteService.getUnsyncedAttendance();
        let synced = 0;
        let failed = 0;

        for (const attendance of unsyncedAttendance) {
            try {
                const mediaFiles = await sqliteService.getUnuploadedMedia();
                const mediaFile = mediaFiles.find(m => m.related_record_id === attendance.id);
                const photoUrl = mediaFile?.remote_url || attendance.photo_remote_url;

                const { error } = await this.supabase
                    .from('attendance_logs')
                    .insert({
                        id: attendance.id,
                        device_id: attendance.device_id,
                        worker_id: attendance.worker_id,
                        event_type: attendance.event_type,
                        event_at: new Date(attendance.event_at).toISOString(),
                        photo_url: photoUrl,
                        latitude: attendance.latitude,
                        longitude: attendance.longitude,
                        work_zone_id: attendance.work_zone_id,
                        task_id: attendance.task_id,
                        logged_by_user_id: attendance.logged_by_user_id,
                        logged_by_role: attendance.logged_by_role,
                        created_at: new Date(attendance.created_at).toISOString()
                    });

                if (error) {
                    console.error('Attendance sync error:', error);
                    failed++;
                    continue;
                }

                await sqliteService.markAttendanceSynced(attendance.id, photoUrl || '');
                synced++;
            } catch (error) {
                console.error('Error syncing attendance:', error);
                failed++;
            }
        }

        return { synced, failed };
    }

    /**
     * Sync material transactions
     */
    private async syncMaterialTransactions(): Promise<{ synced: number; failed: number }> {
        const unsyncedMaterials = await sqliteService.getUnsyncedMaterialTransactions();
        let synced = 0;
        let failed = 0;

        for (const material of unsyncedMaterials) {
            try {
                const { error } = await this.supabase
                    .from('material_transactions')
                    .insert({
                        id: material.id,
                        device_id: material.device_id,
                        transaction_type: material.transaction_type,
                        material_id: material.material_id,
                        material_name: material.material_name,
                        quantity: material.quantity,
                        unit: material.unit,
                        work_zone_id: material.work_zone_id,
                        task_id: material.task_id,
                        transaction_at: new Date(material.transaction_at).toISOString(),
                        logged_by_user_id: material.logged_by_user_id,
                        logged_by_role: material.logged_by_role,
                        notes: material.notes,
                        created_at: new Date(material.created_at).toISOString()
                    });

                if (error) {
                    console.error('Material sync error:', error);
                    failed++;
                    continue;
                }

                await sqliteService.markMaterialTransactionSynced(material.id);
                synced++;
            } catch (error) {
                console.error('Error syncing material:', error);
                failed++;
            }
        }

        return { synced, failed };
    }

    /**
     * Subscribe to sync status updates
     */
    subscribe(callback: (status: SyncStatus) => void): () => void {
        this.syncListeners.push(callback);
        return () => {
            this.syncListeners = this.syncListeners.filter(cb => cb !== callback);
        };
    }

    private notifyListeners(status: SyncStatus) {
        this.syncListeners.forEach(callback => callback(status));
    }

    /**
     * Utility: Convert base64 to Blob
     */
    private base64ToBlob(base64: string, mimeType: string): Blob {
        const byteCharacters = atob(base64);
        const byteArrays = [];

        for (let offset = 0; offset < byteCharacters.length; offset += 512) {
            const slice = byteCharacters.slice(offset, offset + 512);
            const byteNumbers = new Array(slice.length);

            for (let i = 0; i < slice.length; i++) {
                byteNumbers[i] = slice.charCodeAt(i);
            }

            const byteArray = new Uint8Array(byteNumbers);
            byteArrays.push(byteArray);
        }

        return new Blob(byteArrays, { type: mimeType });
    }
}

interface SyncStatus {
    is_syncing: boolean;
    last_sync_at?: number;
    pending_count: number;
    failed_count: number;
    last_error?: string;
}

export const supabaseSyncService = new SupabaseSyncService();
