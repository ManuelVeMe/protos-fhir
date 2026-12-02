import { Link } from "@tanstack/react-router";
import { Activity, ListOrdered, Users, ChevronDown, ShieldCheck, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReactNode } from "react";
export function Shell({
  children,
  active = "worklist",
}: {
  children: ReactNode;
  active?: "worklist" | "admin";
}) {
  return (
    <div className="protos-layout">
      <aside className="sidebar">
        <Link
          to="/worklist"
          search={{ tab: "Unplanned", groups: "1,2,3,4,5", q: "", page: 1 }}
          className="brand"
        >
          <span className="brand-mark">
            <Activity size={23} />
          </span>
          protos<span className="text-primary">.</span>
        </Link>
        <nav>
          <p className="nav-section">CARE MANAGEMENT</p>
          <Link
            to="/worklist"
            search={{ tab: "Unplanned", groups: "1,2,3,4,5", q: "", page: 1 }}
            className={`nav-link ${active === "worklist" ? "active" : ""}`}
          >
            <ListOrdered size={18} />
            Priority worklist
          </Link>
          <Link
            to="/admin"
            search={{ name: "", _offset: 0 }}
            className={`nav-link ${active === "admin" ? "active" : ""}`}
          >
            <Users size={18} />
            Patient directory
          </Link>
        </nav>
        <div className="sidebar-bottom">
          <div className="flex items-center gap-2 text-xs font-medium">
            <ShieldCheck size={16} className="text-primary" />
            Synthetic environment
          </div>
          <div className="mt-2 text-[10px] text-muted-foreground">FHIR R4 · HAPI FHIR 8.8</div>
          <a
            className="mt-5 flex items-center gap-1 text-[10px] text-muted-foreground"
            href="https://hl7.org/fhir/R4/"
            target="_blank"
            rel="noreferrer"
          >
            FHIR documentation
            <ArrowUpRight size={12} />
          </a>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="topbar">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Workspace</span>
            <span className="mx-2 text-border">/</span>
            <span className="font-medium">Clinical care</span>
            <ChevronDown size={12} className="text-muted-foreground" />
          </div>
          <div className="flex items-center gap-5">
            <span className="flex items-center gap-2 text-[10px] text-muted-foreground">
              <i className="status-dot" />
              Synthetic data
            </span>
            <div
              className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-[10px] font-semibold text-primary"
              title="Practitioner workspace"
            >
              PR
            </div>
          </div>
        </header>
        <main className="workspace">
          {children}
          <footer className="app-footer">
            <span>Demo with synthetic data. Decision support for demonstration only.</span>
            <span className="flex items-center gap-1">
              <ShieldCheck size={12} />
              Protos · Clinical prioritization
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      className="dialog-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="dialog-panel" role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between">
          <h2 className="dialog-title">{title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close dialog">
            ×
          </Button>
        </div>
        {children}
      </section>
    </div>
  );
}
