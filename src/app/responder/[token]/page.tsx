import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { findPublicForm, publicFormSnapshotSchema } from "@/lib/public-patient-forms";
import { anamnesisQuestions } from "@/lib/forms-system";
import { prisma } from "@/lib/prisma";
import { PublicForm } from "./public-form";
import { PublicFormFrame, PublicFormResult } from "./public-form-frame";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Responder formulário",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function RespondPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const assignment = await findPublicForm(token);
  if (!assignment) notFound();
  const completed = assignment.status === "COMPLETED";
  const form = completed ? null : publicFormSnapshotSchema.safeParse(assignment.snapshot);
  if (form && !form.success) notFound();

  const site = await prisma.siteSettings.findUnique({
    where: { id: "default" },
    select: { clinicName: true, logoHorizontalUrl: true, logoUrl: true },
  });

  return (
    <PublicFormFrame
      clinicName={site?.clinicName?.trim() || "Chamada PSI"}
      logoHorizontalUrl={site?.logoHorizontalUrl}
      logoUrl={site?.logoUrl}
    >
      {form?.success ? <PublicForm form={{ ...form.data, questions: anamnesisQuestions(form.data.templateId, form.data.questions) }} token={token} /> : <PublicFormResult status="answered" />}
    </PublicFormFrame>
  );
}
