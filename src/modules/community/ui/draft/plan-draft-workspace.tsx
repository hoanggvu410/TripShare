"use client";

import * as React from "react";
import { PencilLine, RefreshCw, TriangleAlert } from "lucide-react";

import type { PlanDraftDto, PlanDraftRequest } from "@/modules/community/domain/plan-draft";
import {
  describePlanDraftError,
  PLAN_DRAFT_SIGN_IN_HREF,
  requestPlanDraft,
} from "@/modules/community/ui/draft/plan-draft-api";
import {
  PlanDraftForm,
  type PlanDraftFormNotice,
} from "@/modules/community/ui/draft/plan-draft-form";
import { PlanDraftPreview } from "@/modules/community/ui/draft/plan-draft-preview";
import {
  nextProgress,
  PlanDraftWaiting,
  type PlanDraftWaitingProgress,
} from "@/modules/community/ui/draft/plan-draft-waiting";
import { Button } from "@/shared/ui/button";

type View =
  | { phase: "form"; destinationError?: string; notice?: PlanDraftFormNotice; status?: string }
  | { phase: "waiting"; returnTo: "form" | "preview" }
  | { phase: "preview" }
  | { phase: "failed"; title: string; message: string };

function FailedPanel({
  title,
  message,
  onRetry,
  onEditRequest,
  onBackToDraft,
}: {
  title: string;
  message: string;
  onRetry: () => void;
  onEditRequest: () => void;
  onBackToDraft?: () => void;
}) {
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => headingRef.current?.focus(), []);

  return (
    <section
      aria-labelledby="plan-draft-failed-heading"
      className="mx-auto max-w-2xl rounded-card-lg bg-surface p-6 text-center shadow-[inset_0_0_0_1px_var(--border)] sm:p-10"
    >
      <TriangleAlert aria-hidden="true" className="mx-auto size-8 text-stamp" />
      <h1
        id="plan-draft-failed-heading"
        ref={headingRef}
        tabIndex={-1}
        className="mt-4 font-display text-3xl font-extrabold tracking-[-0.03em] outline-none sm:text-4xl"
      >
        {title}
      </h1>
      <p className="mx-auto mt-3 max-w-[48ch] text-secondary-foreground">{message}</p>
      <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
        <Button type="button" size="lg" onClick={onRetry}>
          <RefreshCw aria-hidden="true" />
          Try again
        </Button>
        <Button type="button" variant="secondary" size="lg" onClick={onEditRequest}>
          <PencilLine aria-hidden="true" />
          Edit request
        </Button>
        {onBackToDraft ? (
          <Button type="button" variant="ghost" size="lg" onClick={onBackToDraft}>
            Back to your last draft
          </Button>
        ) : null}
      </div>
    </section>
  );
}

/**
 * The /trips/new/draft flow (plan 29 §4, §6.4): request form → waiting (cancellable) → preview →
 * create trip. The request and the latest draft live in page state only: leaving the page, or
 * opening "Plan with AI" again, starts with an empty form (nothing is stored).
 */
export function PlanDraftWorkspace() {
  const [view, setView] = React.useState<View>({ phase: "form" });
  const [request, setRequest] = React.useState<PlanDraftRequest | null>(null);
  const [draft, setDraft] = React.useState<PlanDraftDto | null>(null);
  // False until the first user-driven phase change, so the first render never steals focus.
  const [moved, setMoved] = React.useState(false);
  const [draftKey, setDraftKey] = React.useState(0);
  const controllerRef = React.useRef<AbortController | null>(null);
  // Plan 36 G4: the steps the server has finished for the draft being generated.
  const [progress, setProgress] = React.useState<PlanDraftWaitingProgress>({});

  // Leaving the page cancels a request that is still running.
  React.useEffect(() => () => controllerRef.current?.abort(), []);

  async function generate(next: PlanDraftRequest) {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setRequest(next);
    setMoved(true);
    setView({ phase: "waiting", returnTo: view.phase === "preview" && draft ? "preview" : "form" });
    setProgress({});

    try {
      const result = await requestPlanDraft(next, controller.signal, (event) => {
        if (controllerRef.current !== controller) return;
        setProgress((current) => nextProgress(current, event));
      });
      if (controller.signal.aborted) return;
      setDraft(result);
      setDraftKey((key) => key + 1);
      setView({ phase: "preview" });
    } catch (error) {
      if (controller.signal.aborted) return;
      const shown = describePlanDraftError(error);
      if (shown.kind === "destination") {
        setView({ phase: "form", destinationError: shown.message });
      } else if (shown.kind === "form") {
        setView({
          phase: "form",
          notice: {
            message: shown.message,
            signIn: shown.signIn,
            signInHref: PLAN_DRAFT_SIGN_IN_HREF,
          },
        });
      } else {
        setView({ phase: "failed", title: shown.title, message: shown.message });
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }

  function cancel() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    if (view.phase === "waiting" && view.returnTo === "preview" && draft) {
      setView({ phase: "preview" });
    } else {
      setView({ phase: "form", status: "Cancelled. Your answers are still here." });
    }
  }

  const editRequest = () => {
    setMoved(true);
    setView({ phase: "form" });
  };
  const backToDraft = draft
    ? () => {
        setMoved(true);
        setView({ phase: "preview" });
      }
    : undefined;

  switch (view.phase) {
    case "waiting":
      return request ? (
        <PlanDraftWaiting
          destination={request.destination}
          days={request.days}
          progress={progress}
          onCancel={cancel}
        />
      ) : null;
    case "preview":
      return draft ? (
        <PlanDraftPreview
          key={draftKey}
          draft={draft}
          autoFocus={moved}
          onRegenerate={() => request && void generate(request)}
          onEditRequest={editRequest}
        />
      ) : null;
    case "failed":
      return (
        <FailedPanel
          title={view.title}
          message={view.message}
          onRetry={() => request && void generate(request)}
          onEditRequest={editRequest}
          onBackToDraft={backToDraft}
        />
      );
    default:
      return (
        <PlanDraftForm
          initialRequest={request}
          destinationError={view.destinationError}
          notice={view.notice}
          status={view.status}
          autoFocus={moved}
          onSubmit={(next) => void generate(next)}
          onBackToDraft={backToDraft}
        />
      );
  }
}
