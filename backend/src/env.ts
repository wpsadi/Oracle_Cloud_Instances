import { z } from "zod";

export const env = z
	.object({
		PORT: z.coerce.number().int().default(3000),
		HOST: z.string().default("0.0.0.0"),
		APP_PASSWORD: z.string().optional().transform((v) => v || undefined),
		MAX_ATTEMPTS: z.coerce.number().int().positive().default(100),
		STATIC_DIR: z.string().default("./public"),
		QUIET: z.stringbool().default(false),
	})
	.parse(process.env);
