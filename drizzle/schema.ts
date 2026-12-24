import { pgTable, pgSchema, index, foreignKey, unique, pgPolicy, uuid, text, numeric, timestamp, jsonb, boolean, integer, check, bigserial, primaryKey, bigint, pgView } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

export const orders = pgSchema("orders");
export const inventory = pgSchema("inventory");
// owned by Supabase Auth; only the id is needed, for the foreign key
export const usersInAuth = pgSchema("auth").table("users", { id: uuid().primaryKey().notNull() });

export const app = pgSchema("app");
export const userRoleInApp = app.enum("user_role", ['super_admin', 'admin', 'cashier'])
export const channelInOrders = orders.enum("channel", ['store', 'online'])
export const saleStatusInOrders = orders.enum("sale_status", ['completed', 'pending', 'confirmed', 'shipped', 'delivered', 'cancelled'])

export const refundSeqInOrders = orders.sequence("refund_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const barcodeSeqInInventory = inventory.sequence("barcode_seq", {  startWith: "1000", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const invoiceSeqInOrders = orders.sequence("invoice_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const onlineSeqInOrders = orders.sequence("online_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })

export const refundsInOrders = orders.table("refunds", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	refundNo: text("refund_no").notNull(),
	saleId: uuid("sale_id").notNull(),
	amount: numeric({ precision: 12, scale:  2 }).notNull(),
	reason: text().notNull(),
	byUser: uuid("by_user").default(sql`auth.uid()`),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	requestId: uuid("request_id"),
	requestItems: jsonb("request_items"),
	paidOut: boolean("paid_out").default(true).notNull(),
}, (table) => [
	index("refunds_created_idx").using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	index("refunds_sale_id_idx").using("btree", table.saleId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.saleId],
			foreignColumns: [salesInOrders.id],
			name: "refunds_sale_id_fkey"
		}).onDelete("cascade"),
	unique("refunds_refund_no_key").on(table.refundNo),
	unique("refunds_request_id_key").on(table.requestId),
	pgPolicy("refunds_read", { as: "permissive", for: "select", to: ["authenticated"], using: sql`(( SELECT app.can('reports'::text) AS can) OR ( SELECT app.can('refunds'::text) AS can) OR (EXISTS ( SELECT 1
   FROM orders.sales s
  WHERE (s.id = refunds.sale_id))))` }),
]);

export const invoiceTemplatesInApp = app.table("invoice_templates", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	name: text().notNull(),
	html: text().notNull(),
	widthMm: integer("width_mm").default(80).notNull(),
	isDefault: boolean("is_default").default(false).notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	layout: jsonb(),
}, (table) => [
	pgPolicy("inv_tpl_write", { as: "permissive", for: "update", to: ["authenticated"], using: sql`( SELECT app.can('designs'::text) AS can)`, withCheck: sql`( SELECT app.can('designs'::text) AS can)`  }),
	pgPolicy("inv_tpl_read", { as: "permissive", for: "select", to: ["public"] }),
]);

export const stickerTemplatesInApp = app.table("sticker_templates", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	name: text().notNull(),
	widthMm: numeric("width_mm").default('50').notNull(),
	heightMm: numeric("height_mm").default('30').notNull(),
	layout: jsonb().default([]).notNull(),
	isDefault: boolean("is_default").default(false).notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	pgPolicy("stk_tpl_write", { as: "permissive", for: "update", to: ["authenticated"], using: sql`( SELECT app.can('designs'::text) AS can)`, withCheck: sql`( SELECT app.can('designs'::text) AS can)`  }),
	pgPolicy("stk_tpl_read", { as: "permissive", for: "select", to: ["public"] }),
]);

export const productsInInventory = inventory.table("products", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	sku: text(),
	barcode: text().default(sql`(\'SB-\'::text || lpad((nextval(\'inventory.barcode_seq\'::regclass))::text, 6, \'0\'::text))`).notNull(),
	name: text().notNull(),
	description: text().default('').notNull(),
	category: text().default('').notNull(),
	sellingPrice: numeric("selling_price", { precision: 12, scale:  2 }).notNull(),
	declaredCost: numeric("declared_cost", { precision: 12, scale:  2 }).default('0').notNull(),
	stock: integer().default(0).notNull(),
	reorderLevel: integer("reorder_level").default(0).notNull(),
	imageUrl: text("image_url"),
	onlineVisible: boolean("online_visible").default(false).notNull(),
	active: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("products_sku_key").on(table.sku),
	unique("products_barcode_key").on(table.barcode),
	pgPolicy("prod_read", { as: "permissive", for: "select", to: ["authenticated"], using: sql`( SELECT app.is_staff() AS is_staff)` }),
	check("products_selling_price_check", sql`selling_price >= (0)::numeric`),
	check("products_declared_cost_check", sql`declared_cost >= (0)::numeric`),
]);

export const productCostsInInventory = inventory.table("product_costs", {
	productId: uuid("product_id").primaryKey().notNull(),
	realCost: numeric("real_cost", { precision: 12, scale:  2 }).default('0').notNull(),
}, (table) => [
	foreignKey({
			columns: [table.productId],
			foreignColumns: [productsInInventory.id],
			name: "product_costs_product_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("cost_read", { as: "permissive", for: "select", to: ["authenticated"], using: sql`( SELECT app.can('products'::text) AS can)` }),
	check("product_costs_real_cost_check", sql`real_cost >= (0)::numeric`),
]);

export const stockMovementsInInventory = inventory.table("stock_movements", {
	id: bigserial({ mode: "bigint" }).primaryKey().notNull(),
	productId: uuid("product_id").notNull(),
	delta: integer().notNull(),
	reason: text().notNull(),
	ref: text(),
	byUser: uuid("by_user").default(sql`auth.uid()`),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("stock_movements_product_idx").using("btree", table.productId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.productId],
			foreignColumns: [productsInInventory.id],
			name: "stock_movements_product_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("mov_read", { as: "permissive", for: "select", to: ["authenticated"], using: sql`( SELECT app.can('products'::text) AS can)` }),
]);

export const salesInOrders = orders.table("sales", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	invoiceNo: text("invoice_no").notNull(),
	channel: channelInOrders().notNull(),
	status: saleStatusInOrders().default('completed').notNull(),
	cashierId: uuid("cashier_id").default(sql`auth.uid()`),
	customerName: text("customer_name"),
	customerPhone: text("customer_phone"),
	customerEmail: text("customer_email"),
	customerAddress: text("customer_address"),
	notes: text(),
	paymentMethod: text("payment_method").default('cash').notNull(),
	subtotal: numeric({ precision: 12, scale:  2 }).notNull(),
	discount: numeric({ precision: 12, scale:  2 }).default('0').notNull(),
	total: numeric({ precision: 12, scale:  2 }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	voidReason: text("void_reason"),
	requestId: uuid("request_id"),
	voidedAt: timestamp("voided_at", { withTimezone: true, mode: 'string' }),
	requestHash: text("request_hash"),
}, (table) => [
	index("sales_channel_status_created_idx").using("btree", table.channel.asc().nullsLast().op("enum_ops"), table.status.asc().nullsLast().op("enum_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
	index("sales_created_at_idx").using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	index("sales_voided_idx").using("btree", sql`COALESCE(voided_at, created_at)`).where(sql`(status = 'cancelled'::orders.sale_status)`),
	unique("sales_invoice_no_key").on(table.invoiceNo),
	unique("sales_request_id_key").on(table.requestId),
	pgPolicy("sales_read", { as: "permissive", for: "select", to: ["authenticated"], using: sql`(( SELECT app.is_staff() AS is_staff) AND (( SELECT app.can('reports'::text) AS can) OR ( SELECT app.can('refunds'::text) AS can) OR (cashier_id = ( SELECT auth.uid() AS uid)) OR ((channel = 'online'::orders.channel) AND ( SELECT app.can('online_orders'::text) AS can))))` }),
]);

export const saleItemsInOrders = orders.table("sale_items", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	saleId: uuid("sale_id").notNull(),
	productId: uuid("product_id"),
	name: text().notNull(),
	qty: integer().notNull(),
	unitPrice: numeric("unit_price", { precision: 12, scale:  2 }).notNull(),
	declaredCost: numeric("declared_cost", { precision: 12, scale:  2 }).default('0').notNull(),
}, (table) => [
	index("sale_items_product_idx").using("btree", table.productId.asc().nullsLast().op("uuid_ops")),
	index("sale_items_sale_id_idx").using("btree", table.saleId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.saleId],
			foreignColumns: [salesInOrders.id],
			name: "sale_items_sale_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.productId],
			foreignColumns: [productsInInventory.id],
			name: "sale_items_product_id_fkey"
		}).onDelete("set null"),
	pgPolicy("items_read", { as: "permissive", for: "select", to: ["authenticated"], using: sql`(( SELECT app.can('reports'::text) AS can) OR ( SELECT app.can('refunds'::text) AS can) OR (EXISTS ( SELECT 1
   FROM orders.sales s
  WHERE (s.id = sale_items.sale_id))))` }),
	check("sale_items_qty_check", sql`qty > 0`),
]);

export const saleItemCostsInOrders = orders.table("sale_item_costs", {
	saleItemId: uuid("sale_item_id").primaryKey().notNull(),
	realCost: numeric("real_cost", { precision: 12, scale:  2 }).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.saleItemId],
			foreignColumns: [saleItemsInOrders.id],
			name: "sale_item_costs_sale_item_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("itemcost_read", { as: "permissive", for: "select", to: ["authenticated"], using: sql`(( SELECT app.is_admin() AS is_admin) AND ( SELECT app.can('reports'::text) AS can))` }),
]);

export const profilesInApp = app.table("profiles", {
	id: uuid().primaryKey().notNull(),
	fullName: text("full_name").default('').notNull(),
	role: userRoleInApp().default('cashier').notNull(),
	active: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.id],
			foreignColumns: [usersInAuth.id],
			name: "profiles_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("profiles_read", { as: "permissive", for: "select", to: ["authenticated"], using: sql`((id = ( SELECT auth.uid() AS uid)) OR ( SELECT app.is_staff() AS is_staff))` }),
	pgPolicy("profiles_super_delete", { as: "permissive", for: "delete", to: ["public"] }),
	pgPolicy("profiles_super_write", { as: "permissive", for: "update", to: ["public"] }),
]);

export const settingsInApp = app.table("settings", {
	key: text().primaryKey().notNull(),
	value: jsonb().notNull(),
}, (table) => [
	pgPolicy("settings_write", { as: "permissive", for: "all", to: ["public"], using: sql`app.is_super()`, withCheck: sql`app.is_super()`  }),
	pgPolicy("settings_read", { as: "permissive", for: "select", to: ["public"] }),
]);

export const refundItemsInOrders = orders.table("refund_items", {
	refundId: uuid("refund_id").notNull(),
	saleItemId: uuid("sale_item_id").notNull(),
	qty: integer().notNull(),
}, (table) => [
	index("refund_items_sale_item_id_idx").using("btree", table.saleItemId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.refundId],
			foreignColumns: [refundsInOrders.id],
			name: "refund_items_refund_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.saleItemId],
			foreignColumns: [saleItemsInOrders.id],
			name: "refund_items_sale_item_id_fkey"
		}).onDelete("cascade"),
	primaryKey({ columns: [table.refundId, table.saleItemId], name: "refund_items_pkey"}),
	pgPolicy("refund_items_read", { as: "permissive", for: "select", to: ["authenticated"], using: sql`(( SELECT app.can('reports'::text) AS can) OR ( SELECT app.can('refunds'::text) AS can) OR (EXISTS ( SELECT 1
   FROM orders.refunds r
  WHERE (r.id = refund_items.refund_id))))` }),
	check("refund_items_qty_check", sql`qty > 0`),
]);
export const reportLinesRealInOrders = orders.view("report_lines_real", {	itemId: uuid("item_id"),
	saleId: uuid("sale_id"),
	invoiceNo: text("invoice_no"),
	channel: channelInOrders(),
	status: saleStatusInOrders(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }),
	name: text(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	qty: bigint({ mode: "number" }),
	unitPrice: numeric("unit_price", { precision: 12, scale:  2 }),
	declaredCost: numeric("declared_cost", { precision: 12, scale:  2 }),
	revenue: numeric(),
	declaredCostTotal: numeric("declared_cost_total"),
	declaredProfit: numeric("declared_profit"),
	realCost: numeric("real_cost", { precision: 12, scale:  2 }),
	realCostTotal: numeric("real_cost_total"),
	realProfit: numeric("real_profit"),
}).with({"securityInvoker":true}).as(sql`SELECT l.item_id, l.sale_id, l.invoice_no, l.channel, l.status, l.created_at, l.name, l.qty, l.unit_price, l.declared_cost, l.revenue, l.declared_cost_total, l.declared_profit, c.real_cost, l.qty::numeric * c.real_cost AS real_cost_total, l.revenue - l.qty::numeric * c.real_cost AS real_profit FROM orders.report_lines l JOIN orders.sale_item_costs c ON c.sale_item_id = l.item_id`);

export const storeInfo = pgView("store_info", {	name: text(),
	address: text(),
	phone: text(),
	open: boolean(),
}).as(sql`SELECT value ->> 'name'::text AS name, value ->> 'address'::text AS address, value ->> 'phone'::text AS phone, (EXISTS ( SELECT 1 FROM app.settings f WHERE f.key = 'feature:online_shop'::text AND f.value = 'true'::jsonb)) AS open FROM app.settings WHERE key = 'shop'::text`);

export const reportLinesInOrders = orders.view("report_lines", {	itemId: uuid("item_id"),
	saleId: uuid("sale_id"),
	invoiceNo: text("invoice_no"),
	channel: channelInOrders(),
	status: saleStatusInOrders(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }),
	name: text(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	qty: bigint({ mode: "number" }),
	unitPrice: numeric("unit_price", { precision: 12, scale:  2 }),
	declaredCost: numeric("declared_cost", { precision: 12, scale:  2 }),
	revenue: numeric(),
	declaredCostTotal: numeric("declared_cost_total"),
	declaredProfit: numeric("declared_profit"),
}).with({"securityInvoker":true}).as(sql`SELECT i.id AS item_id, s.id AS sale_id, s.invoice_no, s.channel, s.status, s.created_at, i.name, x.q AS qty, i.unit_price, i.declared_cost, x.q::numeric * i.unit_price - x.d AS revenue, x.q::numeric * i.declared_cost AS declared_cost_total, x.q::numeric * i.unit_price - x.d - x.q::numeric * i.declared_cost AS declared_profit FROM orders.sales s JOIN orders.sale_items i ON i.sale_id = s.id LEFT JOIN LATERAL ( SELECT sum(r.qty) AS qty FROM orders.refund_items r WHERE r.sale_item_id = i.id) back ON true CROSS JOIN LATERAL ( SELECT i.qty - COALESCE(back.qty, 0::bigint) AS q, CASE WHEN s.discount > 0::numeric THEN (i.qty - COALESCE(back.qty, 0::bigint))::numeric * i.unit_price * s.discount / s.subtotal ELSE 0::numeric END AS d) x WHERE s.status <> 'cancelled'::orders.sale_status AND x.q > 0`);

export const storeProducts = pgView("store_products", {	id: uuid(),
	name: text(),
	description: text(),
	category: text(),
	sellingPrice: numeric("selling_price", { precision: 12, scale:  2 }),
	imageUrl: text("image_url"),
	inStock: boolean("in_stock"),
	stock: integer(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }),
}).as(sql`SELECT id, name, description, category, selling_price, image_url, stock > 0 AS in_stock, stock, created_at FROM inventory.products WHERE online_visible AND active AND ((EXISTS ( SELECT 1 FROM app.settings WHERE settings.key = 'feature:online_shop'::text AND settings.value = 'true'::jsonb)) OR ( SELECT app.is_super() AS is_super))`);