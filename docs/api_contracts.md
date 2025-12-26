# SiteTrust Bharat - API Contracts

## Mobile Sync API

### POST /functions/v1/sync-events

Batch sync endpoint for offline-captured events from mobile clients.

**Request:**
```typescript
{
  sync_batch_id: string;        // Client-generated UUID for this sync batch
  device_id: string;             // Unique device identifier
  events: Array<{
    event_type: 'dpr' | 'attendance' | 'material_flow';
    event_id: string;            // Client-generated UUID (must be unique)
    timestamp: string;           // ISO 8601 format (when event actually occurred)
    data: {
      // Event-specific payload (see below)
    }
  }>
}
```

**Event Type: DPR**
```typescript
{
  project_id: string;
  zone_id?: string;
  task_id?: string;
  description: string;
  photo_urls?: string[];         // Supabase Storage URLs
  gps_location?: {
    type: 'Point',
    coordinates: [longitude, latitude]
  };
  weather_condition?: string;
  progress_percentage?: number;
}
```

**Event Type: Attendance**
```typescript
{
  project_id: string;
  zone_id?: string;
  task_id?: string;
  labour_group_id: string;
  thekedaar_id: string;
  attendance_date: string;       // YYYY-MM-DD
  number_of_workers: number;
  hours_worked: number;
  is_overtime?: boolean;
}
```

**Event Type: Material Flow**
```typescript
{
  project_id: string;
  zone_id?: string;
  material_id: string;
  flow_type: 'issue' | 'acceptance' | 'consumption' | 'wastage' | 'return';
  quantity: number;
  unit: string;
  rate_per_unit?: number;
  total_value?: number;
  thekedaar_id?: string;
  photo_urls?: string[];
  notes?: string;
  parent_event_id?: string;      // For linking acceptance/consumption to issue
}
```

**Response:**
```typescript
{
  accepted: string[];            // Array of accepted event_ids
  rejected: Array<{
    event_id: string;
    reason: string;              // Human-readable rejection reason
  }>;
  conflicts: Array<{
    event_id: string;
    conflict_type: string;
    resolution: string;
  }>;
}
```

**Status Codes:**
- `200` - Sync processed (check accepted/rejected arrays)
- `401` - Unauthorized (invalid or missing auth token)
- `400` - Invalid request format
- `500` - Server error

---

## Bill Generation API

### POST /functions/v1/generate-bill

Generate a bill for a thekedaar for a specified period.

**Request:**
```typescript
{
  project_id: string;
  thekedaar_id: string;
  start_date: string;            // YYYY-MM-DD
  end_date: string;              // YYYY-MM-DD
  bill_type?: 'weekly' | 'monthly' | 'milestone' | 'final_settlement';
}
```

**Response:**
```typescript
{
  success: boolean;
  bill_id: string;
  bill: {
    bill_number: string;
    project_id: string;
    thekedaar_id: string;
    bill_type: string;
    bill_period_start: string;
    bill_period_end: string;
    
    // Financial breakdown
    labour_charges: number;
    material_charges: number;
    overtime_charges: number;
    bonus_amount: number;
    penalty_amount: number;
    gross_amount: number;
    retention_percentage: number;
    retention_amount: number;
    tds_percentage: number;
    tds_amount: number;
    previous_balance: number;
    net_payable: number;
    
    // Status
    status: string;
    auto_approved: boolean;
    
    // Related data
    thekedaars: {
      name: string;
      contact_number: string;
      gstin: string;
    };
    projects: {
      name: string;
      location: string;
    };
  }
}
```

**Status Codes:**
- `200` - Bill generated successfully
- `401` - Unauthorized
- `403` - Access denied to project
- `400` - Invalid request
- `500` - Server error

---

## Dashboard KPIs API

### GET /functions/v1/dashboard-kpis

Get real-time KPIs for owner or engineer dashboard.

**Query Parameters:**
- `type` (required): `owner` or `engineer`
- `project_id` (required): UUID of the project
- `date` (optional): Target date for engineer dashboard (YYYY-MM-DD, defaults to today)

**Response for Owner Dashboard:**
```typescript
{
  success: boolean;
  dashboard_type: 'owner';
  project_id: string;
  kpis: {
    financial: {
      total_project_cost: {
        estimated: number;
        actual: number;
        variance: number;
        variance_percentage: number;
      };
      pending_payments: {
        total_amount: number;
        by_thekedaar: Array<{
          thekedaar_name: string;
          amount: number;
          bill_count: number;
        }>;
      };
      material_leakage: {
        total_wastage_value: number;
        total_unaccounted_value: number;
        total_leakage: number;
        leakage_percentage: number;
      };
      delay_impact: {
        total_penalty: number;
        total_bonus: number;
        net_adjustment: number;
      };
    };
    progress: {
      overall_completion: number;
      zone_status: Array<{
        zone_name: string;
        status: string;
        completion_percentage: number;
        delay_days: number;
      }>;
      critical_delays: number;
      projected_completion: {
        original_date: string;
        projected_date: string;
        delay_days: number;
      };
    };
    accountability: {
      thekedaar_performance: Array<{
        name: string;
        performance_score: number;
        total_paid: number;
        total_pending: number;
        rating: string;
      }>;
      material_wastage_by_zone: Array<{
        zone_name: string;
        wastage_value: number;
        wastage_percentage: number;
      }>;
      delay_breakdown: Array<{
        category: string;
        count: number;
        total_days: number;
        financial_impact: number;
        responsible_party: string;
      }>;
      photo_compliance: {
        total_dpr_days: number;
        days_with_photos: number;
        compliance_rate: number;
      };
    };
  };
  generated_at: string;
}
```

**Response for Engineer Dashboard:**
```typescript
{
  success: boolean;
  dashboard_type: 'engineer';
  project_id: string;
  kpis: {
    daily_operations: {
      today_attendance: {
        total_workers: number;
        total_man_hours: number;
        by_zone: Array<{
          zone_name: string;
          workers: number;
          hours: number;
        }>;
      };
      active_labour_groups: Array<{
        zone_name: string;
        thekedaar_name: string;
        group_name: string;
        workers_today: number;
        task_name: string;
      }>;
      material_activity_today: {
        issued: number;
        consumed: number;
        wastage: number;
        by_material: Array<{
          material_name: string;
          issued: number;
          consumed: number;
        }>;
      };
      pending_approvals: {
        bill_count: number;
        total_amount: number;
      };
    };
    quality_compliance: {
      dpr_submission: {
        expected_days: number;
        submitted_days: number;
        submission_rate: number;
        target: number;
      };
      photo_evidence_coverage: {
        total_dpr_entries: number;
        entries_with_photos: number;
        coverage_percentage: number;
      };
      wastage_alerts: Array<{
        material_name: string;
        zone_name: string;
        wastage_percentage: number;
        alert_level: string;
        alert_reason: string;
        requires_action: boolean;
      }>;
      unaccounted_material_alerts: Array<{
        material_name: string;
        zone_name: string;
        unaccounted_quantity: number;
        unaccounted_value: number;
        days_unaccounted: number;
      }>;
    };
    planning: {
      next_7_days_labour_requirement: Array<{
        zone_name: string;
        task_name: string;
        estimated_man_hours: number;
        thekedaar_assigned: string;
      }>;
      material_procurement_needed: Array<{
        material_name: string;
        zone_name: string;
        current_stock: number;
        estimated_requirement: number;
        procurement_urgency: string;
      }>;
      task_dependencies_blockers: Array<{
        task_name: string;
        zone_name: string;
        blocked_by: string[];
        estimated_start: string;
      }>;
      weather_forecast_impact: {
        recent_weather_delays: number;
        affected_zones: string[];
      };
    };
    alerts_summary: {
      critical_count: number;
      warning_count: number;
    };
  };
  generated_at: string;
}
```

**Status Codes:**
- `200` - KPIs retrieved successfully
- `401` - Unauthorized
- `403` - Access denied to project
- `400` - Invalid parameters
- `500` - Server error

---

## GST Invoice Export API

### POST /functions/v1/export-invoice

Generate GST-compliant invoice for a bill.

**Request:**
```typescript
{
  bill_id: string;
}
```

**Response:**
```typescript
{
  success: boolean;
  invoice: {
    invoice_number: string;
    invoice_date: string;
    bill_id: string;
    
    // Supplier details
    supplier_name: string;
    supplier_gstin: string;
    supplier_address: string;
    
    // Recipient details
    recipient_name: string;
    recipient_gstin: string | null;
    recipient_address: string;
    recipient_pan: string | null;
    
    // Tax details
    description: string;
    taxable_amount: number;
    cgst_rate: number;
    cgst_amount: number;
    sgst_rate: number;
    sgst_amount: number;
    igst_rate: number;
    igst_amount: number;
    tds_amount: number;
    retention_amount: number;
    total_amount: number;
    
    hsn_sac_code: string;
  };
  message: string;
}
```

**Status Codes:**
- `200` - Invoice generated successfully
- `401` - Unauthorized
- `403` - Access denied
- `404` - Bill not found
- `500` - Server error

---

## Authentication

All API endpoints require authentication using Supabase Auth.

**Headers:**
```
Authorization: Bearer <supabase_access_token>
Content-Type: application/json
```

**Getting Access Token:**
Use Supabase client library to authenticate:
```typescript
const { data, error } = await supabase.auth.signInWithPassword({
  email: 'engineer@example.com',
  password: 'password'
})

const accessToken = data.session.access_token
```

---

## Error Handling

All endpoints return errors in the following format:

```typescript
{
  error: string;  // Human-readable error message
}
```

Common error scenarios:
- **401 Unauthorized**: Missing or invalid auth token
- **403 Forbidden**: User doesn't have access to the resource
- **400 Bad Request**: Invalid request format or missing required fields
- **404 Not Found**: Resource doesn't exist
- **500 Internal Server Error**: Server-side error (check logs)

---

## Rate Limiting

No rate limiting currently implemented. Consider implementing in production:
- Sync endpoint: 100 requests per minute per device
- Dashboard KPIs: 60 requests per minute per user
- Bill generation: 10 requests per minute per user
- Invoice export: 20 requests per minute per user
