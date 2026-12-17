import { z } from "zod";

const optionalText = z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional());
const optionalKey = z.preprocess((value) => value === "" ? undefined : value, z.string().regex(/^[0-9a-f]{64}$/i).optional());
const postgresUrl = z.preprocess(
  (value) => value === "" ? undefined : value,
  z.string().regex(/^postgres(?:ql)?:\/\/\S+$/).optional(),
);
const flag = z.enum(["true", "false"]).transform((value) => value === "true");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().trim().min(1).default("localhost"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: postgresUrl,
  DATABASE_URL_UNPOOLED: postgresUrl,
  AUTH_ENABLED: flag.default(false),
  MEMBERSHIP_EXAM_BANK_FILE: optionalText,
  RAZORPAY_ENABLED: flag.default(false),
  RAZORPAY_ALLOW_LIVE: flag.default(false),
  RAZORPAY_KEY_ID: optionalText,
  RAZORPAY_KEY_SECRET: optionalText,
  RAZORPAY_WEBHOOK_SECRET: optionalText,
  EDUCATION_VISA_STORAGE_DIR: optionalText,
  EDUCATION_VISA_STORAGE_KEY: optionalKey,
  EDUCATION_VISA_SCAN_HOST: optionalText,
  EDUCATION_VISA_SCAN_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
  WEB_ORIGIN: z.url().default("http://localhost:3000"),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  JWT_ACCESS_SECRET: optionalKey,
  MFA_ENCRYPTION_KEY: optionalKey,
  SMTP_HOST: optionalText,
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: flag.default(false),
  SMTP_USER: optionalText,
  SMTP_PASSWORD: optionalText,
  EMAIL_FROM: optionalText,
}).superRefine((env, context) => {
  const production = env.NODE_ENV === "production";
  const requireField = (path: keyof typeof env, valid: boolean, message: string) => {
    if (!valid) context.addIssue({ code: "custom", path: [path], message });
  };

  if (env.DATABASE_URL_UNPOOLED) {
    requireField("DATABASE_URL", Boolean(env.DATABASE_URL), "Configure the primary database URL alongside the migration URL.");
  }

  if (env.AUTH_ENABLED || production) {
    requireField("AUTH_ENABLED", env.AUTH_ENABLED, "Authentication must be enabled in production.");
    for (const field of ["DATABASE_URL", "JWT_ACCESS_SECRET", "MFA_ENCRYPTION_KEY", "SMTP_HOST", "EMAIL_FROM"] as const) {
      requireField(field, Boolean(env[field]), "Required for authentication.");
    }
    requireField("MFA_ENCRYPTION_KEY", env.JWT_ACCESS_SECRET?.toLowerCase() !== env.MFA_ENCRYPTION_KEY?.toLowerCase(), "Use distinct keys.");
    requireField("SMTP_PASSWORD", Boolean(env.SMTP_USER) === Boolean(env.SMTP_PASSWORD), "Provide both SMTP credentials or neither.");
  }

  if (env.RAZORPAY_ENABLED) {
    requireField("AUTH_ENABLED", env.AUTH_ENABLED, "Authentication is required for checkout.");
    const key = env.RAZORPAY_KEY_ID ?? "";
    requireField("RAZORPAY_KEY_ID", /^rzp_(test|live)_[a-zA-Z0-9]+$/.test(key), "Set a Razorpay API key ID.");
    requireField("RAZORPAY_ALLOW_LIVE", !key.startsWith("rzp_live_") || env.RAZORPAY_ALLOW_LIVE, "Live payments require explicit enablement.");
    requireField("WEB_ORIGIN", !key.startsWith("rzp_live_") || URL.parse(env.WEB_ORIGIN)?.protocol === "https:", "Live payments require HTTPS.");
    requireField("RAZORPAY_KEY_SECRET", Boolean(env.RAZORPAY_KEY_SECRET), "Set the Razorpay API key secret.");
    requireField("RAZORPAY_WEBHOOK_SECRET", Boolean(env.RAZORPAY_WEBHOOK_SECRET) &&
      env.RAZORPAY_WEBHOOK_SECRET !== env.RAZORPAY_KEY_SECRET, "Set a separate Razorpay webhook secret.");
  }
  const visaStorage = ["EDUCATION_VISA_STORAGE_DIR", "EDUCATION_VISA_STORAGE_KEY", "EDUCATION_VISA_SCAN_HOST"] as const;
  if (visaStorage.some((field) => env[field])) {
    for (const field of visaStorage) requireField(field, Boolean(env[field]), "Required for secure visa document storage.");
    requireField("AUTH_ENABLED", env.AUTH_ENABLED, "Authentication is required for visa document storage.");
    requireField("EDUCATION_VISA_STORAGE_KEY", ![env.JWT_ACCESS_SECRET, env.MFA_ENCRYPTION_KEY]
      .some((key) => key?.toLowerCase() === env.EDUCATION_VISA_STORAGE_KEY?.toLowerCase()), "Use a distinct document storage key.");
  }

  const web = URL.parse(env.WEB_ORIGIN);
  requireField("WEB_ORIGIN", Boolean(web && web.origin === env.WEB_ORIGIN &&
    (web.protocol === "https:" || (!production && web.protocol === "http:"))), "Use the browser origin without a trailing slash.");

});

export function parseEnv(input: NodeJS.ProcessEnv) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fields = new Set(result.error.issues.map((issue) => issue.path.join(".")));
    throw new Error(`Invalid API configuration: ${[...fields].join(", ")}`);
  }

  return result.data;
}
