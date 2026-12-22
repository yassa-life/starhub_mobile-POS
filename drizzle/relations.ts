import { relations } from "drizzle-orm/relations";
import { salesInOrders, refundsInOrders, usersInAuth, profilesInApp, productsInInventory, productCostsInInventory, stockMovementsInInventory, saleItemsInOrders, saleItemCostsInOrders, refundItemsInOrders } from "./schema";

export const refundsInOrdersRelations = relations(refundsInOrders, ({one, many}) => ({
	salesInOrder: one(salesInOrders, {
		fields: [refundsInOrders.saleId],
		references: [salesInOrders.id]
	}),
	refundItemsInOrders: many(refundItemsInOrders),
}));

export const salesInOrdersRelations = relations(salesInOrders, ({many}) => ({
	refundsInOrders: many(refundsInOrders),
	saleItemsInOrders: many(saleItemsInOrders),
}));

export const profilesInAppRelations = relations(profilesInApp, ({one}) => ({
	usersInAuth: one(usersInAuth, {
		fields: [profilesInApp.id],
		references: [usersInAuth.id]
	}),
}));

export const usersInAuthRelations = relations(usersInAuth, ({many}) => ({
	profilesInApps: many(profilesInApp),
}));

export const productCostsInInventoryRelations = relations(productCostsInInventory, ({one}) => ({
	productsInInventory: one(productsInInventory, {
		fields: [productCostsInInventory.productId],
		references: [productsInInventory.id]
	}),
}));

export const productsInInventoryRelations = relations(productsInInventory, ({many}) => ({
	productCostsInInventories: many(productCostsInInventory),
	stockMovementsInInventories: many(stockMovementsInInventory),
	saleItemsInOrders: many(saleItemsInOrders),
}));

export const stockMovementsInInventoryRelations = relations(stockMovementsInInventory, ({one}) => ({
	productsInInventory: one(productsInInventory, {
		fields: [stockMovementsInInventory.productId],
		references: [productsInInventory.id]
	}),
}));

export const saleItemsInOrdersRelations = relations(saleItemsInOrders, ({one, many}) => ({
	salesInOrder: one(salesInOrders, {
		fields: [saleItemsInOrders.saleId],
		references: [salesInOrders.id]
	}),
	productsInInventory: one(productsInInventory, {
		fields: [saleItemsInOrders.productId],
		references: [productsInInventory.id]
	}),
	saleItemCostsInOrders: many(saleItemCostsInOrders),
	refundItemsInOrders: many(refundItemsInOrders),
}));

export const saleItemCostsInOrdersRelations = relations(saleItemCostsInOrders, ({one}) => ({
	saleItemsInOrder: one(saleItemsInOrders, {
		fields: [saleItemCostsInOrders.saleItemId],
		references: [saleItemsInOrders.id]
	}),
}));

export const refundItemsInOrdersRelations = relations(refundItemsInOrders, ({one}) => ({
	refundsInOrder: one(refundsInOrders, {
		fields: [refundItemsInOrders.refundId],
		references: [refundsInOrders.id]
	}),
	saleItemsInOrder: one(saleItemsInOrders, {
		fields: [refundItemsInOrders.saleItemId],
		references: [saleItemsInOrders.id]
	}),
}));