"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Modal } from "@/components/ui/modal";
import {
  ArrowLeft,
  User,
  Phone,
  ShieldCheck,
  Save,
  Lock,
  Eye,
  EyeOff,
  Mail,
  Send,
} from "pulsoicon-react";

interface PatientData {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  cpf?: string | null;
  birthDate?: string | null;
  gender?: string | null;
  address?: string | null;
  emergencyContact?: string | null;
  isActive: boolean;
  isMinor: boolean;
  smsOptIn?: boolean;
  guardians?: Array<{
    id: string;
    fullName: string;
    cpf: string;
    phone: string;
    relationship?: string;
  }>;
}

export default function AdminEditarPacientePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  const [patient, setPatient] = useState<PatientData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Campos Editáveis
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [cpf, setCpf] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState("");
  const [address, setAddress] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [smsOptIn, setSmsOptIn] = useState(false);

  // Acesso & Senha (Admin pode criar nova senha sem ver a antiga, ou enviar e-mail de redefinição)
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isSendingResetEmail, setIsSendingResetEmail] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Estados de Envio e Feedback
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Proteção de Alterações Não Salvas
  const [initialData, setInitialData] = useState<string>("");
  const [showExitConfirm, setShowExitConfirm] = useState(false);

  useEffect(() => {
    setIsLoading(true);
    fetch(`/api/patients/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error("Paciente não encontrado.");
        return res.json();
      })
      .then((data: PatientData) => {
        setPatient(data);
        setFullName(data.fullName || "");
        setEmail(data.email || "");
        setPhone(data.phone || "");
        setCpf(data.cpf || "");
        setBirthDate(
          data.birthDate ? new Date(data.birthDate).toISOString().slice(0, 10) : ""
        );
        setGender(data.gender || "");
        setAddress(data.address || "");
        setEmergencyContact(data.emergencyContact || "");
        setIsActive(data.isActive ?? true);
        setSmsOptIn(Boolean(data.smsOptIn));

        setInitialData(
          JSON.stringify({
            fullName: data.fullName || "",
            email: data.email || "",
            phone: data.phone || "",
            cpf: data.cpf || "",
            birthDate: data.birthDate ? new Date(data.birthDate).toISOString().slice(0, 10) : "",
            gender: data.gender || "",
            address: data.address || "",
            emergencyContact: data.emergencyContact || "",
            isActive: data.isActive ?? true,
            smsOptIn: Boolean(data.smsOptIn),
          })
        );
        setIsLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setErrorMessage("Não foi possível carregar os dados deste paciente.");
        setIsLoading(false);
      });
  }, [id]);

  const isDirty = () => {
    const current = JSON.stringify({
      fullName,
      email,
      phone,
      cpf,
      birthDate,
      gender,
      address,
      emergencyContact,
      isActive,
      smsOptIn,
    });
    return initialData !== "" && current !== initialData;
  };

  const handleSetNewPassword = async () => {
    setPasswordFeedback(null);
    if (newPassword.trim().length < 8) {
      setPasswordFeedback({
        type: "error",
        text: "A nova senha deve ter no mínimo 8 caracteres.",
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordFeedback({
        type: "error",
        text: "A confirmação da nova senha não confere.",
      });
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const res = await fetch(`/api/patients/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: newPassword.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPasswordFeedback({
          type: "error",
          text: data.error || "Não foi possível alterar a senha do paciente.",
        });
        return;
      }
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordFeedback({
        type: "success",
        text: "Nova senha definida com sucesso! O paciente já pode acessar a plataforma com ela.",
      });
    } catch {
      setPasswordFeedback({
        type: "error",
        text: "Erro de comunicação ao atualizar a senha.",
      });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleSendPasswordResetEmail = async () => {
    setPasswordFeedback(null);
    setIsSendingResetEmail(true);
    try {
      const res = await fetch(`/api/patients/${id}/send-password-reset`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setPasswordFeedback({
          type: "error",
          text: data.error || "Não foi possível enviar o e-mail de redefinição de senha.",
        });
        return;
      }
      setPasswordFeedback({
        type: "success",
        text: data.message || "E-mail de redefinição de senha enviado com sucesso!",
      });
    } catch {
      setPasswordFeedback({
        type: "error",
        text: "Erro de comunicação ao enviar e-mail de redefinição.",
      });
    } finally {
      setIsSendingResetEmail(false);
    }
  };

  const handleCancel = () => {
    if (isDirty()) {
      setShowExitConfirm(true);
    } else {
      router.push(`/admin/pacientes/${id}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      const res = await fetch(`/api/patients/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email: email.trim() || undefined,
          phone,
          cpf: cpf.trim() || null,
          birthDate: birthDate.trim() || null,
          gender: gender.trim() || null,
          address: address.trim() || null,
          emergencyContact: emergencyContact.trim() || null,
          isActive,
          smsOptIn,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.error || "Não foi possível atualizar o paciente.");
        setIsSubmitting(false);
        return;
      }

      setSuccessMessage("Cadastro atualizado com sucesso! Redirecionando...");
      setTimeout(() => {
        router.push(`/admin/pacientes/${id}`);
      }, 1200);
    } catch {
      setErrorMessage("Erro de comunicação com o servidor ao atualizar o cadastro.");
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4 w-full py-8">
        <div className="h-8 w-48 bg-[#E5E5E5] dark:bg-[#242424] rounded-xl animate-pulse" />
        <div className="h-64 bg-[#E5E5E5] dark:bg-[#242424] rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center space-y-4">
        <h2 className="text-xl font-bold">Paciente não encontrado</h2>
        <p className="text-xs text-[#737373] dark:text-[#A6A6A6]">
          O registro solicitado não existe ou você não possui autorização para visualizá-lo.
        </p>
        <Link href="/admin/pacientes">
          <Button variant="outline" size="sm">Voltar para Pacientes</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 w-full pb-12">
      {/* ================= BARRA DE TOPO & VOLTAR ================= */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#E5E5E5] dark:border-[#333333]">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleCancel}
            className="gap-1.5 text-xs px-2 sm:px-3"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Voltar para a Ficha do Paciente</span>
          </Button>

          <span className="hidden sm:inline text-[#D4D4D4] dark:text-[#404040]">|</span>

          <nav className="hidden sm:flex text-xs text-[#737373] dark:text-[#A6A6A6] items-center gap-1.5 truncate">
            <Link href="/admin/pacientes" className="hover:underline">
              Pacientes
            </Link>
            <span>&gt;</span>
            <Link href={`/admin/pacientes/${id}`} className="hover:underline truncate max-w-[150px]">
              {patient.fullName}
            </Link>
            <span>&gt;</span>
            <span className="font-semibold text-[#171717] dark:text-[#F5F5F5]">
              Editar Cadastro
            </span>
          </nav>
        </div>
      </div>

      {/* ================= TÍTULO DA PÁGINA ================= */}
      <div>
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[#171717] dark:text-[#F5F5F5] break-words">
          Editar Cadastro: {patient.fullName}
        </h1>
        <p className="text-xs sm:text-sm text-[#525252] dark:text-[#A6A6A6] mt-1">
          Atualize as informações de identificação, contato e situação cadastral do paciente.
        </p>
      </div>

      {errorMessage && (
        <Alert variant="destructive" title="Erro na Atualização">
          {errorMessage}
        </Alert>
      )}

      {successMessage && (
        <Alert variant="success" title="Sucesso">
          {successMessage}
        </Alert>
      )}

      {/* ================= FORMULÁRIO DEDICADO ================= */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* SEÇÃO 1: DADOS PESSOAIS */}
        <Card className="shadow-xs">
          <CardHeader className="p-5 pb-3 border-b border-[#E5E5E5] dark:border-[#333333]">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <User className="h-4 w-4 text-[var(--primary)]" />
              <span>Dados Pessoais e Identificação</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Informações do paciente registradas no consultório
            </CardDescription>
          </CardHeader>

          <CardContent className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Input
                  label="Nome Completo *"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>

              <Input
                label="CPF"
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00"
              />

              <Input
                label="Data de Nascimento"
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
              />

              <Select
                label="Identidade de Gênero"
                value={gender}
                onChange={(e) => setGender(e.target.value)}
              >
                <option value="">Não informado</option>
                <option value="Feminino">Feminino</option>
                <option value="Masculino">Masculino</option>
                <option value="Não-binário">Não-binário</option>
                <option value="Outro">Outro</option>
                <option value="Prefiro não informar">Prefiro não informar</option>
              </Select>

              {/* Informação do Responsável Legal se Menor de Idade */}
              {patient.isMinor && patient.guardians && patient.guardians.length > 0 && (
                <div className="sm:col-span-2 p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-xl space-y-1 text-xs text-amber-900 dark:text-amber-200">
                  <span className="font-bold block uppercase tracking-wider">
                    Responsável Legal Cadastrado:
                  </span>
                  <p>
                    <strong>{patient.guardians[0].fullName}</strong> ({patient.guardians[0].relationship || "Responsável"}) — {patient.guardians[0].cpf ? `CPF: ${patient.guardians[0].cpf} • ` : ""}Tel: {patient.guardians[0].phone || "Não informado"}
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* SEÇÃO 2: CONTATO & LOCALIZAÇÃO */}
        <Card className="shadow-xs">
          <CardHeader className="p-5 pb-3 border-b border-[#E5E5E5] dark:border-[#333333]">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Phone className="h-4 w-4 text-[var(--primary)]" />
              <span>Canais de Contato</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Telefone, WhatsApp e endereço residencial
            </CardDescription>
          </CardHeader>

          <CardContent className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Telefone / WhatsApp *"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />

              <div>
                <Input
                  label="E-mail de Acesso *"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <Input
                  label="Endereço Residencial"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Rua, número, complemento, bairro, cidade - UF"
                />
              </div>

              <div className="sm:col-span-2">
                <Input
                  label="Contato de Emergência"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  placeholder="Nome do contato e telefone"
                />
              </div>

              <div className="sm:col-span-2 pt-2 border-t border-[#E5E5E5] dark:border-[#333333]">
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#404040] dark:text-[#D0D0D0]">
                  <input
                    type="checkbox"
                    checked={smsOptIn}
                    onChange={(e) => setSmsOptIn(e.target.checked)}
                    className="mt-0.5 rounded border-[#E5E5E5] dark:border-[#525252] accent-[var(--primary)] h-4 w-4 shrink-0 cursor-pointer"
                  />
                  <span>
                    <strong>Recebimento de lembretes por SMS (opt-in):</strong> Permite o envio de confirmações e lembretes por SMS quando o canal estiver ativo.
                  </span>
                </label>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* SEÇÃO 3: SITUAÇÃO CADASTRAL */}
        <Card className="shadow-xs">
          <CardHeader className="p-5 pb-3 border-b border-[#E5E5E5] dark:border-[#333333]">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--primary)]" />
              <span>Situação Cadastral</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Controle de status ativo ou inativo do paciente
            </CardDescription>
          </CardHeader>

          <CardContent className="p-5">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-[#E5E5E5] text-[var(--primary)] focus:ring-[var(--primary)] h-4 w-4 cursor-pointer"
              />
              <div>
                <span className="font-heading font-semibold text-sm text-[#171717] dark:text-[#F5F5F5] block">
                  Paciente Ativo
                </span>
                <span className="text-xs text-[#737373] dark:text-[#A6A6A6] block">
                  Desmarcar esta opção suspende novos agendamentos públicos mantendo prontuários preservados.
                </span>
              </div>
            </label>
          </CardContent>
        </Card>

        {/* BOTÕES DE AÇÃO */}
        <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-4 border-t border-[#E5E5E5] dark:border-[#333333]">
          <Button
            type="button"
            variant="ghost"
            onClick={handleCancel}
            className="w-full sm:w-auto"
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            isLoading={isSubmitting}
            className="w-full sm:w-auto gap-2 shadow-xs"
          >
            <Save className="h-4 w-4" />
            <span>Salvar Alterações</span>
          </Button>
        </div>
      </form>

      {/* SEÇÃO 4: ACESSO E SENHA DO PACIENTE (NUNCA EXIBE A SENHA ANTIGA) */}
      <Card className="shadow-xs">
        <CardHeader className="p-5 pb-3 border-b border-[#E5E5E5] dark:border-[#333333]">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <Lock className="h-4 w-4 text-[var(--primary)]" />
            <span>Acesso e Senha do Paciente</span>
          </CardTitle>
          <CardDescription className="text-xs">
            Por segurança, a senha atual nunca pode ser visualizada. Você pode criar uma nova senha diretamente ou enviar um link de redefinição por e-mail.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-5 space-y-5">
          {passwordFeedback && (
            <Alert
              variant={passwordFeedback.type === "error" ? "destructive" : "success"}
              className="text-xs"
            >
              {passwordFeedback.text}
            </Alert>
          )}

          {/* Bloco A: Definir nova senha manualmente */}
          <div className="space-y-3">
            <p className="text-xs font-bold text-[#171717] dark:text-[#F5F5F5]">
              Definir Nova Senha
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="relative">
                <Input
                  label="Nova senha (mín. 8 caracteres)"
                  type={showNewPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Crie uma nova senha"
                  autoComplete="new-password"
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute right-3 top-[34px] text-[#737373] hover:text-[#171717] dark:hover:text-white cursor-pointer"
                  aria-label="Mostrar ou ocultar nova senha"
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Input
                label="Confirmar nova senha"
                type={showNewPassword ? "text" : "password"}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Repita a nova senha"
                autoComplete="new-password"
              />
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                isLoading={isUpdatingPassword}
                onClick={handleSetNewPassword}
                className="gap-1.5 text-xs"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Definir Nova Senha</span>
              </Button>
            </div>
          </div>

          {/* Bloco B: Enviar e-mail para redefinir senha */}
          <div className="pt-4 border-t border-[#E5E5E5] dark:border-[#2C2C2C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-[#171717] dark:text-[#F5F5F5] flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-[var(--primary)]" />
                <span>Enviar e-mail para redefinir senha</span>
              </p>
              <p className="text-[11px] text-[#737373] dark:text-[#A6A6A6]">
                Envia um link seguro (válido por 24h) para <strong>{patient.email}</strong> criar uma nova senha.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="sm"
              isLoading={isSendingResetEmail}
              onClick={handleSendPasswordResetEmail}
              className="gap-1.5 text-xs shrink-0 w-full sm:w-auto"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Enviar E-mail de Redefinição</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* MODAL DE CONFIRMAÇÃO AO SAIR COM DADOS NÃO SALVOS */}
      <Modal
        isOpen={showExitConfirm}
        onClose={() => setShowExitConfirm(false)}
        title="Descartar Alterações?"
        description="Você realizou modificações nos dados que ainda não foram salvas."
        maxWidth="sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[#737373] dark:text-[#A6A6A6]">
            Se você sair agora, as alterações feitas neste formulário serão descartadas. Deseja continuar editando ou sair sem salvar?
          </p>
          <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2 pt-2 border-t border-[#E5E5E5] dark:border-[#333333]">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowExitConfirm(false)}
              className="w-full sm:w-auto"
            >
              Continuar Editando
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setShowExitConfirm(false);
                router.push(`/admin/pacientes/${id}`);
              }}
              className="w-full sm:w-auto"
            >
              Descartar e Sair
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
