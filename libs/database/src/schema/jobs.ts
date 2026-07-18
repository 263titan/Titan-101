import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

export const jobs = sqliteTable('jobs', {
  id:              text('id').primaryKey(),
  title:           text('title').notNull(),
  status:          text('status', {
    enum: ['draft','queued','preflight','ripping','printing','cutting','completed','failed','cancelled'],
  }).notNull().default('draft'),
  type:            text('type', { enum: ['print','cut','print-and-cut'] }).notNull(),
  deviceId:        text('device_id'),
  presetId:        text('preset_id'),
  priority:        text('priority', { enum: ['low','normal','high','urgent'] }).notNull().default('normal'),
  metadata:        text('metadata').notNull().default('{}'),    // JSON
  progressPercent: real('progress_percent'),
  errorMessage:    text('error_message'),
  // Cost fields (cents)
  materialCostCents: integer('material_cost_cents'),
  inkCostCents:      integer('ink_cost_cents'),
  labourCostCents:   integer('labour_cost_cents'),
  currency:          text('currency').default('USD'),
  createdAt:       text('created_at').notNull(),
  updatedAt:       text('updated_at').notNull(),
  startedAt:       text('started_at'),
  completedAt:     text('completed_at'),
});

export const jobSteps = sqliteTable('job_steps', {
  id:          text('id').primaryKey(),
  jobId:       text('job_id').notNull().references(() => jobs.id, { onDelete: 'cascade' }),
  step:        text('step').notNull(),
  status:      text('status', { enum: ['pending','running','completed','failed'] }).notNull().default('pending'),
  startedAt:   text('started_at'),
  completedAt: text('completed_at'),
  errorMessage:text('error_message'),
  metadata:    text('metadata').default('{}'),
});

export const jobAssets = sqliteTable('job_assets', {
  id:          text('id').primaryKey(),
  jobId:       text('job_id').notNull().references(() => jobs.id, { onDelete: 'cascade' }),
  filename:    text('filename').notNull(),
  filePath:    text('file_path').notNull(),
  contentType: text('content_type').notNull(),
  sizeBytes:   integer('size_bytes').notNull(),
  checksum:    text('checksum').notNull(),
  createdAt:   text('created_at').notNull(),
});

export type Job       = typeof jobs.$inferSelect;
export type NewJob    = typeof jobs.$inferInsert;
export type JobStep   = typeof jobSteps.$inferSelect;
export type JobAsset  = typeof jobAssets.$inferSelect;
