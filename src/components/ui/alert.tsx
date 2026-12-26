import * as React from "react";
import { cn } from "@/lib/utils";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "@/components/ui/pulso-server-icons";

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "info" | "warning" | "success" | "destructive";
  title?: string;
}

export function Alert({
  className,
  variant = "info",
  title,
  children,
  ...props
}: AlertProps) {
  const Icon = { info: Info, warning: AlertTriangle, success: CheckCircle2, destructive: AlertCircle }[variant];

  return (
    <div
      role="alert"
      className={cn("app-notice flex gap-2.5 rounded-xl border p-3.5 text-sm", className)}
      {...props}
    >
      <Icon className="app-notice-icon mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        {title && <h5 className="font-bold leading-none tracking-tight">{title}</h5>}
        <div className="text-sm opacity-90 leading-relaxed">{children}</div>
      </div>
    </div>
  );
}
