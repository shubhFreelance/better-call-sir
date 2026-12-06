"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@bcs/api-client";
import { useAuth } from "../../app/ui";
import { Eye, LoaderCircle, FileText } from "lucide-react";
import { Button } from "./button";
import { FilterButton } from "./filter-button";
import { Modal } from "./modal";
import { useAppTranslation } from "../../app/locale";

export function PrivateDocumentPreview({
  evidenceId,
  mediaType,
  kind,
  disabled = false,
  children,
}: {
  evidenceId: string;
  mediaType: string;
  kind: string;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const { appText } = useAppTranslation();
  const [open, setOpen] = useState(false),
    [attempt, setAttempt] = useState(0);
  const { session } = useAuth(),
    view = useRef({ id: "", openedAt: 0, loaded: false });
  // Staff openings are recorded by the server; closing reports whether the document loaded and how long it stayed open.
  const begin = () => { view.current = { id: crypto.randomUUID(), openedAt: Date.now(), loaded: false }; };
  const finish = () => {
    const { id, openedAt, loaded } = view.current;
    if (!id || mediaType === "application/pdf" || !session || !["ADMIN", "REVIEWER"].includes(session.account.role)) return;
    view.current.id = "";
    void api(`/guardian-evidence-views/${id}/completions`, { method: "POST", csrf: session.csrfToken, key: crypto.randomUUID(), body: { imageLoaded: loaded, secondsOpen: Math.min(86400, Math.round((Date.now() - openedAt) / 1000)) } }).catch(() => {});
  };
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  const title = appText("Private evidence: {0}", [kind]);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="evidence-preview-trigger"
        aria-label={appText("View private evidence: {0}", [kind])}
        title={appText("View private evidence: {0}", [kind])}
        aria-haspopup="dialog"
        aria-expanded={open && !disabled}
        disabled={disabled}
        onClick={() => { begin(); setOpen(true); }}
      >
        <Eye aria-hidden="true" size={18} />
      </Button>
      <Modal
        open={open && !disabled}
        onOpenChange={(next) => { if (!next) finish(); setOpen(next); }}
        title={title}
        description={appText(
          "This document is private and available only with current permission.",
        )}
      >
        {children && <div className="document-preview-details">{children}</div>}
        {mediaType === "application/pdf" ? (
          <div className="document-preview-file">
            <FileText size={28} aria-hidden="true" />
            <p>
              {appText(
                "Download this PDF to view all pages in your PDF reader.",
              )}
            </p>
            <FilterButton asChild>
              <a
                href={`/api/v1/evidence/${encodeURIComponent(evidenceId)}/content`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {appText("Download private file")}
              </a>
            </FilterButton>
          </div>
        ) : (
          <DocumentContent
            key={`${evidenceId}:${attempt}`}
            evidenceId={evidenceId}
            mediaType={mediaType}
            title={title}
            previewId={view.current.id}
            onLoaded={() => { view.current.loaded = true; }}
            retry={() => { finish(); begin(); setAttempt((value) => value + 1); }}
          />
        )}
      </Modal>
    </>
  );
}

function DocumentContent({
  evidenceId,
  mediaType,
  title,
  retry,
  previewId,
  onLoaded,
}: {
  evidenceId: string;
  mediaType: string;
  title: string;
  retry: () => void;
  previewId: string;
  onLoaded: () => void;
}) {
  const { appText } = useAppTranslation();
  const [url, setUrl] = useState(""),
    [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    async function load() {
      try {
        const response = await fetch(
          `/api/v1/evidence/${encodeURIComponent(evidenceId)}/content?preview=${previewId || crypto.randomUUID()}&request=${crypto.randomUUID()}`,
          {
            credentials: "same-origin",
            cache: "no-store",
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(15000),
            ]),
          },
        );
        if (!response.ok) throw new Error("Document unavailable");
        const bytes = await response.arrayBuffer();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: mediaType }));
        setUrl(objectUrl);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [evidenceId, mediaType]);
  if (error)
    return (
      <div className="document-preview-error">
        <p role="alert">
          {appText(
            "The document could not be loaded. Your permission or the document may have changed.",
          )}
        </p>
        <FilterButton onClick={retry}>{appText("Retry")}</FilterButton>
      </div>
    );
  if (!url)
    return (
      <p role="status" className="document-preview-loading">
        <LoaderCircle size={18} aria-hidden="true" />
        {appText("Loading uploaded document…")}
      </p>
    );
  return (
    <img
      className="document-preview-image"
      src={url}
      alt={title}
      referrerPolicy="no-referrer"
      onLoad={onLoaded}
      onError={() => setError(true)}
    />
  );
}
