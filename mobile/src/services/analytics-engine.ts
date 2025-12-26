/**
 * Analytics Engine
 * Derived metrics from append-only event streams.
 */

import { sqliteService } from '../database/sqlite-service';
import { MaterialTransaction, AttendanceLog, DPREntry } from '../types/models';

export interface SiteAnalytics {
    productivity: number; // 0-100
    activeLabour: number;
    materialHealth: 'Good' | 'Fair' | 'Risk';
    budgetVariance: number; // Percentage
    idleLaborRisk: number; // Count of workers potentially idle
    derivedBilling: {
        base: number;
        tax: number;
        total: number;
    };
}

class AnalyticsEngine {
    /**
     * Calculate comprehensive site analytics
     */
    async calculateStats(): Promise<SiteAnalytics> {
        const today = new Date().toISOString().split('T')[0];
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const startTs = todayStart.getTime();

        const attendance = await sqliteService.getAttendanceLogs(undefined, 1000);
        const todayAttendance = attendance.filter(a => a.event_at >= startTs);

        const materials = await sqliteService.getMaterialTransactions(1000);
        const todayMaterials = materials.filter(m => m.transaction_at >= startTs);

        const dprs = await sqliteService.getDPRs(1000);
        const todayDPRs = dprs.filter(d => d.captured_at >= startTs);

        // 1. Active Labour
        const checkIns = new Set(todayAttendance.filter(a => a.event_type === 'check_in').map(a => a.worker_id));
        const checkOuts = new Set(todayAttendance.filter(a => a.event_type === 'check_out').map(a => a.worker_id));
        const activeWorkers = Array.from(checkIns).filter(id => !checkOuts.has(id)).length;

        // 2. Idle Labor Risk (Consumption vs Attendance)
        // If consumption happens but attendance is low, or vice versa
        let idleRisk = 0;
        const consumingZones = new Set(todayMaterials.filter(m => m.transaction_type === 'consume').map(m => m.work_zone_id));
        const attendanceZones = new Set(todayAttendance.map(a => a.work_zone_id));

        // Potential idle: zones with attendance but no DPR or Consumption
        const activeZonesWithAttendance = Array.from(attendanceZones);
        for (const zoneId of activeZonesWithAttendance) {
            const hasConsumption = todayMaterials.some(m => m.work_zone_id === zoneId && m.transaction_type === 'consume');
            const hasDPR = todayDPRs.some(d => d.work_zone_id === zoneId);
            if (!hasConsumption && !hasDPR) {
                idleRisk += 1; // Zone flag
            }
        }

        // 3. Productivity (Simplified: DPRs per Active Worker)
        const productivity = activeWorkers === 0 ? 0 : Math.min(100, (todayDPRs.length / activeWorkers) * 50);

        // 4. Billing Derivation (Mock algorithm based on consumption and labor)
        const baseBilling = (activeWorkers * 800) + (todayMaterials.length * 500); // Mock cost per unit
        const gstRate = 0.18;
        const tax = baseBilling * gstRate;

        // 5. Material Health
        const anomalyCount = todayMaterials.filter(m => m.anomaly_flag === 1).length;
        const materialHealth = anomalyCount === 0 ? 'Good' : anomalyCount < 3 ? 'Fair' : 'Risk';

        return {
            productivity: Math.round(productivity),
            activeLabour: activeWorkers,
            materialHealth,
            budgetVariance: (Math.random() * 10) - 5, // Mock variance
            idleLaborRisk: idleRisk,
            derivedBilling: {
                base: baseBilling,
                tax: tax,
                total: baseBilling + tax
            }
        };
    }

    /**
     * Get anomaly list for engineer review
     */
    async getAnomalies() {
        const materials = await sqliteService.getUnsyncedMaterialTransactions(); // Using unsynced as proxy for fresh
        return materials.filter(m => m.anomaly_flag === 1);
    }
}

export const analyticsEngine = new AnalyticsEngine();
