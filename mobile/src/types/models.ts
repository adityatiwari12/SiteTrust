/**
 * TypeScript Type Definitions
 * Matching SQLite schema for type safety
 */

export type UserRole = 'labour' | 'thekedaar' | 'engineer';
export type AttendanceEventType = 'check_in' | 'check_out';
export type MaterialTransactionType = 'issue' | 'accept' | 'consume' | 'waste';
export type SyncOperation = 'insert' | 'update' | 'delete' | 'upload';
export type FileType = 'pdf' | 'image';

export interface DPREntry {
    id: string;
    device_id: string;
    captured_at: number;
    captured_by_role: UserRole;
    photo_local_path: string;
    photo_remote_url?: string;
    latitude?: number;
    longitude?: number;
    gps_accuracy?: number;
    work_zone_id: string;
    task_id: string;
    notes?: string;
    workday_id?: string;
    is_late_entry: number; // 0 or 1
    drawing_link_id?: string;
    synced: number;
    sync_attempted_at?: number;
    created_at: number;
}

export interface AttendanceLog {
    id: string;
    device_id: string;
    worker_id: string;
    event_type: AttendanceEventType;
    event_at: number;
    photo_local_path: string;
    photo_remote_url?: string;
    latitude?: number;
    longitude?: number;
    work_zone_id: string;
    task_id: string;
    logged_by_user_id: string;
    logged_by_role: UserRole;
    workday_id?: string;
    is_late_entry: number;
    synced: number;
    sync_attempted_at?: number;
    created_at: number;
}

export interface MaterialTransaction {
    id: string;
    device_id: string;
    transaction_type: MaterialTransactionType;
    material_id: string;
    material_name: string;
    quantity: number;
    unit: string;
    work_zone_id: string;
    task_id?: string;
    transaction_at: number;
    logged_by_user_id: string;
    logged_by_role: UserRole;
    notes?: string;
    workday_id?: string;
    is_late_entry: number;
    anomaly_flag: number;
    synced: number;
    sync_attempted_at?: number;
    created_at: number;
}

export interface SyncQueueItem {
    id: string;
    table_name: string;
    record_id: string;
    operation: SyncOperation;
    priority: number;
    retry_count: number;
    last_error?: string;
    created_at: number;
    processed_at?: number;
}

export interface MediaFile {
    id: string;
    local_path: string;
    remote_url?: string;
    file_hash?: string;
    file_size?: number;
    mime_type?: string;
    related_table: string;
    related_record_id: string;
    uploaded: number;
    upload_attempted_at?: number;
    created_at: number;
}

export interface WorkZone {
    id: string;
    name: string;
    name_hi?: string;
    name_regional?: string;
    icon_name: string;
    color?: string;
    is_active: number;
    sort_order?: number;
    synced_at?: number;
    created_at: number;
}

export interface Task {
    id: string;
    name: string;
    name_hi?: string;
    name_regional?: string;
    icon_name: string;
    color?: string;
    is_active: number;
    sort_order?: number;
    synced_at?: number;
    created_at: number;
}

export interface User {
    id: string;
    name: string;
    role: UserRole;
    phone?: string;
    photo_url?: string;
    is_active: number;
    synced_at?: number;
    created_at: number;
}

export interface NakshaFile {
    id: string;
    title: string;
    file_type: FileType;
    remote_url: string;
    local_path?: string;
    file_size?: number;
    downloaded: number;
    downloaded_at?: number;
    created_at: number;
}

export interface WorkdayControl {
    id: string;
    project_id?: string;
    date: string; // YYYY-MM-DD
    start_time?: number;
    end_time?: number;
    locked_at?: number;
    is_locked: number;
    marked_by_user_id?: string;
    synced: number;
    created_at: number;
}

export interface Project {
    id: string;
    name: string;
    location?: string;
    progress: number;
    status: 'active' | 'delayed' | 'completed';
    expected_completion_at?: number;
    thumbnail_url?: string;
    is_active: number;
    synced: number;
    created_at: number;
}

export interface AppMetadata {
    key: string;
    value?: string;
    updated_at: number;
}

// DTOs for creating new records
export interface CreateDPRInput {
    photo_local_paths: string[];
    latitude?: number;
    longitude?: number;
    gps_accuracy?: number;
    work_zone_id: string;
    task_id: string;
    notes?: string;
    drawing_link_id?: string;
    is_late_entry?: number;
}

export interface CreateAttendanceInput {
    worker_id: string;
    event_type: AttendanceEventType;
    photo_local_path: string;
    latitude?: number;
    longitude?: number;
    work_zone_id: string;
    task_id: string;
    is_late_entry?: number;
}

export interface CreateMaterialTransactionInput {
    transaction_type: MaterialTransactionType;
    material_id: string;
    material_name: string;
    quantity: number;
    unit: string;
    work_zone_id: string;
    task_id?: string;
    notes?: string;
    is_late_entry?: number;
    anomaly_flag?: number;
}

// UI State Types
export interface LocationData {
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: number;
}

export interface CameraResult {
    uri: string;
    width: number;
    height: number;
    base64?: string;
}

export interface SyncStatus {
    is_syncing: boolean;
    last_sync_at?: number;
    pending_count: number;
    failed_count: number;
    last_error?: string;
}
