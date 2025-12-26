-- SiteTrust Bharat - Material Accountability & Leakage Detection
-- Migration 003: Material flow tracking and wastage detection

-- =====================================================
-- DERIVED TABLE: Material Accountability
-- =====================================================

CREATE TABLE derived_material_accountability (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    zone_id UUID REFERENCES project_zones(id) ON DELETE SET NULL,
    material_id UUID NOT NULL REFERENCES material_catalog(id) ON DELETE CASCADE,
    thekedaar_id UUID REFERENCES thekedaars(id) ON DELETE SET NULL,
    calculation_date DATE NOT NULL,
    
    -- Material flow quantities
    issued_quantity DECIMAL(10, 2) DEFAULT 0,
    accepted_quantity DECIMAL(10, 2) DEFAULT 0,
    consumed_quantity DECIMAL(10, 2) DEFAULT 0,
    wastage_quantity DECIMAL(10, 2) DEFAULT 0,
    returned_quantity DECIMAL(10, 2) DEFAULT 0,
    
    -- Accountability metrics
    unaccounted_quantity DECIMAL(10, 2) DEFAULT 0, -- Issued but not consumed/wasted/returned
    excess_consumption DECIMAL(10, 2) DEFAULT 0, -- Over naksha estimate
    wastage_percentage DECIMAL(5, 2) DEFAULT 0,
    
    -- Financial impact
    issued_value DECIMAL(12, 2) DEFAULT 0,
    consumed_value DECIMAL(12, 2) DEFAULT 0,
    wastage_value DECIMAL(12, 2) DEFAULT 0,
    unaccounted_value DECIMAL(12, 2) DEFAULT 0,
    
    -- Alerts
    alert_level TEXT CHECK (alert_level IN ('none', 'warning', 'critical')) DEFAULT 'none',
    alert_reason TEXT,
    requires_photo_evidence BOOLEAN DEFAULT FALSE,
    has_photo_evidence BOOLEAN DEFAULT FALSE,
    
    -- Audit trail
    source_event_ids TEXT[],
    calculated_at TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE(project_id, zone_id, material_id, thekedaar_id, calculation_date)
);

CREATE INDEX idx_material_acc_project ON derived_material_accountability(project_id);
CREATE INDEX idx_material_acc_date ON derived_material_accountability(calculation_date);
CREATE INDEX idx_material_acc_alert ON derived_material_accountability(alert_level);
CREATE INDEX idx_material_acc_thekedaar ON derived_material_accountability(thekedaar_id);

-- =====================================================
-- FUNCTION: Calculate Material Accountability
-- =====================================================

CREATE OR REPLACE FUNCTION calculate_material_accountability(
    p_project_id UUID,
    p_calculation_date DATE
)
RETURNS TABLE (
    material_name TEXT,
    zone_name TEXT,
    issued DECIMAL,
    consumed DECIMAL,
    wastage DECIMAL,
    unaccounted DECIMAL,
    alert_level TEXT
) AS $$
DECLARE
    v_wastage_threshold DECIMAL;
    v_unaccounted_threshold DECIMAL;
    v_photo_threshold DECIMAL;
BEGIN
    -- Get business rules
    SELECT (rule_value->>'percentage')::DECIMAL INTO v_wastage_threshold
    FROM business_rules_config WHERE rule_name = 'material_wastage_alert_threshold';
    
    SELECT (rule_value->>'percentage')::DECIMAL INTO v_unaccounted_threshold
    FROM business_rules_config WHERE rule_name = 'material_unaccounted_threshold';
    
    SELECT (rule_value->>'amount')::DECIMAL INTO v_photo_threshold
    FROM business_rules_config WHERE rule_name = 'material_wastage_photo_threshold';
    
    -- Delete existing records for recalculation
    DELETE FROM derived_material_accountability
    WHERE project_id = p_project_id AND calculation_date = p_calculation_date;
    
    -- Calculate material flow
    INSERT INTO derived_material_accountability (
        project_id, zone_id, material_id, thekedaar_id, calculation_date,
        issued_quantity, accepted_quantity, consumed_quantity, 
        wastage_quantity, returned_quantity,
        issued_value, consumed_value, wastage_value,
        source_event_ids
    )
    SELECT
        emf.project_id,
        emf.zone_id,
        emf.material_id,
        emf.thekedaar_id,
        DATE(emf.event_timestamp) as calc_date,
        SUM(CASE WHEN emf.flow_type = 'issue' THEN emf.quantity ELSE 0 END) as issued,
        SUM(CASE WHEN emf.flow_type = 'acceptance' THEN emf.quantity ELSE 0 END) as accepted,
        SUM(CASE WHEN emf.flow_type = 'consumption' THEN emf.quantity ELSE 0 END) as consumed,
        SUM(CASE WHEN emf.flow_type = 'wastage' THEN emf.quantity ELSE 0 END) as wastage,
        SUM(CASE WHEN emf.flow_type = 'return' THEN emf.quantity ELSE 0 END) as returned,
        SUM(CASE WHEN emf.flow_type = 'issue' THEN emf.total_value ELSE 0 END) as issued_val,
        SUM(CASE WHEN emf.flow_type = 'consumption' THEN emf.total_value ELSE 0 END) as consumed_val,
        SUM(CASE WHEN emf.flow_type = 'wastage' THEN emf.total_value ELSE 0 END) as wastage_val,
        ARRAY_AGG(emf.event_id) as source_events
    FROM events_material_flow emf
    WHERE emf.project_id = p_project_id
        AND DATE(emf.event_timestamp) = p_calculation_date
    GROUP BY 
        emf.project_id, emf.zone_id, emf.material_id, 
        emf.thekedaar_id, DATE(emf.event_timestamp);
    
    -- Calculate unaccounted quantity and wastage percentage
    UPDATE derived_material_accountability dma
    SET 
        unaccounted_quantity = GREATEST(0, 
            dma.issued_quantity - dma.consumed_quantity - dma.wastage_quantity - dma.returned_quantity
        ),
        wastage_percentage = CASE 
            WHEN dma.issued_quantity > 0 
            THEN (dma.wastage_quantity / dma.issued_quantity) * 100
            ELSE 0
        END
    WHERE dma.project_id = p_project_id 
        AND dma.calculation_date = p_calculation_date;
    
    -- Calculate unaccounted value
    UPDATE derived_material_accountability dma
    SET unaccounted_value = dma.unaccounted_quantity * mc.standard_rate
    FROM material_catalog mc
    WHERE dma.material_id = mc.id
        AND dma.project_id = p_project_id
        AND dma.calculation_date = p_calculation_date;
    
    -- Set alert levels
    UPDATE derived_material_accountability dma
    SET 
        alert_level = CASE
            WHEN dma.wastage_percentage > v_wastage_threshold * 2 THEN 'critical'
            WHEN dma.wastage_percentage > v_wastage_threshold THEN 'warning'
            WHEN dma.unaccounted_quantity > (dma.issued_quantity * v_unaccounted_threshold / 100) THEN 'warning'
            ELSE 'none'
        END,
        alert_reason = CASE
            WHEN dma.wastage_percentage > v_wastage_threshold * 2 
                THEN 'Critical wastage: ' || ROUND(dma.wastage_percentage, 2) || '%'
            WHEN dma.wastage_percentage > v_wastage_threshold 
                THEN 'High wastage: ' || ROUND(dma.wastage_percentage, 2) || '%'
            WHEN dma.unaccounted_quantity > (dma.issued_quantity * v_unaccounted_threshold / 100)
                THEN 'Unaccounted material: ' || ROUND(dma.unaccounted_quantity, 2) || ' ' || mc.unit
            ELSE NULL
        END,
        requires_photo_evidence = (dma.wastage_value > v_photo_threshold),
        has_photo_evidence = EXISTS (
            SELECT 1 FROM events_material_flow emf
            WHERE emf.event_id = ANY(dma.source_event_ids)
                AND emf.flow_type = 'wastage'
                AND ARRAY_LENGTH(emf.photo_urls, 1) > 0
        )
    FROM material_catalog mc
    WHERE dma.material_id = mc.id
        AND dma.project_id = p_project_id
        AND dma.calculation_date = p_calculation_date;
    
    -- Return summary
    RETURN QUERY
    SELECT
        mc.material_name,
        pz.zone_name,
        dma.issued_quantity,
        dma.consumed_quantity,
        dma.wastage_quantity,
        dma.unaccounted_quantity,
        dma.alert_level
    FROM derived_material_accountability dma
    JOIN material_catalog mc ON dma.material_id = mc.id
    LEFT JOIN project_zones pz ON dma.zone_id = pz.id
    WHERE dma.project_id = p_project_id
        AND dma.calculation_date = p_calculation_date
    ORDER BY dma.alert_level DESC, mc.material_name;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- FUNCTION: Detect Material Leakage Patterns
-- =====================================================

CREATE OR REPLACE FUNCTION detect_material_leakage_patterns(
    p_project_id UUID,
    p_thekedaar_id UUID,
    p_days INTEGER DEFAULT 7
)
RETURNS TABLE (
    material_name TEXT,
    avg_wastage_pct DECIMAL,
    total_unaccounted_value DECIMAL,
    consecutive_alert_days INTEGER,
    recommendation TEXT
) AS $$
DECLARE
    v_unaccounted_threshold DECIMAL;
    v_unaccounted_days INTEGER;
BEGIN
    -- Get business rules
    SELECT (rule_value->>'percentage')::DECIMAL INTO v_unaccounted_threshold
    FROM business_rules_config WHERE rule_name = 'material_unaccounted_threshold';
    
    SELECT (rule_value->>'days')::INTEGER INTO v_unaccounted_days
    FROM business_rules_config WHERE rule_name = 'material_unaccounted_threshold';
    
    RETURN QUERY
    WITH material_trends AS (
        SELECT
            dma.material_id,
            mc.material_name,
            AVG(dma.wastage_percentage) as avg_wastage,
            SUM(dma.unaccounted_value) as total_unaccounted,
            COUNT(CASE WHEN dma.alert_level IN ('warning', 'critical') THEN 1 END) as alert_days
        FROM derived_material_accountability dma
        JOIN material_catalog mc ON dma.material_id = mc.id
        WHERE dma.project_id = p_project_id
            AND (p_thekedaar_id IS NULL OR dma.thekedaar_id = p_thekedaar_id)
            AND dma.calculation_date >= CURRENT_DATE - p_days
        GROUP BY dma.material_id, mc.material_name
    )
    SELECT
        mt.material_name,
        ROUND(mt.avg_wastage, 2) as avg_wastage_pct,
        mt.total_unaccounted,
        mt.alert_days::INTEGER,
        CASE
            WHEN mt.alert_days >= v_unaccounted_days 
                THEN 'ESCALATE: Consistent leakage detected. Require daily photo evidence and supervisor inspection.'
            WHEN mt.avg_wastage > 15 
                THEN 'WARNING: High wastage rate. Review handling and storage procedures.'
            WHEN mt.total_unaccounted > 10000 
                THEN 'ALERT: Significant unaccounted value. Conduct material audit.'
            ELSE 'MONITOR: Continue tracking.'
        END as recommendation
    FROM material_trends mt
    WHERE mt.alert_days > 0 OR mt.avg_wastage > 10 OR mt.total_unaccounted > 5000
    ORDER BY mt.alert_days DESC, mt.total_unaccounted DESC;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- FUNCTION: Material Reconciliation Report
-- =====================================================

CREATE OR REPLACE FUNCTION generate_material_reconciliation_report(
    p_project_id UUID,
    p_start_date DATE,
    p_end_date DATE
)
RETURNS TABLE (
    material_name TEXT,
    total_issued DECIMAL,
    total_consumed DECIMAL,
    total_wastage DECIMAL,
    total_returned DECIMAL,
    total_unaccounted DECIMAL,
    wastage_pct DECIMAL,
    financial_impact DECIMAL,
    status TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        mc.material_name,
        SUM(dma.issued_quantity) as total_issued,
        SUM(dma.consumed_quantity) as total_consumed,
        SUM(dma.wastage_quantity) as total_wastage,
        SUM(dma.returned_quantity) as total_returned,
        SUM(dma.unaccounted_quantity) as total_unaccounted,
        CASE 
            WHEN SUM(dma.issued_quantity) > 0 
            THEN ROUND((SUM(dma.wastage_quantity) / SUM(dma.issued_quantity)) * 100, 2)
            ELSE 0
        END as wastage_pct,
        SUM(dma.wastage_value + dma.unaccounted_value) as financial_impact,
        CASE
            WHEN SUM(dma.wastage_value + dma.unaccounted_value) > 50000 THEN 'Critical'
            WHEN SUM(dma.wastage_value + dma.unaccounted_value) > 20000 THEN 'High'
            WHEN SUM(dma.wastage_value + dma.unaccounted_value) > 5000 THEN 'Medium'
            ELSE 'Low'
        END as status
    FROM derived_material_accountability dma
    JOIN material_catalog mc ON dma.material_id = mc.id
    WHERE dma.project_id = p_project_id
        AND dma.calculation_date BETWEEN p_start_date AND p_end_date
    GROUP BY mc.material_name, mc.id
    ORDER BY SUM(dma.wastage_value + dma.unaccounted_value) DESC;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- TRIGGER: Auto-calculate material accountability
-- =====================================================

CREATE OR REPLACE FUNCTION trigger_calculate_material_accountability()
RETURNS TRIGGER AS $$
BEGIN
    -- Recalculate accountability for the event date
    PERFORM calculate_material_accountability(
        NEW.project_id, 
        DATE(NEW.event_timestamp)
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER after_material_flow_insert
AFTER INSERT ON events_material_flow
FOR EACH ROW
EXECUTE FUNCTION trigger_calculate_material_accountability();

-- =====================================================
-- VIEW: Material Alerts Dashboard
-- =====================================================

CREATE OR REPLACE VIEW view_material_alerts AS
SELECT
    p.name as project_name,
    pz.zone_name,
    mc.material_name,
    t.name as thekedaar_name,
    dma.calculation_date,
    dma.wastage_percentage,
    dma.unaccounted_quantity,
    dma.wastage_value + dma.unaccounted_value as total_loss_value,
    dma.alert_level,
    dma.alert_reason,
    dma.requires_photo_evidence,
    dma.has_photo_evidence,
    CASE 
        WHEN dma.requires_photo_evidence AND NOT dma.has_photo_evidence 
        THEN 'Missing required photo evidence'
        ELSE 'Compliant'
    END as compliance_status
FROM derived_material_accountability dma
JOIN projects p ON dma.project_id = p.id
JOIN material_catalog mc ON dma.material_id = mc.id
LEFT JOIN project_zones pz ON dma.zone_id = pz.id
LEFT JOIN thekedaars t ON dma.thekedaar_id = t.id
WHERE dma.alert_level IN ('warning', 'critical')
ORDER BY dma.calculation_date DESC, dma.alert_level DESC;

-- =====================================================
-- TEST FUNCTION
-- =====================================================

CREATE OR REPLACE FUNCTION test_material_leakage_detection()
RETURNS TEXT AS $$
DECLARE
    v_test_project_id UUID;
    v_test_zone_id UUID;
    v_test_material_id UUID;
    v_test_thekedaar_id UUID;
    v_alert_count INTEGER;
BEGIN
    -- Create test data
    INSERT INTO projects (name, location, start_date, estimated_end_date)
    VALUES ('Test Material Project', 'Test Location', CURRENT_DATE, CURRENT_DATE + 30)
    RETURNING id INTO v_test_project_id;
    
    INSERT INTO project_zones (project_id, zone_name, zone_type)
    VALUES (v_test_project_id, 'Test Zone', 'structure')
    RETURNING id INTO v_test_zone_id;
    
    INSERT INTO material_catalog (material_name, material_code, unit, standard_rate)
    VALUES ('Test Cement', 'TEST-CEM-001', 'bag', 400)
    RETURNING id INTO v_test_material_id;
    
    INSERT INTO thekedaars (name, contact_number)
    VALUES ('Test Material Thekedaar', '8888888888')
    RETURNING id INTO v_test_thekedaar_id;
    
    -- Insert material flow events (high wastage scenario)
    INSERT INTO events_material_flow (
        event_id, project_id, zone_id, material_id, thekedaar_id,
        flow_type, quantity, unit, rate_per_unit, total_value, event_timestamp
    ) VALUES 
    ('test-mat-001', v_test_project_id, v_test_zone_id, v_test_material_id, v_test_thekedaar_id,
     'issue', 100, 'bag', 400, 40000, NOW()),
    ('test-mat-002', v_test_project_id, v_test_zone_id, v_test_material_id, v_test_thekedaar_id,
     'consumption', 70, 'bag', 400, 28000, NOW()),
    ('test-mat-003', v_test_project_id, v_test_zone_id, v_test_material_id, v_test_thekedaar_id,
     'wastage', 15, 'bag', 400, 6000, NOW()); -- 15% wastage should trigger alert
    
    -- Check if alert was generated
    SELECT COUNT(*) INTO v_alert_count
    FROM derived_material_accountability
    WHERE project_id = v_test_project_id
        AND alert_level IN ('warning', 'critical');
    
    -- Cleanup
    DELETE FROM projects WHERE id = v_test_project_id;
    DELETE FROM material_catalog WHERE id = v_test_material_id;
    
    IF v_alert_count > 0 THEN
        RETURN 'PASS: Material leakage detection working';
    ELSE
        RETURN 'FAIL: No alert generated for high wastage';
    END IF;
END;
$$ LANGUAGE plpgsql;

COMMENT ON TABLE derived_material_accountability IS 'Material flow tracking with wastage and leakage detection';
COMMENT ON FUNCTION calculate_material_accountability IS 'Calculate daily material accountability and detect leakage';
COMMENT ON FUNCTION detect_material_leakage_patterns IS 'Detect patterns of material leakage over time';
COMMENT ON FUNCTION generate_material_reconciliation_report IS 'Generate material reconciliation report for a period';
