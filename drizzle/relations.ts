import { relations } from "drizzle-orm/relations";
import { usersInAuth, profilesInApp, productsInInventory, productCostsInInventory, stockMovementsInInventory, salesInOrders, saleItemsInOrders, saleItemCostsInOrders } from "./schema";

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
}));

export const salesInOrdersRelations = relations(salesInOrders, ({many}) => ({
	saleItemsInOrders: many(saleItemsInOrders),
}));

export const saleItemCostsInOrdersRelations = relations(saleItemCostsInOrders, ({one}) => ({
	saleItemsInOrder: one(saleItemsInOrders, {
		fields: [saleItemCostsInOrders.saleItemId],
		references: [saleItemsInOrders.id]
	}),
}));