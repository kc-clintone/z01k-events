// Ticket QR payload helpers. Pure (no DOM), shared by the tickets page
// (encode) and the check-in scanner (decode).

const QR_VERSION = 1;

export function buildTicketQrPayload(ticketCode: string): string {
  return JSON.stringify({ v: QR_VERSION, code: ticketCode.trim().toUpperCase() });
}

/**
 * Extract a ticket code from scanned text. Accepts the JSON payload above
 * as well as a bare pasted/typed code.
 */
export function parseTicketCode(scanned: string): string | null {
  const text = scanned.trim();
  if (!text) return null;
  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as { v?: unknown; code?: unknown };
      if (typeof parsed.code === "string" && parsed.code.trim()) {
        return parsed.code.trim().toUpperCase();
      }
      return null;
    } catch {
      return null;
    }
  }
  if (/^[A-Za-z0-9-]{4,32}$/.test(text)) return text.toUpperCase();
  return null;
}
