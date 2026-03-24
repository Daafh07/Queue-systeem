import { NextRequest, NextResponse } from "next/server";
import { leaveQueueSchema, queueIdSchema } from "@/lib/queue/schemas";
import { getRateLimitKey } from "@/lib/queue/security";
import { queueStore } from "@/lib/queue/store";
import { checkRateLimit } from "@/lib/queue/rate-limit";

interface RouteContext {
  params: Promise<{ queueId: string }>;
}

export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const params = await context.params;
  const queueIdResult = queueIdSchema.safeParse(params.queueId);

  if (!queueIdResult.success) {
    return NextResponse.json({ error: "Invalid queue id." }, { status: 400 });
  }

  const allowed = checkRateLimit(getRateLimitKey(request, `leave:${queueIdResult.data}`));

  if (!allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const payload = await request.json().catch(() => null);
  const parsedBody = leaveQueueSchema.safeParse(payload);

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Invalid payload.", issues: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const ticket = queueStore.leaveQueue(queueIdResult.data, parsedBody.data.studentId);
    return NextResponse.json({ ticket });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not leave queue." },
      { status: 409 },
    );
  }
}
