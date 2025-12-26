/**
 * SQLite Database Schema for SiteTrust Bharat
 * 
 * Design Principles:
 * - Append-only: No UPDATE or DELETE operations
 * - Offline-first: All data captured locally
 * - Sync-ready: Every table has sync metadata
 * - Deterministic: Timestamps and GPS captured at creation only
 */

export const CREATE_TABLES = {
  // Daily Progress Reports
  dpr_entries: `
    CREATE TABLE IF NOT EXISTS dpr_entries (
      id TEXT PRIMARY KEY NOT NULL,
      device_id TEXT NOT NULL,
      captured_at INTEGER NOT NULL,
      captured_by_role TEXT NOT NULL,
      photo_local_path TEXT NOT NULL,
      photo_remote_url TEXT,
      latitude REAL,
      longitude REAL,
      gps_accuracy REAL,
      work_zone_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      notes TEXT,
      workday_id TEXT,
      is_late_entry INTEGER DEFAULT 0,
      drawing_link_id TEXT,
      synced INTEGER DEFAULT 0,
      sync_attempted_at INTEGER,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (work_zone_id) REFERENCES work_zones(id),
      FOREIGN KEY (task_id) REFERENCES tasks(id)
    );
  `,

  // Attendance Logs
  attendance_logs: `
    CREATE TABLE IF NOT EXISTS attendance_logs (
      id TEXT PRIMARY KEY NOT NULL,
      device_id TEXT NOT NULL,
      worker_id TEXT NOT NULL,
      event_type TEXT NOT NULL CHECK(event_type IN ('check_in', 'check_out')),
      event_at INTEGER NOT NULL,
      photo_local_path TEXT NOT NULL,
      photo_remote_url TEXT,
      latitude REAL,
      longitude REAL,
      work_zone_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      logged_by_user_id TEXT NOT NULL,
      logged_by_role TEXT NOT NULL,
      workday_id TEXT,
      is_late_entry INTEGER DEFAULT 0,
      synced INTEGER DEFAULT 0,
      sync_attempted_at INTEGER,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (work_zone_id) REFERENCES work_zones(id),
      FOREIGN KEY (task_id) REFERENCES tasks(id)
    );
  `,

  // Material Transactions
  material_transactions: `
    CREATE TABLE IF NOT EXISTS material_transactions (
      id TEXT PRIMARY KEY NOT NULL,
      device_id TEXT NOT NULL,
      transaction_type TEXT NOT NULL CHECK(transaction_type IN ('issue', 'accept', 'consume', 'waste')),
      material_id TEXT NOT NULL,
      material_name TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      work_zone_id TEXT NOT NULL,
      task_id TEXT,
      transaction_at INTEGER NOT NULL,
      logged_by_user_id TEXT NOT NULL,
      logged_by_role TEXT NOT NULL,
      notes TEXT,
      workday_id TEXT,
      is_late_entry INTEGER DEFAULT 0,
      anomaly_flag INTEGER DEFAULT 0,
      synced INTEGER DEFAULT 0,
      sync_attempted_at INTEGER,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (work_zone_id) REFERENCES work_zones(id),
      FOREIGN KEY (task_id) REFERENCES tasks(id)
    );
  `,

  // Sync Queue
  sync_queue: `
    CREATE TABLE IF NOT EXISTS sync_queue (
      id TEXT PRIMARY KEY NOT NULL,
      table_name TEXT NOT NULL,
      record_id TEXT NOT NULL,
      operation TEXT NOT NULL CHECK(operation IN ('insert', 'update', 'delete', 'upload')),
      priority INTEGER DEFAULT 5,
      retry_count INTEGER DEFAULT 0,
      last_error TEXT,
      created_at INTEGER NOT NULL,
      processed_at INTEGER
    );
  `,

  // Media Files
  media_files: `
    CREATE TABLE IF NOT EXISTS media_files (
      id TEXT PRIMARY KEY NOT NULL,
      local_path TEXT NOT NULL UNIQUE,
      remote_url TEXT,
      file_hash TEXT,
      file_size INTEGER,
      mime_type TEXT,
      related_table TEXT NOT NULL,
      related_record_id TEXT NOT NULL,
      uploaded INTEGER DEFAULT 0,
      upload_attempted_at INTEGER,
      created_at INTEGER NOT NULL
    );
  `,

  // Work Zones (cached from server)
  work_zones: `
    CREATE TABLE IF NOT EXISTS work_zones (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      name_hi TEXT,
      name_regional TEXT,
      icon_name TEXT NOT NULL,
      color TEXT,
      is_active INTEGER DEFAULT 1,
      sort_order INTEGER,
      synced_at INTEGER,
      created_at INTEGER NOT NULL
    );
  `,

  // Tasks (cached from server)
  tasks: `
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      name_hi TEXT,
      name_regional TEXT,
      icon_name TEXT NOT NULL,
      color TEXT,
      is_active INTEGER DEFAULT 1,
      sort_order INTEGER,
      synced_at INTEGER,
      created_at INTEGER NOT NULL
    );
  `,

  // Users (cached from server)
  users: `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('labour', 'thekedaar', 'engineer')),
      phone TEXT,
      photo_url TEXT,
      is_active INTEGER DEFAULT 1,
      synced_at INTEGER,
      created_at INTEGER NOT NULL
    );
  `,

  // Naksha Files (cached drawings)
  naksha_files: `
    CREATE TABLE IF NOT EXISTS naksha_files (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      file_type TEXT NOT NULL CHECK(file_type IN ('pdf', 'image')),
      remote_url TEXT NOT NULL,
      local_path TEXT,
      file_size INTEGER,
      downloaded INTEGER DEFAULT 0,
      downloaded_at INTEGER,
      created_at INTEGER NOT NULL
    );
  `,

  // App Metadata
  app_metadata: `
    CREATE TABLE IF NOT EXISTS app_metadata (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT,
      updated_at INTEGER NOT NULL
    );
  `,

  // Auth Session (Offline Access)
  auth_session: `
    CREATE TABLE IF NOT EXISTS auth_session (
      user_id TEXT PRIMARY KEY NOT NULL,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      role TEXT NOT NULL,
      phone TEXT NOT NULL,
      project_id TEXT,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
  `,

  // Workday Controls
  workday_controls: `
    CREATE TABLE IF NOT EXISTS workday_controls (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT,
      date TEXT NOT NULL, -- YYYY-MM-DD
      start_time INTEGER,
      end_time INTEGER,
      locked_at INTEGER,
      is_locked INTEGER DEFAULT 0,
      marked_by_user_id TEXT,
      synced INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    );
  `,

  // Projects (Active Sites)
  projects: `
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      location TEXT,
      progress REAL DEFAULT 0, -- 0 to 100
      status TEXT DEFAULT 'active', -- active, delayed, completed
      expected_completion_at INTEGER,
      thumbnail_url TEXT,
      is_active INTEGER DEFAULT 1,
      synced INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    );
  `
};

// Indexes for performance
export const CREATE_INDEXES = [
  'CREATE INDEX IF NOT EXISTS idx_dpr_synced ON dpr_entries(synced, created_at);',
  'CREATE INDEX IF NOT EXISTS idx_dpr_work_zone ON dpr_entries(work_zone_id);',
  'CREATE INDEX IF NOT EXISTS idx_attendance_synced ON attendance_logs(synced, created_at);',
  'CREATE INDEX IF NOT EXISTS idx_attendance_worker ON attendance_logs(worker_id, event_at);',
  'CREATE INDEX IF NOT EXISTS idx_material_synced ON material_transactions(synced, created_at);',
  'CREATE INDEX IF NOT EXISTS idx_sync_queue_pending ON sync_queue(processed_at, priority);',
  'CREATE INDEX IF NOT EXISTS idx_media_uploaded ON media_files(uploaded, created_at);',
  'CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);'
];

// Initial data
export const INITIAL_DATA = {
  app_metadata: [
    { key: 'schema_version', value: '1', updated_at: Date.now() },
    { key: 'device_id', value: '', updated_at: Date.now() },
    { key: 'last_sync_at', value: '0', updated_at: Date.now() },
    { key: 'current_language', value: 'hi', updated_at: Date.now() }
  ]
};
