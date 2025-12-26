-- SiteTrust Bharat - Billing Engine & Derivation Logic
-- Migration 004: Automated bill generation with audit trail

-- =====================================================
-- DERIVED TABLE: Bills
-- =====================================================

CREATE TABLE derived_bills (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bill_number TEXT UNIQUE NOT NULL,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    thekedaar_id UUID NOT NULL REFERENCES thekedaars(id) ON DELETE CASCADE,
    bill_type TEXT CHECK (bill_type IN ('weekly', 'monthly', 'milestone', 'final_settlement')) NOT NULL,
    bill_period_start DATE NOT NULL,
    bill_period_end DATE NOT NULL,
    
    -- Bill components
    labour_charges DECIMAL(12, 2) DEFAULT 0,
    material_charges DECIMAL(12, 2) DEFAULT 0,
    overtime_charges DECIMAL(12, 2) DEFAULT 0,
    bonus_amount DECIMAL(12, 2) DEFAULT 0,
    penalty_amount DECIMAL(12, 2) DEFAULT 0,
    
    -- Subtotal and deductions
    gross_amount DECIMAL(12, 2) NOT NULL,
    retention_percentage DECIMAL(5, 2) DEFAULT 10,
    retention_amount DECIMAL(12, 2) DEFAULT 0,
    tds_percentage DECIMAL(5, 2) DEFAULT 2,
    tds_amount DECIMAL(12, 2) DEFAULT 0,
    previous_balance DECIMAL(12, 2) DEFAULT 0,
    
    -- Net payable
    net_payable DECIMAL(12, 2) NOT NULL,
    
    -- Status and approval
    status TEXT CHECK (status IN ('draft', 'pending_approval', 'approved', 'paid', 'disputed')) DEFAULT 'draft',
    auto_approved BOOLEAN DEFAULT FALSE,
    approved_by UUID REFERENCES auth.users(id),
    approved_at TIMESTAMPTZ,
    paid_at TIMESTAMPTZ,
    
    -- Audit trail
    source_event_ids TEXT[], -- All events contributing to this bill
    labour_productivity_ids UUID[], -- References to derived_labour_productivity
    material_accountability_ids UUID[], -- References to derived_material_accountability
    
    -- Notes and attachments
    notes TEXT,
    dispute_reason TEXT,
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_bills_project ON derived_bills(project_id);
CREATE INDEX idx_bills_thekedaar ON derived_bills(thekedaar_id);
CREATE INDEX idx_bills_status ON derived_bills(status);
CREATE INDEX idx_bills_period ON derived_bills(bill_period_start, bill_period_end);

-- =====================================================
-- FUNCTION: Generate Bill Number
-- =====================================================

CREATE OR REPLACE FUNCTION generate_bill_number(
    p_project_id UUID,
    p_bill_type TEXT
)
RETURNS TEXT AS $$
DECLARE
    v_project_code TEXT;
    v_bill_count INTEGER;
    v_bill_number TEXT;
BEGIN
    -- Get project code (first 3 letters of project name)
    SELECT UPPER(SUBSTRING(name, 1, 3)) INTO v_project_code
    FROM projects WHERE id = p_project_id;
    
    -- Count existing bills for this project
    SELECT COUNT(*) INTO v_bill_count
    FROM derived_bills
    WHERE project_id = p_project_id;
    
    -- Generate bill number: PROJ-TYPE-YYYYMM-NNNN
    v_bill_number := v_project_code || '-' || 
                     UPPER(SUBSTRING(p_bill_type, 1, 3)) || '-' ||
                     TO_CHAR(NOW(), 'YYYYMM') || '-' ||
                     LPAD((v_bill_count + 1)::TEXT, 4, '0');
    
    RETURN v_bill_number;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- FUNCTION: Generate Thekedaar Bill
-- =====================================================

CREATE OR REPLACE FUNCTION generate_thekedaar_bill(
    p_project_id UUID,
    p_thekedaar_id UUID,
    p_start_date DATE,
    p_end_date DATE,
    p_bill_type TEXT DEFAULT 'weekly'
)
RETURNS UUID AS $$
DECLARE
    v_bill_id UUID;
    v_bill_number TEXT;
    v_labour_charges DECIMAL := 0;
    v_overtime_charges DECIMAL := 0;
    v_bonus DECIMAL := 0;
    v_penalty DECIMAL := 0;
    v_gross DECIMAL;
    v_retention_pct DECIMAL;
    v_retention_amt DECIMAL;
    v_tds_pct DECIMAL;
    v_tds_amt DECIMAL;
    v_previous_balance DECIMAL := 0;
    v_net_payable DECIMAL;
    v_auto_approve_threshold DECIMAL;
    v_auto_approved BOOLEAN := FALSE;
    v_labour_ids UUID[];
    v_event_ids TEXT[];
BEGIN
    -- Get business rules
    SELECT (rule_value->>'amount')::DECIMAL INTO v_auto_approve_threshold
    FROM business_rules_config WHERE rule_name = 'auto_approve_bill_threshold';
    
    SELECT (rule_value->>'percentage')::DECIMAL INTO v_tds_pct
    FROM business_rules_config WHERE rule_name = 'tds_percentage';
    
    -- Get thekedaar retention percentage
    SELECT retention_percentage INTO v_retention_pct
    FROM thekedaars WHERE id = p_thekedaar_id;
    
    -- Calculate labour charges
    SELECT 
        COALESCE(SUM(labour_cost), 0),
        COALESCE(SUM(overtime_cost), 0),
        COALESCE(SUM(bonus_amount), 0),
        COALESCE(SUM(penalty_amount), 0),
        ARRAY_AGG(id),
        ARRAY_AGG(source_event_ids)
    INTO 
        v_labour_charges,
        v_overtime_charges,
        v_bonus,
        v_penalty,
        v_labour_ids,
        v_event_ids
    FROM derived_labour_productivity
    WHERE project_id = p_project_id
        AND thekedaar_id = p_thekedaar_id
        AND calculation_date BETWEEN p_start_date AND p_end_date;
    
    -- Calculate gross amount
    v_gross := v_labour_charges + v_overtime_charges + v_bonus - v_penalty;
    
    -- Calculate retention
    v_retention_amt := v_gross * v_retention_pct / 100;
    
    -- Calculate TDS
    v_tds_amt := (v_gross - v_retention_amt) * v_tds_pct / 100;
    
    -- Get previous balance
    SELECT COALESCE(total_pending, 0) INTO v_previous_balance
    FROM thekedaars WHERE id = p_thekedaar_id;
    
    -- Calculate net payable
    v_net_payable := v_gross - v_retention_amt - v_tds_amt + v_previous_balance;
    
    -- Auto-approve if below threshold
    IF v_net_payable < v_auto_approve_threshold THEN
        v_auto_approved := TRUE;
    END IF;
    
    -- Generate bill number
    v_bill_number := generate_bill_number(p_project_id, p_bill_type);
    
    -- Insert bill
    INSERT INTO derived_bills (
        bill_number, project_id, thekedaar_id, bill_type,
        bill_period_start, bill_period_end,
        labour_charges, overtime_charges, bonus_amount, penalty_amount,
        gross_amount, retention_percentage, retention_amount,
        tds_percentage, tds_amount, previous_balance, net_payable,
        status, auto_approved,
        labour_productivity_ids, source_event_ids
    ) VALUES (
        v_bill_number, p_project_id, p_thekedaar_id, p_bill_type,
        p_start_date, p_end_date,
        v_labour_charges, v_overtime_charges, v_bonus, v_penalty,
        v_gross, v_retention_pct, v_retention_amt,
        v_tds_pct, v_tds_amt, v_previous_balance, v_net_payable,
        CASE WHEN v_auto_approved THEN 'approved' ELSE 'pending_approval' END,
        v_auto_approved,
        v_labour_ids, v_event_ids
    )
    RETURNING id INTO v_bill_id;
    
    -- Update thekedaar pending amount
    UPDATE thekedaars
    SET total_pending = v_net_payable,
        updated_at = NOW()
    WHERE id = p_thekedaar_id;
    
    -- Log to audit
    INSERT INTO audit_log (table_name, record_id, action, new_values)
    VALUES ('derived_bills', v_bill_id, 'INSERT', jsonb_build_object(
        'bill_number', v_bill_number,
        'net_payable', v_net_payable,
        'auto_approved', v_auto_approved
    ));
    
    RETURN v_bill_id;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- FUNCTION: Approve Bill
-- =====================================================

CREATE OR REPLACE FUNCTION approve_bill(
    p_bill_id UUID,
    p_approved_by UUID
)
RETURNS BOOLEAN AS $$
DECLARE
    v_current_status TEXT;
BEGIN
    -- Check current status
    SELECT status INTO v_current_status
    FROM derived_bills WHERE id = p_bill_id;
    
    IF v_current_status != 'pending_approval' THEN
        RAISE EXCEPTION 'Bill is not in pending_approval status';
    END IF;
    
    -- Update bill status
    UPDATE derived_bills
    SET 
        status = 'approved',
        approved_by = p_approved_by,
        approved_at = NOW(),
        updated_at = NOW()
    WHERE id = p_bill_id;
    
    -- Log to audit
    INSERT INTO audit_log (table_name, record_id, action, user_id, new_values)
    VALUES ('derived_bills', p_bill_id, 'UPDATE', p_approved_by, jsonb_build_object(
        'status', 'approved',
        'approved_at', NOW()
    ));
    
    RETURN TRUE;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- FUNCTION: Mark Bill as Paid
-- =====================================================

CREATE OR REPLACE FUNCTION mark_bill_paid(
    p_bill_id UUID,
    p_payment_reference TEXT DEFAULT NULL
)
RETURNS BOOLEAN AS $$
DECLARE
    v_thekedaar_id UUID;
    v_net_payable DECIMAL;
    v_current_status TEXT;
BEGIN
    -- Get bill details
    SELECT thekedaar_id, net_payable, status
    INTO v_thekedaar_id, v_net_payable, v_current_status
    FROM derived_bills WHERE id = p_bill_id;
    
    IF v_current_status != 'approved' THEN
        RAISE EXCEPTION 'Bill must be approved before marking as paid';
    END IF;
    
    -- Update bill status
    UPDATE derived_bills
    SET 
        status = 'paid',
        paid_at = NOW(),
        notes = COALESCE(notes || E'\n', '') || 'Payment ref: ' || COALESCE(p_payment_reference, 'N/A'),
        updated_at = NOW()
    WHERE id = p_bill_id;
    
    -- Update thekedaar totals
    UPDATE thekedaars
    SET 
        total_paid = total_paid + v_net_payable,
        total_pending = 0,
        updated_at = NOW()
    WHERE id = v_thekedaar_id;
    
    -- Log to audit
    INSERT INTO audit_log (table_name, record_id, action, new_values)
    VALUES ('derived_bills', p_bill_id, 'UPDATE', jsonb_build_object(
        'status', 'paid',
        'paid_at', NOW(),
        'payment_reference', p_payment_reference
    ));
    
    RETURN TRUE;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- FUNCTION: Calculate Bonus/Penalty
-- =====================================================

CREATE OR REPLACE FUNCTION calculate_task_bonus_penalty(
    p_task_id UUID,
    p_thekedaar_id UUID
)
RETURNS DECIMAL AS $$
DECLARE
    v_estimated_end DATE;
    v_actual_end DATE;
    v_task_value DECIMAL;
    v_days_diff INTEGER;
    v_bonus_pct DECIMAL;
    v_penalty_pct DECIMAL;
    v_amount DECIMAL := 0;
BEGIN
    -- Get business rules
    SELECT (rule_value->>'percentage')::DECIMAL INTO v_bonus_pct
    FROM business_rules_config WHERE rule_name = 'early_completion_bonus';
    
    SELECT (rule_value->>'percentage')::DECIMAL INTO v_penalty_pct
    FROM business_rules_config WHERE rule_name = 'delay_penalty_per_day';
    
    -- Get task details
    SELECT 
        pz.estimated_end_date,
        pz.actual_end_date,
        pt.rate_per_unit * pt.actual_quantity
    INTO v_estimated_end, v_actual_end, v_task_value
    FROM project_tasks pt
    JOIN project_zones pz ON pt.zone_id = pz.id
    WHERE pt.id = p_task_id;
    
    IF v_actual_end IS NULL THEN
        RETURN 0; -- Task not completed
    END IF;
    
    -- Calculate days difference
    v_days_diff := v_actual_end - v_estimated_end;
    
    IF v_days_diff < 0 THEN
        -- Early completion - bonus
        v_amount := v_task_value * v_bonus_pct / 100;
    ELSIF v_days_diff > 0 THEN
        -- Delayed completion - penalty
        v_amount := -(v_task_value * v_penalty_pct / 100 * v_days_diff);
    END IF;
    
    -- Update labour productivity records
    UPDATE derived_labour_productivity
    SET 
        bonus_amount = CASE WHEN v_amount > 0 THEN v_amount ELSE 0 END,
        penalty_amount = CASE WHEN v_amount < 0 THEN ABS(v_amount) ELSE 0 END
    WHERE task_id = p_task_id AND thekedaar_id = p_thekedaar_id;
    
    RETURN v_amount;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- VIEW: Bill Summary
-- =====================================================

CREATE OR REPLACE VIEW view_bill_summary AS
SELECT
    db.bill_number,
    p.name as project_name,
    t.name as thekedaar_name,
    db.bill_type,
    db.bill_period_start,
    db.bill_period_end,
    db.labour_charges,
    db.overtime_charges,
    db.bonus_amount,
    db.penalty_amount,
    db.gross_amount,
    db.retention_amount,
    db.tds_amount,
    db.net_payable,
    db.status,
    db.auto_approved,
    db.created_at,
    db.approved_at,
    db.paid_at,
    CASE 
        WHEN db.status = 'paid' THEN 0
        WHEN db.status = 'approved' THEN EXTRACT(DAY FROM NOW() - db.approved_at)
        ELSE EXTRACT(DAY FROM NOW() - db.created_at)
    END as days_pending
FROM derived_bills db
JOIN projects p ON db.project_id = p.id
JOIN thekedaars t ON db.thekedaar_id = t.id
ORDER BY db.created_at DESC;

-- =====================================================
-- VIEW: Thekedaar Payment Summary
-- =====================================================

CREATE OR REPLACE VIEW view_thekedaar_payment_summary AS
SELECT
    t.id as thekedaar_id,
    t.name as thekedaar_name,
    t.performance_score,
    COUNT(db.id) as total_bills,
    SUM(CASE WHEN db.status = 'paid' THEN db.net_payable ELSE 0 END) as total_paid,
    SUM(CASE WHEN db.status IN ('approved', 'pending_approval') THEN db.net_payable ELSE 0 END) as total_pending,
    SUM(db.retention_amount) as total_retention,
    AVG(CASE WHEN db.paid_at IS NOT NULL 
        THEN EXTRACT(DAY FROM db.paid_at - db.created_at) 
        ELSE NULL END) as avg_payment_days
FROM thekedaars t
LEFT JOIN derived_bills db ON t.id = db.thekedaar_id
GROUP BY t.id, t.name, t.performance_score
ORDER BY total_pending DESC;

-- =====================================================
-- TRIGGER: Update thekedaar totals on bill status change
-- =====================================================

CREATE OR REPLACE FUNCTION trigger_update_thekedaar_totals()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.status = 'paid' AND OLD.status != 'paid' THEN
        UPDATE thekedaars
        SET 
            total_paid = total_paid + NEW.net_payable,
            total_pending = GREATEST(0, total_pending - NEW.net_payable)
        WHERE id = NEW.thekedaar_id;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER after_bill_status_change
AFTER UPDATE OF status ON derived_bills
FOR EACH ROW
EXECUTE FUNCTION trigger_update_thekedaar_totals();

-- =====================================================
-- TEST FUNCTION
-- =====================================================

CREATE OR REPLACE FUNCTION test_bill_generation()
RETURNS TEXT AS $$
DECLARE
    v_test_project_id UUID;
    v_test_thekedaar_id UUID;
    v_test_labour_group_id UUID;
    v_test_task_id UUID;
    v_test_zone_id UUID;
    v_bill_id UUID;
    v_net_payable DECIMAL;
BEGIN
    -- Create test data
    INSERT INTO projects (name, location, start_date, estimated_end_date)
    VALUES ('Test Bill Project', 'Test Location', CURRENT_DATE - 7, CURRENT_DATE + 23)
    RETURNING id INTO v_test_project_id;
    
    INSERT INTO project_zones (project_id, zone_name, zone_type)
    VALUES (v_test_project_id, 'Test Zone', 'structure')
    RETURNING id INTO v_test_zone_id;
    
    INSERT INTO project_tasks (project_id, zone_id, task_name, unit, rate_per_unit, estimated_quantity)
    VALUES (v_test_project_id, v_test_zone_id, 'Test Task', 'per_day', 500, 10)
    RETURNING id INTO v_test_task_id;
    
    INSERT INTO thekedaars (name, contact_number, retention_percentage)
    VALUES ('Test Bill Thekedaar', '7777777777', 10)
    RETURNING id INTO v_test_thekedaar_id;
    
    INSERT INTO labour_groups (thekedaar_id, group_name)
    VALUES (v_test_thekedaar_id, 'Test Bill Group')
    RETURNING id INTO v_test_labour_group_id;
    
    -- Insert attendance to generate labour productivity
    INSERT INTO events_attendance (
        event_id, project_id, zone_id, task_id,
        labour_group_id, thekedaar_id, event_timestamp,
        attendance_date, number_of_workers, hours_worked
    ) VALUES (
        'test-bill-att-001', v_test_project_id, v_test_zone_id, v_test_task_id,
        v_test_labour_group_id, v_test_thekedaar_id, CURRENT_DATE - 5,
        CURRENT_DATE - 5, 5, 8
    );
    
    -- Generate bill
    v_bill_id := generate_thekedaar_bill(
        v_test_project_id,
        v_test_thekedaar_id,
        CURRENT_DATE - 7,
        CURRENT_DATE
    );
    
    -- Check if bill was created
    SELECT net_payable INTO v_net_payable
    FROM derived_bills WHERE id = v_bill_id;
    
    -- Cleanup
    DELETE FROM projects WHERE id = v_test_project_id;
    
    IF v_net_payable > 0 THEN
        RETURN 'PASS: Bill generation working, net payable: ₹' || v_net_payable;
    ELSE
        RETURN 'FAIL: Bill generated but net payable is 0';
    END IF;
END;
$$ LANGUAGE plpgsql;

COMMENT ON TABLE derived_bills IS 'Generated bills with complete audit trail to source events';
COMMENT ON FUNCTION generate_thekedaar_bill IS 'Generate bill for thekedaar for a given period';
COMMENT ON FUNCTION approve_bill IS 'Approve a pending bill';
COMMENT ON FUNCTION mark_bill_paid IS 'Mark an approved bill as paid';
COMMENT ON FUNCTION calculate_task_bonus_penalty IS 'Calculate bonus/penalty based on task completion timing';
