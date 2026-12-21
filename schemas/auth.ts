import { z } from 'zod';

export const PUBLIC_REGISTER_ROLES = ['CUSTOMER', 'SHOP', 'TRAVELLER'] as const;
export const MARKETPLACE_ROLES = ['CUSTOMER', 'SHOP', 'TRAVELLER'] as const;

export const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().email('Invalid email address').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  phone: z.string().min(8, 'Phone number must be at least 8 digits').max(24),
  role: z.enum(PUBLIC_REGISTER_ROLES).default('CUSTOMER'),
  consentAccepted: z.literal(true, {
    error: 'You must agree to the Draft Terms and Privacy Policy before creating an account',
  }),
});

export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const switchRoleSchema = z.object({
  role: z.enum(MARKETPLACE_ROLES),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type SwitchRoleInput = z.infer<typeof switchRoleSchema>;
