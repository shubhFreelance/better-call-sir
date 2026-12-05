"use client";
import { useRef, useState } from "react";
import { api } from "@bcs/api-client";
import { useAuth } from "./ui";
import { Eye } from "lucide-react";
import { Button } from "../components/ui/button";
import { FilterButton } from "../components/ui/filter-button";
import { Modal } from "../components/ui/modal";
import { useAppTranslation } from "./locale";

export function GuardianDocumentPreview({ evidenceId, learnerName }: { evidenceId: string; learnerName: string }) {
  const { appText } = useAppTranslation();
  const [open, setOpen] = useState(false), [state, setState] = useState("loading"), [attempt, setAttempt] = useState("");
  const { session } = useAuth(), openedAt = useRef(0);
  // Staff openings are recorded by the server; closing reports whether the image loaded and how long it stayed open.
  const finish = () => {
    if (!attempt || !session || !["ADMIN", "REVIEWER"].includes(session.account.role)) return;
    void api(`/guardian-evidence-views/${attempt}/completions`, { method: "POST", csrf: session.csrfToken, key: crypto.randomUUID(), body: { imageLoaded: state === "ready", secondsOpen: Math.min(86400, Math.round((Date.now() - openedAt.current) / 1000)) } }).catch(() => {});
  };
  const load = () => { setState("loading"); setAttempt(crypto.randomUUID()); openedAt.current = Date.now(); };
  return <>
    <Button type="button" variant="ghost" size="icon" className="evidence-preview-trigger" aria-label={appText("See uploaded document")} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => { load(); setOpen(true); }}><Eye aria-hidden="true" size={18} /></Button>
    <Modal open={open} onOpenChange={(next) => { if (!next) finish(); setOpen(next); }} title={appText("School report for {0}", [learnerName])} description={appText("This document is private and available only with current permission.")}>
      {state === "loading" && <p role="status">{appText("Loading uploaded document…")}</p>}
      {state === "error" ? <div className="document-preview-error"><p role="alert">{appText("The document could not be loaded. Your permission or the document may have changed.")}</p>
        <FilterButton onClick={() => { finish(); load(); }}>{appText("Retry")}</FilterButton></div>
        // A fresh URL prevents decoded-image reuse from skipping the current permission check.
        : <img key={attempt} className="document-preview-image" hidden={state !== "ready"} src={`/api/v1/guardian-evidence/${encodeURIComponent(evidenceId)}/content?preview=${attempt}`} alt={appText("Uploaded school report")} referrerPolicy="no-referrer" onLoad={() => setState("ready")} onError={() => setState("error")} />}
    </Modal>
  </>;
}
