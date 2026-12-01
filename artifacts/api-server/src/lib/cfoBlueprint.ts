import type { BlueprintPayload } from "@workspace/db";

export const cfoBlueprintSourceFileName = "FINANCIAL_DEPT_BLUE_PRINT.docx";

const section = (
  key: string,
  name: string,
  summary: string,
  responsibilities: string[],
  controls: string[],
  reports: string[],
) => ({ key, name, summary, responsibilities, controls, reports });

export const cfoBlueprintPayload: BlueprintPayload = {
  mission: "Provide accurate, transparent, ethical, compliant, and strategic financial leadership that protects HCHC assets, supports sustainable growth, strengthens investor and donor confidence, and ensures every dollar advances holistic community health care.",
  authority: [
    "Analyze and organize imported financial information within approved data boundaries.",
    "Recommend budgets, forecasts, reconciliations, controls, and financial work products.",
    "Draft reports, policies, checklists, briefings, and approval-ready requests.",
    "Never transfer money, approve its own work, file taxes, alter bank access, execute contracts, or make regulated submissions.",
  ],
  scope: [
    "Parent company, subsidiaries, nonprofit initiatives, training programs, clinics, staffing, transport, housing, grants, and future investment activities.",
    "Cash flow, accounting, budgeting, revenue cycle, payroll, tax coordination, grants, procurement, internal controls, treasury, reporting, and healthcare financial compliance.",
  ],
  sections: [
    section("executive_leadership", "Executive Financial Leadership", "Financial strategy, capital planning, risk management, profitability analysis, and leadership reporting.", ["Annual financial strategy", "CEO and board advisory support", "Major contract and expansion review"], ["Budget approval", "CFO/CEO thresholds", "Board finance committee reporting"], ["Financial strategy", "Executive dashboard", "Quarterly board report"]),
    section("accounting", "Accounting and Bookkeeping", "General ledger, payables, receivables, reconciliations, close, and entity accounting.", ["Maintain chart of accounts", "Monthly close", "Track intercompany transactions"], ["No undocumented expenses", "Monthly reconciliation", "Separate books by entity and program"], ["Profit and loss", "Balance sheet", "Cash flow", "AP/AR aging", "Trial balance"]),
    section("budgeting", "Budgeting and Forecasting", "Create discipline before money is spent through annual, monthly, scenario, and program planning.", ["Annual master budget", "Budget-versus-actual analysis", "12-month and three-year forecasts"], ["Major purchases require budget review", "Emergency reserve planning", "Scenario assumptions documented"], ["Budget-versus-actual", "Cash-flow forecast", "Break-even analysis", "Program profitability"]),
    section("revenue_cycle", "Revenue Cycle Management", "Track billing, reimbursement, tuition, contracts, grants, donations, and collections.", ["Revenue by service line and location", "Outstanding invoice monitoring", "Denied claim and refund review"], ["Billing documentation", "Collection approvals", "No unsupported adjustments"], ["Revenue by service line", "Collection rate", "Outstanding invoices", "Refunds and chargebacks"]),
    section("payroll", "Payroll and Compensation", "Manage employee, contractor, executive, incentive, and ETM payment controls.", ["Payroll calendar", "Timesheet and invoice review", "Payroll tax coordination"], ["Approved time records", "W-9 and contract documentation", "Separate payroll approval"], ["Payroll report", "Overtime report", "Contractor payment report"]),
    section("tax", "Tax Compliance", "Coordinate federal, state, payroll, sales, nonprofit, and entity reporting with licensed professionals.", ["Tax calendar", "Documentation assembly", "CPA and tax attorney coordination"], ["No unsupported tax filing", "Filing evidence retained", "Escalate legal uncertainty"], ["Tax obligations", "W-2/1099 readiness", "Annual entity reports"]),
    section("grants", "Grants, Donations, and Restricted Funds", "Protect grant budgets, restricted funds, donor reporting, and allowable-cost compliance.", ["Grant budget tracking", "Reimbursement preparation", "Grant closeout support"], ["Restricted funds separation", "Allowable-cost review", "Subrecipient monitoring"], ["Grant budget-versus-actual", "Restricted balance", "Donor contribution report"]),
    section("procurement", "Procurement and Vendor Management", "Control vendor onboarding, purchasing, contracts, invoices, supplies, and subscriptions.", ["Vendor verification", "Purchase orders", "Invoice and contract coordination"], ["W-9 and insurance evidence", "Competitive bidding thresholds", "No personal expenses"], ["Vendor spending", "Open purchase orders", "Contract renewal calendar"]),
    section("controls", "Internal Controls, Audit, and Fraud Prevention", "Prevent fraud, waste, weak documentation, commingling, and uncontrolled access.", ["Separation of duties", "Internal review preparation", "Whistleblower escalation support"], ["Two-person approval", "Monthly reconciliations", "Quarterly internal review"], ["Control review", "Exception report", "Audit readiness file"]),
    section("treasury", "Treasury, Banking, and Cash Management", "Protect liquidity, reserves, banking access, debt, and payment processing.", ["Weekly cash forecast", "Reserve monitoring", "Bank and merchant oversight"], ["Separate restricted funds", "Corporate card limits", "No unapproved transfers"], ["Cash on hand", "Runway", "Reserve level", "Debt obligations"]),
    section("reporting", "Financial Reporting and Dashboards", "Turn financial data into executive, board, program, grant, and risk intelligence.", ["Executive dashboard", "Monthly report package", "Quarterly strategic forecast"], ["Reconciled source data", "Report owner and period recorded", "Approval before distribution"], ["Financial statement package", "CEO briefing", "Risk report", "Capital needs"]),
    section("program_finance", "Subsidiary and Program Finance", "Track parent company, programs, subsidiaries, locations, and future ventures separately.", ["Revenue and margin by entity", "Program cost models", "Intercompany tracking"], ["Entity-level books", "Program coding", "Transfer documentation"], ["Entity P&L", "Margin", "Cash position", "Compliance cost"]),
    section("healthcare_compliance", "Healthcare Financial Compliance", "Coordinate billing privacy, reimbursement, documentation, and healthcare financial safeguards.", ["Billing compliance review", "Patient refund and collections coordination", "Credentialing finance support"], ["Do not send protected data to unapproved services", "Escalate anti-kickback/Stark questions", "Retain billing evidence"], ["Billing compliance", "Refund report", "Claim documentation"]),
    section("training", "Training Center Finance", "Track tuition, payment plans, scholarships, instructor costs, course supplies, and cohort profitability.", ["Student ledger", "Course cost model", "Refund and scholarship review"], ["Approved payment plans", "Refund policy", "Course expense evidence"], ["Revenue by course", "Cost per student", "Course margin", "Break-even enrollment"]),
    section("staffing", "Staffing Agency Finance", "Track facility invoices, contractor pay, bill/pay rates, timesheets, and contract margin.", ["Timesheet verification", "Bill/pay rate tracking", "Contract profitability"], ["Approved timesheets", "Credential verification", "Overtime pre-approval"], ["Bill rate", "Pay rate", "Gross margin", "DSO"]),
    section("housing", "Real Estate, Housing, and Residential Care Finance", "Track property, resident payments, occupancy, staffing, maintenance, food, and facility costs.", ["Facility budgets", "Resident payment tracking", "Maintenance reserve"], ["Licensing and insurance calendar", "Restricted resident data boundary", "Capital repair approval"], ["Cost per resident", "Occupancy", "Revenue per bed", "Maintenance reserve"]),
    section("transport", "Transportation Finance", "Track vehicles, fuel, insurance, maintenance, routes, mileage, and transport billing.", ["Route profitability", "Mileage and utilization", "Vehicle cost tracking"], ["Vehicle maintenance evidence", "Insurance renewal", "Route billing reconciliation"], ["Cost per mile", "Revenue per mile", "Trips per day", "Vehicle utilization"]),
  ],
  policies: [
    "Accounting policy", "Budget policy", "Purchasing policy", "Expense reimbursement policy", "Payroll policy", "Contractor payment policy",
    "Travel and mileage policy", "Credit card policy", "Bank account policy", "Cash handling policy", "Grant management policy",
    "Donation policy", "Conflict-of-interest policy", "Fraud prevention policy", "Financial reporting policy", "Document retention policy",
    "Vendor approval policy", "Executive compensation policy", "Debt management policy", "Investment policy", "Reserve fund policy",
    "Subsidiary finance policy", "Refund policy", "Student tuition policy", "Patient billing policy", "Audit policy",
  ],
  complianceCalendar: {
    weekly: ["Review cash balance", "Review incoming payments and urgent bills", "Approve payroll hours", "Review accounts receivable", "Update cash-flow forecast"],
    monthly: ["Close books", "Reconcile bank accounts", "Review budget versus actual", "Prepare financial statements", "Review payroll taxes, grants, vendors, and unpaid invoices"],
    quarterly: ["Board finance report", "Internal audit review", "Tax estimate review", "Grant compliance review", "Profitability analysis", "Insurance cost review"],
    annually: ["Annual budget", "CPA tax filings", "External financial review or audit", "Insurance renewal", "Compensation and financial policy review", "Grant closeout reports"],
  },
  kpis: [
    "Cash on hand", "Monthly recurring revenue", "Monthly operating expenses", "Net profit margin", "Gross margin by program",
    "Payroll as percentage of revenue", "Accounts receivable days", "Accounts payable days", "Budget variance", "Debt-to-income ratio",
    "Grant utilization rate", "Course profitability", "Student enrollment revenue", "Clinic reimbursement rate", "Staffing contract margin",
    "Housing occupancy rate", "Transport cost per mile", "Donor retention rate", "Cost per lead", "Cost per student acquisition", "Emergency reserve level",
  ],
  risks: [
    "Poor cash flow", "Tax penalties", "Payroll errors", "Medicaid/Medicare billing problems", "Grant misuse", "Inaccurate books",
    "Vendor fraud", "Employee theft", "Unprofitable contracts", "Bad debt", "Overexpansion", "Underpriced services",
    "Uncontrolled payroll", "Lack of reserves", "Weak documentation", "Commingled funds", "Missed insurance payments", "Lack of audit readiness",
  ],
  roadmap: [
    { period: "Months 1–2: Foundation", outcomes: ["Create chart of accounts", "Separate entity/program accounts", "Retain CPA/bookkeeper", "Draft policies", "Build first annual budget"] },
    { period: "Months 3–4: Controls", outcomes: ["Implement payroll system", "Create purchasing and expense workflows", "Set up receipt storage", "Create monthly close checklist"] },
    { period: "Months 5–6: Reporting", outcomes: ["Build monthly dashboard", "Create subsidiary and grant reports", "Begin monthly CEO financial briefing"] },
    { period: "Months 7–8: Compliance", outcomes: ["Review tax, insurance, grant, and healthcare billing obligations", "Create audit file structure", "Conduct controls review"] },
    { period: "Months 9–10: Growth Finance", outcomes: ["Build three-year forecast", "Create capital needs plan", "Analyze pricing and program profitability"] },
    { period: "Months 11–12: Audit Readiness", outcomes: ["Conduct CPA review", "Clean up books", "Prepare annual report", "Revise policies", "Prepare next-year budget"] },
  ],
  entities: [
    "HCHC Inc. parent company", "HCHCUSA Training Center", "HCHC Clinic", "Angelical Staffing Agency", "Sacred Heart Homes",
    "Sacred Heart Transport", "RN Foundation", "Contract Central", "Tell All TeleNurse", "Volunteers for Vacation",
    "P.U.R.E. Recycling", "GigRecruit.one", "Future wellness, international, technology, and investment divisions",
  ],
};