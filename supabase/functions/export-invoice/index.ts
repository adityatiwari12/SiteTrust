// SiteTrust Bharat - GST Invoice Export Edge Function
// Generate GST-compliant invoice PDF

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface GSTInvoiceData {
    invoice_number: string
    invoice_date: string
    bill_id: string

    // Supplier (Project owner) details
    supplier_name: string
    supplier_gstin: string
    supplier_address: string

    // Recipient (Thekedaar) details
    recipient_name: string
    recipient_gstin: string | null
    recipient_address: string
    recipient_pan: string | null

    // Bill details
    description: string
    taxable_amount: number
    cgst_rate: number
    cgst_amount: number
    sgst_rate: number
    sgst_amount: number
    igst_rate: number
    igst_amount: number
    tds_amount: number
    retention_amount: number
    total_amount: number

    // HSN/SAC code
    hsn_sac_code: string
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

        const { bill_id } = await req.json()

        if (!bill_id) {
            return new Response(
                JSON.stringify({ error: 'bill_id is required' }),
                {
                    status: 400,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                }
            )
        }

        // Fetch bill with related data
        const { data: bill, error: billError } = await supabaseClient
            .from('derived_bills')
            .select(`
        *,
        projects (
          id,
          name,
          location,
          owner_name
        ),
        thekedaars (
          id,
          name,
          gstin,
          pan,
          address
        )
      `)
            .eq('id', bill_id)
            .single()

        if (billError || !bill) {
            return new Response(
                JSON.stringify({ error: 'Bill not found' }),
                {
                    status: 404,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                }
            )
        }

        // Check authorization
        const { data: project } = await supabaseClient
            .from('projects')
            .select('engineer_id')
            .eq('id', bill.projects.id)
            .single()

        if (!project || project.engineer_id !== user.id) {
            return new Response(
                JSON.stringify({ error: 'Access denied' }),
                {
                    status: 403,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                }
            )
        }

        // Calculate GST (assuming intra-state: CGST + SGST = 18%)
        const taxableAmount = bill.gross_amount - bill.retention_amount
        const isInterState = false // TODO: Determine based on GSTIN state codes

        let cgstRate = 0, cgstAmount = 0, sgstRate = 0, sgstAmount = 0, igstRate = 0, igstAmount = 0

        if (isInterState) {
            igstRate = 18
            igstAmount = (taxableAmount * igstRate) / 100
        } else {
            cgstRate = 9
            sgstRate = 9
            cgstAmount = (taxableAmount * cgstRate) / 100
            sgstAmount = (taxableAmount * sgstRate) / 100
        }

        const totalWithGST = taxableAmount + cgstAmount + sgstAmount + igstAmount
        const netPayable = totalWithGST - bill.tds_amount

        // Generate invoice number (format: INV/YYYY-MM/NNNN)
        const invoiceDate = new Date()
        const invoiceNumber = `INV/${invoiceDate.getFullYear()}-${String(invoiceDate.getMonth() + 1).padStart(2, '0')}/${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`

        const invoiceData: GSTInvoiceData = {
            invoice_number: invoiceNumber,
            invoice_date: invoiceDate.toISOString().split('T')[0],
            bill_id: bill.id,

            supplier_name: bill.projects.owner_name,
            supplier_gstin: 'SUPPLIER_GSTIN_HERE', // TODO: Add to projects table
            supplier_address: bill.projects.location,

            recipient_name: bill.thekedaars.name,
            recipient_gstin: bill.thekedaars.gstin,
            recipient_address: bill.thekedaars.address,
            recipient_pan: bill.thekedaars.pan,

            description: `Construction labour services for ${bill.projects.name} (${bill.bill_period_start} to ${bill.bill_period_end})`,
            taxable_amount: taxableAmount,
            cgst_rate: cgstRate,
            cgst_amount: cgstAmount,
            sgst_rate: sgstRate,
            sgst_amount: sgstAmount,
            igst_rate: igstRate,
            igst_amount: igstAmount,
            tds_amount: bill.tds_amount,
            retention_amount: bill.retention_amount,
            total_amount: netPayable,

            hsn_sac_code: '995411', // Construction services HSN code
        }

        // Store invoice record (optional - create gst_invoices table)
        // For now, return invoice data as JSON
        // In production, you would generate PDF using a library like jsPDF or Puppeteer

        return new Response(
            JSON.stringify({
                success: true,
                invoice: invoiceData,
                message: 'Invoice data generated. PDF generation to be implemented.',
            }),
            {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            }
        )
    } catch (error) {
        console.error('Invoice export error:', error)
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
