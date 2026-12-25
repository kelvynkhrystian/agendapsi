"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Eye,
  CheckCircle2,
  Copy,
  Info,
  AlertCircle,
  Type,
  AlignLeft,
  CircleDot,
  CheckSquare,
  ListFilter,
  Hash,
  Calendar,
  ToggleLeft,
  HelpCircle,
} from "pulsoicon-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { StepProgress } from "@/components/ui/step-progress";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { cn } from "@/lib/utils";

export type QuestionType =
  | "SHORT_TEXT"
  | "LONG_TEXT"
  | "SINGLE_CHOICE"
  | "MULTIPLE_CHOICE"
  | "DROPDOWN"
  | "NUMBER"
  | "DATE"
  | "YES_NO"
  | "INFO_SECTION";

export interface FormQuestionItem {
  id: string;
  type: QuestionType;
  label: string;
  description?: string;
  placeholder?: string;
  isRequired: boolean;
  orderIndex: number;
  options?: string[];
}

export interface FormTemplateData {
  id?: string;
  title: string;
  description?: string;
  instructions?: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  version?: number;
  questions: FormQuestionItem[];
}

interface FormBuilderProps {
  initialData?: FormTemplateData;
  isEditing?: boolean;
}

const QUESTION_TYPES_CONFIG: {
  type: QuestionType;
  label: string;
  description: string;
  icon: any;
}[] = [
  {
    type: "SHORT_TEXT",
    label: "Resposta curta",
    description: "Linha de texto para respostas breves",
    icon: Type,
  },
  {
    type: "LONG_TEXT",
    label: "Parágrafo",
    description: "Área de texto para relatos e descrições detalhadas",
    icon: AlignLeft,
  },
  {
    type: "SINGLE_CHOICE",
    label: "Escolha única",
    description: "Botões de seleção onde apenas uma opção pode ser marcada",
    icon: CircleDot,
  },
  {
    type: "MULTIPLE_CHOICE",
    label: "Múltipla escolha",
    description: "Caixas de seleção para marcar uma ou mais opções",
    icon: CheckSquare,
  },
  {
    type: "DROPDOWN",
    label: "Lista suspensa",
    description: "Menu suspenso com opções compactas",
    icon: ListFilter,
  },
  {
    type: "NUMBER",
    label: "Número",
    description: "Valores numéricos, idades ou escalas",
    icon: Hash,
  },
  {
    type: "DATE",
    label: "Data",
    description: "Seletor de dia, mês e ano",
    icon: Calendar,
  },
  {
    type: "YES_NO",
    label: "Sim ou Não",
    description: "Escolha binária direta entre Sim e Não",
    icon: ToggleLeft,
  },
  {
    type: "INFO_SECTION",
    label: "Título / Informativo",
    description: "Texto orientativo ou divisor de temas sem campo de resposta",
    icon: Info,
  },
];

const questionTextareaClass = "block w-full resize-y rounded-xl border border-[#E5E5E5] bg-white px-3.5 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--panel-highlight)]/40 dark:border-[#393939] dark:bg-[#1E1E1E]";

export default function FormBuilder({ initialData, isEditing = false }: FormBuilderProps) {
  const router = useRouter();

  const [title, setTitle] = useState(initialData?.title || "");
  const [description, setDescription] = useState(initialData?.description || "");
  const [instructions, setInstructions] = useState(initialData?.instructions || "");
  const [status, setStatus] = useState<"DRAFT" | "PUBLISHED">(
    initialData?.status === "DRAFT" ? "DRAFT" : "PUBLISHED"
  );
  const [questions, setQuestions] = useState<FormQuestionItem[]>(
    initialData?.questions && initialData.questions.length > 0
      ? initialData.questions
      : []
  );

  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isTypePickerOpen, setIsTypePickerOpen] = useState(false);
  const [builderStep, setBuilderStep] = useState<1 | 2 | 3>(initialData?.id === "system-anamnesis" ? 2 : 1);
  const [isQuestionActionsOpen, setIsQuestionActionsOpen] = useState(false);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const questionListRef = useRef<HTMLOListElement>(null);
  const activeIndex = Math.max(0, questions.findIndex((question) => question.id === activeQuestionId));
  const activeQuestion = questions[activeIndex];
  const isInformative = activeQuestion?.type === "INFO_SECTION";
  const hasOptions = activeQuestion && ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "DROPDOWN"].includes(activeQuestion.type);
  const hasPlaceholder = activeQuestion && ["SHORT_TEXT", "LONG_TEXT", "NUMBER"].includes(activeQuestion.type);

  useEffect(() => {
    const list = questionListRef.current;
    const row = list?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!list || !row) return;

    const bounds = list.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
  }, [activeIndex, builderStep]);

  const handleGoToStep = (targetStep: 1 | 2 | 3) => {
    setErrorMessage(null);
    if (targetStep >= 2 && !title.trim()) {
      setErrorMessage("Informe o título do formulário antes de avançar para as perguntas.");
      setBuilderStep(1);
      return;
    }
    if (targetStep === 3) {
      if (questions.length === 0) {
        setErrorMessage("Adicione pelo menos uma pergunta ou seção antes de revisar.");
        setBuilderStep(2);
        return;
      }
      for (let i = 0; i < questions.length; i++) {
        if (!questions[i].label.trim()) {
          setErrorMessage(`A questão nº ${i + 1} precisa ter um enunciado antes de avançar.`);
          setActiveQuestionId(questions[i].id);
          setBuilderStep(2);
          return;
        }
      }
    }
    setBuilderStep(targetStep);
  };

  // Adicionar nova pergunta
  const handleAddQuestion = (type: QuestionType) => {
    const newId = `q-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    const newQuestion: FormQuestionItem = {
      id: newId,
      type,
      label: type === "INFO_SECTION" ? "Nova Seção Informativa" : "Nova Pergunta",
      description: "",
      placeholder: "",
      isRequired: type !== "INFO_SECTION",
      orderIndex: questions.length + 1,
      options:
        type === "SINGLE_CHOICE" || type === "MULTIPLE_CHOICE" || type === "DROPDOWN"
          ? ["Opção 1", "Opção 2", "Opção 3"]
          : type === "YES_NO"
          ? ["Sim", "Não"]
          : undefined,
    };

    setQuestions([...questions, newQuestion]);
    setActiveQuestionId(newId);
    setIsTypePickerOpen(false);
  };

  // Atualizar campo de uma pergunta
  const handleUpdateQuestion = (id: string, updates: Partial<FormQuestionItem>) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, ...updates } : q))
    );
  };

  // Remover pergunta
  const handleRemoveQuestion = (id: string) => {
    if (activeQuestion?.id === id) {
      setActiveQuestionId((questions[activeIndex + 1] ?? questions[activeIndex - 1])?.id ?? null);
    }
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  // Duplicar pergunta
  const handleDuplicateQuestion = (index: number) => {
    const target = questions[index];
    const duplicated: FormQuestionItem = {
      ...target,
      id: `q-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      label: `${target.label} (Cópia)`,
      orderIndex: index + 2,
    };

    const next = [...questions];
    next.splice(index + 1, 0, duplicated);
    setQuestions(next);
    setActiveQuestionId(duplicated.id);
  };

  // Mover para cima
  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    const next = [...questions];
    const [moved] = next.splice(index, 1);
    next.splice(index - 1, 0, moved);
    setQuestions(next);
  };

  // Mover para baixo
  const handleMoveDown = (index: number) => {
    if (index === questions.length - 1) return;
    const next = [...questions];
    const [moved] = next.splice(index, 1);
    next.splice(index + 1, 0, moved);
    setQuestions(next);
  };

  // Adicionar alternativa
  const handleAddOption = (questionId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== questionId) return q;
        const currentOptions = q.options || [];
        return {
          ...q,
          options: [...currentOptions, `Nova Opção ${currentOptions.length + 1}`],
        };
      })
    );
  };

  // Editar alternativa
  const handleUpdateOption = (questionId: string, optIndex: number, newValue: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== questionId) return q;
        const newOptions = [...(q.options || [])];
        newOptions[optIndex] = newValue;
        return { ...q, options: newOptions };
      })
    );
  };

  // Remover alternativa
  const handleRemoveOption = (questionId: string, optIndex: number) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== questionId) return q;
        const newOptions = [...(q.options || [])];
        newOptions.splice(optIndex, 1);
        return { ...q, options: newOptions };
      })
    );
  };

  // Salvar formulário (Rascunho ou Publicado)
  const handleSave = async (targetStatus?: "DRAFT" | "PUBLISHED") => {
    const finalStatus = targetStatus || status;
    setErrorMessage(null);

    if (!title.trim()) {
      setErrorMessage("O título do formulário é obrigatório.");
      return;
    }

    if (questions.length === 0) {
      setErrorMessage("Adicione pelo menos uma pergunta ou seção ao formulário.");
      return;
    }

    // Validar labels vazios
    for (let i = 0; i < questions.length; i++) {
      if (!questions[i].label.trim()) {
        setErrorMessage(`A questão nº ${i + 1} precisa ter um enunciado.`);
        return;
      }
    }

    setIsSaving(true);

    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        instructions: instructions.trim() || null,
        status: finalStatus,
        questions: questions.map((q, idx) => ({
          type: q.type,
          label: q.label.trim(),
          description: q.description?.trim() || null,
          placeholder: q.placeholder?.trim() || null,
          isRequired: q.isRequired,
          orderIndex: idx + 1,
          options: q.options || null,
        })),
      };

      const url = isEditing && initialData?.id
        ? `/api/admin/forms/${initialData.id}`
        : "/api/admin/forms";

      const method = isEditing && initialData?.id ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Erro ao salvar formulário.");
      }

      router.push("/admin/formularios");
      router.refresh();
    } catch (err: any) {
      setErrorMessage(err.message || "Erro inesperado ao salvar formulário.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 pb-12 sm:gap-6">
      {/* CABEÇALHO SUPERIOR RESPONSIVO */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
        <h1 className="text-xl font-bold tracking-tight text-[#171717] dark:text-[#F5F5F5]">
          {isEditing ? "Editar Formulário" : "Novo Formulário"}
        </h1>
        <Link href="/admin/formularios" className="inline-flex min-h-9 items-center rounded-xl border border-[#E5E5E5] bg-white px-3.5 text-xs font-semibold transition-colors hover:bg-[#F5F5F5] focus-visible:ring-2 focus-visible:ring-[var(--primary)] dark:border-[#333333] dark:bg-[#1E1E1E] dark:hover:bg-[#262626]">
          Cancelar
        </Link>
        <p className="col-span-2 text-sm text-[#666666] dark:text-[#A6A6A6]">
          {isEditing
            ? `Versão ${initialData?.version || 1}`
            : "Defina os dados, adicione perguntas e revise antes de publicar."}
        </p>
      </div>

      {/* LEI DA CONECTIVIDADE UNIFORME: 3 ETAPAS CONECTADAS */}
      <StepProgress
        steps={[
          { id: 1, label: "Identificação", shortLabel: "Dados" },
          { id: 2, label: "Perguntas", shortLabel: "Perguntas" },
          { id: 3, label: "Revisão", shortLabel: "Revisão" },
        ]}
        currentStep={builderStep}
        allowForwardClick={isEditing || (title.trim().length > 0 && questions.length > 0)}
        onStepClick={(stepId) => handleGoToStep(stepId as 1 | 2 | 3)}
        variant="compact"
        className="mx-auto !mb-0 rounded-2xl border border-[#E5E5E5] bg-white px-4 py-3 dark:border-[#2A2A2A] dark:bg-[#191919] sm:px-6"
      />

      {errorMessage && (
        <div role="alert" className="p-4 rounded-xl border border-red-300 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-sm flex items-center gap-3">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* ETAPA 1: DADOS BÁSICOS DO FORMULÁRIO */}
      {builderStep === 1 && (
        <Card className="border border-[#E5E5E5] dark:border-[#2A2A2A] bg-white dark:bg-[#191919] shadow-xs">
          <CardContent className="p-5 sm:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#171717] dark:text-[#F5F5F5]">
                Identificação do Questionário
              </h2>
              <p className="text-xs text-[#737373] dark:text-[#A6A6A6]">
                Defina o nome e as orientações que o paciente verá antes de responder.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#404040] dark:text-[#E5E5E5]">
                Título do Formulário <span className="text-red-500">*</span>
              </label>
              <Input
                placeholder="Ex: Escala de Ansiedade (GAD-7), Histórico Clínico Inicial..."
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setErrorMessage(null);
                }}
                className="text-sm font-medium bg-white dark:bg-[#121212] border-[#E5E5E5] dark:border-[#2E2E2E] text-[#171717] dark:text-[#F5F5F5]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#404040] dark:text-[#E5E5E5]">
                Descrição do Formulário (Opcional)
              </label>
              <textarea
                placeholder="Breve resumo ou finalidade deste questionário para organização interna..."
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-[#E5E5E5] dark:border-[#2E2E2E] bg-white dark:bg-[#121212] px-3.5 py-2.5 text-sm text-[#171717] dark:text-[#F5F5F5] placeholder:text-[#737373] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/30 focus-visible:border-[var(--primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#404040] dark:text-[#E5E5E5]">
                Instruções para o Paciente (Opcional)
              </label>
              <textarea
                placeholder="Orientações que serão exibidas no topo do formulário quando o paciente for responder (ex: 'Responda com base nas últimas 2 semanas')..."
                rows={3}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full rounded-xl border border-[#E5E5E5] dark:border-[#2E2E2E] bg-white dark:bg-[#121212] px-3.5 py-2.5 text-sm text-[#171717] dark:text-[#F5F5F5] placeholder:text-[#737373] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/30 focus-visible:border-[var(--primary)]"
              />
            </div>

            <div className="pt-3 border-t border-[#E5E5E5] dark:border-[#262626] flex items-center justify-end">
              <Button
                type="button"
                onClick={() => handleGoToStep(2)}
                className="gap-1.5 text-xs w-full sm:w-auto justify-center"
              >
                <span>Avançar para Perguntas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {builderStep === 2 && (
        <section aria-labelledby="builder-questions-title" className="space-y-4">
          {activeQuestion ? (
            <div className="grid min-w-0 overflow-hidden rounded-2xl border border-[#E5E5E5] bg-white lg:grid-cols-[minmax(14rem,0.85fr)_minmax(0,2fr)] dark:border-[#333333] dark:bg-[#191919]">
              <div className="min-w-0 border-b border-[#E5E5E5] bg-[#F8F8F8] lg:border-r lg:border-b-0 dark:border-[#333333] dark:bg-[#171717]">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
                  <h2 id="builder-questions-title" className="text-sm font-semibold">
                    Perguntas <span className="ml-1 text-xs font-normal tabular-nums text-[#666666] dark:text-[#A6A6A6]">{questions.length}</span>
                  </h2>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setIsTypePickerOpen(true)}
                    className="gap-1.5"
                    aria-label="Adicionar pergunta"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Adicionar
                  </Button>
                </div>

                <ol ref={questionListRef} aria-label="Lista de perguntas" className="max-h-44 space-y-1 overflow-y-auto px-2 pb-2 scroll-py-2 lg:max-h-[28rem] lg:px-3 lg:pb-3">
                  {questions.map((question, index) => {
                    const type = QUESTION_TYPES_CONFIG.find((item) => item.type === question.type);
                    const TypeIcon = type?.icon || HelpCircle;
                    const selected = question.id === activeQuestion.id;

                    return (
                      <li key={question.id}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          aria-controls="builder-active-question"
                          onClick={() => {
                            setActiveQuestionId(question.id);
                            setErrorMessage(null);
                          }}
                          className={cn(
                            "grid w-full min-w-0 cursor-pointer grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-2 rounded-xl border px-2.5 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--panel-highlight)]",
                            selected
                              ? "border-[#D4D4D4] bg-white dark:border-[#4A4A4A] dark:bg-[#292929]"
                              : "border-transparent hover:bg-[#EFEFEF] dark:hover:bg-[#222222]"
                          )}
                        >
                          <span className={cn(
                            "text-center text-xs font-semibold tabular-nums",
                            selected ? "text-[var(--panel-highlight)] dark:text-[#F5F5F5]" : "text-[#737373] dark:text-[#A6A6A6]"
                          )}>{index + 1}</span>
                          <span className="min-w-0">
                            <span className="line-clamp-2 break-words text-sm font-medium" title={question.label}>{question.label.trim() || "Sem enunciado"}</span>
                            <span className="mt-0.5 flex items-center gap-1.5 text-xs text-[#666666] dark:text-[#A6A6A6]">
                              <TypeIcon className="size-3 shrink-0" aria-hidden="true" />
                              {type?.label || question.type}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <section id="builder-active-question" aria-labelledby="builder-active-question-title" className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] px-4 py-3 dark:border-[#333333] sm:px-6">
                  <div className="min-w-0">
                    <h3 id="builder-active-question-title" className="text-base font-semibold">
                      {isInformative ? "Seção" : "Pergunta"} {activeIndex + 1}
                    </h3>
                    <p className="text-xs text-[#666666] dark:text-[#A6A6A6]">
                      {QUESTION_TYPES_CONFIG.find((item) => item.type === activeQuestion.type)?.label || activeQuestion.type}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Ações da pergunta"
                    aria-haspopup="dialog"
                    aria-expanded={isQuestionActionsOpen}
                    onClick={() => setIsQuestionActionsOpen(true)}
                    className="text-[var(--configured-panel-highlight)] dark:text-[var(--configured-panel-highlight)]"
                  >
                    <span aria-hidden="true" className="flex flex-col gap-0.5">
                      <span className="size-0.5 rounded-full bg-current" />
                      <span className="size-0.5 rounded-full bg-current" />
                      <span className="size-0.5 rounded-full bg-current" />
                    </span>
                  </Button>
                </div>

                <div key={activeQuestion.id} className="space-y-5 px-4 py-5 sm:px-6 sm:py-6">
                  <div className="space-y-1.5">
                    <label htmlFor="builder-question-label" className="block text-sm font-semibold">
                      {isInformative ? "Título da seção" : "Enunciado"}
                    </label>
                    <Input
                      id="builder-question-label"
                      required
                      placeholder={isInformative ? "Digite o título da seção" : "Digite a pergunta"}
                      value={activeQuestion.label}
                      onChange={(event) => {
                        handleUpdateQuestion(activeQuestion.id, { label: event.target.value });
                        setErrorMessage(null);
                      }}
                    />
                  </div>

                  {hasOptions && (
                    <fieldset className="min-w-0 space-y-2.5">
                      <legend className="mb-1.5 text-sm font-semibold">Alternativas</legend>
                      {(activeQuestion.options || []).map((option, index) => (
                        <div key={index} className="flex items-center gap-2">
                          <span aria-hidden="true" className="w-5 shrink-0 text-center text-xs tabular-nums text-[#737373] dark:text-[#A6A6A6]">{index + 1}.</span>
                          <Input
                            aria-label={"Alternativa " + (index + 1)}
                            value={option}
                            className="min-w-0"
                            onChange={(event) => handleUpdateOption(activeQuestion.id, index, event.target.value)}
                          />
                          {(activeQuestion.options?.length || 0) > 1 && (
                            <Button type="button" variant="ghost" size="icon" aria-label={"Excluir alternativa " + (index + 1)} onClick={() => handleRemoveOption(activeQuestion.id, index)} className="size-9 shrink-0 hover:text-red-600 dark:hover:text-red-400">
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </div>
                      ))}
                      <Button type="button" variant="outline" size="sm" onClick={() => handleAddOption(activeQuestion.id)} className="gap-1.5">
                        <Plus className="size-4" aria-hidden="true" />
                        Adicionar alternativa
                      </Button>
                    </fieldset>
                  )}

                  {isInformative ? (
                    <div className="space-y-1.5">
                      <label htmlFor="builder-question-description" className="block text-sm font-semibold">Texto informativo</label>
                      <textarea
                        id="builder-question-description"
                        rows={4}
                        value={activeQuestion.description || ""}
                        onChange={(event) => handleUpdateQuestion(activeQuestion.id, { description: event.target.value })}
                        className={questionTextareaClass}
                      />
                    </div>
                  ) : (
                    <>
                      <details className="group rounded-xl border border-[#E5E5E5] dark:border-[#333333]">
                        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-medium marker:content-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--panel-highlight)] [&::-webkit-details-marker]:hidden">
                          Textos de apoio
                          <ChevronDown className="size-4 text-[#737373] group-open:rotate-180 dark:text-[#A6A6A6]" aria-hidden="true" />
                        </summary>
                        <div className="space-y-3 px-3.5 pb-3.5 pt-1">
                          <div className="space-y-1.5">
                            <label htmlFor="builder-question-description" className="block text-xs font-medium">Orientação para o paciente</label>
                            <textarea
                              id="builder-question-description"
                              rows={2}
                              value={activeQuestion.description || ""}
                              onChange={(event) => handleUpdateQuestion(activeQuestion.id, { description: event.target.value })}
                              className={questionTextareaClass}
                            />
                          </div>
                          {hasPlaceholder && (
                            <div className="space-y-1.5">
                              <label htmlFor="builder-question-placeholder" className="block text-xs font-medium">Exemplo no campo de resposta</label>
                              <Input
                                id="builder-question-placeholder"
                                value={activeQuestion.placeholder || ""}
                                onChange={(event) => handleUpdateQuestion(activeQuestion.id, { placeholder: event.target.value })}
                              />
                            </div>
                          )}
                        </div>
                      </details>
                      <div className="flex items-center justify-between gap-3">
                        <label htmlFor="builder-question-required" className="cursor-pointer text-sm font-medium">Resposta obrigatória</label>
                        <ToggleSwitch
                          id="builder-question-required"
                          label="Resposta obrigatória"
                          checked={activeQuestion.isRequired}
                          onChange={(checked) => handleUpdateQuestion(activeQuestion.id, { isRequired: checked })}
                          className="focus-visible:ring-2 focus-visible:ring-[var(--panel-highlight)] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#191919]"
                        />
                      </div>
                    </>
                  )}
                </div>
              </section>
            </div>
          ) : (
            <div className="flex flex-col items-center rounded-2xl border border-[#E5E5E5] bg-white px-4 py-8 text-center dark:border-[#333333] dark:bg-[#191919] sm:py-11">
              <h2 id="builder-questions-title" className="text-base font-semibold">Nenhuma pergunta adicionada</h2>
              <p className="mt-1 text-sm text-[#666666] dark:text-[#A6A6A6]">Adicione uma pergunta ou uma seção de texto.</p>
              <Button type="button" size="sm" onClick={() => setIsTypePickerOpen(true)} className="mt-4 gap-1.5">
                <Plus className="size-4" aria-hidden="true" />
                Adicionar pergunta
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:flex sm:justify-between">
            <Button type="button" variant="outline" onClick={() => handleGoToStep(1)} className="gap-1.5 sm:w-auto">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Voltar para identificação
            </Button>
            <Button type="button" onClick={() => handleGoToStep(3)} disabled={questions.length === 0} className="gap-1.5 sm:w-auto">
              Revisar formulário
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </section>
      )}
      {/* ETAPA 3: REVISÃO, PRÉVIA E PUBLICAÇÃO */}
      {builderStep === 3 && (
        <Card className="border border-[#E5E5E5] dark:border-[#2A2A2A] bg-white dark:bg-[#191919] shadow-xs">
          <CardContent className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E5E5E5] dark:border-[#262626]">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[#171717] dark:text-[#F5F5F5]">{title}</h2>
                {description && <p className="text-xs text-[#737373] dark:text-[#A6A6A6]">{description}</p>}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="outline" className="text-xs tabular-nums">
                  {questions.length} {questions.length === 1 ? "item" : "itens"}
                </Badge>
                <Badge variant="success" className="text-xs tabular-nums">
                  {questions.filter((q) => q.isRequired && q.type !== "INFO_SECTION").length} obrigatória(s)
                </Badge>
              </div>
            </div>

            {instructions && (
              <div className="p-3.5 rounded-xl bg-[#F8F8F8] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#2C2C2C] text-xs text-[#525252] dark:text-[#A6A6A6]">
                <strong className="block text-[#171717] dark:text-[#F5F5F5] mb-1">Instruções exibidas ao paciente:</strong>
                {instructions}
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#737373] dark:text-[#A6A6A6] uppercase tracking-wider">
                  Prévia das Questões
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsPreviewOpen(true)}
                  className="gap-1.5 text-xs h-8"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Prévia interativa completa</span>
                </Button>
              </div>

              <div className="space-y-2.5">
                {questions.map((q, idx) => {
                  const typeCfg = QUESTION_TYPES_CONFIG.find((t) => t.type === q.type);
                  return (
                    <div
                      key={q.id}
                      className="p-3.5 rounded-xl border border-[#E5E5E5] dark:border-[#2C2C2C] bg-[#F8F8F8] dark:bg-[#141414] flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-semibold text-[#171717] dark:text-[#F5F5F5]">
                          {idx + 1}. {q.label}
                          {q.isRequired && q.type !== "INFO_SECTION" && (
                            <span className="text-red-500 ml-1">*</span>
                          )}
                        </p>
                        {q.description && (
                          <p className="text-[11px] text-[#737373] dark:text-[#A6A6A6]">{q.description}</p>
                        )}
                      </div>
                      <Badge variant="outline" className="text-[10px] shrink-0">
                        {typeCfg?.label || q.type}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-[#E5E5E5] dark:border-[#262626] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleGoToStep(2)}
                className="gap-1.5 text-xs w-full sm:w-auto justify-center"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Editar Perguntas</span>
              </Button>

              <div className="grid grid-cols-1 sm:flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSaving}
                  onClick={() => handleSave("DRAFT")}
                  className="text-xs w-full sm:w-auto justify-center"
                >
                  Salvar como Rascunho
                </Button>
                <Button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleSave("PUBLISHED")}
                  className="gap-1.5 text-xs w-full sm:w-auto justify-center"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isSaving ? "Salvando..." : "Salvar e Publicar"}</span>
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {isQuestionActionsOpen && activeQuestion && (
        <Modal
          isOpen={isQuestionActionsOpen}
          onClose={() => setIsQuestionActionsOpen(false)}
          title={isInformative ? "Ações da seção" : "Ações da pergunta"}
          description={activeQuestion.label}
          maxWidth="sm"
        >
          <div className="grid gap-2">
            {[
              { label: "Mover para cima", icon: ChevronUp, disabled: activeIndex === 0, run: () => handleMoveUp(activeIndex) },
              { label: "Mover para baixo", icon: ChevronDown, disabled: activeIndex === questions.length - 1, run: () => handleMoveDown(activeIndex) },
              { label: "Duplicar", icon: Copy, run: () => handleDuplicateQuestion(activeIndex) },
              { label: "Excluir", icon: Trash2, destructive: true, run: () => handleRemoveQuestion(activeQuestion.id) },
            ].map(({ label, icon: Icon, disabled, destructive, run }) => (
              <Button
                key={label}
                variant={destructive ? "destructive" : "outline"}
                disabled={disabled}
                onClick={() => {
                  setIsQuestionActionsOpen(false);
                  run();
                }}
                className="justify-start"
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </Button>
            ))}
          </div>
        </Modal>
      )}

      {/* MODAL SELETOR DE TIPO DE PERGUNTA */}
      <Modal
        isOpen={isTypePickerOpen}
        onClose={() => setIsTypePickerOpen(false)}
        title="Escolha o Tipo de Pergunta"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[70vh] overflow-y-auto pr-1">
          {QUESTION_TYPES_CONFIG.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => handleAddQuestion(item.type)}
                className="flex items-start gap-3 p-3.5 rounded-xl border border-border/60 bg-card/60 hover:bg-muted/60 hover:border-primary/40 transition-all text-left group"
              >
                <div className="p-2 rounded-lg bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                    {item.label}
                  </h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </Modal>

      {/* MODAL DE PRÉ-VISUALIZAÇÃO */}
      <Modal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        title={title || "Pré-visualização do Formulário"}
      >
        <div className="space-y-6 max-h-[75vh] overflow-y-auto pr-1">
          {description && (
            <p className="text-xs text-muted-foreground">{description}</p>
          )}

          {instructions && (
            <div className="p-3.5 rounded-xl bg-muted/60 border border-border/50 text-xs text-muted-foreground">
              <strong className="block text-foreground mb-1">Instruções para o Paciente:</strong>
              {instructions}
            </div>
          )}

          <div className="space-y-4">
            {questions.map((q, idx) => (
              <div
                key={q.id}
                className="p-4 rounded-xl border border-border/60 bg-card/50 space-y-2"
              >
                {q.type === "INFO_SECTION" ? (
                  <div>
                    <h4 className="font-semibold text-primary text-sm">{q.label}</h4>
                    {q.description && (
                      <p className="text-xs text-muted-foreground mt-1">{q.description}</p>
                    )}
                  </div>
                ) : (
                  <div>
                    <label className="text-xs font-semibold text-foreground block">
                      {idx + 1}. {q.label}
                      {q.isRequired && <span className="text-destructive ml-1">*</span>}
                    </label>

                    {q.description && (
                      <p className="text-[11px] text-muted-foreground mt-0.5 mb-2">
                        {q.description}
                      </p>
                    )}

                    <div className="mt-2">
                      {q.type === "SHORT_TEXT" && (
                        <Input
                          placeholder={q.placeholder || "Sua resposta..."}
                          className="text-xs bg-background"
                          disabled
                        />
                      )}

                      {q.type === "LONG_TEXT" && (
                        <textarea
                          rows={3}
                          placeholder={q.placeholder || "Escreva detalhadamente..."}
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                          disabled
                        />
                      )}

                      {q.type === "NUMBER" && (
                        <Input
                          type="number"
                          placeholder={q.placeholder || "0"}
                          className="text-xs bg-background max-w-xs"
                          disabled
                        />
                      )}

                      {q.type === "DATE" && (
                        <Input
                          type="date"
                          className="text-xs bg-background max-w-xs"
                          disabled
                        />
                      )}

                      {q.type === "YES_NO" && (
                        <div className="flex items-center gap-4 text-xs pt-1">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="radio" disabled />
                            <span>Sim</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="radio" disabled />
                            <span>Não</span>
                          </label>
                        </div>
                      )}

                      {(q.type === "SINGLE_CHOICE" || q.type === "MULTIPLE_CHOICE") && (
                        <div className="space-y-1.5 pt-1">
                          {(q.options || []).map((opt, optIdx) => (
                            <label
                              key={optIdx}
                              className="flex items-center gap-2 text-xs text-foreground cursor-pointer"
                            >
                              <input
                                type={q.type === "SINGLE_CHOICE" ? "radio" : "checkbox"}
                                disabled
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      )}

                      {q.type === "DROPDOWN" && (
                        <select
                          disabled
                          className="w-full max-w-xs rounded-md border border-input bg-background px-3 py-2 text-xs text-muted-foreground"
                        >
                          <option>Selecione uma opção...</option>
                          {(q.options || []).map((opt, optIdx) => (
                            <option key={optIdx}>{opt}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-4 border-t border-border/40">
            <Button variant="outline" size="sm" onClick={() => setIsPreviewOpen(false)}>
              Fechar Pré-visualização
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
