import { z } from 'zod';

export const usernameSchema = z
  .string()
  .min(3)
  .max(32)
  .regex(/^[a-z0-9._]+$/, 'Username must be lowercase a-z, 0-9, dot, underscore');

export const passwordSchema = z.string().min(6).max(128);

export const loginInputSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1), // no complexity check on login, only on change
});
export type LoginInput = z.infer<typeof loginInputSchema>;

export const changePasswordInputSchema = z.object({
  oldPassword: z.string().min(1),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordInputSchema>;
