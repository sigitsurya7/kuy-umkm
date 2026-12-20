import "server-only";
import { Prisma } from "@/generated/prisma/client";

/** Unique-constraint violation (also raised by our partial unique indexes). */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** CHECK constraint violation by name, e.g. "inventory_balances_quantities". */
export function isCheckViolation(error: unknown, constraint: string): boolean {
  const message = error instanceof Error ? error.message : "";
  return message.includes("violates check constraint") && message.includes(constraint);
}
