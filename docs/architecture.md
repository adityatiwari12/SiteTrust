# SiteTrust Bharat - System Architecture

## Overview

SiteTrust Bharat is a construction site management backend system designed for Indian construction operations. It handles offline-first data capture, labour productivity tracking, material accountability, automated billing, and financial transparency using Supabase as the backend platform.

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                        Mobile Clients                            │
│  (React Native - Offline-first with local SQLite)               │
└────────────────┬────────────────────────────────────────────────┘
                 │
                 │ HTTPS (Batch Sync)
                 │
┌────────────────▼────────────────────────────────────────────────┐
│                   Supabase Edge Functions                        │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐          │
│  │ sync-events  │  │generate-bill │  │dashboard-kpis│          │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘          │
│         │                  │                  │                   │
└─────────┼──────────────────┼──────────────────┼──────────────────┘
          │                  │                  │
          │                  │                  │
┌─────────▼──────────────────▼──────────────────▼──────────────────┐
│                    PostgreSQL Database                            │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │              Event Store (Append-Only)                    │   │
│  │  • events_dpr                                             │   │
│  │  • events_attendance                                      │   │
│  │  • events_material_flow                                   │   │
│  │  • events_sync_log                                        │   │
│  └──────────────────────────────────────────────────────────┘   │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │              Master Data Tables                           │   │
│  │  • projects                                               │   │
│  │  • project_zones                                          │   │
│  │  • project_tasks                                          │   │
│  │  • thekedaars                                             │   │
│  │  • labour_groups                                          │   │
│  │  • material_catalog                                       │   │
│  │  • naksha_files                                           │   │
│  └──────────────────────────────────────────────────────────┘   │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │         Derived/Materialized Tables                       │   │
│  │  • derived_labour_productivity                            │   │
│  │  • derived_material_accountability                        │   │
│  │  • derived_bills                                          │   │
│  │  • derived_delays                                         │   │
│  └──────────────────────────────────────────────────────────┘   │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │         PostgreSQL Functions & Triggers                   │   │
│  │  • calculate_labour_productivity()                        │   │
│  │  • calculate_material_accountability()                    │   │
│  │  • generate_thekedaar_bill()                              │   │
│  │  • generate_delay_explanation()                           │   │
│  │  • get_owner_dashboard_kpis()                             │   │
│  │  • get_engineer_dashboard_kpis()                          │   │
│  └──────────────────────────────────────────────────────────┘   │
└────────────────────────────────────────────────────────────────────┘
                 │
                 │ Row Level Security (RLS)
                 │
┌────────────────▼────────────────────────────────────────────────┐
│                    Supabase Auth                                 │
│  • Engineers (project access)                                    │
│  • Owners (read-only dashboard access)                           │
└──────────────────────────────────────────────────────────────────┘
```

## Data Flow

### 1. Event Ingestion (Offline → Online)

```
Mobile App (Offline)
    ↓
Local SQLite Storage
    ↓
Network Available
    ↓
Batch Sync to sync-events Edge Function
    ↓
Validation & Duplicate Detection
    ↓
Insert into events_* tables
    ↓
Triggers fire → Auto-calculate derived metrics
    ↓
Update derived_labour_productivity / derived_material_accountability
```

### 2. Bill Generation Flow

```
Engineer requests bill
    ↓
generate-bill Edge Function
    ↓
Call generate_thekedaar_bill() PostgreSQL function
    ↓
Aggregate labour productivity records
    ↓
Calculate bonus/penalty based on delays
    ↓
Apply retention & TDS
    ↓
Insert into derived_bills
    ↓
Auto-approve if below threshold
    ↓
Return bill details
```

### 3. Dashboard KPI Flow

```
Dashboard loads
    ↓
Call dashboard-kpis Edge Function
    ↓
Call get_owner_dashboard_kpis() or get_engineer_dashboard_kpis()
    ↓
Complex SQL aggregations across multiple tables
    ↓
Return JSON with nested KPI structure
    ↓
Display in UI
```

## Key Design Decisions

### 1. Append-Only Event Store

**Rationale:** Construction sites require complete audit trails for dispute resolution. All events are immutable once recorded.

**Implementation:**
- No UPDATE or DELETE operations on `events_*` tables
- Corrections handled by inserting new events
- All derived calculations traceable to source events via `source_event_ids` arrays

### 2. Automatic Derivation via Triggers

**Rationale:** Reduce manual approvals and ensure real-time metrics.

**Implementation:**
- `AFTER INSERT` triggers on event tables
- Automatically call calculation functions
- Materialized views updated on event insertion
- Engineers see metrics immediately without manual processing

### 3. Tolerance for Late/Out-of-Order Data

**Rationale:** Mobile devices may be offline for days; data arrives in batches.

**Implementation:**
- Events timestamped with `event_timestamp` (when it happened) vs `created_at` (when recorded)
- Calculations use `event_timestamp` for date-based aggregations
- Recalculation functions can be called for any date range
- Idempotent processing via unique `event_id`

### 4. Financial Incentives Over Supervision

**Rationale:** Thekedaars respond to payment clarity, not micromanagement.

**Implementation:**
- Transparent bonus/penalty calculations
- Auto-approval for small bills (< ₹50,000)
- Performance scores visible to all parties
- Material leakage financially attributed to responsible party

### 5. Explainable Business Rules

**Rationale:** No black-box algorithms; all stakeholders must understand calculations.

**Implementation:**
- Business rules stored in `business_rules_config` table
- Plain-language delay explanations
- All calculations documented in SQL comments
- Test functions for verification

## Database Schema Layers

### Layer 1: Event Store (Immutable)
- `events_dpr` - Daily Progress Reports
- `events_attendance` - Labour attendance
- `events_material_flow` - Material transactions
- `events_sync_log` - Sync batch tracking

### Layer 2: Master Data (Slowly Changing)
- `projects` - Project metadata
- `project_zones` - Site zones
- `project_tasks` - Billable tasks with rate cards
- `thekedaars` - Contractors
- `labour_groups` - Labour teams
- `material_catalog` - Material types
- `naksha_files` - Architectural drawings

### Layer 3: Derived Metrics (Calculated)
- `derived_labour_productivity` - Daily labour metrics
- `derived_material_accountability` - Material flow reconciliation
- `derived_bills` - Generated bills
- `derived_delays` - Delay tracking with explanations

### Layer 4: Configuration & Audit
- `business_rules_config` - Configurable thresholds
- `audit_log` - System audit trail

## Security Model

### Row Level Security (RLS)

**Engineers:**
- Can view/edit projects where `engineer_id = auth.uid()`
- Can insert events for their projects
- Can generate bills and view dashboards

**Owners:**
- Read-only access to dashboard views
- Cannot modify data

**Thekedaars:**
- No direct database access
- View bills via mobile app (future enhancement)

### API Security

All Edge Functions require:
- Valid Supabase auth token
- Project access verification
- Input validation

## Scalability Considerations

### Current Design (Single Project)
- Suitable for projects with:
  - Up to 50 thekedaars
  - Up to 100 labour groups
  - Up to 1000 tasks
  - Up to 10,000 events per month

### Scaling Strategies

**Horizontal:**
- Partition `events_*` tables by project_id
- Archive completed projects to separate tables
- Use Supabase read replicas for dashboard queries

**Vertical:**
- Add indexes on frequently queried columns
- Use materialized views for complex aggregations
- Cache dashboard KPIs with 5-minute TTL

**Data Retention:**
- Archive events older than 2 years
- Keep derived tables for active projects only
- Compress photo storage after 6 months

## Technology Stack

| Component | Technology | Purpose |
|-----------|-----------|---------|
| Database | PostgreSQL (Supabase) | Event store, master data, derived metrics |
| API Layer | Supabase Edge Functions (Deno) | Mobile sync, bill generation, dashboards |
| Authentication | Supabase Auth | Engineer/owner login |
| File Storage | Supabase Storage | Photos, naksha files |
| Client | React Native (separate) | Mobile app for offline data capture |

## Deployment Architecture

```
Production Environment:
├── Supabase Project (Hosted)
│   ├── PostgreSQL Database (managed)
│   ├── Edge Functions (Deno runtime)
│   ├── Auth Service
│   └── Storage Service
│
└── Mobile Apps
    ├── Android APK (offline-first)
    └── iOS App (offline-first)
```

## Monitoring & Observability

### Key Metrics to Track

1. **Sync Health:**
   - Sync batch success rate
   - Average sync latency
   - Rejected event percentage

2. **Data Quality:**
   - DPR submission rate
   - Photo compliance rate
   - Material accountability alert rate

3. **Performance:**
   - Dashboard KPI query time
   - Bill generation time
   - Database query performance

4. **Business Metrics:**
   - Active projects
   - Total bills generated
   - Average thekedaar performance score
   - Material leakage percentage

### Logging

- All Edge Functions log to Supabase logs
- Audit log tracks all bill approvals and payments
- Sync log tracks all mobile sync batches

## Future Enhancements

1. **Real-time Notifications:**
   - Push notifications for critical alerts
   - SMS for bill approvals

2. **Advanced Analytics:**
   - Predictive delay detection using historical patterns
   - Material consumption forecasting

3. **Integration:**
   - Accounting software integration (Tally, QuickBooks)
   - E-invoice (IRN) generation for GST compliance
   - Payment gateway integration

4. **Mobile Enhancements:**
   - Offline bill preview
   - Thekedaar self-service portal
   - GPS-based attendance verification

## Disaster Recovery

**Backup Strategy:**
- Supabase automatic daily backups
- Point-in-time recovery available
- Critical data exported weekly to external storage

**Recovery Time Objective (RTO):** 4 hours
**Recovery Point Objective (RPO):** 24 hours

## Compliance

**Indian Construction Industry:**
- GST compliance (CGST/SGST/IGST)
- TDS deduction (2% for contractors)
- Labour law compliance (minimum wage, overtime)

**Data Protection:**
- Personal data (labour names, contact info) encrypted at rest
- Access logs maintained for audit
- GDPR-style data deletion on request
