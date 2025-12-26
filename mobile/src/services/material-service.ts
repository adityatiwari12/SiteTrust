/**
 * Material Flow Service
 * Handles material transactions (issue, accept, consume, waste)
 */

import { sqliteService } from '../database/sqlite-service';
import { deviceIdService } from '../utils/device-id';
import type { MaterialTransaction, CreateMaterialTransactionInput, UserRole } from '../types/models';

class MaterialService {
    /**
     * Create material transaction
     */
    async createTransaction(
        input: CreateMaterialTransactionInput,
        loggedByUserId: string,
        loggedByRole: UserRole
    ): Promise<{ success: boolean; id?: string; error?: string }> {
        try {
            // Validate quantity
            if (input.quantity <= 0) {
                return { success: false, error: 'Quantity must be greater than 0' };
            }

            // Generate unique ID
            const id = `mat_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
            const deviceId = await deviceIdService.getDeviceId();
            const now = Date.now();

            // Create material transaction
            const transaction: MaterialTransaction = {
                id,
                device_id: deviceId,
                transaction_type: input.transaction_type,
                material_id: input.material_id,
                material_name: input.material_name,
                quantity: input.quantity,
                unit: input.unit,
                work_zone_id: input.work_zone_id,
                task_id: input.task_id,
                transaction_at: now,
                logged_by_user_id: loggedByUserId,
                logged_by_role: loggedByRole,
                notes: input.notes,
                is_late_entry: input.is_late_entry || 0,
                anomaly_flag: input.anomaly_flag || 0,
                synced: 0,
                created_at: now
            };

            // Save to database
            await sqliteService.createMaterialTransaction(transaction);

            // Add to sync queue
            await sqliteService.addToSyncQueue({
                id: `sync_${id}`,
                table_name: 'material_transactions',
                record_id: id,
                operation: 'insert',
                priority: 6,
                retry_count: 0,
                created_at: now
            });

            console.log('Material transaction created:', id);
            return { success: true, id };
        } catch (error) {
            console.error('Error creating material transaction:', error);
            return { success: false, error: 'Failed to create transaction' };
        }
    }

    /**
     * Get recent material transactions
     */
    async getRecentTransactions(limit: number = 50): Promise<MaterialTransaction[]> {
        return sqliteService.getMaterialTransactions(limit);
    }

    /**
     * Get material balance (read-only, for display)
     * Note: This is a simple calculation. Server should be the source of truth.
     */
    async getMaterialBalance(materialId: string): Promise<{
        material_id: string;
        material_name: string;
        issued: number;
        accepted: number;
        consumed: number;
        wasted: number;
        balance: number;
    }> {
        try {
            const allTransactions = await sqliteService.getMaterialTransactions(10000);
            const materialTransactions = allTransactions.filter(t => t.material_id === materialId);

            if (materialTransactions.length === 0) {
                return {
                    material_id: materialId,
                    material_name: '',
                    issued: 0,
                    accepted: 0,
                    consumed: 0,
                    wasted: 0,
                    balance: 0
                };
            }

            const issued = materialTransactions
                .filter(t => t.transaction_type === 'issue')
                .reduce((sum, t) => sum + t.quantity, 0);

            const accepted = materialTransactions
                .filter(t => t.transaction_type === 'accept')
                .reduce((sum, t) => sum + t.quantity, 0);

            const consumed = materialTransactions
                .filter(t => t.transaction_type === 'consume')
                .reduce((sum, t) => sum + t.quantity, 0);

            const wasted = materialTransactions
                .filter(t => t.transaction_type === 'waste')
                .reduce((sum, t) => sum + t.quantity, 0);

            // Balance = (Issued + Accepted) - (Consumed + Wasted)
            const balance = (issued + accepted) - (consumed + wasted);

            return {
                material_id: materialId,
                material_name: materialTransactions[0].material_name,
                issued,
                accepted,
                consumed,
                wasted,
                balance
            };
        } catch (error) {
            console.error('Error calculating material balance:', error);
            return {
                material_id: materialId,
                material_name: '',
                issued: 0,
                accepted: 0,
                consumed: 0,
                wasted: 0,
                balance: 0
            };
        }
    }

    /**
     * Get unsynced transactions count
     */
    async getUnsyncedCount(): Promise<number> {
        const unsynced = await sqliteService.getUnsyncedMaterialTransactions();
        return unsynced.length;
    }

    /**
     * Get transactions by work zone
     */
    async getTransactionsByWorkZone(workZoneId: string, limit: number = 100): Promise<MaterialTransaction[]> {
        const allTransactions = await sqliteService.getMaterialTransactions(limit);
        return allTransactions.filter(t => t.work_zone_id === workZoneId);
    }

    /**
     * Get transactions by type
     */
    async getTransactionsByType(
        type: 'issue' | 'accept' | 'consume' | 'waste',
        limit: number = 100
    ): Promise<MaterialTransaction[]> {
        const allTransactions = await sqliteService.getMaterialTransactions(limit);
        return allTransactions.filter(t => t.transaction_type === type);
    }
}

export const materialService = new MaterialService();
