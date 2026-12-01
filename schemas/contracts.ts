import { z } from 'zod';

export const roles = ['admin', 'operator', 'viewer'] as const;
export const connectionTypes = ['REST API', 'Database', 'Message Queue', 'File Transfer'] as const;
export const statuses = ['Pending', 'Running', 'Succeeded', 'Failed', 'Retrying'] as const;
const name = z.string().trim().min(1).max(120);
export const login = z.object({ username: z.string().min(1), password: z.string().min(1) });
export const connection = z.strictObject({
  name,
  type: z.enum(connectionTypes),
  reachable: z.boolean().default(true),
});
export const integration = z
  .strictObject({
    name,
    sourceId: z.uuid(),
    destinationId: z.uuid(),
    mapping: z.record(z.string().min(1), z.string().min(1)),
  })
  .refine((value) => value.sourceId !== value.destinationId, 'Choose distinct connections');
export const execution = z.strictObject({
  payload: z.record(z.string(), z.unknown()),
  failure: z.enum(['none', 'transient', 'permanent']).default('none'),
});
export const message = z.strictObject({
  id: z.string().min(1).max(120),
  payload: z.record(z.string(), z.unknown()),
  failure: z.enum(['none', 'transient', 'permanent']).default('none'),
});
export const bulk = z.array(message).min(1).max(100);
export const errorResponse = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
export const connectionResponse = connection.extend({ id: z.uuid(), locked: z.boolean() });
export const integrationResponse = z.object({
  id: z.uuid(),
  name,
  sourceId: z.uuid(),
  destinationId: z.uuid(),
  mapping: z.record(z.string(), z.string()),
  locked: z.boolean(),
  active: z.boolean(),
});
export const executionResponse = z.object({
  id: z.uuid(),
  integrationName: name,
  status: z.enum(statuses),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  durationMs: z.number().nullable(),
  request: z.record(z.string(), z.unknown()),
  response: z.record(z.string(), z.unknown()).nullable(),
  attempts: z.number().int().positive(),
});
