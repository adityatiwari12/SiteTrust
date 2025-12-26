-- SiteTrust Bharat - Engineer Dashboard KPIs
-- Migration 007: Engineer-level operational dashboard

-- =====================================================
-- FUNCTION: Get Engineer Dashboard KPIs
-- =====================================================

CREATE OR REPLACE FUNCTION get_engineer_dashboard_kpis(
    p_project_id UUID,
    p_target_date DATE DEFAULT CURRENT_DATE
)
RETURNS JSON AS $$
DECLARE
    v_result JSON;
BEGIN
    SELECT json_build_object(
        'daily_operations', json_build_object(
            'today_attendance', (
                SELECT json_build_object(
                    'total_workers', COALESCE(SUM(number_of_workers), 0),
                    'total_man_hours', COALESCE(SUM(number_of_workers * hours_worked), 0),
                    'by_zone', json_agg(json_build_object(
                        'zone_name', pz.zone_name,
                        'workers', SUM(ea.number_of_workers),
                        'hours', SUM(ea.number_of_workers * ea.hours_worked)
                    ))
                )
                FROM events_attendance ea
                LEFT JOIN project_zones pz ON ea.zone_id = pz.id
                WHERE ea.project_id = p_project_id 
                    AND ea.attendance_date = p_target_date
                GROUP BY pz.zone_name
            ),
            'active_labour_groups', (
                SELECT json_agg(json_build_object(
                    'zone_name', pz.zone_name,
                    'thekedaar_name', t.name,
                    'group_name', lg.group_name,
                    'workers_today', ea.number_of_workers,
                    'task_name', pt.task_name
                ))
                FROM events_attendance ea
                JOIN labour_groups lg ON ea.labour_group_id = lg.id
                JOIN thekedaars t ON ea.thekedaar_id = t.id
                LEFT JOIN project_zones pz ON ea.zone_id = pz.id
                LEFT JOIN project_tasks pt ON ea.task_id = pt.id
                WHERE ea.project_id = p_project_id 
                    AND ea.attendance_date = p_target_date
            ),
            'material_activity_today', (
                SELECT json_build_object(
                    'issued', COALESCE(SUM(quantity) FILTER (WHERE flow_type = 'issue'), 0),
                    'consumed', COALESCE(SUM(quantity) FILTER (WHERE flow_type = 'consumption'), 0),
                    'wastage', COALESCE(SUM(quantity) FILTER (WHERE flow_type = 'wastage'), 0),
                    'by_material', json_agg(json_build_object(
                        'material_name', mc.material_name,
                        'issued', COALESCE(SUM(emf.quantity) FILTER (WHERE emf.flow_type = 'issue'), 0),
                        'consumed', COALESCE(SUM(emf.quantity) FILTER (WHERE emf.flow_type = 'consumption'), 0)
                    ))
                )
                FROM events_material_flow emf
                JOIN material_catalog mc ON emf.material_id = mc.id
                WHERE emf.project_id = p_project_id 
                    AND DATE(emf.event_timestamp) = p_target_date
                GROUP BY mc.material_name
            ),
            'pending_approvals', (
                SELECT json_build_object(
                    'bill_count', COUNT(*),
                    'total_amount', COALESCE(SUM(net_payable), 0)
                )
                FROM derived_bills
                WHERE project_id = p_project_id 
                    AND status = 'pending_approval'
            )
        ),
        'quality_compliance', json_build_object(
            'dpr_submission', (
                SELECT json_build_object(
                    'expected_days', p_target_date - p.start_date + 1,
                    'submitted_days', COUNT(DISTINCT DATE(ed.event_timestamp)),
                    'submission_rate', ROUND(
                        (COUNT(DISTINCT DATE(ed.event_timestamp))::DECIMAL / 
                         NULLIF(p_target_date - p.start_date + 1, 0)) * 100, 2
                    ),
                    'target', 100
                )
                FROM projects p
                LEFT JOIN events_dpr ed ON p.id = ed.project_id
                WHERE p.id = p_project_id
                GROUP BY p.id, p.start_date
            ),
            'photo_evidence_coverage', (
                SELECT json_build_object(
                    'total_dpr_entries', COUNT(*),
                    'entries_with_photos', COUNT(*) FILTER (WHERE ARRAY_LENGTH(photo_urls, 1) > 0),
                    'coverage_percentage', ROUND(
                        (COUNT(*) FILTER (WHERE ARRAY_LENGTH(photo_urls, 1) > 0)::DECIMAL / 
                         NULLIF(COUNT(*), 0)) * 100, 2
                    )
                )
                FROM events_dpr
                WHERE project_id = p_project_id
                    AND DATE(event_timestamp) >= p_target_date - 7
            ),
            'wastage_alerts', (
                SELECT json_agg(json_build_object(
                    'material_name', mc.material_name,
                    'zone_name', pz.zone_name,
                    'wastage_percentage', dma.wastage_percentage,
                    'alert_level', dma.alert_level,
                    'alert_reason', dma.alert_reason,
                    'requires_action', dma.requires_photo_evidence AND NOT dma.has_photo_evidence
                ))
                FROM derived_material_accountability dma
                JOIN material_catalog mc ON dma.material_id = mc.id
                LEFT JOIN project_zones pz ON dma.zone_id = pz.id
                WHERE dma.project_id = p_project_id
                    AND dma.alert_level IN ('warning', 'critical')
                    AND dma.calculation_date >= p_target_date - 7
            ),
            'unaccounted_material_alerts', (
                SELECT json_agg(json_build_object(
                    'material_name', mc.material_name,
                    'zone_name', pz.zone_name,
                    'unaccounted_quantity', dma.unaccounted_quantity,
                    'unaccounted_value', dma.unaccounted_value,
                    'days_unaccounted', p_target_date - dma.calculation_date
                ))
                FROM derived_material_accountability dma
                JOIN material_catalog mc ON dma.material_id = mc.id
                LEFT JOIN project_zones pz ON dma.zone_id = pz.id
                WHERE dma.project_id = p_project_id
                    AND dma.unaccounted_quantity > 0
                    AND dma.calculation_date >= p_target_date - 3
            )
        ),
        'planning', json_build_object(
            'next_7_days_labour_requirement', (
                SELECT json_agg(json_build_object(
                    'zone_name', pz.zone_name,
                    'task_name', pt.task_name,
                    'estimated_man_hours', (pt.estimated_quantity - pt.actual_quantity) * 8,
                    'thekedaar_assigned', t.name
                ))
                FROM project_tasks pt
                JOIN project_zones pz ON pt.zone_id = pz.id
                LEFT JOIN derived_labour_productivity dlp ON pt.id = dlp.task_id
                LEFT JOIN thekedaars t ON dlp.thekedaar_id = t.id
                WHERE pt.project_id = p_project_id
                    AND pt.actual_quantity < pt.estimated_quantity
                    AND pz.estimated_end_date BETWEEN p_target_date AND p_target_date + 7
                GROUP BY pz.zone_name, pt.task_name, pt.estimated_quantity, pt.actual_quantity, t.name
            ),
            'material_procurement_needed', (
                SELECT json_agg(json_build_object(
                    'material_name', mc.material_name,
                    'zone_name', pz.zone_name,
                    'current_stock', COALESCE(
                        (SELECT SUM(quantity) FILTER (WHERE flow_type = 'issue') - 
                                SUM(quantity) FILTER (WHERE flow_type = 'consumption')
                         FROM events_material_flow emf2
                         WHERE emf2.material_id = mc.id AND emf2.zone_id = pz.id), 0
                    ),
                    'estimated_requirement', pt.estimated_quantity - pt.actual_quantity,
                    'procurement_urgency', CASE 
                        WHEN pz.estimated_end_date <= p_target_date + 3 THEN 'urgent'
                        WHEN pz.estimated_end_date <= p_target_date + 7 THEN 'high'
                        ELSE 'normal'
                    END
                ))
                FROM project_tasks pt
                JOIN project_zones pz ON pt.zone_id = pz.id
                CROSS JOIN material_catalog mc
                WHERE pt.project_id = p_project_id
                    AND pt.actual_quantity < pt.estimated_quantity
                    AND pz.estimated_end_date BETWEEN p_target_date AND p_target_date + 14
            ),
            'task_dependencies_blockers', (
                SELECT json_agg(json_build_object(
                    'task_name', pt.task_name,
                    'zone_name', pz.zone_name,
                    'blocked_by', (
                        SELECT json_agg(pt2.task_name)
                        FROM project_tasks pt2
                        WHERE pt2.id = ANY(pt.dependencies)
                            AND pt2.actual_quantity < pt2.estimated_quantity
                    ),
                    'estimated_start', pz.start_date
                ))
                FROM project_tasks pt
                JOIN project_zones pz ON pt.zone_id = pz.id
                WHERE pt.project_id = p_project_id
                    AND pt.dependencies IS NOT NULL
                    AND ARRAY_LENGTH(pt.dependencies, 1) > 0
                    AND EXISTS (
                        SELECT 1 FROM project_tasks pt2
                        WHERE pt2.id = ANY(pt.dependencies)
                            AND pt2.actual_quantity < pt2.estimated_quantity
                    )
            ),
            'weather_forecast_impact', (
                SELECT json_build_object(
                    'recent_weather_delays', COUNT(*),
                    'affected_zones', json_agg(DISTINCT pz.zone_name)
                )
                FROM events_dpr ed
                JOIN project_zones pz ON ed.zone_id = pz.id
                WHERE ed.project_id = p_project_id
                    AND ed.weather_condition IN ('heavy_rain', 'extreme_heat', 'storm')
                    AND DATE(ed.event_timestamp) >= p_target_date - 7
                GROUP BY ed.project_id
            )
        ),
        'alerts_summary', json_build_object(
            'critical_count', (
                SELECT COUNT(*) FROM derived_material_accountability
                WHERE project_id = p_project_id 
                    AND alert_level = 'critical'
                    AND calculation_date >= p_target_date - 7
            ) + (
                SELECT COUNT(*) FROM derived_delays
                WHERE project_id = p_project_id 
                    AND is_resolved = FALSE
                    AND current_delay_days > 7
            ),
            'warning_count', (
                SELECT COUNT(*) FROM derived_material_accountability
                WHERE project_id = p_project_id 
                    AND alert_level = 'warning'
                    AND calculation_date >= p_target_date - 7
            )
        )
    ) INTO v_result;
    
    RETURN v_result;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- VIEW: Engineer Daily Operations
-- =====================================================

CREATE OR REPLACE VIEW view_engineer_daily_operations AS
SELECT
    p.id as project_id,
    p.name as project_name,
    CURRENT_DATE as operation_date,
    
    -- Today's attendance
    (
        SELECT COALESCE(SUM(number_of_workers), 0)
        FROM events_attendance ea
        WHERE ea.project_id = p.id AND ea.attendance_date = CURRENT_DATE
    ) as workers_today,
    
    (
        SELECT COALESCE(SUM(number_of_workers * hours_worked), 0)
        FROM events_attendance ea
        WHERE ea.project_id = p.id AND ea.attendance_date = CURRENT_DATE
    ) as man_hours_today,
    
    -- Material activity
    (
        SELECT COUNT(*)
        FROM events_material_flow emf
        WHERE emf.project_id = p.id 
            AND DATE(emf.event_timestamp) = CURRENT_DATE
            AND emf.flow_type = 'issue'
    ) as materials_issued_today,
    
    -- Alerts requiring action
    (
        SELECT COUNT(*)
        FROM derived_material_accountability dma
        WHERE dma.project_id = p.id
            AND dma.alert_level IN ('warning', 'critical')
            AND dma.calculation_date = CURRENT_DATE
    ) as material_alerts_today,
    
    -- DPR submission status
    (
        SELECT COUNT(DISTINCT zone_id)
        FROM events_dpr ed
        WHERE ed.project_id = p.id 
            AND DATE(ed.event_timestamp) = CURRENT_DATE
    ) as zones_with_dpr_today,
    
    (
        SELECT COUNT(*)
        FROM project_zones pz
        WHERE pz.project_id = p.id 
            AND pz.actual_end_date IS NULL
    ) as total_active_zones

FROM projects p
WHERE p.status = 'active';

COMMENT ON FUNCTION get_engineer_dashboard_kpis IS 'Operational KPIs for engineers - daily operations, compliance, and planning';
COMMENT ON VIEW view_engineer_daily_operations IS 'Daily operations summary for engineers - attendance, materials, alerts';
