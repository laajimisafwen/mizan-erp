import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  numeric,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
  index,
  primaryKey,
} from "drizzle-orm/pg-core";

const money = (name: string) => numeric(name, { precision: 16, scale: 3, mode: "number" });
const rate = (name: string) => numeric(name, { precision: 7, scale: 3, mode: "number" });
const qty = (name: string) => numeric(name, { precision: 14, scale: 3, mode: "number" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/* ───────────────────────────── Socle ───────────────────────────── */

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  legalForm: text("legal_form").default("SARL"),
  taxId: text("tax_id"), // Matricule fiscal
  tradeRegister: text("trade_register"), // Registre de commerce
  cnssEmployerNumber: text("cnss_employer_number"),
  address: text("address"),
  city: text("city"),
  phone: text("phone"),
  email: text("email"),
  bankRib: text("bank_rib"),
  stampDuty: money("stamp_duty").notNull().default(1),
  fodecRate: rate("fodec_rate").notNull().default(1),
  withholdingThreshold: money("withholding_threshold").notNull().default(1000),
  defaultPaymentTermsDays: integer("default_payment_terms_days").notNull().default(30),
  invoicePrefix: text("invoice_prefix").notNull().default("FA"),
  quotePrefix: text("quote_prefix").notNull().default("DV"),
  creditNotePrefix: text("credit_note_prefix").notNull().default("AV"),
  deliveryPrefix: text("delivery_prefix").notNull().default("BL"),
  exitPrefix: text("exit_prefix").notNull().default("BS"),
  feeNotePrefix: text("fee_note_prefix").notNull().default("NH"),
  receiptPrefix: text("receipt_prefix").notNull().default("BE"),
  activity: text("activity"),
  postalCode: text("postal_code"),
  /** Logo en data URL (PNG/JPEG, 300 Ko max.) */
  logo: text("logo"),
  /** Surcharges des paramètres de paie (taux AT, TFP…) */
  payrollSettings: jsonb("payroll_settings").$type<Record<string, number>>().notNull().default({}),
  /** Mise en page des documents imprimés */
  layout: jsonb("layout").$type<DocumentLayout>().notNull().default({}),
  /** TVA actives, unités */
  catalogSettings: jsonb("catalog_settings").$type<CatalogSettings>().notNull().default({}),
  /** Années commerciales clôturées (documents verrouillés) */
  closedYears: jsonb("closed_years").$type<number[]>().notNull().default([]),
  /** Applications souscrites (chacune est indépendante) */
  modules: jsonb("modules").$type<Modules>().notNull().default({ facture: true, paie: true, projets: true }),
  subscription: jsonb("subscription").$type<Subscription>().notNull().default({}),
  /** Liens de synchronisation activés entre les applications */
  syncSettings: jsonb("sync_settings").$type<SyncSettings>().notNull().default({}),
  createdAt: createdAt(),
});

export interface DocumentLayout {
  primaryColor?: string;
  showLogo?: boolean;
  showQr?: boolean;
  showAmountInWords?: boolean;
  showBankDetails?: boolean;
  footerText?: string;
  signatureLabel?: string;
  headerNote?: string;
}
export interface CatalogSettings {
  vatRates?: number[];
  units?: string[];
}
export interface Modules {
  facture?: boolean;
  paie?: boolean;
  projets?: boolean;
}
export interface Subscription {
  plan?: string;
  startedAt?: string;
  docQuota?: number;
  employeeQuota?: number;
  projectQuota?: number;
}
export interface SyncSettings {
  sharedCustomers?: boolean;
  employeesAsResources?: boolean;
  payrollCostRates?: boolean;
  projectInvoices?: boolean;
  invoiceStatusToProjects?: boolean;
  overtimeToPayroll?: boolean;
  expensesToPayroll?: boolean;
  leavesToPayroll?: boolean;
  payrollCostToProjects?: boolean;
}

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["admin", "manager", "accountant", "hr", "employee"] }).notNull().default("admin"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_email_uq").on(t.email)],
);

export const numberSequences = pgTable(
  "number_sequences",
  {
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    lastValue: integer("last_value").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.key] })],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: uuid("entity_id"),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("audit_org_idx").on(t.orgId, t.createdAt)],
);

/* ─────────────────────────── Facturation ─────────────────────────── */

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["company", "individual", "public"] }).notNull().default("company"),
    taxId: text("tax_id"),
    address: text("address"),
    city: text("city"),
    email: text("email"),
    phone: text("phone"),
    vatExempt: boolean("vat_exempt").notNull().default(false),
    withholdingRate: rate("withholding_rate").notNull().default(0),
    vatWithholdingRate: rate("vat_withholding_rate").notNull().default(0),
    paymentTermsDays: integer("payment_terms_days").notNull().default(30),
    notes: text("notes"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("customers_org_code_uq").on(t.orgId, t.code)],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    reference: text("reference").notNull(),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["product", "service"] }).notNull().default("service"),
    unit: text("unit").notNull().default("U"),
    unitPrice: money("unit_price").notNull().default(0),
    vatRate: rate("vat_rate").notNull().default(19),
    fodec: boolean("fodec").notNull().default(false),
    categoryId: uuid("category_id"),
    purchasePrice: money("purchase_price").notNull().default(0),
    trackStock: boolean("track_stock").notNull().default(false),
    stockQty: qty("stock_qty").notNull().default(0),
    minStock: qty("min_stock").notNull().default(0),
    barcode: text("barcode"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("products_org_ref_uq").on(t.orgId, t.reference)],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    type: text("type", { enum: ["quote", "delivery", "exit", "invoice", "fee_note", "credit_note", "receipt"] }).notNull(),
    number: text("number"), // attribué à la validation (numérotation continue sans trou)
    status: text("status", {
      enum: ["draft", "sent", "accepted", "rejected", "validated", "cancelled"],
    })
      .notNull()
      .default("draft"),
    customerId: uuid("customer_id").references(() => customers.id),
    supplierId: uuid("supplier_id"),
    supplierRef: text("supplier_ref"),
    /** BL / bon de sortie : facture qui l'a repris */
    invoiceId: uuid("invoice_id"),
    stockPosted: boolean("stock_posted").notNull().default(false),
    projectId: uuid("project_id"),
    sourceDocumentId: uuid("source_document_id"),
    issueDate: date("issue_date").notNull(),
    dueDate: date("due_date"),
    notes: text("notes"),
    totalHT: money("total_ht").notNull().default(0),
    totalDiscount: money("total_discount").notNull().default(0),
    totalFodec: money("total_fodec").notNull().default(0),
    totalVat: money("total_vat").notNull().default(0),
    stampDuty: money("stamp_duty").notNull().default(0),
    totalTTC: money("total_ttc").notNull().default(0),
    withholdingAmount: money("withholding_amount").notNull().default(0),
    vatWithholdingAmount: money("vat_withholding_amount").notNull().default(0),
    netToPay: money("net_to_pay").notNull().default(0),
    vatSummary: jsonb("vat_summary").$type<{ rate: number; base: number; amount: number }[]>().notNull().default([]),
    paidAmount: money("paid_amount").notNull().default(0),
    createdBy: uuid("created_by"),
    validatedAt: timestamp("validated_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("documents_org_type_number_uq").on(t.orgId, t.type, t.number),
    index("documents_org_type_idx").on(t.orgId, t.type, t.issueDate),
  ],
);

export const documentLines = pgTable("document_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  productId: uuid("product_id"),
  description: text("description").notNull(),
  quantity: qty("quantity").notNull(),
  unit: text("unit").notNull().default("U"),
  unitPrice: money("unit_price").notNull(),
  unitCost: money("unit_cost").notNull().default(0),
  discountPct: rate("discount_pct").notNull().default(0),
  vatRate: rate("vat_rate").notNull(),
  fodec: boolean("fodec").notNull().default(false),
  totalHT: money("total_ht").notNull(),
  fodecAmount: money("fodec_amount").notNull().default(0),
  vatAmount: money("vat_amount").notNull(),
  totalTTC: money("total_ttc").notNull(),
});

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  amount: money("amount").notNull(),
  method: text("method", { enum: ["cash", "check", "transfer", "card", "bill"] }).notNull().default("transfer"),
  reference: text("reference"),
  bank: text("bank"),
  dueDate: date("due_date"),
  createdAt: createdAt(),
});

/* ─────────────────────────────── Paie ─────────────────────────────── */

export const employees = pgTable(
  "employees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    matricule: text("matricule").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email"),
    cin: text("cin"),
    cnssNumber: text("cnss_number"),
    position: text("position"),
    department: text("department"),
    hireDate: date("hire_date"),
    contractType: text("contract_type", { enum: ["CDI", "CDD", "SIVP", "KARAMA", "STAGE"] }).notNull().default("CDI"),
    baseSalary: money("base_salary").notNull().default(0),
    weeklyHours: integer("weekly_hours").notNull().default(48),
    headOfFamily: boolean("head_of_family").notNull().default(false),
    children: integer("children").notNull().default(0),
    studentChildren: integer("student_children").notNull().default(0),
    disabledChildren: integer("disabled_children").notNull().default(0),
    dependentParents: integer("dependent_parents").notNull().default(0),
    bankRib: text("bank_rib"),
    paymentMode: text("payment_mode", { enum: ["transfer", "cash", "check"] }).notNull().default("transfer"),
    maritalStatus: integer("marital_status").notNull().default(1), // 1 célibataire, 2 marié, 3 divorcé, 4 veuf
    address: text("address"),
    endDate: date("end_date"),
    leaveInitialBalance: qty("leave_initial_balance").notNull().default(0),
    roleId: uuid("role_id"),
    capacityHours: qty("capacity_hours").notNull().default(8),
    costRate: money("cost_rate").notNull().default(0), // coût horaire (projets)
    billRate: money("bill_rate").notNull().default(0), // prix de vente horaire par défaut
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("employees_org_matricule_uq").on(t.orgId, t.matricule)],
);

export const employeePayItems = pgTable("employee_pay_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  amount: money("amount").notNull(),
  cnss: boolean("cnss").notNull().default(true),
  taxable: boolean("taxable").notNull().default(true),
  inKind: boolean("in_kind").notNull().default(false),
  rubricId: uuid("rubric_id"),
});

export const payrollRuns = pgTable(
  "payroll_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    status: text("status", { enum: ["draft", "validated", "paid"] }).notNull().default("draft"),
    params: jsonb("params").$type<Record<string, unknown>>().notNull(),
    totalGross: money("total_gross").notNull().default(0),
    totalNet: money("total_net").notNull().default(0),
    totalCnssEmployee: money("total_cnss_employee").notNull().default(0),
    totalCnssEmployer: money("total_cnss_employer").notNull().default(0),
    totalIrpp: money("total_irpp").notNull().default(0),
    totalCss: money("total_css").notNull().default(0),
    totalEmployerCost: money("total_employer_cost").notNull().default(0),
    validatedAt: timestamp("validated_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("payroll_runs_period_uq").on(t.orgId, t.year, t.month)],
);

export const payslips = pgTable("payslips", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  runId: uuid("run_id").notNull().references(() => payrollRuns.id, { onDelete: "cascade" }),
  employeeId: uuid("employee_id").notNull().references(() => employees.id),
  inputs: jsonb("inputs").$type<Record<string, unknown>>().notNull(),
  result: jsonb("result").$type<Record<string, number>>().notNull(),
  grossSalary: money("gross_salary").notNull(),
  netSalary: money("net_salary").notNull(),
  cnssEmployee: money("cnss_employee").notNull(),
  cnssEmployer: money("cnss_employer").notNull(),
  irpp: money("irpp").notNull(),
  css: money("css").notNull(),
  employerCost: money("employer_cost").notNull(),
});

/* ───────────────────────────── Projets ───────────────────────────── */

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    customerId: uuid("customer_id").references(() => customers.id),
    managerId: uuid("manager_id"),
    description: text("description"),
    status: text("status", { enum: ["draft", "active", "on_hold", "completed", "closed", "cancelled"] })
      .notNull()
      .default("draft"),
    billingMethod: text("billing_method", { enum: ["time_materials", "fixed_price"] })
      .notNull()
      .default("time_materials"),
    contractValue: money("contract_value").notNull().default(0),
    contractId: uuid("contract_id"),
    costPriceListId: uuid("cost_price_list_id"),
    salesPriceListId: uuid("sales_price_list_id"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("projects_org_code_uq").on(t.orgId, t.code)],
);

export const projectTasks = pgTable("project_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  wbs: text("wbs").notNull(),
  name: text("name").notNull(),
  plannedHours: qty("planned_hours").notNull().default(0),
  progressPct: rate("progress_pct").notNull().default(0),
  assigneeId: uuid("assignee_id"),
  predecessorId: uuid("predecessor_id"),
  roleId: uuid("role_id"),
  startDate: date("start_date"),
  endDate: date("end_date"),
  status: text("status", { enum: ["todo", "in_progress", "done"] }).notNull().default("todo"),
});

export const projectBudgetLines = pgTable("project_budget_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  category: text("category", { enum: ["labor", "expense", "material", "subcontract"] }).notNull(),
  description: text("description").notNull(),
  plannedCost: money("planned_cost").notNull().default(0),
  plannedRevenue: money("planned_revenue").notNull().default(0),
});

export const projectMembers = pgTable(
  "project_members",
  {
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("Consultant"),
    roleId: uuid("role_id"),
    costRate: money("cost_rate").notNull().default(0),
    billRate: money("bill_rate").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.employeeId] })],
);

export const timeEntries = pgTable(
  "time_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    taskId: uuid("task_id"),
    employeeId: uuid("employee_id").notNull().references(() => employees.id),
    date: date("date").notNull(),
    hours: qty("hours").notNull(),
    description: text("description"),
    billable: boolean("billable").notNull().default(true),
    costRate: money("cost_rate").notNull().default(0),
    billRate: money("bill_rate").notNull().default(0),
    status: text("status", { enum: ["draft", "submitted", "approved", "rejected"] }).notNull().default("draft"),
    invoiceId: uuid("invoice_id"),
    overtimeSynced: boolean("overtime_synced").notNull().default(false),
    approvedBy: uuid("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("time_project_idx").on(t.projectId, t.status)],
);

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id"),
    date: date("date").notNull(),
    category: text("category", { enum: ["expense", "material", "subcontract"] }).notNull().default("expense"),
    categoryId: uuid("category_id"),
    /** Avancé par le salarié → remboursé sur le bulletin de paie */
    reimbursable: boolean("reimbursable").notNull().default(false),
    reimbursedPayslipId: uuid("reimbursed_payslip_id"),
    description: text("description").notNull(),
    amount: money("amount").notNull(),
    billable: boolean("billable").notNull().default(true),
    markupPct: rate("markup_pct").notNull().default(0),
    status: text("status", { enum: ["draft", "submitted", "approved", "rejected"] }).notNull().default("draft"),
    invoiceId: uuid("invoice_id"),
    createdAt: createdAt(),
  },
  (t) => [index("expense_project_idx").on(t.projectId, t.status)],
);

export const projectMilestones = pgTable("project_milestones", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  dueDate: date("due_date"),
  amount: money("amount").notNull(),
  status: text("status", { enum: ["pending", "ready", "invoiced"] }).notNull().default("pending"),
  invoiceId: uuid("invoice_id"),
});

export type Organization = typeof organizations.$inferSelect;
export type User = typeof users.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type DocumentLine = typeof documentLines.$inferSelect;
export type Employee = typeof employees.$inferSelect;
export type Project = typeof projects.$inferSelect;

/** Paramètres techniques de l'instance (ex. secret de signature des sessions généré au 1er démarrage). */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  createdAt: createdAt(),
});

/* ───────────────────── Facturation : achats, stock ───────────────────── */

export const productCategories = pgTable("product_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: createdAt(),
});

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    taxId: text("tax_id"),
    address: text("address"),
    city: text("city"),
    email: text("email"),
    phone: text("phone"),
    /** Taux de retenue à la source appliqué sur les paiements au fournisseur */
    withholdingRate: rate("withholding_rate").notNull().default(1.5),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("suppliers_org_code_uq").on(t.orgId, t.code)],
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    kind: text("kind", { enum: ["receipt", "delivery", "exit", "invoice", "credit", "inventory"] }).notNull(),
    quantity: qty("quantity").notNull(), // + entrée / − sortie
    unitCost: money("unit_cost").notNull().default(0),
    documentId: uuid("document_id"),
    inventoryId: uuid("inventory_id"),
    label: text("label"),
    createdAt: createdAt(),
  },
  (t) => [index("stock_mv_product_idx").on(t.productId, t.date)],
);

export const inventories = pgTable("inventories", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  number: text("number").notNull(),
  date: date("date").notNull(),
  status: text("status", { enum: ["draft", "validated"] }).notNull().default("draft"),
  notes: text("notes"),
  createdAt: createdAt(),
});

export const inventoryLines = pgTable("inventory_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  inventoryId: uuid("inventory_id").notNull().references(() => inventories.id, { onDelete: "cascade" }),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  expectedQty: qty("expected_qty").notNull(),
  countedQty: qty("counted_qty"),
});

export const withholdingCertificates = pgTable("withholding_certificates", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  number: text("number").notNull(),
  supplierId: uuid("supplier_id").notNull().references(() => suppliers.id),
  date: date("date").notNull(),
  nature: text("nature").notNull().default("Achats de marchandises et services"),
  grossAmount: money("gross_amount").notNull(),
  rate: rate("rate").notNull(),
  amount: money("amount").notNull(),
  documentId: uuid("document_id"),
  createdAt: createdAt(),
});

/* ───────────────────────── Paie : rubriques, congés ───────────────────────── */

export const payRubrics = pgTable("pay_rubrics", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  label: text("label").notNull(),
  kind: text("kind", { enum: ["prime", "indemnite", "avantage"] }).notNull().default("prime"),
  cnss: boolean("cnss").notNull().default(true),
  taxable: boolean("taxable").notNull().default(true),
  defaultAmount: money("default_amount").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const leaveRequests = pgTable("leave_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  employeeId: uuid("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["annual", "sick", "unpaid", "exceptional", "maternity"] }).notNull().default("annual"),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  days: qty("days").notNull(),
  status: text("status", { enum: ["pending", "approved", "rejected"] }).notNull().default("pending"),
  reason: text("reason"),
  createdAt: createdAt(),
});

/* ─────────────────────── Projets : Project Operations ─────────────────────── */

export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
});

export const skills = pgTable("skills", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  category: text("category"),
});

export const employeeSkills = pgTable(
  "employee_skills",
  {
    employeeId: uuid("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id").notNull().references(() => skills.id, { onDelete: "cascade" }),
    level: integer("level").notNull().default(3),
  },
  (t) => [primaryKey({ columns: [t.employeeId, t.skillId] })],
);

export const priceLists = pgTable("price_lists", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["cost", "sales"] }).notNull(),
  validFrom: date("valid_from"),
  validTo: date("valid_to"),
  isDefault: boolean("is_default").notNull().default(false),
});

export const priceListLines = pgTable("price_list_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  priceListId: uuid("price_list_id").notNull().references(() => priceLists.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").references(() => roles.id, { onDelete: "cascade" }),
  expenseCategoryId: uuid("expense_category_id"),
  unit: text("unit").notNull().default("H"),
  price: money("price").notNull(),
  markupPct: rate("markup_pct").notNull().default(0),
});

export const expenseCategories = pgTable("expense_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  budgetCategory: text("budget_category", { enum: ["expense", "material", "subcontract"] }).notNull().default("expense"),
  defaultMarkupPct: rate("default_markup_pct").notNull().default(0),
});

export const opportunities = pgTable("opportunities", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  estimatedValue: money("estimated_value").notNull().default(0),
  probability: integer("probability").notNull().default(50),
  stage: text("stage", { enum: ["qualify", "develop", "propose", "won", "lost"] }).notNull().default("qualify"),
  expectedClose: date("expected_close"),
  notes: text("notes"),
  createdAt: createdAt(),
});

export const projectQuotes = pgTable("project_quotes", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  number: text("number").notNull(),
  name: text("name").notNull(),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  opportunityId: uuid("opportunity_id"),
  status: text("status", { enum: ["draft", "active", "won", "lost"] }).notNull().default("draft"),
  validUntil: date("valid_until"),
  salesPriceListId: uuid("sales_price_list_id"),
  costPriceListId: uuid("cost_price_list_id"),
  contractId: uuid("contract_id"),
  createdAt: createdAt(),
});

export const projectQuoteLines = pgTable("project_quote_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  quoteId: uuid("quote_id").notNull().references(() => projectQuotes.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  billingMethod: text("billing_method", { enum: ["time_materials", "fixed_price"] }).notNull(),
  fixedAmount: money("fixed_amount").notNull().default(0),
  startDate: date("start_date"),
  endDate: date("end_date"),
});

export const quoteEstimates = pgTable("quote_estimates", {
  id: uuid("id").primaryKey().defaultRandom(),
  quoteLineId: uuid("quote_line_id").notNull().references(() => projectQuoteLines.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").notNull().references(() => roles.id),
  hours: qty("hours").notNull(),
  costRate: money("cost_rate").notNull(),
  salesRate: money("sales_rate").notNull(),
});

export const contracts = pgTable("contracts", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  number: text("number").notNull(),
  name: text("name").notNull(),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  quoteId: uuid("quote_id"),
  status: text("status", { enum: ["active", "closed"] }).notNull().default("active"),
  totalAmount: money("total_amount").notNull().default(0),
  signedAt: date("signed_at"),
  createdAt: createdAt(),
});

export const resourceRequests = pgTable("resource_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").references(() => roles.id),
  skillId: uuid("skill_id"),
  hours: qty("hours").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  status: text("status", { enum: ["open", "fulfilled", "cancelled"] }).notNull().default("open"),
  createdAt: createdAt(),
});

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
    requestId: uuid("request_id"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    hoursPerDay: qty("hours_per_day").notNull().default(8),
    status: text("status", { enum: ["soft", "hard"] }).notNull().default("hard"),
    createdAt: createdAt(),
  },
  (t) => [index("bookings_emp_idx").on(t.employeeId, t.startDate)],
);

/**
 * Réels projet (journal comptable de Project Operations) :
 * coût, vente non facturée, vente facturée — alimentés par les approbations,
 * les jalons, les factures validées et la synchronisation de la paie.
 */
export const projectActuals = pgTable(
  "project_actuals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    type: text("type", { enum: ["cost", "unbilled_sales", "billed_sales"] }).notNull(),
    transactionClass: text("transaction_class", { enum: ["time", "expense", "milestone", "payroll_adjustment"] }).notNull(),
    sourceId: uuid("source_id"),
    employeeId: uuid("employee_id"),
    date: date("date").notNull(),
    quantity: qty("quantity").notNull().default(1),
    unitPrice: money("unit_price").notNull().default(0),
    amount: money("amount").notNull(),
    description: text("description"),
    /** Vente non facturée incluse dans une proposition / facture */
    invoiceId: uuid("invoice_id"),
    reversed: boolean("reversed").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("actuals_project_idx").on(t.projectId, t.type)],
);

/* ───────────────────────────── Synchronisation ───────────────────────────── */

export const syncLog = pgTable(
  "sync_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    link: text("link").notNull(),
    source: text("source", { enum: ["facture", "paie", "projets"] }).notNull(),
    target: text("target", { enum: ["facture", "paie", "projets"] }).notNull(),
    status: text("status", { enum: ["success", "warning", "error"] }).notNull().default("success"),
    message: text("message").notNull(),
    count: integer("count").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("sync_log_org_idx").on(t.orgId, t.createdAt)],
);

export type Supplier = typeof suppliers.$inferSelect;
export type Role2 = typeof roles.$inferSelect;
export type PayRubric = typeof payRubrics.$inferSelect;
export type LeaveRequest = typeof leaveRequests.$inferSelect;
