import rateLimit from "express-rate-limit";

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1200,
  skip: () => process.env.NODE_ENV === "test",
  message: { message: "Too many requests, please try again later" },
  standardHeaders: true,
  legacyHeaders: false,
});

export const authLimiter = rateLimit({
  windowMs: 60 * 1000,

  max: 5,

  skip: () =>
    process.env.NODE_ENV === "test",

  message: {
    message:
      "Too many attempts, please try again later",
  },

  standardHeaders: true,
  legacyHeaders: false,
});
