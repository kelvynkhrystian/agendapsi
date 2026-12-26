import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getSession();
  if (session?.role !== "ADMIN") {
    return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: session ? 403 : 401 });
  }

  const count = await prisma.bookingRequest.count({ where: { status: "PENDING" } });
  return NextResponse.json({ count }, { headers: { "Cache-Control": "no-store" } });
}
