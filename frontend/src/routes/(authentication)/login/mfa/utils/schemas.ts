import { z } from 'zod';
import type { ZodSchema } from '#lib/utils/schemas.js';

export const mfaAuthenticateSchema: ZodSchema = z.object({
	code: z.string().regex(/^\d{6,8}$/, { error: 'incorrectCode' }) // Recovery codes are 8 digits long
});
