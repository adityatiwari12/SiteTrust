// SiteTrust Bharat - Generate Bill Edge Function
// On-demand bill generation for thekedaars

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface GenerateBillRequest {
    project_id: string
    thekedaar_id: string
    start_date: string
    end_date: string
    bill_type?: 'weekly' | 'monthly' | 'milestone' | 'final_settlement'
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

        const billRequest: GenerateBillRequest = await req.json()
        const { project_id, thekedaar_id, start_date, end_date, bill_type = 'weekly' } = billRequest

        // Validate inputs
        if (!project_id || !thekedaar_id || !start_date || !end_date) {
            return new Response(
                JSON.stringify({ error: 'Missing required fields' }),
                {
                    status: 400,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                }
            )
        }

        // Check if user has access to this project
        const { data: project } = await supabaseClient
            .from('projects')
            .select('id, engineer_id')
            .eq('id', project_id)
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

        // Call PostgreSQL function to generate bill
        const { data: billId, error: billError } = await supabaseClient.rpc(
            'generate_thekedaar_bill',
            {
                p_project_id: project_id,
                p_thekedaar_id: thekedaar_id,
                p_start_date: start_date,
                p_end_date: end_date,
                p_bill_type: bill_type,
            }
        )

        if (billError) {
            console.error('Bill generation error:', billError)
            return new Response(
                JSON.stringify({ error: billError.message }),
                {
                    status: 500,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                }
            )
        }

        // Fetch the generated bill
        const { data: bill, error: fetchError } = await supabaseClient
            .from('derived_bills')
            .select(`
        *,
        thekedaars (name, contact_number, gstin),
        projects (name, location)
      `)
            .eq('id', billId)
            .single()

        if (fetchError) {
            console.error('Bill fetch error:', fetchError)
            return new Response(
                JSON.stringify({ error: 'Bill generated but failed to fetch details' }),
                {
                    status: 500,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                }
            )
        }

        return new Response(
            JSON.stringify({
                success: true,
                bill_id: billId,
                bill,
            }),
            {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            }
        )
    } catch (error) {
        console.error('Generate bill error:', error)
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
