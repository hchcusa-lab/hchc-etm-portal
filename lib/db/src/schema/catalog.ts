import { pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { portalUsersTable } from "./users";

export const disciplinesTable = pgTable("disciplines", {
  id: uuid("id").defaultRandom().primaryKey(), name: text("name").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const titlesTable = pgTable("titles", {
  id: uuid("id").defaultRandom().primaryKey(), name: text("name").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const userDisciplinesTable = pgTable("user_disciplines", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  disciplineId: uuid("discipline_id").notNull().references(() => disciplinesTable.id, { onDelete: "cascade" }),
}, (table) => [uniqueIndex("user_disciplines_user_discipline_idx").on(table.userId, table.disciplineId)]);
export const userTitlesTable = pgTable("user_titles", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  titleId: uuid("title_id").notNull().references(() => titlesTable.id, { onDelete: "cascade" }),
}, (table) => [uniqueIndex("user_titles_user_title_idx").on(table.userId, table.titleId)]);

export const insertDisciplineSchema = createInsertSchema(disciplinesTable).omit({ id: true, createdAt: true });
export const insertTitleSchema = createInsertSchema(titlesTable).omit({ id: true, createdAt: true });
export const insertUserDisciplineSchema = createInsertSchema(userDisciplinesTable).omit({ id: true });
export const insertUserTitleSchema = createInsertSchema(userTitlesTable).omit({ id: true });
export type Discipline = typeof disciplinesTable.$inferSelect;
export type Title = typeof titlesTable.$inferSelect;
export type UserDiscipline = typeof userDisciplinesTable.$inferSelect;
export type UserTitle = typeof userTitlesTable.$inferSelect;
export type InsertDiscipline = z.infer<typeof insertDisciplineSchema>;