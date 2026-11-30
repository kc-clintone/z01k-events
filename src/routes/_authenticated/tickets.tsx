import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "react-qr-code";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { cancelMyRegistration, claimMyRegistrations } from "@/lib/submissions.functions";
import { useAuth } from "@/lib/use-auth";
import { formatEventDateTime } from "@/lib/event-datetime";
import { buildTicketQrPayload } from "@/lib/tickets";
import { AddToCalendar } from "@/components/site/AddToCalendar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { registrationStatusLabel, type Event, type Registration } from "@/lib/events-api";
import { ArrowLeft, CalendarX, MapPin, Ticket as TicketIcon } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/tickets")({
  head: () => ({
    meta: [{ title: "My tickets — Zone01 Kisumu Events" }, { name: "robots", content: "noindex" }],
  }),
  component: TicketsPage,
});

type MyReg = Pick<
  Registration,
  | "id"
  | "full_name"
  | "email"
  | "status"
  | "ticket_code"
  | "created_at"
  | "checked_in_at"
  | "event_id"
  | "tier_id"
> & {
  events: Pick<
    Event,
    | "id"
    | "title"
    | "description"
    | "location"
    | "date_time"
    | "ends_at"
    | "updated_at"
    | "status"
    | "image_url"
  > | null;
  ticket_tiers: { name: string } | null;
};

function statusBadge(status: Registration["status"]) {
  switch (status) {
    case "confirmed":
      return <Badge className="bg-primary text-primary-foreground text-[10px]">Confirmed</Badge>;
    case "pending":
      return (
        <Badge variant="outline" className="text-[10px] border-yellow-500/50 text-yellow-400">
          {registrationStatusLabel.pending}
        </Badge>
      );
    case "waitlisted":
      return (
        <Badge variant="secondary" className="text-[10px]">
          Waitlisted
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[10px] border-destructive/60 text-destructive">
          Cancelled
        </Badge>
      );
  }
}

function TicketsPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const claim = useServerFn(claimMyRegistrations);
  const cancel = useServerFn(cancelMyRegistration);
  const claimedRef = useRef(false);

  // One-time claim: link past guest registrations with the same email.
  useEffect(() => {
    if (!user || claimedRef.current) return;
    claimedRef.current = true;
    (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;
      try {
        const result = await claim({ data: { access_token: session.access_token } });
        if (result.claimed > 0) {
          toast.success(
            `Linked ${result.claimed} past ticket${result.claimed === 1 ? "" : "s"} to your account.`,
          );
          qc.invalidateQueries({ queryKey: ["my-registrations"] });
        }
      } catch {
        /* claiming is best-effort; the list below still loads */
      }
    })();
  }, [user, claim, qc]);

  const { data: regs = [], isLoading } = useQuery({
    queryKey: ["my-registrations", user?.id],
    queryFn: async (): Promise<MyReg[]> => {
      const { data, error } = await supabase
        .from("registrations")
        .select(
          "id, full_name, email, status, ticket_code, created_at, checked_in_at, event_id, tier_id, events(id, title, description, location, date_time, ends_at, updated_at, status, image_url), ticket_tiers(name)",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as MyReg[];
    },
    enabled: !!user,
  });

  const upcoming = regs.filter(
    (r) =>
      r.status !== "cancelled" &&
      r.events &&
      ["upcoming", "live", "postponed"].includes(r.events.status),
  );
  const past = regs.filter((r) => !upcoming.includes(r));

  async function handleCancel(id: string) {
    if (!confirm("Cancel this registration? This frees up your spot.")) return;
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        toast.error("Session expired. Please sign in again.");
        return;
      }
      await cancel({ data: { registration_id: id, access_token: session.access_token } });
      toast.success("Registration cancelled");
      qc.invalidateQueries({ queryKey: ["my-registrations"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel");
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-4xl px-5 sm:px-8 py-12">
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-8"
        >
          <ArrowLeft className="w-4 h-4" /> Back to site
        </Link>
        <div className="text-xs uppercase tracking-[0.2em] text-primary-glow mb-3">Account</div>
        <h1 className="font-display text-4xl sm:text-5xl font-bold">My tickets</h1>
        <p className="text-muted-foreground mt-3">
          {user?.email ?? "Your registrations live here."}
        </p>

        <Tabs defaultValue="upcoming" className="mt-8">
          <TabsList className="bg-card/60 border border-border">
            <TabsTrigger value="upcoming">Upcoming ({upcoming.length})</TabsTrigger>
            <TabsTrigger value="past">Past ({past.length})</TabsTrigger>
          </TabsList>

          {(
            [
              {
                value: "upcoming",
                list: upcoming,
                empty: "No upcoming tickets — go find an event!",
              },
              { value: "past", list: past, empty: "No past tickets yet." },
            ] as const
          ).map((tab) => (
            <TabsContent key={tab.value} value={tab.value} className="mt-6">
              {isLoading ? (
                <div className="text-muted-foreground text-sm">Loading tickets…</div>
              ) : tab.list.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground">
                  <CalendarX className="w-8 h-8 mx-auto mb-3 opacity-60" />
                  {tab.empty}
                </div>
              ) : (
                <div className="grid gap-4">
                  {tab.list.map((reg) => (
                    <Card key={reg.id} className="p-5 sm:p-6">
                      <div className="flex flex-col sm:flex-row gap-5">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {statusBadge(reg.status)}
                            {reg.ticket_tiers?.name && (
                              <Badge variant="outline" className="text-[10px]">
                                {reg.ticket_tiers.name}
                              </Badge>
                            )}
                            {reg.checked_in_at && (
                              <Badge variant="outline" className="text-[10px]">
                                Checked in
                              </Badge>
                            )}
                          </div>
                          <h3 className="font-display text-xl font-bold mt-2">
                            {reg.events?.title ?? "Event"}
                          </h3>
                          {reg.events && (
                            <div className="mt-2 space-y-1 text-sm text-muted-foreground">
                              <div>{formatEventDateTime(reg.events.date_time)}</div>
                              {reg.events.location && (
                                <div className="flex items-center gap-1.5">
                                  <MapPin className="w-3.5 h-3.5" />
                                  <span className="truncate">{reg.events.location}</span>
                                </div>
                              )}
                            </div>
                          )}
                          <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-border bg-card/60 px-3 py-1.5">
                            <TicketIcon className="w-4 h-4 text-primary-glow" />
                            <span className="font-mono text-sm font-semibold tracking-wider">
                              {reg.ticket_code}
                            </span>
                          </div>
                          {reg.status === "pending" && (
                            <p className="text-xs text-yellow-400 mt-2">
                              Under review — your QR code activates once approved.
                            </p>
                          )}
                          {reg.status === "waitlisted" && (
                            <p className="text-xs text-muted-foreground mt-2">
                              You're on the waitlist — we'll email you if a spot opens up.
                            </p>
                          )}
                          <div className="mt-4 flex flex-wrap gap-2">
                            {reg.status === "confirmed" && reg.events && (
                              <AddToCalendar event={reg.events} size="sm" />
                            )}
                            {tab.value === "upcoming" && reg.status !== "cancelled" && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-destructive hover:text-destructive"
                                onClick={() => handleCancel(reg.id)}
                              >
                                Cancel registration
                              </Button>
                            )}
                          </div>
                        </div>
                        {reg.status === "confirmed" && (
                          <div className="flex sm:flex-col items-center gap-2 sm:gap-3 shrink-0">
                            <div className="bg-white p-3 rounded-2xl">
                              <QRCode value={buildTicketQrPayload(reg.ticket_code)} size={128} />
                            </div>
                            <span className="text-[11px] text-muted-foreground text-center">
                              Show at the door
                            </span>
                          </div>
                        )}
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </TabsContent>
          ))}
        </Tabs>
      </main>
    </div>
  );
}
