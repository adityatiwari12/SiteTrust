-- SiteTrust Bharat - Owner Dashboard KPIs
-- Migration 006: Owner-level dashboard queries and views

-- =====================================================
-- FUNCTION: Get Owner Dashboard KPIs
-- =====================================================

CREATE OR REPLACE FUNCTION get_owner_dashboard_kpis(
    p_project_id UUID
)
RETURNS JSON AS $$
DECLARE
    v_result JSON;
BEGIN
    SELECT json_build_object(
        'financial', json_build_object(
            'total_project_cost', (
                SELECT json_build_object(
                    'estimated', p.total_estimated_cost,
                    'actual', COALESCE(SUM(db.gross_amount), 0),
                    'variance', p.total_estimated_cost - COALESCE(SUM(db.gross_amount), 0),
                    'variance_percentage', CASE 
                        WHEN p.total_estimated_cost > 0 
                        THEN ROUND(((p.total_estimated_cost - COALESCE(SUM(db.gross_amount), 0)) / p.total_estimated_cost) * 100, 2)
                        ELSE 0 
                    END
                )
                FROM projects p
                LEFT JOIN derived_bills db ON p.id = db.project_id
                WHERE p.id = p_project_id
                GROUP BY p.id, p.total_estimated_cost
            ),
            'pending_payments', (
                SELECT json_build_object(
                    'total_amount', COALESCE(SUM(net_payable), 0),
                    'by_thekedaar', json_agg(json_build_object(
                        'thekedaar_name', t.name,
                        'amount', db.net_payable,
                        'bill_count', COUNT(db.id)
                    ))
                )
                FROM derived_bills db
                JOIN thekedaars t ON db.thekedaar_id = t.id
                WHERE db.project_id = p_project_id 
                    AND db.status IN ('approved', 'pending_approval')
                GROUP BY t.name, db.net_payable
            ),
            'material_leakage', (
                SELECT json_build_object(
                    'total_wastage_value', COALESCE(SUM(wastage_value), 0),
                    'total_unaccounted_value', COALESCE(SUM(unaccounted_value), 0),
                    'total_leakage', COALESCE(SUM(wastage_value + unaccounted_value), 0),
                    'leakage_percentage', CASE 
                        WHEN SUM(issued_value) > 0 
                        THEN ROUND((SUM(wastage_value + unaccounted_value) / SUM(issued_value)) * 100, 2)
                        ELSE 0 
                    END
                )
                FROM derived_material_accountability
                WHERE project_id = p_project_id
            ),
            'delay_impact', (
                SELECT json_build_object(
                    'total_penalty', COALESCE(SUM(penalty_amount), 0),
                    'total_bonus', COALESCE(SUM(bonus_amount), 0),
                    'net_adjustment', COALESCE(SUM(bonus_amount - penalty_amount), 0)
                )
                FROM derived_bills
                WHERE project_id = p_project_id
            )
        ),
        'progress', json_build_object(
            'overall_completion', (
                SELECT ROUND(AVG(
                    CASE 
                        WHEN pt.estimated_quantity > 0 
                        THEN (pt.actual_quantity / pt.estimated_quantity) * 100
                        ELSE 0 
                    END
                ), 2)
                FROM project_tasks pt
                WHERE pt.project_id = p_project_id
            ),
            'zone_status', (
                SELECT json_agg(json_build_object(
                    'zone_name', pz.zone_name,
                    'status', CASE 
                        WHEN pz.actual_end_date IS NOT NULL THEN 'completed'
                        WHEN CURRENT_DATE > pz.estimated_end_date THEN 'delayed'
                        WHEN CURRENT_DATE >= pz.start_date THEN 'in_progress'
                        ELSE 'not_started'
                    END,
                    'completion_percentage', (
                        SELECT ROUND(AVG(
                            CASE 
                                WHEN pt.estimated_quantity > 0 
                                THEN (pt.actual_quantity / pt.estimated_quantity) * 100
                                ELSE 0 
                            END
                        ), 2)
                        FROM project_tasks pt
                        WHERE pt.zone_id = pz.id
                    ),
                    'delay_days', CASE 
                        WHEN pz.actual_end_date IS NOT NULL 
                        THEN GREATEST(0, pz.actual_end_date - pz.estimated_end_date)
                        ELSE GREATEST(0, CURRENT_DATE - pz.estimated_end_date)
                    END
                ))
                FROM project_zones pz
                WHERE pz.project_id = p_project_id
            ),
            'critical_delays', (
                SELECT COUNT(*)
                FROM derived_delays
                WHERE project_id = p_project_id 
                    AND is_resolved = FALSE
                    AND current_delay_days > 7
            ),
            'projected_completion', (
                SELECT json_build_object(
                    'original_date', p.estimated_end_date,
                    'projected_date', p.estimated_end_date + COALESCE(
                        (SELECT MAX(current_delay_days) FROM derived_delays WHERE project_id = p.id AND is_resolved = FALSE),
                        0
                    ),
                    'delay_days', COALESCE(
                        (SELECT MAX(current_delay_days) FROM derived_delays WHERE project_id = p.id AND is_resolved = FALSE),
                        0
                    )
                )
                FROM projects p
                WHERE p.id = p_project_id
            )
        ),
        'accountability', json_build_object(
            'thekedaar_performance', (
                SELECT json_agg(json_build_object(
                    'name', t.name,
                    'performance_score', ROUND(t.performance_score, 2),
                    'total_paid', t.total_paid,
                    'total_pending', t.total_pending,
                    'rating', CASE 
                        WHEN t.performance_score >= 90 THEN 'excellent'
                        WHEN t.performance_score >= 75 THEN 'good'
                        WHEN t.performance_score >= 60 THEN 'average'
                        ELSE 'poor'
                    END
                ))
                FROM thekedaars t
                WHERE EXISTS (
                    SELECT 1 FROM derived_bills db 
                    WHERE db.thekedaar_id = t.id AND db.project_id = p_project_id
                )
            ),
            'material_wastage_by_zone', (
                SELECT json_agg(json_build_object(
                    'zone_name', pz.zone_name,
                    'wastage_value', COALESCE(SUM(dma.wastage_value), 0),
                    'wastage_percentage', CASE 
                        WHEN SUM(dma.issued_value) > 0 
                        THEN ROUND((SUM(dma.wastage_value) / SUM(dma.issued_value)) * 100, 2)
                        ELSE 0 
                    END
                ))
                FROM project_zones pz
                LEFT JOIN derived_material_accountability dma ON pz.id = dma.zone_id
                WHERE pz.project_id = p_project_id
                GROUP BY pz.id, pz.zone_name
            ),
            'delay_breakdown', (
                SELECT json_agg(json_build_object(
                    'category', delay_category,
                    'count', COUNT(*),
                    'total_days', SUM(current_delay_days),
                    'financial_impact', SUM(total_financial_impact),
                    'responsible_party', responsible_party
                ))
                FROM derived_delays
                WHERE project_id = p_project_id AND is_resolved = FALSE
                GROUP BY delay_category, responsible_party
            ),
            'photo_compliance', (
                SELECT json_build_object(
                    'total_dpr_days', COUNT(DISTINCT DATE(event_timestamp)),
                    'days_with_photos', COUNT(DISTINCT DATE(event_timestamp)) FILTER (
                        WHERE ARRAY_LENGTH(photo_urls, 1) > 0
                    ),
                    'compliance_rate', ROUND(
                        (COUNT(DISTINCT DATE(event_timestamp)) FILTER (WHERE ARRAY_LENGTH(photo_urls, 1) > 0)::DECIMAL / 
                         NULLIF(COUNT(DISTINCT DATE(event_timestamp)), 0)) * 100, 2
                    )
                )
                FROM events_dpr
                WHERE project_id = p_project_id
            )
        )
    ) INTO v_result;
    
    RETURN v_result;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- VIEW: Owner Executive Summary
-- =====================================================

CREATE OR REPLACE VIEW view_owner_executive_summary AS
SELECT
    p.id as project_id,
    p.name as project_name,
    p.status,
    p.start_date,
    p.estimated_end_date,
    
    -- Financial summary
    p.total_estimated_cost,
    COALESCE(SUM(db.gross_amount), 0) as actual_cost,
    p.total_estimated_cost - COALESCE(SUM(db.gross_amount), 0) as cost_variance,
    COALESCE(SUM(db.net_payable) FILTER (WHERE db.status IN ('approved', 'pending_approval')), 0) as pending_payments,
    
    -- Progress summary
    (
        SELECT ROUND(AVG(
            CASE WHEN pt.estimated_quantity > 0 
            THEN (pt.actual_quantity / pt.estimated_quantity) * 100
            ELSE 0 END
        ), 2)
        FROM project_tasks pt
        WHERE pt.project_id = p.id
    ) as overall_completion_percentage,
    
    -- Delay summary
    (
        SELECT COUNT(*) 
        FROM derived_delays dd 
        WHERE dd.project_id = p.id AND dd.is_resolved = FALSE
    ) as active_delays,
    
    (
        SELECT COALESCE(SUM(total_financial_impact), 0)
        FROM derived_delays dd
        WHERE dd.project_id = p.id AND dd.is_resolved = FALSE
    ) as delay_financial_impact,
    
    -- Material leakage
    (
        SELECT COALESCE(SUM(wastage_value + unaccounted_value), 0)
        FROM derived_material_accountability dma
        WHERE dma.project_id = p.id
    ) as total_material_leakage,
    
    -- Top performing thekedaar
    (
        SELECT t.name
        FROM thekedaars t
        WHERE EXISTS (
            SELECT 1 FROM derived_bills db 
            WHERE db.thekedaar_id = t.id AND db.project_id = p.id
        )
        ORDER BY t.performance_score DESC
        LIMIT 1
    ) as top_thekedaar

FROM projects p
LEFT JOIN derived_bills db ON p.id = db.project_id
GROUP BY p.id, p.name, p.status, p.start_date, p.estimated_end_date, p.total_estimated_cost;

COMMENT ON FUNCTION get_owner_dashboard_kpis IS 'Comprehensive KPIs for owner dashboard - financial, progress, and accountability metrics';
COMMENT ON VIEW view_owner_executive_summary IS 'Executive summary view for owners - high-level project status';
