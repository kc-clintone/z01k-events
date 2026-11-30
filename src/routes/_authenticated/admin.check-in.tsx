import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Scanner } from "@yudiel/react-qr-scanner";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { checkInRegistration } from "@/lib/submissions.functions";
import { useAuth } from "@/lib/use-auth";
import { parseTicketCode } from "@/lib/tickets";
import { formatEventDateTime } from "@/lib/event-datetime";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, CameraOff, CheckCircle2, RotateCcw, Undo2, XCircle } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/check-in")({
  head: () => ({
    meta: [{ title: "Check-in — Zone01 Kisumu Events" }, { name: "robots", content: "noindex" }],
  }),
  component: CheckInPage,
});

interface ScanResult {
  key: string;
  ok: boolean;
  message: string;
  name?: string;
  eventTitle?: string;
  eventDateTime?: string | null;
  tierName?: string | null;
  ticketCode?: string;
  already?: boolean;
}

function CheckInPage() {
  const { isAdmin, loading } = useAuth();
  const checkIn = useServerFn(checkInRegistration);
  const [paused, setPaused] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [history, setHistory] = useState<ScanResult[]>([]);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
    };
  }, []);

  function pauseBriefly() {
    setPaused(true);
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => setPaused(false), 2500);
  }

  async function lookup(raw: string) {
    const code = parseTicketCode(raw);
    if (!code) {
      pushResult({ key: String(Date.now()), ok: false, message: "Couldn't read a ticket code." });
      pauseBriefly();
      return;
    }
    setBusy(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        pushResult({
          key: String(Date.now()),
          ok: false,
          message: "Session expired. Please sign in again.",
        });
        return;
      }
      const res = await checkIn({
        data: { ticket_code: code, action: "checkin", access_token: session.access_token },
      });
      pushResult({
        key: `${res.ticket_code}-${Date.now()}`,
        ok: true,
        message: res.already ? "Already checked in" : "Checked in",
        name: res.full_name,
        eventTitle: res.event_title,
        eventDateTime: res.event_date_time,
        tierName: res.tier_name,
        ticketCode: res.ticket_code,
        already: res.already,
      });
    } catch (err) {
      pushResult({
        key: String(Date.now()),
        ok: false,
        message: err instanceof Error ? err.message : "Check-in failed",
      });
    } finally {
      setBusy(false);
      pauseBriefly();
    }
  }

  function pushResult(next: ScanResult) {
    setResult(next);
    setHistory((prev) => [next, ...prev].slice(0, 10));
  }

  async function handleUndo() {
    if (!result?.ticketCode) return;
    setBusy(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;
      await checkIn({
        data: {
          ticket_code: result.ticketCode,
          action: "undo",
          access_token: session.access_token,
        },
      });
      const undone: ScanResult = {
        ...result,
        key: `${result.key}-undone`,
        message: "Check-in undone",
      };
      setResult(undone);
      setHistory((prev) => [undone, ...prev].slice(0, 10));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center px-5">
        <Card className="p-8 text-center max-w-md">
          <h1 className="font-display text-2xl font-bold">No admin access</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Check-in is available to event organizers only.
          </p>
          <Button className="mt-6" variant="hero" asChild>
            <Link to="/">Back to site</Link>
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-2xl px-5 sm:px-8 py-10">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-6"
        >
          <ArrowLeft className="w-4 h-4" /> Back to dashboard
        </Link>
        <h1 className="font-display text-3xl sm:text-4xl font-bold">Door check-in</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Scan a ticket QR or enter the code manually.
        </p>

        <Card className="mt-6 p-4">
          {cameraError ? (
            <div className="rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">
              <CameraOff className="w-8 h-8 mx-auto mb-3 opacity-60" />
              <p className="text-sm">Camera unavailable: {cameraError}</p>
              <p className="text-xs mt-1">Use manual code entry below.</p>
            </div>
          ) : (
            <div className="rounded-xl overflow-hidden bg-black">
              <Scanner
                onScan={(codes) => {
                  const first = codes[0]?.rawValue;
                  if (first && !busy && !paused) void lookup(first);
                }}
                onError={(err) => setCameraError(err.message ?? "camera error")}
                paused={paused}
                allowMultiple={false}
                sound
                constraints={{ facingMode: "environment" }}
              />
            </div>
          )}
          {paused && !cameraError && (
            <p className="text-xs text-muted-foreground text-center mt-2">
              Paused — resuming scan…
            </p>
          )}
        </Card>

        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (manualCode.trim() && !busy) void lookup(manualCode);
          }}
        >
          <div className="flex-1">
            <Label htmlFor="manual-code" className="sr-only">
              Ticket code
            </Label>
            <Input
              id="manual-code"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
              placeholder="Or enter ticket code, e.g. Z01K-AB12CD"
              className="font-mono"
              autoComplete="off"
            />
          </div>
          <Button type="submit" variant="outline" disabled={busy || !manualCode.trim()}>
            Check in
          </Button>
        </form>

        {busy && !result && (
          <p className="text-sm text-muted-foreground mt-4 text-center">Looking up ticket…</p>
        )}

        {result && (
          <ResultCard result={result} onUndo={result.ok ? handleUndo : undefined} busy={busy} />
        )}

        {history.length > 0 && (
          <section className="mt-8">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <RotateCcw className="w-4 h-4" /> This session
            </h2>
            <div className="mt-3 space-y-2">
              {history.map((h) => (
                <div
                  key={h.key}
                  className="flex items-center gap-2 text-sm rounded-xl border border-border bg-card/60 px-3 py-2"
                >
                  {h.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-primary-glow shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-destructive shrink-0" />
                  )}
                  <span className="font-medium truncate">{h.name ?? h.message}</span>
                  {h.name && (
                    <span className="text-xs text-muted-foreground truncate">{h.message}</span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function ResultCard({
  result,
  onUndo,
  busy,
}: {
  result: ScanResult;
  onUndo?: () => void;
  busy: boolean;
}) {
  return (
    <Card
      className={`mt-4 p-5 border-2 ${result.ok ? "border-primary/60" : "border-destructive/60"}`}
    >
      <div className="flex items-start gap-3">
        {result.ok ? (
          <CheckCircle2 className="w-8 h-8 text-primary-glow shrink-0" />
        ) : (
          <XCircle className="w-8 h-8 text-destructive shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <div className="font-display text-xl font-bold">{result.message}</div>
          {result.name && (
            <div className="mt-1">
              <div className="font-semibold">{result.name}</div>
              {result.eventTitle && (
                <div className="text-sm text-muted-foreground">
                  {result.eventTitle}
                  {result.tierName ? ` · ${result.tierName}` : ""}
                </div>
              )}
              {result.eventDateTime && (
                <div className="text-xs text-muted-foreground mt-0.5">
                  {formatEventDateTime(result.eventDateTime)}
                </div>
              )}
              {result.ticketCode && (
                <div className="font-mono text-xs text-muted-foreground mt-1">
                  {result.ticketCode}
                </div>
              )}
            </div>
          )}
          {!result.name && <p className="text-sm text-muted-foreground mt-1">{result.message}</p>}
          {onUndo && (
            <Button size="sm" variant="ghost" className="mt-3" onClick={onUndo} disabled={busy}>
              <Undo2 className="w-4 h-4 mr-1" /> Undo check-in
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
