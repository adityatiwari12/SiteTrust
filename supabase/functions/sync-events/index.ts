// SiteTrust Bharat - Event Sync Edge Function
// Handles offline batch sync from mobile clients

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface SyncEvent {
    event_type: 'dpr' | 'attendance' | 'material_flow'
    event_id: string
    timestamp: string
    data: Record<string, any>
}

interface SyncRequest {
    sync_batch_id: string
    device_id: string
    events: SyncEvent[]
}

interface SyncResponse {
    accepted: string[]
    rejected: Array<{
        event_id: string
        reason: string
    }>
    conflicts: Array<{
        event_id: string
        conflict_type: string
        resolution: string
    }>
}

serve(async (req) => {
    // Handle CORS preflight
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

        // Get user from auth token
        const {
            data: { user },
        } = await supabaseClient.auth.getUser()

        if (!user) {
            return new Response(JSON.stringify({ error: 'Unauthorized' }), {
                status: 401,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            })
        }

        const syncRequest: SyncRequest = await req.json()
        const { sync_batch_id, device_id, events } = syncRequest

        const response: SyncResponse = {
            accepted: [],
            rejected: [],
            conflicts: [],
        }

        // Log sync batch
        const { error: logError } = await supabaseClient
            .from('events_sync_log')
            .insert({
                sync_batch_id,
                device_id,
                user_id: user.id,
                events_count: events.length,
                status: 'processing',
            })

        if (logError) {
            console.error('Failed to log sync batch:', logError)
        }

        // Process each event
        for (const event of events) {
            try {
                // Check for duplicate event_id
                const { data: existing } = await supabaseClient
                    .from(`events_${event.event_type}`)
                    .select('event_id')
                    .eq('event_id', event.event_id)
                    .single()

                if (existing) {
                    response.rejected.push({
                        event_id: event.event_id,
                        reason: 'Duplicate event_id',
                    })
                    continue
                }

                // Validate event data based on type
                const validationResult = validateEvent(event)
                if (!validationResult.valid) {
                    response.rejected.push({
                        event_id: event.event_id,
                        reason: validationResult.reason || 'Invalid event data',
                    })
                    continue
                }

                // Insert event into appropriate table
                const { error: insertError } = await supabaseClient
                    .from(`events_${event.event_type}`)
                    .insert({
                        event_id: event.event_id,
                        ...event.data,
                        event_timestamp: event.timestamp,
                        sync_batch_id,
                        device_id,
                        recorded_by: user.id,
                    })

                if (insertError) {
                    console.error(`Failed to insert ${event.event_type} event:`, insertError)
                    response.rejected.push({
                        event_id: event.event_id,
                        reason: insertError.message,
                    })
                } else {
                    response.accepted.push(event.event_id)
                }
            } catch (error) {
                console.error(`Error processing event ${event.event_id}:`, error)
                response.rejected.push({
                    event_id: event.event_id,
                    reason: error instanceof Error ? error.message : 'Unknown error',
                })
            }
        }

        // Update sync log
        await supabaseClient
            .from('events_sync_log')
            .update({
                accepted_count: response.accepted.length,
                rejected_count: response.rejected.length,
                status: response.rejected.length === 0 ? 'completed' : 'partial',
            })
            .eq('sync_batch_id', sync_batch_id)

        return new Response(JSON.stringify(response), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
    } catch (error) {
        console.error('Sync error:', error)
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

function validateEvent(event: SyncEvent): { valid: boolean; reason?: string } {
    // Basic validation
    if (!event.event_id || !event.timestamp) {
        return { valid: false, reason: 'Missing required fields: event_id or timestamp' }
    }

    // Type-specific validation
    switch (event.event_type) {
        case 'dpr':
            if (!event.data.project_id || !event.data.description) {
                return { valid: false, reason: 'DPR missing project_id or description' }
            }
            // Validate GPS if provided
            if (event.data.gps_location) {
                const gps = event.data.gps_location
                if (!gps.coordinates || gps.coordinates.length !== 2) {
                    return { valid: false, reason: 'Invalid GPS coordinates format' }
                }
            }
            break

        case 'attendance':
            if (
                !event.data.project_id ||
                !event.data.labour_group_id ||
                !event.data.thekedaar_id ||
                !event.data.number_of_workers ||
                !event.data.hours_worked ||
                !event.data.attendance_date
            ) {
                return { valid: false, reason: 'Attendance missing required fields' }
            }
            if (event.data.number_of_workers <= 0 || event.data.hours_worked <= 0) {
                return { valid: false, reason: 'Invalid worker count or hours' }
            }
            break

        case 'material_flow':
            if (
                !event.data.project_id ||
                !event.data.material_id ||
                !event.data.flow_type ||
                !event.data.quantity
            ) {
                return { valid: false, reason: 'Material flow missing required fields' }
            }
            if (!['issue', 'acceptance', 'consumption', 'wastage', 'return'].includes(event.data.flow_type)) {
                return { valid: false, reason: 'Invalid flow_type' }
            }
            break

        default:
            return { valid: false, reason: 'Unknown event type' }
    }

    return { valid: true }
}
