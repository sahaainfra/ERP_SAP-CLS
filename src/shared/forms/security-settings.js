import { z } from 'zod';

export const RATE_CLASSES = ['auth', 'otp', 'export', 'write', 'read', 'webhook'];

const perMinute = z.number().int().min(1).max(100_000);
const limit = z.object({ ipPerMinute: perMinute, userPerMinute: perMinute }).strict();
const headerText = (max) => z.string().min(1).max(max).regex(/^[\x20-\x7E]+$/, 'Use plain printable characters on one line');
export const settingsSchema = z.object({
  rateLimits: z.object(Object.fromEntries(RATE_CLASSES.map((c) => [c, limit]))).strict(),
  headers: z.object({
    csp: headerText(2000).refine((v) => /(^|;\s*)frame-ancestors\s/.test(v), 'The policy must say who may frame the application (frame-ancestors)').refine((v) => /default-src\s/.test(v), 'The policy must have a default-src').refine((v) => !/script-src[^;]*'unsafe-(inline|eval)'/.test(v), 'Inline or eval scripts cannot be allowed'),
    hstsMaxAgeDays: z.number().int().min(1).max(730),
    hstsIncludeSubDomains: z.boolean(),
    referrerPolicy: z.enum(['no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin']),
    permissionsPolicy: headerText(400),
  }).strict(),
  cors: z.object({ allowedOrigins: z.array(z.string().url().max(200).refine((v) => new URL(v).origin === v, 'Use the origin only, such as https://erp.example.com')).max(20) }).strict(),
  exports: z.object({ personalApprovalThreshold: z.number().int().min(1).max(1_000_000) }).strict(),
}).strict();

export const settingsChangeSchema = z.object({ settings: settingsSchema, reason: z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500) }).strict();
