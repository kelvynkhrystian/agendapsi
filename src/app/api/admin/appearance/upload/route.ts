import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { requireAdmin } from "@/lib/auth";
import { isRestoreInProgress, RESTORE_MAINTENANCE_MESSAGE } from "@/lib/backup";

const ALLOWED_ASSET_TYPES = new Set(["logo", "logoHorizontal", "favicon"]);

const EXT_BY_MIME: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "image/x-icon": ".ico",
  "image/vnd.microsoft.icon": ".ico",
};

const ALLOWED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg", ".ico"]);

function resolveAssetExtension(fileName: string, mimeType: string): string {
  const rawExt = path.extname(fileName || "").toLowerCase();
  if (ALLOWED_EXTENSIONS.has(rawExt)) {
    return rawExt === ".jpeg" ? ".jpg" : rawExt;
  }
  return EXT_BY_MIME[mimeType] || ".png";
}

function isMatchingSlotFile(entryName: string, assetType: string): boolean {
  // Corresponde ao nome fixo atual (ex: logo.png) ou arquivos legados com timestamp (ex: logo-1796...png),
  // sem confundir "logo" com "logoHorizontal".
  return entryName.startsWith(`${assetType}.`) || entryName.startsWith(`${assetType}-`);
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
    if (await isRestoreInProgress()) {
      return NextResponse.json({ error: RESTORE_MAINTENANCE_MESSAGE }, { status: 503 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const assetType = formData.get("assetType") as string | null; // "logo", "logoHorizontal", "favicon"

    if (!file || !assetType || !ALLOWED_ASSET_TYPES.has(assetType)) {
      return NextResponse.json(
        { error: "Arquivo ou tipo de asset inválido. Use logo, logoHorizontal ou favicon." },
        { status: 400 }
      );
    }

    // Validação de tamanho (máximo 5MB)
    const MAX_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "O arquivo excede o limite máximo permitido de 5 MB." },
        { status: 400 }
      );
    }

    // Validação de tipo MIME
    if (!(file.type in EXT_BY_MIME)) {
      return NextResponse.json(
        { error: "Formato inválido. Envie imagem PNG, JPG, WebP, SVG ou ICO." },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Salva com nome fixo (logo.png, logoHorizontal.png, favicon.ico, etc.) substituindo qualquer versão anterior
    const uploadDir = path.join(process.cwd(), "public", "uploads", "branding");
    await fs.mkdir(uploadDir, { recursive: true });

    const ext = resolveAssetExtension(file.name, file.type);
    const filename = `${assetType}${ext}`;
    const filePath = path.join(uploadDir, filename);

    // Escreve primeiro o novo arquivo (substitui se tiver mesma extensão) e remove variantes antigas do mesmo slot
    await fs.writeFile(filePath, buffer);

    try {
      const existingEntries = await fs.readdir(uploadDir);
      await Promise.all(
        existingEntries
          .filter((entry) => entry !== filename && isMatchingSlotFile(entry, assetType))
          .map((oldEntry) => fs.unlink(path.join(uploadDir, oldEntry)).catch(() => {}))
      );
    } catch {
      // Limpeza secundária de variantes antigas não deve bloquear o upload
    }

    // Query string de versão garante atualização imediata no navegador mesmo mantendo nome fixo no disco
    const publicUrl = `/uploads/branding/${filename}?v=${Date.now()}`;

    return NextResponse.json({
      success: true,
      url: publicUrl,
      filename,
      assetType,
    });
  } catch (error: unknown) {
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
      return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
    }
    console.error("Erro no upload de asset de identidade visual:", error);
    return NextResponse.json({ error: "Erro interno no upload do arquivo." }, { status: 500 });
  }
}
