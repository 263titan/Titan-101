import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id:         text('id').primaryKey(),
  email:      text('email').notNull().unique(),
  name:       text('name').notNull(),
  avatarUrl:  text('avatar_url'),
  role:       text('role', { enum: ['operator', 'supervisor', 'admin'] }).notNull().default('operator'),
  createdAt:  text('created_at').notNull(),
  updatedAt:  text('updated_at').notNull(),
});

export const sessions = sqliteTable('sessions', {
  id:           text('id').primaryKey(),
  userId:       text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accessToken:  text('access_token').notNull(),
  refreshToken: text('refresh_token').notNull(),
  expiresAt:    text('expires_at').notNull(),
  createdAt:    text('created_at').notNull(),
});

export const roles = sqliteTable('roles', {
  id:          text('id').primaryKey(),
  name:        text('name').notNull().unique(),
  permissions: text('permissions').notNull().default('[]'), // JSON array
  createdAt:   text('created_at').notNull(),
});

export type User    = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type Session    = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;
