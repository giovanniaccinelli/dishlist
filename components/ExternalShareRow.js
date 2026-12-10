"use client";

import { useEffect, useState } from "react";
import { Check, Link2, MessageCircle, Share2 } from "lucide-react";
import { canUseSystemShare, shareExternally } from "../app/lib/externalShare";

// Three buttons to share outside DishList: WhatsApp, copy link, and the system
// share sheet (Instagram, Messages, Telegram...) when the device has one.
export default function ExternalShareRow({ kind, id, data, language = "it", onShared, accent = "#e64646" }) {
  const [copied, setCopied] = useState(false);
  const [hasSystemShare, setHasSystemShare] = useState(false);
  const it = language !== "en";

  useEffect(() => {
    setHasSystemShare(canUseSystemShare());
  }, []);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const run = async (channel) => {
    const result = await shareExternally({ kind, id, data, language, channel });
    if (result?.method === "copy") setCopied(true);
    if (result?.ok) onShared?.(result);
  };

  const buttonStyle = {
    flex: 1,
    minWidth: 0,
    height: 64,
    borderRadius: 18,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    background: "rgba(255,255,255,0.06)",
    border: "1px solid rgba(255,255,255,0.1)",
    color: "#f5f5f7",
    fontSize: 12,
    fontWeight: 750,
  };

  return (
    <div style={{ display: "flex", gap: 8 }}>
      <button type="button" className="no-accent-border" style={buttonStyle} onClick={() => run("whatsapp")}>
        <MessageCircle size={20} color="#25D366" />
        WhatsApp
      </button>
      <button type="button" className="no-accent-border" style={buttonStyle} onClick={() => run("copy")}>
        {copied ? <Check size={20} color="#2BD36B" /> : <Link2 size={20} color={accent} />}
        {copied ? (it ? "Copiato" : "Copied") : it ? "Copia link" : "Copy link"}
      </button>
      {hasSystemShare ? (
        <button type="button" className="no-accent-border" style={buttonStyle} onClick={() => run("system")}>
          <Share2 size={20} color="#f5f5f7" />
          {it ? "Altro" : "More"}
        </button>
      ) : null}
    </div>
  );
}
