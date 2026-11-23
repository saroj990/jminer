import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserId } from "@/lib/api";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
});

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const { ids } = schema.parse(await request.json());

    const result = await prisma.upworkJobLead.deleteMany({
      where: { userId, id: { in: ids } },
    });

    return NextResponse.json({ deleted: result.count, ids });
  } catch (err) {
    if (err instanceof Response) return err;
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Select at least one lead to delete" }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to delete leads" }, { status: 500 });
  }
}