-- SiteTrust Bharat - Delay Explanations
-- Migration 005: Delay tracking and plain-language explanation generation

-- =====================================================
-- DERIVED TABLE: Delays
-- =====================================================

CREATE TABLE derived_delays (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    zone_id UUID REFERENCES project_zones(id) ON DELETE SET NULL,
    task_id UUID REFERENCES project_tasks(id) ON DELETE SET NULL,
    
    -- Delay details
    delay_category TEXT CHECK (delay_category IN (
        'material_shortage', 'labour_shortage', 'weather_delay',
        'design_change', 'dependency_delay', 'equipment_failure', 'other'
    )) NOT NULL,
    
    expected_completion_date DATE NOT NULL,
    actual_completion_date DATE,
    current_delay_days INTEGER NOT NULL,
    
    -- Responsibility
    responsible_party TEXT CHECK (responsible_party IN (
        'owner', 'engineer', 'thekedaar', 'supplier', 'external'
    )),
    thekedaar_id UUID REFERENCES thekedaars(id) ON DELETE SET NULL,
    
    -- Financial impact
    lost_man_hours DECIMAL(10, 2) DEFAULT 0,
    equipment_idle_cost DECIMAL(12, 2) DEFAULT 0,
    cascading_delay_impact DECIMAL(12, 2) DEFAULT 0,
    total_financial_impact DECIMAL(12, 2) DEFAULT 0,
    
    -- Explanation
    plain_language_explanation TEXT NOT NULL,
    evidence_photo_urls TEXT[],
    evidence_dpr_ids TEXT[],
    
    -- Status
    is_resolved BOOLEAN DEFAULT FALSE,
    resolution_date DATE,
    resolution_notes TEXT,
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_delays_project ON derived_delays(project_id);
CREATE INDEX idx_delays_category ON derived_delays(delay_category);
CREATE INDEX idx_delays_resolved ON derived_delays(is_resolved);
CREATE INDEX idx_delays_zone ON derived_delays(zone_id);

-- =====================================================
-- FUNCTION: Generate Delay Explanation
-- =====================================================

CREATE OR REPLACE FUNCTION generate_delay_explanation(
    p_zone_id UUID,
    p_task_id UUID DEFAULT NULL
)
RETURNS TEXT AS $$
DECLARE
    v_project_id UUID;
    v_zone_name TEXT;
    v_task_name TEXT;
    v_expected_date DATE;
    v_actual_date DATE;
    v_delay_days INTEGER;
    v_category TEXT;
    v_responsible TEXT;
    v_impact DECIMAL;
    v_explanation TEXT;
    v_evidence TEXT[];
BEGIN
    -- Get zone and task details
    SELECT 
        pz.project_id,
        pz.zone_name,
        pz.estimated_end_date,
        pz.actual_end_date
    INTO 
        v_project_id,
        v_zone_name,
        v_expected_date,
        v_actual_date
    FROM project_zones pz
    WHERE pz.id = p_zone_id;
    
    IF p_task_id IS NOT NULL THEN
        SELECT task_name INTO v_task_name
        FROM project_tasks WHERE id = p_task_id;
    END IF;
    
    -- Calculate delay
    v_actual_date := COALESCE(v_actual_date, CURRENT_DATE);
    v_delay_days := v_actual_date - v_expected_date;
    
    IF v_delay_days <= 0 THEN
        RETURN 'No delay detected';
    END IF;
    
    -- Detect delay category and responsible party
    -- Check for material shortage
    IF EXISTS (
        SELECT 1 FROM derived_material_accountability dma
        WHERE dma.zone_id = p_zone_id
            AND dma.alert_level IN ('warning', 'critical')
            AND dma.calculation_date >= v_expected_date - 7
    ) THEN
        v_category := 'material_shortage';
        v_responsible := 'supplier';
        
    -- Check for labour shortage
    ELSIF EXISTS (
        SELECT 1 FROM derived_labour_productivity dlp
        WHERE dlp.zone_id = p_zone_id
            AND dlp.idle_time_hours > 4
            AND dlp.idle_reason LIKE '%Labour shortage%'
            AND dlp.calculation_date >= v_expected_date - 7
    ) THEN
        v_category := 'labour_shortage';
        v_responsible := 'thekedaar';
        
    -- Check for weather delays
    ELSIF EXISTS (
        SELECT 1 FROM events_dpr ed
        WHERE ed.zone_id = p_zone_id
            AND ed.weather_condition IN ('heavy_rain', 'extreme_heat', 'storm')
            AND DATE(ed.event_timestamp) >= v_expected_date - 7
    ) THEN
        v_category := 'weather_delay';
        v_responsible := 'external';
        
    -- Check for design changes
    ELSIF EXISTS (
        SELECT 1 FROM naksha_files nf
        WHERE nf.project_id = v_project_id
            AND nf.version > 1
            AND nf.uploaded_at >= v_expected_date - INTERVAL '7 days'
    ) THEN
        v_category := 'design_change';
        v_responsible := 'owner';
        
    ELSE
        v_category := 'other';
        v_responsible := 'engineer';
    END IF;
    
    -- Calculate financial impact
    SELECT 
        COALESCE(SUM(labour_cost + overtime_cost), 0) * (v_delay_days::DECIMAL / 7)
    INTO v_impact
    FROM derived_labour_productivity
    WHERE zone_id = p_zone_id
        AND calculation_date >= v_expected_date - 7;
    
    -- Collect evidence
    SELECT ARRAY_AGG(DISTINCT photo_url)
    INTO v_evidence
    FROM events_dpr ed, UNNEST(ed.photo_urls) AS photo_url
    WHERE ed.zone_id = p_zone_id
        AND DATE(ed.event_timestamp) >= v_expected_date - 7;
    
    -- Generate plain language explanation
    v_explanation := format(
        E'Zone "%s"%s delayed by %s days.\n\n' ||
        'Expected completion: %s\n' ||
        'Actual/Current date: %s\n\n' ||
        'Delay reason: %s\n' ||
        'Responsible party: %s\n\n' ||
        'Financial impact: ₹%s\n\n' ||
        'Evidence: %s photo(s) attached',
        v_zone_name,
        CASE WHEN v_task_name IS NOT NULL THEN ' (Task: ' || v_task_name || ')' ELSE '' END,
        v_delay_days,
        TO_CHAR(v_expected_date, 'DD Mon YYYY'),
        TO_CHAR(v_actual_date, 'DD Mon YYYY'),
        CASE v_category
            WHEN 'material_shortage' THEN 'Material shortage from supplier'
            WHEN 'labour_shortage' THEN 'Insufficient labour provided by thekedaar'
            WHEN 'weather_delay' THEN 'Adverse weather conditions (rain/heat)'
            WHEN 'design_change' THEN 'Design changes requested by owner'
            WHEN 'dependency_delay' THEN 'Previous task not completed on time'
            WHEN 'equipment_failure' THEN 'Equipment breakdown or failure'
            ELSE 'Other reasons requiring investigation'
        END,
        CASE v_responsible
            WHEN 'owner' THEN 'Owner'
            WHEN 'engineer' THEN 'Site Engineer'
            WHEN 'thekedaar' THEN 'Contractor (Thekedaar)'
            WHEN 'supplier' THEN 'Material Supplier'
            ELSE 'External factors'
        END,
        TO_CHAR(v_impact, 'FM999,999,990.00'),
        COALESCE(ARRAY_LENGTH(v_evidence, 1), 0)
    );
    
    -- Insert delay record
    INSERT INTO derived_delays (
        project_id, zone_id, task_id, delay_category,
        expected_completion_date, actual_completion_date,
        current_delay_days, responsible_party,
        total_financial_impact, plain_language_explanation,
        evidence_photo_urls
    ) VALUES (
        v_project_id, p_zone_id, p_task_id, v_category,
        v_expected_date, v_actual_date,
        v_delay_days, v_responsible,
        v_impact, v_explanation,
        v_evidence
    )
    ON CONFLICT DO NOTHING;
    
    RETURN v_explanation;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- FUNCTION: Get Project Delay Summary
-- =====================================================

CREATE OR REPLACE FUNCTION get_project_delay_summary(
    p_project_id UUID
)
RETURNS TABLE (
    delay_category TEXT,
    total_delays INTEGER,
    total_delay_days INTEGER,
    total_financial_impact DECIMAL,
    responsible_party TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        dd.delay_category,
        COUNT(*)::INTEGER as total_delays,
        SUM(dd.current_delay_days)::INTEGER as total_delay_days,
        SUM(dd.total_financial_impact) as total_financial_impact,
        dd.responsible_party
    FROM derived_delays dd
    WHERE dd.project_id = p_project_id
        AND dd.is_resolved = FALSE
    GROUP BY dd.delay_category, dd.responsible_party
    ORDER BY SUM(dd.total_financial_impact) DESC;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- FUNCTION: Resolve Delay
-- =====================================================

CREATE OR REPLACE FUNCTION resolve_delay(
    p_delay_id UUID,
    p_resolution_notes TEXT
)
RETURNS BOOLEAN AS $$
BEGIN
    UPDATE derived_delays
    SET 
        is_resolved = TRUE,
        resolution_date = CURRENT_DATE,
        resolution_notes = p_resolution_notes,
        updated_at = NOW()
    WHERE id = p_delay_id;
    
    RETURN TRUE;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- VIEW: Active Delays Dashboard
-- =====================================================

CREATE OR REPLACE VIEW view_active_delays AS
SELECT
    p.name as project_name,
    pz.zone_name,
    pt.task_name,
    dd.delay_category,
    dd.current_delay_days,
    dd.responsible_party,
    t.name as thekedaar_name,
    dd.total_financial_impact,
    dd.plain_language_explanation,
    dd.created_at,
    ARRAY_LENGTH(dd.evidence_photo_urls, 1) as evidence_count
FROM derived_delays dd
JOIN projects p ON dd.project_id = p.id
LEFT JOIN project_zones pz ON dd.zone_id = pz.id
LEFT JOIN project_tasks pt ON dd.task_id = pt.id
LEFT JOIN thekedaars t ON dd.thekedaar_id = t.id
WHERE dd.is_resolved = FALSE
ORDER BY dd.total_financial_impact DESC, dd.current_delay_days DESC;

-- =====================================================
-- FUNCTION: Auto-detect and generate delay explanations
-- =====================================================

CREATE OR REPLACE FUNCTION auto_detect_delays(
    p_project_id UUID
)
RETURNS INTEGER AS $$
DECLARE
    v_zone RECORD;
    v_delay_count INTEGER := 0;
BEGIN
    -- Check all zones in the project
    FOR v_zone IN 
        SELECT id, estimated_end_date, actual_end_date
        FROM project_zones
        WHERE project_id = p_project_id
            AND (actual_end_date > estimated_end_date 
                 OR (actual_end_date IS NULL AND CURRENT_DATE > estimated_end_date))
    LOOP
        -- Generate explanation if not already exists
        IF NOT EXISTS (
            SELECT 1 FROM derived_delays
            WHERE zone_id = v_zone.id AND is_resolved = FALSE
        ) THEN
            PERFORM generate_delay_explanation(v_zone.id);
            v_delay_count := v_delay_count + 1;
        END IF;
    END LOOP;
    
    RETURN v_delay_count;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- TRIGGER: Auto-generate delay explanation on zone update
-- =====================================================

CREATE OR REPLACE FUNCTION trigger_auto_generate_delay()
RETURNS TRIGGER AS $$
BEGIN
    -- Check if zone is now delayed
    IF NEW.actual_end_date > NEW.estimated_end_date 
       OR (NEW.actual_end_date IS NULL AND CURRENT_DATE > NEW.estimated_end_date) THEN
        PERFORM generate_delay_explanation(NEW.id);
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER after_zone_update_check_delay
AFTER UPDATE OF actual_end_date ON project_zones
FOR EACH ROW
EXECUTE FUNCTION trigger_auto_generate_delay();

COMMENT ON TABLE derived_delays IS 'Delay tracking with plain-language explanations and financial impact';
COMMENT ON FUNCTION generate_delay_explanation IS 'Generate human-readable delay explanation with evidence';
COMMENT ON FUNCTION get_project_delay_summary IS 'Get summary of all delays for a project';
COMMENT ON FUNCTION auto_detect_delays IS 'Automatically detect and generate explanations for all project delays';
