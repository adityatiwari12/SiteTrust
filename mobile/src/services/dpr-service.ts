/**
 * DPR (Daily Progress Report) Service
 * Handles photo capture, GPS tagging, and local storage
 */

import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import { sqliteService } from '../database/sqlite-service';
import { deviceIdService } from '../utils/device-id';
import { photoHashService } from '../utils/photo-hash';
import type { DPREntry, CreateDPRInput, LocationData, UserRole } from '../types/models';

class DPRService {
    /**
     * Capture current GPS location
     */
    async captureLocation(): Promise<LocationData | null> {
        try {
            // Request permission
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== 'granted') {
                console.warn('Location permission not granted');
                return null;
            }

            // Get current position with high accuracy
            const location = await Location.getCurrentPositionAsync({
                accuracy: Location.Accuracy.High
            });

            return {
                latitude: location.coords.latitude,
                longitude: location.coords.longitude,
                accuracy: location.coords.accuracy || 0,
                timestamp: location.timestamp
            };
        } catch (error) {
            console.error('Error capturing location:', error);
            return null;
        }
    }

    /**
     * Create DPR entry with photo and metadata
     */
    async createDPR(
        input: CreateDPRInput,
        capturedByRole: UserRole
    ): Promise<{ success: boolean; id?: string; error?: string }> {
        try {
            // Validate photos
            if (!input.photo_local_paths || input.photo_local_paths.length === 0) {
                return { success: false, error: 'No photos provided' };
            }

            for (const path of input.photo_local_paths) {
                const validation = await photoHashService.validatePhoto(path);
                if (!validation.isValid) {
                    return { success: false, error: `${validation.error} for ${path}` };
                }
            }

            // Generate unique ID
            const id = `dpr_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
            const deviceId = await deviceIdService.getDeviceId();
            const now = Date.now();

            // Get location if not provided
            let location = input.latitude && input.longitude
                ? { latitude: input.latitude, longitude: input.longitude, accuracy: input.gps_accuracy || 0 }
                : null;

            if (!location) {
                const capturedLocation = await this.captureLocation();
                if (capturedLocation) {
                    location = {
                        latitude: capturedLocation.latitude,
                        longitude: capturedLocation.longitude,
                        accuracy: capturedLocation.accuracy
                    };
                }
            }

            // Create DPR entry
            const dprEntry: DPREntry = {
                id,
                device_id: deviceId,
                captured_at: now,
                captured_by_role: capturedByRole,
                photo_local_path: input.photo_local_paths[0], // Primary photo
                latitude: location?.latitude,
                longitude: location?.longitude,
                gps_accuracy: location?.accuracy,
                work_zone_id: input.work_zone_id,
                task_id: input.task_id,
                notes: input.notes,
                drawing_link_id: input.drawing_link_id,
                is_late_entry: input.is_late_entry || 0,
                synced: 0,
                created_at: now
            };

            // Save to database
            await sqliteService.createDPR(dprEntry);

            // Create media file records for all photos
            for (let i = 0; i < input.photo_local_paths.length; i++) {
                const photoPath = input.photo_local_paths[i];
                const photoHash = await photoHashService.generatePhotoHash(photoPath);
                const fileInfo = await FileSystem.getInfoAsync(photoPath);

                await sqliteService.createMediaFile({
                    id: `media_${id}_${i}`,
                    local_path: photoPath,
                    file_hash: photoHash,
                    file_size: fileInfo.exists ? fileInfo.size : 0,
                    mime_type: 'image/jpeg',
                    related_table: 'dpr_entries',
                    related_record_id: id,
                    uploaded: 0,
                    created_at: now
                });
            }

            // Add to sync queue
            await sqliteService.addToSyncQueue({
                id: `sync_${id}`,
                table_name: 'dpr_entries',
                record_id: id,
                operation: 'insert',
                priority: 5,
                retry_count: 0,
                created_at: now
            });

            console.log('DPR created successfully:', id);
            return { success: true, id };
        } catch (error) {
            console.error('Error creating DPR:', error);
            return { success: false, error: 'Failed to create DPR' };
        }
    }

    /**
     * Get recent DPRs
     */
    async getRecentDPRs(limit: number = 20): Promise<DPREntry[]> {
        return sqliteService.getDPRs(limit);
    }

    /**
     * Get unsynced DPRs count
     */
    async getUnsyncedCount(): Promise<number> {
        const unsynced = await sqliteService.getUnsyncedDPRs();
        return unsynced.length;
    }

    /**
     * Copy photo to app directory for persistence
     */
    async copyPhotoToAppDirectory(sourceUri: string): Promise<string> {
        try {
            const timestamp = Date.now();
            const filename = `dpr_${timestamp}.jpg`;
            const destPath = `${FileSystem.documentDirectory}photos/${filename}`;

            // Ensure photos directory exists
            const photosDir = `${FileSystem.documentDirectory}photos`;
            const dirInfo = await FileSystem.getInfoAsync(photosDir);
            if (!dirInfo.exists) {
                await FileSystem.makeDirectoryAsync(photosDir, { intermediates: true });
            }

            // Copy file
            await FileSystem.copyAsync({
                from: sourceUri,
                to: destPath
            });

            return destPath;
        } catch (error) {
            console.error('Error copying photo:', error);
            throw error;
        }
    }
}

export const dprService = new DPRService();
