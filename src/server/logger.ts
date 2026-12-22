import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: {
    paths: [
      "password",
      "token",
      "cookie",
      "authorization",
      "webhookSecret",
      "apiSecret",
      "ciphertext",
      "rawBody",
      "req.headers.cookie",
      "req.headers.authorization",
      "req.headers['stripe-signature']",
      "req.headers['x-razorpay-signature']",
      "*.password",
      "*.token",
      "*.webhookSecret",
      "*.apiSecret",
      "*.ciphertext",
    ],
    censor: "[REDACTED]",
  },
  base: {
    service: "restaurantos-web",
  },
});
