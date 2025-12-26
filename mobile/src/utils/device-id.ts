/**
 * Device Identification Utility
 * Generates and persists unique device ID for shared phone scenarios
 */

import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { sqliteService } from '../database/sqlite-service';

class DeviceIdService {
    private deviceId: string | null = null;

    /**
     * Get or create device ID
     */
    async getDeviceId(): Promise<string> {
        if (this.deviceId) {
            return this.deviceId;
        }

        // Try to get from database
        const storedId = await sqliteService.getMetadata('device_id');

        if (storedId) {
            this.deviceId = storedId;
            return storedId;
        }

        // Generate new device ID
        const newId = this.generateDeviceId();
        await sqliteService.setMetadata('device_id', newId);

        this.deviceId = newId;
        return newId;
    }

    /**
     * Generate unique device identifier
     */
    private generateDeviceId(): string {
        const timestamp = Date.now();
        const random = Math.random().toString(36).substring(2, 15);

        // Combine device info with random data
        const deviceInfo = [
            Device.modelName || 'unknown',
            Device.osVersion || 'unknown',
            Constants.sessionId || random
        ].join('-');

        return `device_${timestamp}_${deviceInfo}_${random}`;
    }

    /**
     * Get device metadata for logging
     */
    async getDeviceMetadata(): Promise<{
        device_id: string;
        model: string;
        os_version: string;
        brand: string;
    }> {
        const deviceId = await this.getDeviceId();

        return {
            device_id: deviceId,
            model: Device.modelName || 'unknown',
            os_version: Device.osVersion || 'unknown',
            brand: Device.brand || 'unknown'
        };
    }
}

export const deviceIdService = new DeviceIdService();
