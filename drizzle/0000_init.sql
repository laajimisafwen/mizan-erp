CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" uuid,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'company' NOT NULL,
	"tax_id" text,
	"address" text,
	"city" text,
	"email" text,
	"phone" text,
	"vat_exempt" boolean DEFAULT false NOT NULL,
	"withholding_rate" numeric(7, 3) DEFAULT 0 NOT NULL,
	"vat_withholding_rate" numeric(7, 3) DEFAULT 0 NOT NULL,
	"payment_terms_days" integer DEFAULT 30 NOT NULL,
	"notes" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"product_id" uuid,
	"description" text NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"unit" text DEFAULT 'U' NOT NULL,
	"unit_price" numeric(16, 3) NOT NULL,
	"discount_pct" numeric(7, 3) DEFAULT 0 NOT NULL,
	"vat_rate" numeric(7, 3) NOT NULL,
	"fodec" boolean DEFAULT false NOT NULL,
	"total_ht" numeric(16, 3) NOT NULL,
	"fodec_amount" numeric(16, 3) DEFAULT 0 NOT NULL,
	"vat_amount" numeric(16, 3) NOT NULL,
	"total_ttc" numeric(16, 3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"type" text NOT NULL,
	"number" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"customer_id" uuid NOT NULL,
	"project_id" uuid,
	"source_document_id" uuid,
	"issue_date" date NOT NULL,
	"due_date" date,
	"notes" text,
	"total_ht" numeric(16, 3) DEFAULT 0 NOT NULL,
	"total_discount" numeric(16, 3) DEFAULT 0 NOT NULL,
	"total_fodec" numeric(16, 3) DEFAULT 0 NOT NULL,
	"total_vat" numeric(16, 3) DEFAULT 0 NOT NULL,
	"stamp_duty" numeric(16, 3) DEFAULT 0 NOT NULL,
	"total_ttc" numeric(16, 3) DEFAULT 0 NOT NULL,
	"withholding_amount" numeric(16, 3) DEFAULT 0 NOT NULL,
	"vat_withholding_amount" numeric(16, 3) DEFAULT 0 NOT NULL,
	"net_to_pay" numeric(16, 3) DEFAULT 0 NOT NULL,
	"vat_summary" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"paid_amount" numeric(16, 3) DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"validated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_pay_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"label" text NOT NULL,
	"amount" numeric(16, 3) NOT NULL,
	"cnss" boolean DEFAULT true NOT NULL,
	"taxable" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"matricule" text NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"email" text,
	"cin" text,
	"cnss_number" text,
	"position" text,
	"department" text,
	"hire_date" date,
	"contract_type" text DEFAULT 'CDI' NOT NULL,
	"base_salary" numeric(16, 3) DEFAULT 0 NOT NULL,
	"weekly_hours" integer DEFAULT 48 NOT NULL,
	"head_of_family" boolean DEFAULT false NOT NULL,
	"children" integer DEFAULT 0 NOT NULL,
	"student_children" integer DEFAULT 0 NOT NULL,
	"disabled_children" integer DEFAULT 0 NOT NULL,
	"dependent_parents" integer DEFAULT 0 NOT NULL,
	"bank_rib" text,
	"cost_rate" numeric(16, 3) DEFAULT 0 NOT NULL,
	"bill_rate" numeric(16, 3) DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"employee_id" uuid,
	"date" date NOT NULL,
	"category" text DEFAULT 'expense' NOT NULL,
	"description" text NOT NULL,
	"amount" numeric(16, 3) NOT NULL,
	"billable" boolean DEFAULT true NOT NULL,
	"markup_pct" numeric(7, 3) DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"invoice_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "number_sequences" (
	"org_id" uuid NOT NULL,
	"key" text NOT NULL,
	"last_value" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "number_sequences_org_id_key_pk" PRIMARY KEY("org_id","key")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"legal_form" text DEFAULT 'SARL',
	"tax_id" text,
	"trade_register" text,
	"cnss_employer_number" text,
	"address" text,
	"city" text,
	"phone" text,
	"email" text,
	"bank_rib" text,
	"stamp_duty" numeric(16, 3) DEFAULT 1 NOT NULL,
	"fodec_rate" numeric(7, 3) DEFAULT 1 NOT NULL,
	"withholding_threshold" numeric(16, 3) DEFAULT 1000 NOT NULL,
	"default_payment_terms_days" integer DEFAULT 30 NOT NULL,
	"invoice_prefix" text DEFAULT 'FA' NOT NULL,
	"quote_prefix" text DEFAULT 'DV' NOT NULL,
	"credit_note_prefix" text DEFAULT 'AV' NOT NULL,
	"payroll_settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"date" date NOT NULL,
	"amount" numeric(16, 3) NOT NULL,
	"method" text DEFAULT 'transfer' NOT NULL,
	"reference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payroll_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"params" jsonb NOT NULL,
	"total_gross" numeric(16, 3) DEFAULT 0 NOT NULL,
	"total_net" numeric(16, 3) DEFAULT 0 NOT NULL,
	"total_cnss_employee" numeric(16, 3) DEFAULT 0 NOT NULL,
	"total_cnss_employer" numeric(16, 3) DEFAULT 0 NOT NULL,
	"total_irpp" numeric(16, 3) DEFAULT 0 NOT NULL,
	"total_css" numeric(16, 3) DEFAULT 0 NOT NULL,
	"total_employer_cost" numeric(16, 3) DEFAULT 0 NOT NULL,
	"validated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payslips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"inputs" jsonb NOT NULL,
	"result" jsonb NOT NULL,
	"gross_salary" numeric(16, 3) NOT NULL,
	"net_salary" numeric(16, 3) NOT NULL,
	"cnss_employee" numeric(16, 3) NOT NULL,
	"cnss_employer" numeric(16, 3) NOT NULL,
	"irpp" numeric(16, 3) NOT NULL,
	"css" numeric(16, 3) NOT NULL,
	"employer_cost" numeric(16, 3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'service' NOT NULL,
	"unit" text DEFAULT 'U' NOT NULL,
	"unit_price" numeric(16, 3) DEFAULT 0 NOT NULL,
	"vat_rate" numeric(7, 3) DEFAULT 19 NOT NULL,
	"fodec" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_budget_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"planned_cost" numeric(16, 3) DEFAULT 0 NOT NULL,
	"planned_revenue" numeric(16, 3) DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_members" (
	"project_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"role" text DEFAULT 'Consultant' NOT NULL,
	"cost_rate" numeric(16, 3) DEFAULT 0 NOT NULL,
	"bill_rate" numeric(16, 3) DEFAULT 0 NOT NULL,
	CONSTRAINT "project_members_project_id_employee_id_pk" PRIMARY KEY("project_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "project_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"due_date" date,
	"amount" numeric(16, 3) NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"invoice_id" uuid
);
--> statement-breakpoint
CREATE TABLE "project_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"wbs" text NOT NULL,
	"name" text NOT NULL,
	"planned_hours" numeric(14, 3) DEFAULT 0 NOT NULL,
	"progress_pct" numeric(7, 3) DEFAULT 0 NOT NULL,
	"assignee_id" uuid,
	"start_date" date,
	"end_date" date,
	"status" text DEFAULT 'todo' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"customer_id" uuid,
	"manager_id" uuid,
	"description" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"billing_method" text DEFAULT 'time_materials' NOT NULL,
	"contract_value" numeric(16, 3) DEFAULT 0 NOT NULL,
	"start_date" date,
	"end_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "time_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"task_id" uuid,
	"employee_id" uuid NOT NULL,
	"date" date NOT NULL,
	"hours" numeric(14, 3) NOT NULL,
	"description" text,
	"billable" boolean DEFAULT true NOT NULL,
	"cost_rate" numeric(16, 3) DEFAULT 0 NOT NULL,
	"bill_rate" numeric(16, 3) DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"invoice_id" uuid,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'admin' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_lines" ADD CONSTRAINT "document_lines_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_pay_items" ADD CONSTRAINT "employee_pay_items_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "number_sequences" ADD CONSTRAINT "number_sequences_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_run_id_payroll_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."payroll_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_budget_lines" ADD CONSTRAINT "project_budget_lines_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_milestones" ADD CONSTRAINT "project_milestones_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_org_idx" ON "audit_log" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "customers_org_code_uq" ON "customers" USING btree ("org_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "documents_org_type_number_uq" ON "documents" USING btree ("org_id","type","number");--> statement-breakpoint
CREATE INDEX "documents_org_type_idx" ON "documents" USING btree ("org_id","type","issue_date");--> statement-breakpoint
CREATE UNIQUE INDEX "employees_org_matricule_uq" ON "employees" USING btree ("org_id","matricule");--> statement-breakpoint
CREATE INDEX "expense_project_idx" ON "expenses" USING btree ("project_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_runs_period_uq" ON "payroll_runs" USING btree ("org_id","year","month");--> statement-breakpoint
CREATE UNIQUE INDEX "products_org_ref_uq" ON "products" USING btree ("org_id","reference");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_org_code_uq" ON "projects" USING btree ("org_id","code");--> statement-breakpoint
CREATE INDEX "time_project_idx" ON "time_entries" USING btree ("project_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uq" ON "users" USING btree ("email");