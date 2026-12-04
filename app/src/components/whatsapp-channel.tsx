import { WHATSAPP_CHANNEL_URL } from "@/lib/site";

export function WhatsAppIcon({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 text-[#1DA851] ${className}`} fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4a.5.5 0 0 0 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

/** "Get BX News on WhatsApp" card: under stories and on the homepage (UX pack, D-051). */
export function WhatsAppChannelCard({ className = "" }: { className?: string }) {
  return (
    <a
      href={WHATSAPP_CHANNEL_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex items-center gap-3 rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 px-4 py-3 text-ink hover:bg-[#25D366]/15 ${className}`}
    >
      <WhatsAppIcon />
      <span>
        <span className="block font-semibold">Get BX News on WhatsApp</span>
        <span className="block text-sm text-slate">Follow our WhatsApp Channel for breaking news and the morning briefing.</span>
      </span>
      <span className="ml-auto shrink-0 text-sm font-semibold text-lake-ink">Follow →</span>
    </a>
  );
}
