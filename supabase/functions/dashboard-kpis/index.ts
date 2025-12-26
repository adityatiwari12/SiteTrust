// SiteTrust Bharat - Dashboard KPIs Edge Function
// Real-time KPI calculations for owner and engineer dashboards

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    try {
        const supabaseClient = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_ANON_KEY') ?? '',
            {
                global: {
                    headers: { Authorization: req.headers.get('Authorization')! },
                },
            }
        )

        const {
            data: { user },
        } = await supabaseClient.auth.getUser()

        if (!user) {
            return new Response(JSON.stringify({ error: 'Unauthorized' }), {
                status: 401,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            })
        }

        const url = new URL(req.url)
        const dashboardType = url.searchParams.get('type') // 'owner' or 'engineer'
        const projectId = url.searchParams.get('project_id')
        const targetDate = url.searchParams.get('date') || new Date().toISOString().split('T')[0]

        if (!projectId) {
            return new Response(
                JSON.stringify({ error: 'project_id is required' }),
                {
                    status: 400,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                }
            )
        }

        // Verify user has access to project
        const { data: project } = await supabaseClient
            .from('projects')
            .select('id, engineer_id')
            .eq('id', projectId)
            .single()

        if (!project || project.engineer_id !== user.id) {
            return new Response(
                JSON.stringify({ error: 'Access denied to this project' }),
                {
                    status: 403,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                }
            )
        }

        let kpis

        if (dashboardType === 'owner') {
            // Get owner dashboard KPIs
            const { data, error } = await supabaseClient.rpc('get_owner_dashboard_kpis', {
                p_project_id: projectId,
            })

            if (error) {
                throw error
            }

            kpis = data
        } else if (dashboardType === 'engineer') {
            // Get engineer dashboard KPIs
            const { data, error } = await supabaseClient.rpc('get_engineer_dashboard_kpis', {
                p_project_id: projectId,
                p_target_date: targetDate,
            })

            if (error) {
                throw error
            }

            kpis = data
        } else {
            return new Response(
                JSON.stringify({ error: 'Invalid dashboard type. Use "owner" or "engineer"' }),
                {
                    status: 400,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                }
            )
        }

        return new Response(
            JSON.stringify({
                success: true,
                dashboard_type: dashboardType,
                project_id: projectId,
                kpis,
                generated_at: new Date().toISOString(),
            }),
            {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            }
        )
    } catch (error) {
        console.error('Dashboard KPIs error:', error)
        return new Response(
            JSON.stringify({
                error: error instanceof Error ? error.message : 'Internal server error',
            }),
            {
                status: 500,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            }
        )
    }
})
