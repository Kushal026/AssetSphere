import React from 'react';
import { AlertCircle, CheckCircle2, Inbox, Loader2 } from 'lucide-react';

export function LoadingState({ label = 'Loading cloud data...' }: { label?: string }) {
  return (
    <div className="enterprise-card flex flex-col items-center justify-center py-14 text-zinc-500">
      <Loader2 className="h-5 w-5 animate-spin text-navy-800 mb-2.5" />
      <p className="text-xs font-medium">{label}</p>
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-rose-900 flex items-start justify-between gap-4">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-semibold">Operation Error</p>
          <p className="text-xs text-rose-800 mt-0.5">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-secondary text-xs py-1 px-2.5 shrink-0">
          Retry
        </button>
      )}
    </div>
  );
}

export function SuccessBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5">
        <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
        <p className="text-xs font-medium">{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-medium text-emerald-800 hover:underline"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="enterprise-card flex flex-col items-center justify-center py-12 px-6 text-center">
      <div className="rounded-md bg-zinc-100 p-2.5 mb-2.5">
        <Inbox className="h-5 w-5 text-zinc-400" />
      </div>
      <h3 className="text-xs font-semibold text-zinc-900">{title}</h3>
      <p className="text-xs text-zinc-500 max-w-md mt-1">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
