# Current Database Schema

**Current Version:** v13
**Date:** 2027-01-01
**File:** [SCHEMA-v13-2027-01-01.md](schemas/SCHEMA-v13-2027-01-01.md)
**Previous Version:** [v12 (2026-12-31)](schemas/SCHEMA-v12-2026-12-31.md)

---

This file always points to the most recent schema version. When the schema changes, this file will be updated to reference the new version.

## What's New in v13

An optional `services.family_name` links services in reports. Archiving sets `services.is_active` to false and preserves every treatment.

## What was New in v12

An optional `settings_time.monthly_profit_goal_cents` stores the desired profit after costs. The dashboard recalculates required collections. Existing collection goals keep their meaning.

## What was New in v11

**The payment to the lab or the specialist of a treatment** (Convex only, no migration):
- `expenses.related_treatment_id`, `expenses.outside_supply_id` and `expenses.outside_before_cents` say which work of which treatment the expense pays.

## What was New in v10

**One advertising expense shared among several campaigns** (Convex only, no migration):
- `expenses.campaign_shares` says how much of the expense was for each campaign. `expenses.campaign_id` is still the one of a whole expense.

## What was New in v9

**Reminders that go out once** (Convex only, no migration):
- `scheduled_reminders.status` has a new value, `processing`, and the table has `error_message` and `updated_at`.

## What was New in v8

**Optional fields that let a repeated or corrected operation end well** (Convex only, no migration):
- New table `patient_credits`: the money that a patient has in favor, one row for each movement.
- `categories.replaces_id`, `clinics.no_own_equipment`, `services.discount_is_general`, `fixed_costs.frequency`, `fixed_costs.payment_cents`, `fixed_costs.effective_from`, `fixed_costs.previous_amounts`, `supplies.stock_counted`, `supplies.last_stock_expense_id`, `expenses.portions_per_presentation`, `expenses.arrival_pending`, `expenses.bought_asset`, `expenses.returned_boxes`, `prescriptions.item_ids`, `treatments.credit_used_cents`, `treatments.credit_left_cents`, `public_bookings.quoted_price_cents`, `public_bookings.request_attempt` and `public_bookings.last_retry`.
- Indexes by owner, person and role on the tables that authorize each request.

## What was New in v7

**Patient origin** (Convex only, no migration):
- `patients.acquisition_type` stores campaign, referral, organic or direct. Missing means not recorded.
- `patients.platform_id` is now written by the API.

## What was New in v6

**Lead attribution + Treatment link** (Migration 77):
- `leads.ctwa_clid` and 7 sibling columns capture Click-to-WhatsApp ad metadata from the webhook (first-touch attribution).
- `treatments.lead_id` (FK → leads, ON DELETE SET NULL) closes the funnel CTWA → conversation → lead → patient → treatment in a single join.
- Backfill links existing converted leads to their first treatment.

## What was New in v5

**Explicit Pending Balance System** (Migration 73):
- `treatments.pending_balance_cents` - Explicit user-marked pending balance field
- Replaces automatic `is_paid` calculation with explicit user input
- NULL = no pending balance (fully paid), >0 = pending amount in cents
- New index for optimized filtering

## What was New in v4

**AI Assistant & Integrations** (Migrations 50-54):
- `action_logs` - Audit trail of AI-executed actions
- `clinic_google_calendar` - Google Calendar OAuth integration per clinic
- `chat_sessions` - Conversation session metadata
- `chat_messages` - Individual messages within sessions
- `ai_feedback` - User feedback on AI responses
- `treatments.google_event_id` - New column for calendar sync

## What was New in v3

**BREAKING ARCHITECTURAL CHANGE** (Migration 46):
- **Tariffs table is DEPRECATED**: No longer used for active pricing
- **Services is now the pricing catalog**: All discount fields moved from tariffs to services
- **services.price_cents is single source of truth**: Final price with discount already applied
- **Simplified architecture**: `services` → `treatments` (no tariffs in between)
- **Performance improvement**: -50% queries for pricing operations
- **Better UX**: One page for services + pricing (no separate tariffs page)

## Quick Links

- 📄 [Current Schema (v10)](schemas/SCHEMA-v10-2026-12-25.md)
- 📋 [Schema Changelog](SCHEMA-CHANGELOG.md)
- 🔄 [All Schema Versions](schemas/)
- 📜 [Previous Version (v9)](schemas/SCHEMA-v9-2026-12-25.md)

## How to Update Schema

When database changes are made (migrations, new tables, etc.):

1. Create a new versioned schema file:
   ```
   docs/database/schemas/SCHEMA-vX-YYYY-MM-DD.md
   ```

2. Update this file (`SCHEMA-CURRENT.md`) to point to the new version

3. Update `SCHEMA-CHANGELOG.md` with the changes

4. Update `CLAUDE.md` if there are significant architectural changes

## Schema Version Naming Convention

```
SCHEMA-v{VERSION}-{YYYY-MM-DD}.md
```

Examples:
- `SCHEMA-v1-2025-10-21.md` - Initial schema
- `SCHEMA-v2-2025-10-25.md` - After adding new marketing tables
- `SCHEMA-v3-2025-11-17.md` - After deprecating tariffs
- `SCHEMA-v4-2025-12-06.md` - After adding AI assistant tables
- `SCHEMA-v5-2025-12-31.md` - After adding explicit pending balance
- `SCHEMA-v6-2026-04-25.md` - After adding lead attribution (CTWA) + treatment link
- `SCHEMA-v7-2026-11-23.md` - After adding patient acquisition type
