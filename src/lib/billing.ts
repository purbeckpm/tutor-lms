import { InvoiceStatus } from "@prisma/client";

export function deriveInvoiceStatus(params: {
  currentStatus: InvoiceStatus;
  totalCents: number;
  balanceCents: number;
  dueAt?: Date | null;
}) {
  const { currentStatus, totalCents, balanceCents } = params;

  if (currentStatus === InvoiceStatus.VOID) return InvoiceStatus.VOID;
  if (balanceCents <= 0) return InvoiceStatus.PAID;
  if (balanceCents < totalCents) return InvoiceStatus.PARTIALLY_PAID;

  if (currentStatus === InvoiceStatus.OVERDUE) return InvoiceStatus.OVERDUE;
  return InvoiceStatus.ISSUED;
}

export function clampNonNegative(value: number) {
  return value < 0 ? 0 : value;
}
