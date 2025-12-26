/**
 * Workday Service
 * Manages workday boundaries (Start, End, Lock) and business rules.
 */

import { sqliteService } from '../database/sqlite-service';
import { WorkdayControl } from '../types/models';
import * as Crypto from 'expo-crypto';

class WorkdayService {
    /**
     * Get current active workday or create one for today if it doesn't exist
     */
    async getTodayWorkday(): Promise<WorkdayControl | null> {
        const today = new Date().toISOString().split('T')[0];
        let workday = await sqliteService.getWorkdayControl(today);
        return workday;
    }

    /**
     * Start the workday
     */
    async startWorkday(userId: string): Promise<void> {
        const today = new Date().toISOString().split('T')[0];
        const existing = await sqliteService.getWorkdayControl(today);

        if (existing) {
            if (existing.start_time) return; // Already started

            await sqliteService.upsertWorkdayControl({
                ...existing,
                start_time: Date.now(),
                marked_by_user_id: userId
            });
        } else {
            await sqliteService.upsertWorkdayControl({
                id: Crypto.randomUUID(),
                date: today,
                start_time: Date.now(),
                is_locked: 0,
                synced: 0,
                marked_by_user_id: userId,
                created_at: Date.now()
            });
        }
    }

    /**
     * End the workday
     */
    async endWorkday(): Promise<void> {
        const today = new Date().toISOString().split('T')[0];
        const workday = await sqliteService.getWorkdayControl(today);

        if (workday) {
            await sqliteService.upsertWorkdayControl({
                ...workday,
                end_time: Date.now()
            });
        }
    }

    /**
     * Lock the workday
     */
    async lockWorkday(): Promise<void> {
        const today = new Date().toISOString().split('T')[0];
        const workday = await sqliteService.getWorkdayControl(today);

        if (workday) {
            await sqliteService.upsertWorkdayControl({
                ...workday,
                is_locked: 1,
                locked_at: Date.now()
            });
        }
    }

    /**
     * Check if a new entry is allowed
     */
    async validateEntryAllowed(): Promise<{ allowed: boolean; isLate: boolean; error?: string }> {
        const today = new Date().toISOString().split('T')[0];
        const workday = await sqliteService.getWorkdayControl(today);

        if (!workday) {
            return { allowed: true, isLate: false }; // Allow if no workday defined yet (compat)
        }

        if (workday.is_locked) {
            return { allowed: false, isLate: false, error: 'Workday is locked. No new entries allowed.' };
        }

        const now = Date.now();
        const isLate = workday.end_time ? now > workday.end_time : false;

        return { allowed: true, isLate };
    }
}

export const workdayService = new WorkdayService();
