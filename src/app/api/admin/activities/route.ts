import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { RECENT_ACTIVITY_LIMIT, readAuditActivities } from "@/lib/audit-activity";

export async function GET() {
  try {
    await requireAdmin();
    const activities = await readAuditActivities({ take: RECENT_ACTIVITY_LIMIT });
    return NextResponse.json({ activities }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
    }
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Acesso restrito ao profissional." }, { status: 403 });
    }
    console.error("Falha ao carregar atividades recentes.", error);
    return NextResponse.json({ error: "Não foi possível carregar as atividades recentes." }, { status: 500 });
  }
}
