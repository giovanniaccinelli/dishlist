"use client";

import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import ExternalShareRow from "./ExternalShareRow";

// Bottom sheet used where there is no in-app send list (leaderboards, logged-out visitors).
export default function ExternalShareSheet({ open, onClose, kind, id, data, title, subtitle, language = "it", accent = "#e64646" }) {
  const it = language !== "en";
  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[130] flex items-end justify-center"
          style={{ background: "rgba(0,0,0,0.62)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", padding: "0 8px calc(env(safe-area-inset-bottom,0px) + 8px)" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="no-accent-border w-full max-w-md"
            style={{ borderRadius: 28, background: "#0d0d10", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 40px 90px rgba(0,0,0,0.7)", color: "#f5f5f7", padding: "10px 16px 16px" }}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div style={{ width: 40, height: 5, borderRadius: 999, background: "rgba(255,255,255,0.2)", margin: "0 auto 12px" }} />
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: accent }}>
                  {it ? "Condividi" : "Share"}
                </div>
                {title ? (
                  <div style={{ marginTop: 4, fontSize: 19, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.15 }}>{title}</div>
                ) : null}
                {subtitle ? (
                  <div style={{ marginTop: 4, fontSize: 13, color: "rgba(245,245,247,0.55)" }}>{subtitle}</div>
                ) : null}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="no-accent-border"
                style={{ width: 36, height: 36, flex: "none", borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "#f5f5f7" }}
              >
                <X size={17} />
              </button>
            </div>
            <ExternalShareRow kind={kind} id={id} data={data} language={language} accent={accent} />
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
