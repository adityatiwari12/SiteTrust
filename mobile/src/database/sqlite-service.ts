/**
 * SQLite Service Layer
 * Handles all database operations with proper error handling
 */

import * as SQLite from 'expo-sqlite';
import { CREATE_TABLES, CREATE_INDEXES, INITIAL_DATA } from './schema';
import type {
    DPREntry,
    AttendanceLog,
    MaterialTransaction,
    SyncQueueItem,
    MediaFile,
    WorkZone,
    Task,
    User,
    NakshaFile,
    AppMetadata,
    WorkdayControl,
    Project
} from '../types/models';

class SQLiteService {
    private db: SQLite.SQLiteDatabase | null = null;
    private readonly DB_NAME = 'sitetrust.db';

    /**
     * Initialize database and create tables
     */
    async init(): Promise<void> {
        try {
            this.db = await SQLite.openDatabaseAsync(this.DB_NAME);

            // Create all tables
            for (const [tableName, createSQL] of Object.entries(CREATE_TABLES)) {
                await this.db.execAsync(createSQL);
            }

            // Create indexes
            for (const indexSQL of CREATE_INDEXES) {
                await this.db.execAsync(indexSQL);
            }

            // Insert initial metadata if not exists
            await this.initializeMetadata();

            // Run migrations for schema updates
            await this.runMigrations();

            console.log('Database initialized successfully');
        } catch (error) {
            console.error('Database initialization failed:', error);
            throw error;
        }
    }

    private async initializeMetadata(): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        for (const metadata of INITIAL_DATA.app_metadata) {
            await this.db.runAsync(
                `INSERT OR IGNORE INTO app_metadata (key, value, updated_at) VALUES (?, ?, ?)`,
                [metadata.key, metadata.value, metadata.updated_at]
            );
        }
    }

    private async runMigrations(): Promise<void> {
        if (!this.db) return;

        console.log('Running schema migrations...');

        // Migration: Add missing columns to material_transactions
        try {
            await this.db.execAsync("ALTER TABLE material_transactions ADD COLUMN is_late_entry INTEGER DEFAULT 0;");
            console.log("Migration: Added is_late_entry to material_transactions");
        } catch (e) { /* Already exists */ }

        try {
            await this.db.execAsync("ALTER TABLE material_transactions ADD COLUMN anomaly_flag INTEGER DEFAULT 0;");
            console.log("Migration: Added anomaly_flag to material_transactions");
        } catch (e) { /* Already exists */ }

        // Migration: Add drawing_link_id to dpr_entries
        try {
            await this.db.execAsync("ALTER TABLE dpr_entries ADD COLUMN drawing_link_id TEXT;");
            console.log("Migration: Added drawing_link_id to dpr_entries");
        } catch (e) { /* Already exists */ }

        // Migration: Add workday_id to various tables if missing
        const tables = ['dpr_entries', 'attendance_logs', 'material_transactions'];
        for (const table of tables) {
            try {
                await this.db.execAsync(`ALTER TABLE ${table} ADD COLUMN workday_id TEXT;`);
                console.log(`Migration: Added workday_id to ${table}`);
            } catch (e) { }
        }
    }

    isInitialized(): boolean {
        return this.db !== null;
    }

    /**
     * Generic insert operation
     */
    private async insert<T>(table: string, data: Partial<T>): Promise<string> {
        if (!this.db) throw new Error('Database not initialized');

        const keys = Object.keys(data);
        const values = Object.values(data).map(v => v === undefined ? null : v);
        const placeholders = keys.map(() => '?').join(', ');

        const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`;

        await this.db.runAsync(sql, values as SQLite.SQLiteBindValue[]);

        // Return the ID (assuming it's the first value)
        return values[0] as string;
    }

    /**
     * Generic select operation
     */
    private async select<T>(
        table: string,
        where?: string,
        params?: any[],
        orderBy?: string,
        limit?: number
    ): Promise<T[]> {
        if (!this.db) throw new Error('Database not initialized');

        let sql = `SELECT * FROM ${table}`;
        if (where) sql += ` WHERE ${where}`;
        if (orderBy) sql += ` ORDER BY ${orderBy}`;
        if (limit) sql += ` LIMIT ${limit}`;

        const result = await this.db.getAllAsync<T>(sql, params || []);
        return result;
    }

    // ==================== DPR Operations ====================

    async createDPR(dpr: DPREntry): Promise<string> {
        return this.insert<DPREntry>('dpr_entries', dpr);
    }

    async getDPRs(limit: number = 50): Promise<DPREntry[]> {
        return this.select<DPREntry>(
            'dpr_entries',
            undefined,
            undefined,
            'created_at DESC',
            limit
        );
    }

    async getUnsyncedDPRs(): Promise<DPREntry[]> {
        return this.select<DPREntry>(
            'dpr_entries',
            'synced = 0',
            undefined,
            'created_at ASC'
        );
    }

    async markDPRSynced(id: string, remoteUrl: string): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `UPDATE dpr_entries SET synced = 1, photo_remote_url = ?, sync_attempted_at = ? WHERE id = ?`,
            [remoteUrl, Date.now(), id]
        );
    }

    // ==================== Attendance Operations ====================

    async createAttendance(attendance: AttendanceLog): Promise<string> {
        return this.insert<AttendanceLog>('attendance_logs', attendance);
    }

    async getAttendanceLogs(workerId?: string, limit: number = 50): Promise<AttendanceLog[]> {
        if (workerId) {
            return this.select<AttendanceLog>(
                'attendance_logs',
                'worker_id = ?',
                [workerId],
                'event_at DESC',
                limit
            );
        }
        return this.select<AttendanceLog>(
            'attendance_logs',
            undefined,
            undefined,
            'event_at DESC',
            limit
        );
    }

    async getUnsyncedAttendance(): Promise<AttendanceLog[]> {
        return this.select<AttendanceLog>(
            'attendance_logs',
            'synced = 0',
            undefined,
            'created_at ASC'
        );
    }

    async markAttendanceSynced(id: string, remoteUrl: string): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `UPDATE attendance_logs SET synced = 1, photo_remote_url = ?, sync_attempted_at = ? WHERE id = ?`,
            [remoteUrl, Date.now(), id]
        );
    }

    // ==================== Material Operations ====================

    async createMaterialTransaction(transaction: MaterialTransaction): Promise<string> {
        return this.insert<MaterialTransaction>('material_transactions', transaction);
    }

    async getMaterialTransactions(limit: number = 50): Promise<MaterialTransaction[]> {
        return this.select<MaterialTransaction>(
            'material_transactions',
            undefined,
            undefined,
            'transaction_at DESC',
            limit
        );
    }

    async getUnsyncedMaterialTransactions(): Promise<MaterialTransaction[]> {
        return this.select<MaterialTransaction>(
            'material_transactions',
            'synced = 0',
            undefined,
            'created_at ASC'
        );
    }

    async markMaterialTransactionSynced(id: string): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `UPDATE material_transactions SET synced = 1, sync_attempted_at = ? WHERE id = ?`,
            [Date.now(), id]
        );
    }

    // ==================== Sync Queue Operations ====================

    async addToSyncQueue(item: SyncQueueItem): Promise<string> {
        return this.insert<SyncQueueItem>('sync_queue', item);
    }

    async getPendingSyncItems(limit: number = 20): Promise<SyncQueueItem[]> {
        return this.select<SyncQueueItem>(
            'sync_queue',
            'processed_at IS NULL',
            undefined,
            'priority DESC, created_at ASC',
            limit
        );
    }

    async markSyncItemProcessed(id: string): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `UPDATE sync_queue SET processed_at = ? WHERE id = ?`,
            [Date.now(), id]
        );
    }

    async updateSyncItemError(id: string, error: string): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `UPDATE sync_queue SET retry_count = retry_count + 1, last_error = ? WHERE id = ?`,
            [error, id]
        );
    }

    // ==================== Media File Operations ====================

    async createMediaFile(media: MediaFile): Promise<string> {
        return this.insert<MediaFile>('media_files', media);
    }

    async getUnuploadedMedia(): Promise<MediaFile[]> {
        return this.select<MediaFile>(
            'media_files',
            'uploaded = 0',
            undefined,
            'created_at ASC'
        );
    }

    async markMediaUploaded(id: string, remoteUrl: string): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `UPDATE media_files SET uploaded = 1, remote_url = ?, upload_attempted_at = ? WHERE id = ?`,
            [remoteUrl, Date.now(), id]
        );
    }

    // ==================== Work Zone Operations ====================

    async upsertWorkZone(zone: WorkZone): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `INSERT OR REPLACE INTO work_zones 
       (id, name, name_hi, name_regional, icon_name, color, is_active, sort_order, synced_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                zone.id,
                zone.name,
                zone.name_hi || null,
                zone.name_regional || null,
                zone.icon_name,
                zone.color || null,
                zone.is_active,
                zone.sort_order || null,
                zone.synced_at || null,
                zone.created_at
            ]
        );
    }

    async getActiveWorkZones(): Promise<WorkZone[]> {
        return this.select<WorkZone>(
            'work_zones',
            'is_active = 1',
            undefined,
            'sort_order ASC, name ASC'
        );
    }

    // ==================== Task Operations ====================

    async upsertTask(task: Task): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `INSERT OR REPLACE INTO tasks 
       (id, name, name_hi, name_regional, icon_name, color, is_active, sort_order, synced_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                task.id,
                task.name,
                task.name_hi || null,
                task.name_regional || null,
                task.icon_name,
                task.color || null,
                task.is_active,
                task.sort_order || null,
                task.synced_at || null,
                task.created_at
            ]
        );
    }

    async getActiveTasks(): Promise<Task[]> {
        return this.select<Task>(
            'tasks',
            'is_active = 1',
            undefined,
            'sort_order ASC, name ASC'
        );
    }

    // ==================== User Operations ====================

    async upsertUser(user: User): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `INSERT OR REPLACE INTO users 
       (id, name, role, phone, photo_url, is_active, synced_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                user.id,
                user.name,
                user.role,
                user.phone || null,
                user.photo_url || null,
                user.is_active,
                user.synced_at || null,
                user.created_at
            ]
        );
    }

    async getActiveUsers(role?: string): Promise<User[]> {
        if (role) {
            return this.select<User>(
                'users',
                'is_active = 1 AND role = ?',
                [role],
                'name ASC'
            );
        }
        return this.select<User>(
            'users',
            'is_active = 1',
            undefined,
            'name ASC'
        );
    }

    // ==================== Workday Operations ====================

    async upsertWorkdayControl(control: WorkdayControl): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `INSERT OR REPLACE INTO workday_controls 
       (id, project_id, date, start_time, end_time, locked_at, is_locked, marked_by_user_id, synced, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                control.id,
                control.project_id || null,
                control.date,
                control.start_time || null,
                control.end_time || null,
                control.locked_at || null,
                control.is_locked,
                control.marked_by_user_id || null,
                control.synced,
                control.created_at
            ]
        );
    }

    async getWorkdayControl(date: string): Promise<WorkdayControl | null> {
        const results = await this.select<WorkdayControl>('workday_controls', 'date = ?', [date]);
        return results.length > 0 ? results[0] : null;
    }

    // ==================== Naksha Operations ====================

    async upsertNakshaFile(file: NakshaFile): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `INSERT OR REPLACE INTO naksha_files 
       (id, title, file_type, remote_url, local_path, file_size, downloaded, downloaded_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                file.id,
                file.title,
                file.file_type,
                file.remote_url,
                file.local_path || null,
                file.file_size || null,
                file.downloaded,
                file.downloaded_at || null,
                file.created_at
            ]
        );
    }

    async getNakshaFiles(): Promise<NakshaFile[]> {
        return this.select<NakshaFile>(
            'naksha_files',
            undefined,
            undefined,
            'created_at DESC'
        );
    }

    async markNakshaDownloaded(id: string, localPath: string): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `UPDATE naksha_files SET downloaded = 1, local_path = ?, downloaded_at = ? WHERE id = ?`,
            [localPath, Date.now(), id]
        );
    }

    // ==================== Project Operations ====================

    async upsertProject(project: Project): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `INSERT OR REPLACE INTO projects 
       (id, name, location, progress, status, expected_completion_at, thumbnail_url, is_active, synced, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                project.id,
                project.name,
                project.location || null,
                project.progress,
                project.status,
                project.expected_completion_at || null,
                project.thumbnail_url || null,
                project.is_active,
                project.synced,
                project.created_at
            ]
        );
    }

    async getProjects(limit: number = 10): Promise<Project[]> {
        return this.select<Project>(
            'projects',
            undefined,
            undefined,
            'created_at DESC',
            limit
        );
    }

    // ==================== Metadata Operations ====================

    async getMetadata(key: string): Promise<string | null> {
        if (!this.db) throw new Error('Database not initialized');

        const result = await this.db.getFirstAsync<AppMetadata>(
            `SELECT * FROM app_metadata WHERE key = ?`,
            [key]
        );

        return result?.value || null;
    }

    async setMetadata(key: string, value: string): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        await this.db.runAsync(
            `INSERT OR REPLACE INTO app_metadata (key, value, updated_at) VALUES (?, ?, ?)`,
            [key, value, Date.now()]
        );
    }

    // ==================== Sync Service Helpers ====================

    async getPendingSyncQueue(limit: number = 20): Promise<SyncQueueItem[]> {
        return this.getPendingSyncItems(limit);
    }

    async updateSyncQueueStatus(id: string, status: string, error?: string): Promise<void> {
        // We track 'failed' status by retry_count and last_error
        // If status is 'failed', we increment retry.
        if (status === 'failed' && error) {
            await this.updateSyncItemError(id, error);
        }
    }

    async removeFromSyncQueue(id: string): Promise<void> {
        // We soft delete by setting processed_at
        await this.markSyncItemProcessed(id);
    }

    async getMediaFilesForRecord(tableName: string, recordId: string): Promise<MediaFile[]> {
        return this.select<MediaFile>(
            'media_files',
            'related_table = ? AND related_record_id = ?',
            [tableName, recordId]
        );
    }

    async updateMediaFileStatus(id: string, uploaded: boolean, remoteUrl?: string): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');
        if (uploaded && remoteUrl) {
            await this.markMediaUploaded(id, remoteUrl);
        }
    }

    async markRecordAsSynced(tableName: string, id: string): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');

        switch (tableName) {
            case 'dpr_entries':
                await this.db.runAsync(`UPDATE dpr_entries SET synced = 1, sync_attempted_at = ? WHERE id = ?`, [Date.now(), id]);
                break;
            case 'attendance_logs':
                await this.db.runAsync(`UPDATE attendance_logs SET synced = 1, sync_attempted_at = ? WHERE id = ?`, [Date.now(), id]);
                break;
            case 'material_transactions':
                await this.markMaterialTransactionSynced(id);
                break;
            // Add other tables as needed
        }
    }

    async getRecord(tableName: string, id: string): Promise<any> {
        if (!this.db) throw new Error('Database not initialized');
        return this.db.getFirstAsync(`SELECT * FROM ${tableName} WHERE id = ?`, [id]);
    }

    // ==================== Utility Operations ====================

    async getAuthSession(): Promise<any> {
        if (!this.db) throw new Error('Database not initialized');

        return this.db.getFirstAsync(
            `SELECT * FROM auth_session ORDER BY created_at DESC LIMIT 1`
        );
    }

    async getSyncStats(): Promise<{
        pending_dprs: number;
        pending_attendance: number;
        pending_materials: number;
        pending_media: number;
    }> {
        if (!this.db) throw new Error('Database not initialized');

        const dprCount = await this.db.getFirstAsync<{ count: number }>(
            `SELECT COUNT(*) as count FROM dpr_entries WHERE synced = 0`
        );

        const attendanceCount = await this.db.getFirstAsync<{ count: number }>(
            `SELECT COUNT(*) as count FROM attendance_logs WHERE synced = 0`
        );

        const materialCount = await this.db.getFirstAsync<{ count: number }>(
            `SELECT COUNT(*) as count FROM material_transactions WHERE synced = 0`
        );

        const mediaCount = await this.db.getFirstAsync<{ count: number }>(
            `SELECT COUNT(*) as count FROM media_files WHERE uploaded = 0`
        );

        return {
            pending_dprs: dprCount?.count || 0,
            pending_attendance: attendanceCount?.count || 0,
            pending_materials: materialCount?.count || 0,
            pending_media: mediaCount?.count || 0
        };
    }

    /**
     * Execute raw SQL (for debugging/migrations)
     */
    async executeRaw(sql: string, params?: any[]): Promise<void> {
        if (!this.db) throw new Error('Database not initialized');
        await this.db.runAsync(sql, params || []);
    }
}

// Export singleton instance
export const sqliteService = new SQLiteService();
