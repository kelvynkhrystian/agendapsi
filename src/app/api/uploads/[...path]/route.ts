import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

const PUBLIC_UPLOADS_ROOT = path.resolve(process.cwd(), "public", "uploads");

const MIME_BY_EXT: Record<string, string> = {
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".avif": "image/avif",
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path: segments } = await context.params;
    if (!Array.isArray(segments) || segments.length === 0) {
      return new NextResponse("Not Found", { status: 404 });
    }

    // Impede traversal (.., caracteres nulos, caminhos absolutos)
    const safeSegments = segments.map((seg) => seg.replace(/\0/g, ""));
    if (safeSegments.some((seg) => !seg || seg === "." || seg === ".." || seg.includes("/") || seg.includes("\\"))) {
      return new NextResponse("Forbidden", { status: 403 });
    }

    const resolved = path.resolve(PUBLIC_UPLOADS_ROOT, ...safeSegments);
    if (!resolved.startsWith(PUBLIC_UPLOADS_ROOT + path.sep)) {
      return new NextResponse("Forbidden", { status: 403 });
    }

    const stat = await fs.stat(resolved).catch(() => null);
    if (!stat || !stat.isFile()) {
      return new NextResponse("Not Found", { status: 404 });
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_BY_EXT[ext] || "application/octet-stream";
    const buffer = await fs.readFile(resolved);

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[PSI] Erro ao servir asset de /uploads:", error);
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
