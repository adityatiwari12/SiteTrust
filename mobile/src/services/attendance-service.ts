/**
 * Attendance Service
 * Handles worker check-in/check-out with photo verification
 */

import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import { sqliteService } from '../database/sqlite-service';
import { deviceIdService } from '../utils/device-id';
import { photoHashService } from '../utils/photo-hash';
import type { AttendanceLog, CreateAttendanceInput, UserRole } from '../types/models';

class AttendanceService {
    /**
     * Log attendance (check-in or check-out)
     */
    async logAttendance(
        input: CreateAttendanceInput,
        loggedByUserId: string,
        loggedByRole: UserRole
    ): Promise<{ success: boolean; id?: string; error?: string }> {
        try {
            // Validate photo
            const validation = await photoHashService.validatePhoto(input.photo_local_path);
            if (!validation.isValid) {
                return { success: false, error: validation.error };
            }

            // Check for duplicate check-in/check-out
            const isDuplicate = await this.checkDuplicateEvent(
                input.worker_id,
                input.event_type
            );
            if (isDuplicate) {
                return {
                    success: false,
                    error: `Worker already ${input.event_type === 'check_in' ? 'checked in' : 'checked out'}`
                };
            }

            // Generate unique ID
            const id = `att_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
            const deviceId = await deviceIdService.getDeviceId();
            const now = Date.now();

            // Capture location
            let location = input.latitude && input.longitude
                ? { latitude: input.latitude, longitude: input.longitude }
                : null;

            if (!location) {
                const capturedLocation = await this.captureLocation();
                if (capturedLocation) {
                    location = {
                        latitude: capturedLocation.latitude,
                        longitude: capturedLocation.longitude
                    };
                }
            }

            // Generate photo hash
            const photoHash = await photoHashService.generatePhotoHash(input.photo_local_path);

            // Create attendance log
            const attendanceLog: AttendanceLog = {
                id,
                device_id: deviceId,
                worker_id: input.worker_id,
                event_type: input.event_type,
                event_at: now,
                photo_local_path: input.photo_local_path,
                latitude: location?.latitude,
                longitude: location?.longitude,
                work_zone_id: input.work_zone_id,
                task_id: input.task_id,
                logged_by_user_id: loggedByUserId,
                logged_by_role: loggedByRole,
                is_late_entry: input.is_late_entry || 0,
                synced: 0,
                created_at: now
            };

            // Save to database
            await sqliteService.createAttendance(attendanceLog);

            // Create media file record
            await sqliteService.createMediaFile({
                id: `media_${id}`,
                local_path: input.photo_local_path,
                file_hash: photoHash,
                file_size: validation.size,
                mime_type: 'image/jpeg',
                related_table: 'attendance_logs',
                related_record_id: id,
                uploaded: 0,
                created_at: now
            });

            // Add to sync queue
            await sqliteService.addToSyncQueue({
                id: `sync_${id}`,
                table_name: 'attendance_logs',
                record_id: id,
                operation: 'insert',
                priority: 7, // Higher priority than DPR
                retry_count: 0,
                created_at: now
            });

            console.log('Attendance logged successfully:', id);
            return { success: true, id };
        } catch (error) {
            console.error('Error logging attendance:', error);
            return { success: false, error: 'Failed to log attendance' };
        }
    }

    /**
     * Check for duplicate check-in/check-out within last 30 minutes
     */
    private async checkDuplicateEvent(
        workerId: string,
        eventType: 'check_in' | 'check_out'
    ): Promise<boolean> {
        try {
            const recentLogs = await sqliteService.getAttendanceLogs(workerId, 5);
            const thirtyMinutesAgo = Date.now() - (30 * 60 * 1000);

            // Check if there's a recent event of the same type
            const duplicate = recentLogs.some(
                log => log.event_type === eventType && log.event_at > thirtyMinutesAgo
            );

            return duplicate;
        } catch (error) {
            console.error('Error checking duplicate:', error);
            return false;
        }
    }

    /**
     * Capture current GPS location
     */
    private async captureLocation(): Promise<{ latitude: number; longitude: number } | null> {
        try {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== 'granted') {
                return null;
            }

            const location = await Location.getCurrentPositionAsync({
                accuracy: Location.Accuracy.Balanced
            });

            return {
                latitude: location.coords.latitude,
                longitude: location.coords.longitude
            };
        } catch (error) {
            console.error('Error capturing location:', error);
            return null;
        }
    }

    /**
     * Get attendance logs for a worker
     */
    async getWorkerAttendance(workerId: string, limit: number = 30): Promise<AttendanceLog[]> {
        return sqliteService.getAttendanceLogs(workerId, limit);
    }

    /**
     * Get today's attendance summary
     */
    async getTodayAttendanceSummary(): Promise<{
        total_check_ins: number;
        total_check_outs: number;
        active_workers: number;
    }> {
        try {
            const todayStart = new Date();
            todayStart.setHours(0, 0, 0, 0);
            const todayStartTimestamp = todayStart.getTime();

            const allLogs = await sqliteService.getAttendanceLogs(undefined, 1000);
            const todayLogs = allLogs.filter(log => log.event_at >= todayStartTimestamp);

            const checkIns = todayLogs.filter(log => log.event_type === 'check_in').length;
            const checkOuts = todayLogs.filter(log => log.event_type === 'check_out').length;

            return {
                total_check_ins: checkIns,
                total_check_outs: checkOuts,
                active_workers: checkIns - checkOuts
            };
        } catch (error) {
            console.error('Error getting attendance summary:', error);
            return {
                total_check_ins: 0,
                total_check_outs: 0,
                active_workers: 0
            };
        }
    }

    /**
     * Copy photo to app directory
     */
    async copyPhotoToAppDirectory(sourceUri: string): Promise<string> {
        try {
            const timestamp = Date.now();
            const filename = `attendance_${timestamp}.jpg`;
            const destPath = `${FileSystem.documentDirectory}photos/${filename}`;

            const photosDir = `${FileSystem.documentDirectory}photos`;
            const dirInfo = await FileSystem.getInfoAsync(photosDir);
            if (!dirInfo.exists) {
                await FileSystem.makeDirectoryAsync(photosDir, { intermediates: true });
            }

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

export const attendanceService = new AttendanceService();
