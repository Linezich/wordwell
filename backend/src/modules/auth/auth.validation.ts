import { z } from "zod";

export const registerSchema =
  z.object({
    email:
      z.string()
        .trim()
        .email(),

    password:
      z.string()
        .min(8)
        .max(128),

    username:
      z.string()
        .trim()
        .min(3)
        .max(30)
        .regex(
          /^[a-zA-Z0-9_]+$/,
          "Username may only contain letters, numbers, and underscores",
        ),

    firstName:
      z.string()
        .trim()
        .min(2)
        .max(50)
        .optional(),

    lastName:
      z.string()
        .trim()
        .min(2)
        .max(50)
        .optional(),
  });

export const loginSchema =
  z.object({
    email:
      z.string()
        .trim()
        .email(),

    password:
      z.string()
        .min(8)
        .max(128),
  });

export const changePasswordSchema =
  z.object({
    oldPassword:
      z.string()
        .min(8)
        .max(128),

    newPassword:
      z.string()
        .min(8)
        .max(128),
  })
  .refine(
    (data) =>
      data.oldPassword !==
      data.newPassword,
    {
      message:
        "New password must be different from old password",

      path: [
        "newPassword",
      ],
    },
  );
