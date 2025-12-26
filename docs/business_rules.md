# SiteTrust Bharat - Business Rules & Calculations

## Overview

This document explains all business rules, calculations, and financial logic used in the SiteTrust Bharat system. All rules are configurable via the `business_rules_config` table.

---

## Labour Productivity Rules

### 1. Minimum Work Hours for Full Day

**Rule:** `minimum_work_hours_for_full_day`  
**Default Value:** 8 hours  
**Purpose:** Determine when a worker gets full day credit

**Calculation:**
```sql
IF hours_worked >= 8 THEN
    full_day_credit = TRUE
    regular_hours = 8
    overtime_hours = hours_worked - 8
ELSE
    full_day_credit = FALSE
    regular_hours = hours_worked
    overtime_hours = 0
END IF
```

**Example:**
- Worker works 9 hours → 8 regular + 1 overtime
- Worker works 6 hours → 6 regular + 0 overtime

---

### 2. Overtime Multiplier

**Rule:** `overtime_multiplier`  
**Default Value:** 1.5x  
**Purpose:** Calculate overtime pay rate

**Calculation:**
```sql
overtime_cost = overtime_hours × rate_per_hour × 1.5
```

**Example:**
- Regular rate: ₹500/day (₹62.5/hour for 8-hour day)
- Overtime rate: ₹62.5 × 1.5 = ₹93.75/hour
- 2 hours overtime = ₹187.50

---

### 3. Labour Utilization Percentage

**Purpose:** Measure actual productivity vs expected

**Calculation:**
```sql
utilization_percentage = (actual_man_hours / expected_man_hours) × 100

WHERE:
    expected_man_hours = number_of_active_tasks × 8
    actual_man_hours = SUM(number_of_workers × hours_worked)
```

**Interpretation:**
- 100% = Fully utilized
- < 80% = Underutilized (investigate idle time)
- > 120% = Over-utilized (possible overtime or multi-tasking)

---

## Material Accountability Rules

### 4. Material Wastage Alert Threshold

**Rule:** `material_wastage_alert_threshold`  
**Default Value:** 10%  
**Purpose:** Trigger alerts for excessive wastage

**Calculation:**
```sql
wastage_percentage = (wastage_quantity / issued_quantity) × 100

IF wastage_percentage > 10% THEN
    alert_level = 'warning'
END IF

IF wastage_percentage > 20% THEN
    alert_level = 'critical'
END IF
```

**Example:**
- Issued: 100 bags cement
- Wastage: 12 bags
- Wastage %: 12% → **Warning alert**

---

### 5. Unaccounted Material Threshold

**Rule:** `material_unaccounted_threshold`  
**Default Value:** 5% for 3 consecutive days  
**Purpose:** Detect material leakage patterns

**Calculation:**
```sql
unaccounted_quantity = issued_quantity - consumed_quantity - wastage_quantity - returned_quantity

unaccounted_percentage = (unaccounted_quantity / issued_quantity) × 100

IF unaccounted_percentage > 5% FOR 3 consecutive days THEN
    escalate_to_supervisor = TRUE
END IF
```

**Example:**
- Day 1: Issued 100, Consumed 90, Wastage 5, Unaccounted 5 (5%)
- Day 2: Issued 100, Consumed 88, Wastage 5, Unaccounted 7 (7%)
- Day 3: Issued 100, Consumed 89, Wastage 5, Unaccounted 6 (6%)
- **Action:** Escalate for investigation

---

### 6. Photo Evidence Requirement

**Rule:** `material_wastage_photo_threshold`  
**Default Value:** ₹5,000  
**Purpose:** Require photo evidence for high-value wastage

**Calculation:**
```sql
wastage_value = wastage_quantity × material_rate

IF wastage_value > 5000 THEN
    requires_photo_evidence = TRUE
    
    IF photo_urls IS NULL OR ARRAY_LENGTH(photo_urls) = 0 THEN
        compliance_status = 'non_compliant'
        alert_engineer = TRUE
    END IF
END IF
```

**Example:**
- Wastage: 15 bags cement @ ₹400/bag = ₹6,000
- **Action:** Photo required, alert if missing

---

## Billing Rules

### 7. Auto-Approve Bill Threshold

**Rule:** `auto_approve_bill_threshold`  
**Default Value:** ₹50,000  
**Purpose:** Reduce manual approvals for small bills

**Calculation:**
```sql
IF net_payable < 50000 THEN
    status = 'approved'
    auto_approved = TRUE
ELSE
    status = 'pending_approval'
    auto_approved = FALSE
END IF
```

**Rationale:** Small bills don't need engineer approval, speeds up payment cycle.

---

### 8. Delay Penalty Per Day

**Rule:** `delay_penalty_per_day`  
**Default Value:** 0.5% per day  
**Purpose:** Financial disincentive for delays

**Calculation:**
```sql
delay_days = actual_completion_date - estimated_completion_date

IF delay_days > 0 THEN
    task_value = rate_per_unit × actual_quantity
    penalty_amount = task_value × 0.005 × delay_days
END IF
```

**Example:**
- Task value: ₹100,000
- Delay: 5 days
- Penalty: ₹100,000 × 0.5% × 5 = ₹2,500

**Cap:** Maximum penalty = 10% of task value

---

### 9. Early Completion Bonus

**Rule:** `early_completion_bonus`  
**Default Value:** 5% of task value  
**Purpose:** Incentivize early completion

**Calculation:**
```sql
early_days = estimated_completion_date - actual_completion_date

IF early_days > 0 THEN
    task_value = rate_per_unit × actual_quantity
    bonus_amount = task_value × 0.05
END IF
```

**Example:**
- Task value: ₹100,000
- Completed 3 days early
- Bonus: ₹5,000

**Note:** Bonus is flat 5%, not per day (to avoid rushing and quality issues)

---

### 10. Retention Percentage

**Rule:** `retention_percentage`  
**Default Value:** 10%  
**Purpose:** Hold back money until project completion

**Calculation:**
```sql
retention_amount = gross_amount × 0.10
net_payable = gross_amount - retention_amount - tds_amount
```

**Release Condition:**
- Retention released on final settlement
- Or after 6 months of project completion
- Or on mutual agreement

**Example:**
- Gross amount: ₹100,000
- Retention: ₹10,000
- Held until project completion

---

### 11. TDS Percentage

**Rule:** `tds_percentage`  
**Default Value:** 2%  
**Purpose:** Tax Deducted at Source (Indian tax law)

**Calculation:**
```sql
taxable_amount = gross_amount - retention_amount
tds_amount = taxable_amount × 0.02
net_payable = taxable_amount - tds_amount
```

**Example:**
- Gross: ₹100,000
- Retention: ₹10,000
- Taxable: ₹90,000
- TDS: ₹1,800
- Net payable: ₹88,200

**Note:** TDS certificate must be issued to thekedaar for tax filing.

---

## Bill Calculation Formula

### Complete Bill Breakdown

```
Labour Charges        = SUM(man_hours × rate_per_hour)
Overtime Charges      = SUM(overtime_hours × rate_per_hour × 1.5)
Bonus Amount          = Early completion bonus (if applicable)
Penalty Amount        = Delay penalty (if applicable)
─────────────────────────────────────────────────────────
Gross Amount          = Labour + Overtime + Bonus - Penalty

Retention Amount      = Gross × 10%
Taxable Amount        = Gross - Retention
TDS Amount            = Taxable × 2%
Previous Balance      = Unpaid amount from previous bills
─────────────────────────────────────────────────────────
Net Payable           = Taxable - TDS + Previous Balance
```

### Example Bill

```
Period: 01-Dec-2024 to 07-Dec-2024
Thekedaar: Ram Contractors

Labour Charges:        ₹45,000  (5 workers × 8 hours × 7 days × ₹128.57/hour)
Overtime Charges:      ₹2,700   (2 hours × 7 days × ₹192.86/hour)
Bonus Amount:          ₹0
Penalty Amount:        -₹500    (1 day delay on one task)
─────────────────────────────────────────────────────────
Gross Amount:          ₹47,200

Retention (10%):       -₹4,720
Taxable Amount:        ₹42,480
TDS (2%):              -₹850
Previous Balance:      ₹1,500   (from last week)
─────────────────────────────────────────────────────────
Net Payable:           ₹43,130

Auto-approved: YES (< ₹50,000)
```

---

## GST Calculation (Indian Tax)

### Intra-State (Same State)

```
Taxable Amount:        ₹42,480
CGST (9%):             ₹3,823
SGST (9%):             ₹3,823
─────────────────────────────────────────────────────────
Total with GST:        ₹50,126
Less: TDS:             -₹850
─────────────────────────────────────────────────────────
Net Payable:           ₹49,276
```

### Inter-State (Different State)

```
Taxable Amount:        ₹42,480
IGST (18%):            ₹7,646
─────────────────────────────────────────────────────────
Total with GST:        ₹50,126
Less: TDS:             -₹850
─────────────────────────────────────────────────────────
Net Payable:           ₹49,276
```

**HSN/SAC Code:** 995411 (Construction services)

---

## Thekedaar Performance Score

### Calculation (0-100 scale)

```
Base Score:            100

Deductions:
- Delay Penalty:       -MIN(total_penalty/1000, 30)
- Material Wastage:    -MIN(wastage_over_10% × 2, 20)
- Attendance Issues:   -(100 - attendance_compliance_rate) × 0.1

Final Score = MAX(0, MIN(100, Base - Deductions))
```

### Rating Bands

| Score | Rating | Interpretation |
|-------|--------|----------------|
| 90-100 | Excellent | Top performer, eligible for bonuses |
| 75-89 | Good | Reliable, minor issues |
| 60-74 | Average | Acceptable, needs improvement |
| < 60 | Poor | Consider replacement |

### Example

```
Thekedaar: Ram Contractors
Period: Last 30 days

Base Score:            100
Delay Penalty:         ₹2,500 → -2.5 points
Material Wastage:      12% (2% over threshold) → -4 points
Attendance:            95% compliance → -0.5 points
─────────────────────────────────────────────────────────
Final Score:           93.0 → Excellent
```

---

## Delay Explanation Logic

### Delay Categories & Responsibility

| Category | Responsible Party | Financial Impact |
|----------|------------------|------------------|
| Material Shortage | Supplier | Lost man-hours cost |
| Labour Shortage | Thekedaar | Lost productivity |
| Weather Delay | External | No penalty |
| Design Change | Owner | Change order cost |
| Dependency Delay | Previous Thekedaar | Cascading impact |
| Equipment Failure | Engineer | Rental idle cost |

### Financial Impact Calculation

```sql
lost_man_hours = expected_man_hours - actual_man_hours
lost_cost = lost_man_hours × average_rate_per_hour

equipment_idle_cost = delay_days × daily_equipment_rental

cascading_impact = SUM(dependent_task_delays × their_daily_cost)

total_financial_impact = lost_cost + equipment_idle_cost + cascading_impact
```

---

## Configuring Business Rules

### Updating Rules

```sql
UPDATE business_rules_config
SET rule_value = '{"percentage": 12}'::jsonb
WHERE rule_name = 'material_wastage_alert_threshold';
```

### Adding New Rules

```sql
INSERT INTO business_rules_config (rule_name, rule_category, rule_value, description)
VALUES (
    'quality_inspection_threshold',
    'quality',
    '{"percentage": 5}'::jsonb,
    'Percentage of work requiring quality inspection'
);
```

### Viewing All Rules

```sql
SELECT rule_name, rule_category, rule_value, description
FROM business_rules_config
WHERE is_active = TRUE
ORDER BY rule_category, rule_name;
```

---

## Best Practices

1. **Review Rules Quarterly:** Adjust thresholds based on actual project data
2. **Document Changes:** Log all rule changes in audit_log
3. **Communicate Changes:** Inform thekedaars before applying new penalties
4. **Test Impact:** Calculate impact on existing bills before changing rules
5. **Regional Variations:** Consider different rules for different project locations

---

## Dispute Resolution

When disputes arise:

1. **Check Source Events:** All bills traceable to `source_event_ids`
2. **Review Photos:** DPR photos provide evidence
3. **Audit Trail:** `audit_log` shows all changes
4. **Recalculate:** Run calculation functions with same inputs to verify
5. **Plain Language:** Use delay explanations to communicate reasons

**Example Dispute:**
```
Thekedaar: "Why was I penalized ₹2,500?"

Engineer: "Zone Foundation delayed by 5 days.
Expected: 15-Dec-2024
Actual: 20-Dec-2024
Reason: Material shortage (cement delivery delayed)
Responsible: Supplier
However, penalty applied to you as per contract.
Evidence: DPR photos from 16-Dec showing idle workers."
```

---

## Compliance Notes

- **Labour Laws:** Ensure minimum wage compliance in rate cards
- **GST:** Update GSTIN validation for all thekedaars
- **TDS:** Issue Form 16A certificates quarterly
- **Retention:** Release within 6 months as per contract law
- **Overtime:** Maximum 12 hours/day as per labour law
