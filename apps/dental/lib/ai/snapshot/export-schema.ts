/** Explains the exported summary to an AI that does not know the app */
export const EXPORT_SCHEMA = {
  version: '1.1',
  modules: {
    patients: {
      description: 'Patients of the clinic. They are new on the day of their first completed treatment, so who booked and never came is not',
      key_fields: ['first_name', 'last_name', 'phone', 'email', 'created_at', 'first_completed_date'],
      relationships: ['Has many treatments'],
    },
    treatments: {
      description: 'Appointments, past and future. Each one keeps the price and the costs of the day it was done',
      key_fields: ['patient_id', 'service_id', 'treatment_date', 'status', 'price_cents', 'is_refunded'],
      relationships: ['Belongs to patient', 'Belongs to service'],
    },
    services: {
      description: 'What the clinic offers, with its current price. Promotions are already in the price',
      key_fields: ['name', 'est_minutes', 'price_cents', 'total_cost_cents', 'markup_pct', 'margin_on_price_pct'],
      relationships: ['Has many supplies', 'Used in treatments'],
    },
    supplies: {
      description: 'Materials. price_cents buys one presentation, which has that many portions',
      key_fields: ['name', 'price_cents', 'portions', 'category'],
      relationships: ['Used in services'],
    },
    assets: {
      description: 'Equipment. Its monthly depreciation is part of the fixed costs',
      key_fields: ['name', 'purchase_price_cents', 'depreciation_months'],
      relationships: ['Adds to the fixed costs'],
    },
    fixed_costs: {
      description: 'What the clinic pays every month whether it works or not (rent, salaries)',
      key_fields: ['name', 'amount_cents'],
      relationships: ['Used in the cost per minute and in the break-even point'],
    },
    expenses: {
      description: 'Money that was spent, by date',
      key_fields: ['amount_cents', 'expense_date', 'category', 'description'],
      relationships: ['Subtracted from the income to get the profit'],
    },
    leads: {
      description: 'People who asked and are not patients yet',
      key_fields: ['full_name', 'phone', 'status', 'campaign_id', 'created_at'],
      relationships: ['May become patients', 'Linked to inbox_conversations'],
    },
    inbox_conversations: {
      description: 'Conversations of the inbox (WhatsApp, phone, web)',
      key_fields: ['contact_address', 'status', 'last_message_at'],
      relationships: ['Has many inbox_messages', 'Belongs to lead or patient'],
    },
    inbox_messages: {
      description: 'Messages of those conversations',
      key_fields: ['conversation_id', 'direction', 'role', 'content', 'created_at'],
      relationships: ['Belongs to inbox_conversations'],
    },
  },
  business_formulas: {
    income: 'Money received for the completed treatments that were not refunded, on the date of the treatment and not of the payment',
    net_profit: 'Income - recorded expenses - lab and specialists of the charged treatments that are not in the expenses',
    profit_margin: 'Net profit / income x 100',
    fixed_cost_per_minute: '(Fixed costs + depreciation) / productive minutes of the month',
    service_cost: 'Minutes x fixed cost per minute + supplies (price / portions x portions used)',
    markup: '(Price - cost) / cost x 100',
    margin_on_price: '(Price - cost) / price x 100',
    contribution_margin: '100 - supplies as a percentage of the price of the completed treatments',
    break_even_revenue: '(Fixed costs + depreciation) / contribution margin',
    break_even_treatments: 'Break-even revenue / average price of a treatment',
    capacity_utilization: 'Minutes of the completed treatments / productive minutes of the work schedule x 100',
    depreciation: 'Purchase price / depreciation months',
    lead_conversion_rate: 'New leads that completed a treatment / new leads x 100',
  },
}
