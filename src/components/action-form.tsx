"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import clsx from "clsx";

export interface ActionState {
  error?: string;
  success?: string;
  nonce?: number;
}

type Action = (state: ActionState, fd: FormData) => Promise<ActionState>;

export function SubmitButton({ children, className, confirm, name, value }: { children: ReactNode; className?: string; confirm?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={className ?? "btn-primary"}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? "…" : children}
    </button>
  );
}

/**
 * Formulaire branché sur une Server Action : affiche les erreurs métier et les confirmations,
 * et se réinitialise après succès (resetOnSuccess).
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  hidden,
  inlineMessages = false,
  testId,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  hidden?: Record<string, string | undefined | null>;
  inlineMessages?: boolean;
  testId?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.success && resetOnSuccess) ref.current?.reset();
  }, [state.nonce, state.success, resetOnSuccess]);

  return (
    <form ref={ref} action={formAction} className={className} data-testid={testId}>
      {hidden &&
        Object.entries(hidden).map(([k, v]) => (v === undefined || v === null ? null : <input key={k} type="hidden" name={k} value={v} />))}
      {children}
      {(state.error || state.success) && (
        <p
          role={state.error ? "alert" : "status"}
          className={clsx(
            "text-sm",
            inlineMessages ? "mt-1" : "mt-3 rounded-lg px-3 py-2",
            state.error && (inlineMessages ? "text-rose-600" : "bg-rose-50 text-rose-700"),
            state.success && (inlineMessages ? "text-emerald-600" : "bg-emerald-50 text-emerald-700"),
          )}
        >
          {state.error ?? state.success}
        </p>
      )}
    </form>
  );
}

/** Bouton d'action unique (valider, approuver, supprimer…). */
export function ActionButton({
  action,
  fields,
  children,
  className,
  confirm,
}: {
  action: Action;
  fields: Record<string, string>;
  children: ReactNode;
  className?: string;
  confirm?: string;
}) {
  return (
    <ActionForm action={action} hidden={fields} inlineMessages className="inline-block">
      <SubmitButton className={className ?? "btn-secondary"} confirm={confirm}>
        {children}
      </SubmitButton>
    </ActionForm>
  );
}
