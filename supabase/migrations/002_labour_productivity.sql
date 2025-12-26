-- SiteTrust Bharat - Labour Productivity Calculations
-- Migration 002: Functions and views for labour metrics and incentives

-- =====================================================
-- DERIVED TABLE: Labour Productivity
-- =====================================================

CREATE TABLE derived_labour_productivity (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    zone_id UUID REFERENCES project_zones(id) ON DELETE SET NULL,
    task_id UUID REFERENCES project_tasks(id) ON DELETE SET NULL,
    thekedaar_id UUID NOT NULL REFERENCES thekedaars(id) ON DELETE CASCADE,
    labour_group_id UUID NOT NULL REFERENCES labour_groups(id) ON DELETE CASCADE,
    calculation_date DATE NOT NULL,
    
    -- Productivity metrics
    total_workers INTEGER NOT NULL,
    total_man_hours DECIMAL(10, 2) NOT NULL,
    regular_hours DECIMAL(10, 2) DEFAULT 0,
    overtime_hours DECIMAL(10, 2) DEFAULT 0,
    
    -- Task completion
    work_completed_quantity DECIMAL(10, 2),
    work_completed_percentage DECIMAL(5, 2),
    
    -- Efficiency metrics
    utilization_percentage DECIMAL(5, 2), -- Actual vs expected productivity
    idle_time_hours DECIMAL(10, 2) DEFAULT 0,
    idle_reason TEXT,
    
    -- Financial
    labour_cost DECIMAL(12, 2),
    overtime_cost DECIMAL(12, 2) DEFAULT 0,
    bonus_amount DECIMAL(12, 2) DEFAULT 0,
    penalty_amount DECIMAL(12, 2) DEFAULT 0,
    
    -- Audit trail
    source_event_ids TEXT[], -- Array of attendance event IDs
    calculated_at TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE(project_id, zone_id, task_id, thekedaar_id, labour_group_id, calculation_date)
);

CREATE INDEX idx_labour_prod_project ON derived_labour_productivity(project_id);
CREATE INDEX idx_labour_prod_date ON derived_labour_productivity(calculation_date);
CREATE INDEX idx_labour_prod_thekedaar ON derived_labour_productivity(thekedaar_id);

-- =====================================================
-- FUNCTION: Calculate Daily Labour Productivity
-- =====================================================

CREATE OR REPLACE FUNCTION calculate_labour_productivity(
    p_project_id UUID,
    p_calculation_date DATE
)
RETURNS TABLE (
    zone_name TEXT,
    task_name TEXT,
    thekedaar_name TEXT,
    total_man_hours DECIMAL,
    labour_cost DECIMAL,
    efficiency_percentage DECIMAL
) AS $$
DECLARE
    v_min_hours DECIMAL;
    v_overtime_multiplier DECIMAL;
BEGIN
    -- Get business rules
    SELECT (rule_value->>'hours')::DECIMAL INTO v_min_hours
    FROM business_rules_config WHERE rule_name = 'minimum_work_hours_for_full_day';
    
    SELECT (rule_value->>'multiplier')::DECIMAL INTO v_overtime_multiplier
    FROM business_rules_config WHERE rule_name = 'overtime_multiplier';
    
    -- Delete existing records for this date (recalculation)
    DELETE FROM derived_labour_productivity 
    WHERE project_id = p_project_id AND calculation_date = p_calculation_date;
    
    -- Calculate and insert productivity metrics
    INSERT INTO derived_labour_productivity (
        project_id, zone_id, task_id, thekedaar_id, labour_group_id,
        calculation_date, total_workers, total_man_hours,
        regular_hours, overtime_hours, labour_cost, overtime_cost,
        source_event_ids
    )
    SELECT
        ea.project_id,
        ea.zone_id,
        ea.task_id,
        ea.thekedaar_id,
        ea.labour_group_id,
        ea.attendance_date,
        SUM(ea.number_of_workers) as total_workers,
        SUM(ea.number_of_workers * ea.hours_worked) as total_man_hours,
        SUM(
            CASE 
                WHEN ea.hours_worked <= v_min_hours 
                THEN ea.number_of_workers * ea.hours_worked
                ELSE ea.number_of_workers * v_min_hours
            END
        ) as regular_hours,
        SUM(
            CASE 
                WHEN ea.hours_worked > v_min_hours 
                THEN ea.number_of_workers * (ea.hours_worked - v_min_hours)
                ELSE 0
            END
        ) as overtime_hours,
        SUM(
            CASE 
                WHEN ea.hours_worked <= v_min_hours 
                THEN ea.number_of_workers * ea.hours_worked * pt.rate_per_unit
                ELSE ea.number_of_workers * v_min_hours * pt.rate_per_unit
            END
        ) as labour_cost,
        SUM(
            CASE 
                WHEN ea.hours_worked > v_min_hours 
                THEN ea.number_of_workers * (ea.hours_worked - v_min_hours) * pt.rate_per_unit * v_overtime_multiplier
                ELSE 0
            END
        ) as overtime_cost,
        ARRAY_AGG(ea.event_id) as source_event_ids
    FROM events_attendance ea
    LEFT JOIN project_tasks pt ON ea.task_id = pt.id
    WHERE ea.project_id = p_project_id 
        AND ea.attendance_date = p_calculation_date
    GROUP BY 
        ea.project_id, ea.zone_id, ea.task_id, 
        ea.thekedaar_id, ea.labour_group_id, ea.attendance_date;
    
    -- Return summary
    RETURN QUERY
    SELECT
        pz.zone_name,
        pt.task_name,
        t.name as thekedaar_name,
        dlp.total_man_hours,
        dlp.labour_cost + COALESCE(dlp.overtime_cost, 0) as total_cost,
        dlp.utilization_percentage
    FROM derived_labour_productivity dlp
    LEFT JOIN project_zones pz ON dlp.zone_id = pz.id
    LEFT JOIN project_tasks pt ON dlp.task_id = pt.id
    LEFT JOIN thekedaars t ON dlp.thekedaar_id = t.id
    WHERE dlp.project_id = p_project_id 
        AND dlp.calculation_date = p_calculation_date
    ORDER BY pz.zone_name, pt.task_name;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- FUNCTION: Calculate Thekedaar Performance Score
-- =====================================================

CREATE OR REPLACE FUNCTION calculate_thekedaar_performance_score(
    p_thekedaar_id UUID,
    p_start_date DATE,
    p_end_date DATE
)
RETURNS DECIMAL AS $$
DECLARE
    v_score DECIMAL := 100.0;
    v_delay_penalty DECIMAL;
    v_material_wastage DECIMAL;
    v_attendance_compliance DECIMAL;
BEGIN
    -- Deduct for delays (max -30 points)
    SELECT COALESCE(SUM(penalty_amount) / 1000, 0) INTO v_delay_penalty
    FROM derived_labour_productivity
    WHERE thekedaar_id = p_thekedaar_id
        AND calculation_date BETWEEN p_start_date AND p_end_date;
    
    v_score := v_score - LEAST(v_delay_penalty, 30);
    
    -- Deduct for material wastage (max -20 points)
    SELECT COALESCE(
        SUM(
            CASE 
                WHEN wastage_percentage > 10 THEN (wastage_percentage - 10) * 2
                ELSE 0
            END
        ), 0
    ) INTO v_material_wastage
    FROM derived_material_accountability
    WHERE thekedaar_id = p_thekedaar_id
        AND calculation_date BETWEEN p_start_date AND p_end_date;
    
    v_score := v_score - LEAST(v_material_wastage, 20);
    
    -- Deduct for poor attendance compliance (max -10 points)
    -- (Attendance compliance = DPR submission rate)
    SELECT 100 - COALESCE(
        (COUNT(DISTINCT ea.attendance_date)::DECIMAL / 
         NULLIF(p_end_date - p_start_date + 1, 0) * 100), 0
    ) INTO v_attendance_compliance
    FROM events_attendance ea
    WHERE ea.thekedaar_id = p_thekedaar_id
        AND ea.attendance_date BETWEEN p_start_date AND p_end_date;
    
    v_score := v_score - (v_attendance_compliance * 0.1);
    
    -- Ensure score is between 0 and 100
    v_score := GREATEST(0, LEAST(100, v_score));
    
    -- Update thekedaar record
    UPDATE thekedaars 
    SET performance_score = v_score, updated_at = NOW()
    WHERE id = p_thekedaar_id;
    
    RETURN v_score;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- FUNCTION: Detect Idle Time
-- =====================================================

CREATE OR REPLACE FUNCTION detect_idle_time(
    p_project_id UUID,
    p_zone_id UUID,
    p_date DATE
)
RETURNS TABLE (
    zone_name TEXT,
    idle_hours DECIMAL,
    possible_reason TEXT
) AS $$
BEGIN
    RETURN QUERY
    WITH zone_attendance AS (
        SELECT 
            ea.zone_id,
            SUM(ea.number_of_workers * ea.hours_worked) as total_man_hours
        FROM events_attendance ea
        WHERE ea.project_id = p_project_id
            AND ea.zone_id = p_zone_id
            AND ea.attendance_date = p_date
        GROUP BY ea.zone_id
    ),
    zone_expected AS (
        SELECT
            pz.id as zone_id,
            pz.zone_name,
            -- Expected: at least 8 man-hours per active task
            COUNT(pt.id) * 8 as expected_man_hours
        FROM project_zones pz
        LEFT JOIN project_tasks pt ON pt.zone_id = pz.id
        WHERE pz.project_id = p_project_id
            AND pz.id = p_zone_id
            AND pt.actual_quantity < pt.estimated_quantity -- Task not complete
        GROUP BY pz.id, pz.zone_name
    )
    SELECT
        ze.zone_name,
        GREATEST(0, ze.expected_man_hours - COALESCE(za.total_man_hours, 0)) as idle_hours,
        CASE
            WHEN NOT EXISTS (
                SELECT 1 FROM events_material_flow emf
                WHERE emf.zone_id = p_zone_id 
                    AND emf.flow_type = 'issue'
                    AND DATE(emf.event_timestamp) = p_date
            ) THEN 'Material shortage'
            WHEN EXISTS (
                SELECT 1 FROM events_dpr ed
                WHERE ed.zone_id = p_zone_id
                    AND DATE(ed.event_timestamp) = p_date
                    AND ed.weather_condition IN ('heavy_rain', 'extreme_heat')
            ) THEN 'Weather delay'
            ELSE 'Labour shortage or dependency delay'
        END as possible_reason
    FROM zone_expected ze
    LEFT JOIN zone_attendance za ON ze.zone_id = za.zone_id
    WHERE ze.expected_man_hours > COALESCE(za.total_man_hours, 0);
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- FUNCTION: Calculate Task Completion Percentage
-- =====================================================

CREATE OR REPLACE FUNCTION update_task_completion(
    p_task_id UUID
)
RETURNS DECIMAL AS $$
DECLARE
    v_completion_pct DECIMAL;
    v_estimated_qty DECIMAL;
    v_actual_qty DECIMAL;
BEGIN
    SELECT estimated_quantity, actual_quantity 
    INTO v_estimated_qty, v_actual_qty
    FROM project_tasks
    WHERE id = p_task_id;
    
    IF v_estimated_qty > 0 THEN
        v_completion_pct := (v_actual_qty / v_estimated_qty) * 100;
    ELSE
        v_completion_pct := 0;
    END IF;
    
    -- Update derived productivity records
    UPDATE derived_labour_productivity
    SET work_completed_percentage = v_completion_pct
    WHERE task_id = p_task_id;
    
    RETURN v_completion_pct;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- TRIGGER: Auto-calculate productivity on attendance insert
-- =====================================================

CREATE OR REPLACE FUNCTION trigger_calculate_productivity()
RETURNS TRIGGER AS $$
BEGIN
    -- Recalculate productivity for the attendance date
    PERFORM calculate_labour_productivity(NEW.project_id, NEW.attendance_date);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER after_attendance_insert
AFTER INSERT ON events_attendance
FOR EACH ROW
EXECUTE FUNCTION trigger_calculate_productivity();

-- =====================================================
-- VIEW: Labour Utilization Summary
-- =====================================================

CREATE OR REPLACE VIEW view_labour_utilization AS
SELECT
    p.name as project_name,
    pz.zone_name,
    t.name as thekedaar_name,
    dlp.calculation_date,
    dlp.total_workers,
    dlp.total_man_hours,
    dlp.regular_hours,
    dlp.overtime_hours,
    dlp.labour_cost + COALESCE(dlp.overtime_cost, 0) as total_cost,
    dlp.utilization_percentage,
    dlp.idle_time_hours,
    dlp.idle_reason
FROM derived_labour_productivity dlp
JOIN projects p ON dlp.project_id = p.id
LEFT JOIN project_zones pz ON dlp.zone_id = pz.id
LEFT JOIN thekedaars t ON dlp.thekedaar_id = t.id
ORDER BY dlp.calculation_date DESC, p.name, pz.zone_name;

-- =====================================================
-- TEST FUNCTION
-- =====================================================

CREATE OR REPLACE FUNCTION test_labour_productivity_calculation()
RETURNS TEXT AS $$
DECLARE
    v_test_project_id UUID;
    v_test_zone_id UUID;
    v_test_task_id UUID;
    v_test_thekedaar_id UUID;
    v_test_labour_group_id UUID;
    v_result_count INTEGER;
BEGIN
    -- Create test data
    INSERT INTO projects (name, location, start_date, estimated_end_date)
    VALUES ('Test Project', 'Test Location', CURRENT_DATE, CURRENT_DATE + 30)
    RETURNING id INTO v_test_project_id;
    
    INSERT INTO project_zones (project_id, zone_name, zone_type)
    VALUES (v_test_project_id, 'Test Zone', 'structure')
    RETURNING id INTO v_test_zone_id;
    
    INSERT INTO project_tasks (project_id, zone_id, task_name, unit, rate_per_unit, estimated_quantity)
    VALUES (v_test_project_id, v_test_zone_id, 'Test Task', 'per_day', 500, 10)
    RETURNING id INTO v_test_task_id;
    
    INSERT INTO thekedaars (name, contact_number)
    VALUES ('Test Thekedaar', '9999999999')
    RETURNING id INTO v_test_thekedaar_id;
    
    INSERT INTO labour_groups (thekedaar_id, group_name)
    VALUES (v_test_thekedaar_id, 'Test Group')
    RETURNING id INTO v_test_labour_group_id;
    
    -- Insert test attendance
    INSERT INTO events_attendance (
        event_id, project_id, zone_id, task_id, 
        labour_group_id, thekedaar_id, event_timestamp,
        attendance_date, number_of_workers, hours_worked
    ) VALUES (
        'test-event-001', v_test_project_id, v_test_zone_id, v_test_task_id,
        v_test_labour_group_id, v_test_thekedaar_id, NOW(),
        CURRENT_DATE, 5, 9
    );
    
    -- Check if productivity was calculated
    SELECT COUNT(*) INTO v_result_count
    FROM derived_labour_productivity
    WHERE project_id = v_test_project_id;
    
    -- Cleanup
    DELETE FROM projects WHERE id = v_test_project_id;
    
    IF v_result_count > 0 THEN
        RETURN 'PASS: Labour productivity calculation working';
    ELSE
        RETURN 'FAIL: No productivity record created';
    END IF;
END;
$$ LANGUAGE plpgsql;

COMMENT ON TABLE derived_labour_productivity IS 'Daily labour productivity metrics with financial calculations';
COMMENT ON FUNCTION calculate_labour_productivity IS 'Calculate daily labour productivity for a project';
COMMENT ON FUNCTION calculate_thekedaar_performance_score IS 'Calculate performance score (0-100) for a thekedaar';
COMMENT ON FUNCTION detect_idle_time IS 'Detect idle time and suggest possible reasons';
