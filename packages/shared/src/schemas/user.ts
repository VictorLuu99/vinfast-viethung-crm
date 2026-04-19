import { z } from 'zod';
import { idSchema } from './common.js';
import { usernameSchema, passwordSchema } from './auth.js';
import { ROLES } from '../enums.js';

export const roleSchema = z.enum(ROLES);

export const userPublicSchema = z.object({
  id: idSchema,
  username: usernameSchema,
  fullName: z.string().min(1).max(100),
  displayName: z.string().min(1).max(100),
  role: roleSchema,
  branchId: idSchema.nullable(),
  telegramChatId: z.string().nullable(),
  telegramUsername: z.string().nullable(),
  phone: z.string().nullable(),
  active: z.boolean(),
  mustChangePassword: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type UserPublic = z.infer<typeof userPublicSchema>;

export const createUserInputSchema = z
  .object({
    username: usernameSchema,
    password: passwordSchema,
    fullName: z.string().min(1).max(100),
    displayName: z.string().min(1).max(100),
    role: roleSchema,
    branchId: idSchema.nullable(),
    phone: z.string().nullable().optional(),
    telegramChatId: z.string().regex(/^\d{6,15}$/).nullable().optional(),
  })
  .refine(
    (v) =>
      v.role === 'super_admin' || v.role === 'marketing' ? v.branchId === null : v.branchId !== null,
    {
      message:
        'super_admin and marketing must have null branchId; admin and sale must have a branchId',
    },
  )
  .refine((v) => (v.role === 'sale' || v.role === 'marketing' ? !!v.telegramChatId : true), {
    message: 'Telegram Chat ID bắt buộc với vai trò sale và marketing',
    path: ['telegramChatId'],
  });
export type CreateUserInput = z.infer<typeof createUserInputSchema>;

export const updateUserInputSchema = z.object({
  fullName: z.string().min(1).max(100).optional(),
  displayName: z.string().min(1).max(100).optional(),
  phone: z.string().nullable().optional(),
  branchId: idSchema.nullable().optional(),
  active: z.boolean().optional(),
  isShow: z.boolean().optional(),
  telegramChatId: z.string().regex(/^\d{6,15}$/).nullable().optional(),
});

export const resetPasswordInputSchema = z.object({
  newPassword: passwordSchema,
});

export const saleWithLoadSchema = z.object({
  id: idSchema,
  displayName: z.string(),
  branchId: idSchema.nullable(),
  activeLeadCount: z.number().int().nonnegative(),
});
