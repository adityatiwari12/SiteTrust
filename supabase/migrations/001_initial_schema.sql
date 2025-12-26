-- SiteTrust Bharat - Initial Database Schema
-- Migration 001: Core tables for event store and master data

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "postgis";

-- =====================================================
-- MASTER DATA TABLES
-- =====================================================

-- Projects table
CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    location TEXT NOT NULL,
    location_gps GEOGRAPHY(POINT, 4326),
    site_boundary GEOGRAPHY(POLYGON, 4326), -- GPS boundary for validation
    owner_name TEXT NOT NULL,
    owner_contact TEXT,
    engineer_id UUID REFERENCES auth.users(id),
    start_date DATE NOT NULL,
    estimated_end_date DATE NOT NULL,
    actual_end_date DATE,
    total_estimated_cost DECIMAL(12, 2),
    status TEXT CHECK (status IN ('planning', 'active', 'delayed', 'completed', 'on_hold')) DEFAULT 'planning',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_projects_status ON projects(status);
CREATE INDEX idx_projects_engineer ON projects(engineer_id);

-- Project zones (foundation, structure, finishing, etc.)
CREATE TABLE project_zones (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    zone_name TEXT NOT NULL,
    zone_type TEXT CHECK (zone_type IN ('foundation', 'structure', 'masonry', 'finishing', 'electrical', 'plumbing', 'other')),
    description TEXT,
    estimated_duration_days INTEGER,
    start_date DATE,
    estimated_end_date DATE,
    actual_end_date DATE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(project_id, zone_name)
);

CREATE INDEX idx_zones_project ON project_zones(project_id);

-- Project tasks with rate cards
CREATE TABLE project_tasks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    zone_id UUID REFERENCES project_zones(id) ON DELETE SET NULL,
    task_name TEXT NOT NULL,
    task_code TEXT, -- e.g., "EXCAVATION_001"
    unit TEXT NOT NULL, -- e.g., "cubic_meter", "square_meter", "per_day"
    rate_per_unit DECIMAL(10, 2) NOT NULL,
    estimated_quantity DECIMAL(10, 2),
    actual_quantity DECIMAL(10, 2) DEFAULT 0,
    naksha_reference TEXT, -- Reference to drawing
    dependencies UUID[], -- Array of task IDs that must complete first
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_tasks_project ON project_tasks(project_id);
CREATE INDEX idx_tasks_zone ON project_tasks(zone_id);

-- Thekedaars (contractors)
CREATE TABLE thekedaars (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    contact_number TEXT NOT NULL,
    gstin TEXT, -- GST Identification Number (15 chars)
    pan TEXT, -- PAN card number
    address TEXT,
    bank_account_number TEXT,
    bank_ifsc TEXT,
    payment_terms_days INTEGER DEFAULT 7, -- Weekly payment cycle
    retention_percentage DECIMAL(5, 2) DEFAULT 10.00, -- Retention money %
    performance_score DECIMAL(5, 2) DEFAULT 0, -- Calculated score
    total_paid DECIMAL(12, 2) DEFAULT 0,
    total_pending DECIMAL(12, 2) DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_thekedaars_active ON thekedaars(is_active);

-- Labour groups linked to thekedaars
CREATE TABLE labour_groups (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    thekedaar_id UUID NOT NULL REFERENCES thekedaars(id) ON DELETE CASCADE,
    group_name TEXT NOT NULL,
    specialization TEXT, -- e.g., "masonry", "steel_fixing", "general"
    average_group_size INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_labour_groups_thekedaar ON labour_groups(thekedaar_id);

-- Material catalog
CREATE TABLE material_catalog (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    material_name TEXT NOT NULL,
    material_code TEXT UNIQUE,
    category TEXT, -- e.g., "cement", "steel", "aggregate", "bricks"
    unit TEXT NOT NULL, -- e.g., "bag", "kg", "ton", "piece"
    standard_rate DECIMAL(10, 2),
    hsn_code TEXT, -- HSN code for GST
    wastage_tolerance_percentage DECIMAL(5, 2) DEFAULT 5.00,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_material_category ON material_catalog(category);

-- Naksha (architectural drawings) files
CREATE TABLE naksha_files (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    file_url TEXT NOT NULL, -- Supabase Storage URL
    file_type TEXT, -- e.g., "pdf", "dwg", "image"
    drawing_type TEXT, -- e.g., "floor_plan", "elevation", "section"
    version INTEGER DEFAULT 1,
    uploaded_by UUID REFERENCES auth.users(id),
    uploaded_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_naksha_project ON naksha_files(project_id);

-- =====================================================
-- EVENT STORE TABLES (APPEND-ONLY)
-- =====================================================

-- DPR (Daily Progress Report) events
CREATE TABLE events_dpr (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id TEXT UNIQUE NOT NULL, -- Client-generated UUID
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    zone_id UUID REFERENCES project_zones(id) ON DELETE SET NULL,
    task_id UUID REFERENCES project_tasks(id) ON DELETE SET NULL,
    reported_by UUID REFERENCES auth.users(id),
    event_timestamp TIMESTAMPTZ NOT NULL, -- When work happened (may be past)
    description TEXT NOT NULL,
    photo_urls TEXT[], -- Array of Supabase Storage URLs
    gps_location GEOGRAPHY(POINT, 4326),
    weather_condition TEXT,
    progress_percentage DECIMAL(5, 2), -- Estimated progress for this task
    sync_batch_id TEXT, -- For tracking offline sync batches
    device_id TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW() -- When event was recorded in DB
);

CREATE INDEX idx_dpr_project ON events_dpr(project_id);
CREATE INDEX idx_dpr_timestamp ON events_dpr(event_timestamp);
CREATE INDEX idx_dpr_sync_batch ON events_dpr(sync_batch_id);

-- Attendance events
CREATE TABLE events_attendance (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id TEXT UNIQUE NOT NULL,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    zone_id UUID REFERENCES project_zones(id) ON DELETE SET NULL,
    task_id UUID REFERENCES project_tasks(id) ON DELETE SET NULL,
    labour_group_id UUID NOT NULL REFERENCES labour_groups(id) ON DELETE CASCADE,
    thekedaar_id UUID NOT NULL REFERENCES thekedaars(id) ON DELETE CASCADE,
    event_timestamp TIMESTAMPTZ NOT NULL, -- Start time of work
    attendance_date DATE NOT NULL,
    number_of_workers INTEGER NOT NULL CHECK (number_of_workers > 0),
    hours_worked DECIMAL(5, 2) NOT NULL CHECK (hours_worked > 0),
    is_overtime BOOLEAN DEFAULT FALSE,
    recorded_by UUID REFERENCES auth.users(id),
    sync_batch_id TEXT,
    device_id TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_attendance_project ON events_attendance(project_id);
CREATE INDEX idx_attendance_date ON events_attendance(attendance_date);
CREATE INDEX idx_attendance_thekedaar ON events_attendance(thekedaar_id);
CREATE INDEX idx_attendance_labour_group ON events_attendance(labour_group_id);

-- Material flow events
CREATE TABLE events_material_flow (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id TEXT UNIQUE NOT NULL,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    zone_id UUID REFERENCES project_zones(id) ON DELETE SET NULL,
    material_id UUID NOT NULL REFERENCES material_catalog(id) ON DELETE CASCADE,
    flow_type TEXT NOT NULL CHECK (flow_type IN ('issue', 'acceptance', 'consumption', 'wastage', 'return')),
    quantity DECIMAL(10, 2) NOT NULL,
    unit TEXT NOT NULL,
    rate_per_unit DECIMAL(10, 2),
    total_value DECIMAL(12, 2),
    thekedaar_id UUID REFERENCES thekedaars(id) ON DELETE SET NULL, -- Who received/used it
    event_timestamp TIMESTAMPTZ NOT NULL,
    photo_urls TEXT[],
    notes TEXT,
    parent_event_id TEXT, -- Links to original issue event
    recorded_by UUID REFERENCES auth.users(id),
    sync_batch_id TEXT,
    device_id TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_material_flow_project ON events_material_flow(project_id);
CREATE INDEX idx_material_flow_type ON events_material_flow(flow_type);
CREATE INDEX idx_material_flow_timestamp ON events_material_flow(event_timestamp);
CREATE INDEX idx_material_flow_thekedaar ON events_material_flow(thekedaar_id);

-- Sync log for tracking offline batches
CREATE TABLE events_sync_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sync_batch_id TEXT UNIQUE NOT NULL,
    device_id TEXT NOT NULL,
    user_id UUID REFERENCES auth.users(id),
    events_count INTEGER NOT NULL,
    accepted_count INTEGER DEFAULT 0,
    rejected_count INTEGER DEFAULT 0,
    sync_timestamp TIMESTAMPTZ DEFAULT NOW(),
    status TEXT CHECK (status IN ('processing', 'completed', 'partial', 'failed')) DEFAULT 'processing'
);

CREATE INDEX idx_sync_log_batch ON events_sync_log(sync_batch_id);
CREATE INDEX idx_sync_log_device ON events_sync_log(device_id);

-- =====================================================
-- BUSINESS RULES CONFIGURATION
-- =====================================================

CREATE TABLE business_rules_config (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    rule_name TEXT UNIQUE NOT NULL,
    rule_category TEXT, -- e.g., "labour", "material", "billing"
    rule_value JSONB NOT NULL, -- Flexible JSON for different rule types
    description TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insert default business rules
INSERT INTO business_rules_config (rule_name, rule_category, rule_value, description) VALUES
('minimum_work_hours_for_full_day', 'labour', '{"hours": 8}', 'Minimum hours for full attendance credit'),
('overtime_multiplier', 'labour', '{"multiplier": 1.5}', 'Overtime rate multiplier after 8 hours'),
('material_wastage_alert_threshold', 'material', '{"percentage": 10}', 'Wastage % that triggers alert'),
('material_unaccounted_threshold', 'material', '{"percentage": 5, "days": 3}', 'Unaccounted material threshold'),
('material_wastage_photo_threshold', 'material', '{"amount": 5000}', 'Wastage amount requiring photo evidence'),
('auto_approve_bill_threshold', 'billing', '{"amount": 50000}', 'Bills below this auto-approve'),
('delay_penalty_per_day', 'billing', '{"percentage": 0.5}', 'Daily penalty % for delays'),
('early_completion_bonus', 'billing', '{"percentage": 5}', 'Bonus % for early completion'),
('retention_percentage', 'billing', '{"percentage": 10}', 'Default retention money %'),
('tds_percentage', 'billing', '{"percentage": 2}', 'TDS deduction for contractors');

-- =====================================================
-- AUDIT LOG
-- =====================================================

CREATE TABLE audit_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    table_name TEXT NOT NULL,
    record_id UUID,
    action TEXT NOT NULL, -- 'INSERT', 'UPDATE', 'DELETE', 'CALCULATE'
    old_values JSONB,
    new_values JSONB,
    user_id UUID REFERENCES auth.users(id),
    timestamp TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_audit_log_table ON audit_log(table_name);
CREATE INDEX idx_audit_log_timestamp ON audit_log(timestamp);

-- =====================================================
-- TRIGGERS FOR UPDATED_AT
-- =====================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_projects_updated_at BEFORE UPDATE ON projects
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_tasks_updated_at BEFORE UPDATE ON project_tasks
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_thekedaars_updated_at BEFORE UPDATE ON thekedaars
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- =====================================================
-- ROW LEVEL SECURITY (RLS)
-- =====================================================

-- Enable RLS on all tables
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE thekedaars ENABLE ROW LEVEL SECURITY;
ALTER TABLE labour_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE material_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE naksha_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE events_dpr ENABLE ROW LEVEL SECURITY;
ALTER TABLE events_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE events_material_flow ENABLE ROW LEVEL SECURITY;
ALTER TABLE events_sync_log ENABLE ROW LEVEL SECURITY;

-- Basic RLS policies (engineers can access their projects)
CREATE POLICY "Engineers can view their projects" ON projects
    FOR SELECT USING (auth.uid() = engineer_id);

CREATE POLICY "Engineers can update their projects" ON projects
    FOR UPDATE USING (auth.uid() = engineer_id);

-- Events can be inserted by authenticated users
CREATE POLICY "Authenticated users can insert DPR events" ON events_dpr
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can insert attendance events" ON events_attendance
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can insert material flow events" ON events_material_flow
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

-- Users can view events for their projects
CREATE POLICY "Engineers can view DPR events for their projects" ON events_dpr
    FOR SELECT USING (
        project_id IN (SELECT id FROM projects WHERE engineer_id = auth.uid())
    );

CREATE POLICY "Engineers can view attendance events for their projects" ON events_attendance
    FOR SELECT USING (
        project_id IN (SELECT id FROM projects WHERE engineer_id = auth.uid())
    );

CREATE POLICY "Engineers can view material flow events for their projects" ON events_material_flow
    FOR SELECT USING (
        project_id IN (SELECT id FROM projects WHERE engineer_id = auth.uid())
    );

-- =====================================================
-- COMMENTS FOR DOCUMENTATION
-- =====================================================

COMMENT ON TABLE projects IS 'Construction projects with metadata and boundaries';
COMMENT ON TABLE project_zones IS 'Site zones (foundation, structure, finishing, etc.)';
COMMENT ON TABLE project_tasks IS 'Billable tasks with rate cards';
COMMENT ON TABLE thekedaars IS 'Contractors with payment terms and performance tracking';
COMMENT ON TABLE labour_groups IS 'Thekedaar-linked labour teams';
COMMENT ON TABLE material_catalog IS 'Material types with standard rates and HSN codes';
COMMENT ON TABLE naksha_files IS 'Architectural drawings and references';
COMMENT ON TABLE events_dpr IS 'Daily Progress Reports (append-only)';
COMMENT ON TABLE events_attendance IS 'Labour attendance events (append-only)';
COMMENT ON TABLE events_material_flow IS 'Material issue/consumption/wastage events (append-only)';
COMMENT ON TABLE events_sync_log IS 'Offline sync batch tracking';
COMMENT ON TABLE business_rules_config IS 'Configurable business rules and thresholds';
COMMENT ON TABLE audit_log IS 'System-level audit trail';
