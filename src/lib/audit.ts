import type { Prisma, PrismaClient } from "@prisma/client";

import type { DemoRole } from "@/lib/auth";

export async function recordAuditEvent(
  client: PrismaClient | Prisma.TransactionClient,
  params: {
    tenantId: string;
    actorUserId?: string | null;
    actorRole?: DemoRole | null;
    entityType: string;
    entityId: string;
    action: string;
    summary?: string;
    metadata?: Prisma.InputJsonValue;
  },
) {
  await client.auditEvent.create({
    data: {
      tenantId: params.tenantId,
      actorUserId: params.actorUserId ?? null,
      actorRole: params.actorRole ?? null,
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      summary: params.summary,
      ...(params.metadata !== undefined ? { metadata: params.metadata } : {}),
    },
  });
}
