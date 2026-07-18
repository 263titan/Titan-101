import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

export const devices = sqliteTable('devices', {
  id:           text('id').primaryKey(),
  name:         text('name').notNull(),
  vendor:       text('vendor').notNull(),
  model:        text('model').notNull(),
  type:         text('type', { enum: ['printer','cutter','print-and-cut','spectrophotometer'] }).notNull(),
  protocol:     text('protocol', { enum: ['usb','ethernet','wifi'] }).notNull(),
  address:      text('address').notNull(),
  driverVersion:text('driver_version'),
  capabilities: text('capabilities').notNull().default('{}'),  // JSON
  createdAt:    text('created_at').notNull(),
  updatedAt:    text('updated_at').notNull(),
});

export const deviceTelemetry = sqliteTable('device_telemetry', {
  id:           text('id').primaryKey(),
  deviceId:     text('device_id').notNull().references(() => devices.id, { onDelete: 'cascade' }),
  state:        text('state', { enum: ['idle','busy','error','offline','warming-up'] }).notNull(),
  inkLevels:    text('ink_levels').notNull().default('[]'),  // JSON
  currentJobId: text('current_job_id'),
  jobProgress:  real('job_progress'),
  errorCodes:   text('error_codes').notNull().default('[]'), // JSON
  headTempC:    real('head_temp_c'),
  recordedAt:   text('recorded_at').notNull(),
});

export const licenses = sqliteTable('licenses', {
  id:          text('id').primaryKey(),
  type:        text('type', { enum: ['trial','standard','professional','enterprise'] }).notNull(),
  seats:       integer('seats').notNull().default(1),
  activations: integer('activations').notNull().default(0),
  features:    text('features').notNull().default('[]'),  // JSON
  token:       text('token').notNull().unique(),           // signed JWT
  issuedAt:    text('issued_at').notNull(),
  expiresAt:   text('expires_at').notNull(),
  revokedAt:   text('revoked_at'),
});

export const licenseActivations = sqliteTable('license_activations', {
  id:          text('id').primaryKey(),
  licenseId:   text('license_id').notNull().references(() => licenses.id),
  machineId:   text('machine_id').notNull(),
  activatedAt: text('activated_at').notNull(),
  revokedAt:   text('revoked_at'),
});

export type Device            = typeof devices.$inferSelect;
export type NewDevice         = typeof devices.$inferInsert;
export type DeviceTelemetry   = typeof deviceTelemetry.$inferSelect;
export type License           = typeof licenses.$inferSelect;
export type NewLicense        = typeof licenses.$inferInsert;
export type LicenseActivation = typeof licenseActivations.$inferSelect;
