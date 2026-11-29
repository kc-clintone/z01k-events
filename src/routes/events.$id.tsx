import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  categoryLabel,
  fetchRegistrationCount,
  fetchTierCounts,
  fetchTiers,
  isTierOnSale,
  parseAgenda,
  parseSpeakers,
  spotsLeft,
  tierSpotsLeft,
  type Event,
} from "@/lib/events-api";
import {
  EVENT_TIME_ZONE_LABEL,
  formatEventDateTime,
  formatEventTimeRange,
} from "@/lib/event-datetime";
import { Navbar } from "@/components/site/Navbar";
import { Footer } from "@/components/site/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RegisterDialog } from "@/components/site/RegisterDialog";
import { AddToCalendar } from "@/components/site/AddToCalendar";
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  Mic,
  Navigation,
  Radio,
  Share2,
  Ticket,
  Users,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/events/$id")({
  loader: async ({ params }) => {
    const { data, error } = await supabase
      .from("events")
      .select("*")
      .eq("id", params.id)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw notFound();
    // Counts are best-effort: the page must render even if the count RPC
    // fails (e.g. migration not applied yet).
    const registered = await fetchRegistrationCount(params.id).catch(() => 0);
    return { event: data as Event, registered };
  },
  head: ({ loaderData }) => {
    const ev = loaderData?.event;
    if (!ev) return { meta: [{ title: "Event — Zone01 Kisumu" }] };
    const desc = ev.description.slice(0, 155);
    return {
      meta: [
        { title: `${ev.title} — Zone01 Kisumu Events` },
        { name: "description", content: desc },
        { property: "og:title", content: ev.title },
        { property: "og:description", content: desc },
        { property: "og:type", content: "article" },
        ...(ev.image_url
          ? [
              { property: "og:image", content: ev.image_url },
              { name: "twitter:image", content: ev.image_url },
              { name: "twitter:card", content: "summary_large_image" },
            ]
          : [{ name: "twitter:card", content: "summary" }]),
      ],
    };
  },
  component: EventPage,
  errorComponent: ({ error }) => (
    <div className="min-h-screen flex items-center justify-center px-4 text-center">
      <div>
        <h1 className="font-display text-2xl font-bold">Couldn't load this event</h1>
        <p className="text-muted-foreground mt-2 text-sm">{error.message}</p>
        <Link to="/" className="mt-6 inline-block text-primary-glow underline">
          Back home
        </Link>
      </div>
    </div>
  ),
  notFoundComponent: () => (
    <div className="min-h-screen flex items-center justify-center px-4 text-center">
      <div>
        <h1 className="font-display text-3xl font-bold">Event not found</h1>
        <p className="text-muted-foreground mt-2 text-sm">It may have been removed.</p>
        <Link to="/" className="mt-6 inline-block text-primary-glow underline">
          Browse events
        </Link>
      </div>
    </div>
  ),
});

function EventPage() {
  const { event, registered } = Route.useLoaderData();
  const [open, setOpen] = useState(false);
  const [preselectedTier, setPreselectedTier] = useState<string | null>(null);
  const { data: tiers = [] } = useQuery({
    queryKey: ["tiers", event.id],
    queryFn: () => fetchTiers(event.id),
    staleTime: 60_000,
  });
  const { data: tierCounts } = useQuery({
    queryKey: ["tier-counts", event.id],
    queryFn: () => fetchTierCounts(event.id),
    staleTime: 60_000,
  });
  const isLive = event.status === "live";
  const isCompleted = event.status === "completed";
  const isCancelled = event.status === "cancelled";
  const isPostponed = event.status === "postponed";
  const isPast = isCompleted || isCancelled;

  const agenda = parseAgenda(event.agenda);
  const speakers = parseSpeakers(event.speakers);
  const remaining = spotsLeft(event, registered);
  const soldOut = remaining !== null && remaining <= 0 && !isLive;
  const canRegister = !isPast && !soldOut;

  const directionsUrl =
    event.map_url ??
    (event.location
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`
      : null);
  const embedQuery = event.map_url ?? event.location;
  const embedUrl = embedQuery
    ? `https://www.google.com/maps?q=${encodeURIComponent(embedQuery)}&output=embed`
    : null;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.description,
    startDate: event.date_time,
    ...(event.ends_at ? { endDate: event.ends_at } : {}),
    eventStatus: isCancelled
      ? "https://schema.org/EventCancelled"
      : isPostponed
        ? "https://schema.org/EventPostponed"
        : "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    ...(event.location ? { location: { "@type": "Place", name: event.location } } : {}),
    ...(event.image_url ? { image: [event.image_url] } : {}),
    organizer: { "@type": "Organization", name: "Zone01 Kisumu" },
  };

  async function handleShare() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: event.title, text: event.description, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied to clipboard");
      }
    } catch {
      /* cancelled */
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <Navbar />
      <main className="pt-24 pb-16">
        <div className="mx-auto max-w-4xl px-5 sm:px-8">
          <Link
            to="/events"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-6"
          >
            <ArrowLeft className="w-4 h-4" /> All events
          </Link>

          {event.image_url && (
            <div className="aspect-[16/9] rounded-2xl overflow-hidden border border-border mb-8">
              <img src={event.image_url} alt={event.title} className="w-full h-full object-cover" />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 mb-4">
            <Badge variant="secondary" className="uppercase tracking-wider text-[10px]">
              {categoryLabel[event.category] ?? event.category}
            </Badge>
            {isLive && (
              <Badge className="bg-primary text-primary-foreground text-[10px] uppercase flex items-center gap-1">
                <Radio className="w-3 h-3" />
                Live
              </Badge>
            )}
            {isCompleted && (
              <Badge variant="outline" className="text-[10px] uppercase">
                Completed
              </Badge>
            )}
            {isPostponed && (
              <Badge
                variant="outline"
                className="text-[10px] uppercase border-yellow-500/50 text-yellow-400"
              >
                Postponed
              </Badge>
            )}
            {isCancelled && (
              <Badge
                variant="outline"
                className="text-[10px] uppercase border-destructive/60 text-destructive"
              >
                Cancelled
              </Badge>
            )}
            {soldOut ? (
              <Badge
                variant="outline"
                className="text-[10px] uppercase border-destructive/60 text-destructive"
              >
                Sold out
              </Badge>
            ) : remaining !== null ? (
              <Badge
                variant="outline"
                className="text-[10px] uppercase border-primary/40 text-primary-glow"
              >
                <Users className="w-3 h-3 mr-1" />
                {remaining} of {event.capacity} spots left
              </Badge>
            ) : (
              registered > 0 && (
                <Badge variant="outline" className="text-[10px] uppercase">
                  <Users className="w-3 h-3 mr-1" />
                  {registered} going
                </Badge>
              )
            )}
          </div>

          <h1 className="font-display text-4xl sm:text-5xl font-bold leading-tight">
            {event.title}
          </h1>

          <div className="mt-6 space-y-2 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-primary-glow shrink-0" />
              {formatEventDateTime(event.date_time)}
            </div>
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-primary-glow shrink-0" />
              {formatEventTimeRange(event.date_time, event.ends_at)}
            </div>
            {event.location && (
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-primary-glow shrink-0" />
                {event.location}
              </div>
            )}
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            {canRegister &&
              (event.registration_url ? (
                <Button variant="hero" size="lg" asChild>
                  <a href={event.registration_url} target="_blank" rel="noreferrer">
                    {isLive ? "Join Now" : "Register"}
                  </a>
                </Button>
              ) : (
                <Button variant="hero" size="lg" onClick={() => setOpen(true)}>
                  {isLive ? "Join Now" : event.requires_approval ? "Request to join" : "Register"}
                </Button>
              ))}
            {soldOut && (
              <Button variant="outline" size="lg" disabled>
                Sold out
              </Button>
            )}
            {!isPast && <AddToCalendar event={event} />}
            <Button variant="outline" size="lg" onClick={handleShare}>
              <Share2 className="w-4 h-4 mr-2" /> Share
            </Button>
          </div>

          {tiers.length > 0 && !isPast && (
            <section className="mt-12">
              <h2 className="font-display text-2xl font-bold mb-4 flex items-center gap-2">
                <Ticket className="w-5 h-5 text-primary-glow" /> Tickets
              </h2>
              <div className="space-y-3">
                {tiers.map((tier) => {
                  const onSale = isTierOnSale(tier);
                  const left = tierSpotsLeft(tier, tierCounts?.get(tier.id) ?? 0);
                  const full = left !== null && left <= 0;
                  return (
                    <div
                      key={tier.id}
                      className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-border bg-card/60 p-4"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold">{tier.name}</div>
                        {tier.description && (
                          <p className="text-sm text-muted-foreground mt-0.5">{tier.description}</p>
                        )}
                        <p className="text-xs text-muted-foreground mt-1">
                          {!onSale
                            ? "Not on sale right now"
                            : full
                              ? "Full — join the waitlist"
                              : left !== null
                                ? `${left} of ${tier.quantity} left`
                                : "Available"}
                        </p>
                      </div>
                      {canRegister && !event.registration_url && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!onSale}
                          onClick={() => {
                            setPreselectedTier(tier.id);
                            setOpen(true);
                          }}
                        >
                          {full ? "Join waitlist" : "Select"}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="mt-12">
            <h2 className="font-display text-2xl font-bold mb-4">About this event</h2>
            <p className="text-foreground/90 whitespace-pre-wrap leading-relaxed">
              {event.description}
            </p>
          </section>

          {agenda.length > 0 && (
            <section className="mt-12">
              <h2 className="font-display text-2xl font-bold mb-6">Agenda</h2>
              <ol className="relative border-l border-border ml-2 space-y-6">
                {agenda.map((item, i) => (
                  <li key={i} className="pl-6 relative">
                    <span className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-primary" />
                    {item.time.trim() && (
                      <div className="text-xs uppercase tracking-wider text-primary-glow font-semibold">
                        {item.time} {EVENT_TIME_ZONE_LABEL}
                      </div>
                    )}
                    <div className="font-semibold mt-0.5">{item.title}</div>
                    {item.description && (
                      <p className="text-sm text-muted-foreground mt-1">{item.description}</p>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}

          {speakers.length > 0 && (
            <section className="mt-12">
              <h2 className="font-display text-2xl font-bold mb-6 flex items-center gap-2">
                <Mic className="w-5 h-5 text-primary-glow" /> Speakers
              </h2>
              <div className="grid sm:grid-cols-2 gap-4">
                {speakers.map((speaker, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-4 rounded-2xl border border-border bg-card/60 p-4"
                  >
                    {speaker.avatar_url ? (
                      <img
                        src={speaker.avatar_url}
                        alt={speaker.name}
                        loading="lazy"
                        className="w-14 h-14 rounded-full object-cover border border-border"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-gradient-blue flex items-center justify-center font-display font-bold text-lg text-primary-foreground shrink-0">
                        {speaker.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{speaker.name}</div>
                      {speaker.role && (
                        <div className="text-sm text-muted-foreground truncate">{speaker.role}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {(event.location || event.map_url) && (
            <section className="mt-12">
              <h2 className="font-display text-2xl font-bold mb-4">Location</h2>
              <div className="rounded-2xl border border-border overflow-hidden bg-card/60">
                {embedUrl && (
                  <iframe
                    title={`Map — ${event.location ?? event.title}`}
                    src={embedUrl}
                    loading="lazy"
                    className="w-full h-64 sm:h-80 border-0"
                  />
                )}
                <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm">
                    <MapPin className="w-4 h-4 text-primary-glow shrink-0" />
                    {event.location ?? "See map"}
                  </div>
                  {directionsUrl && (
                    <Button variant="outline" size="sm" asChild>
                      <a href={directionsUrl} target="_blank" rel="noreferrer">
                        <Navigation className="w-4 h-4 mr-2" /> Get directions
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      </main>
      <Footer />
      <RegisterDialog
        event={event}
        open={open}
        defaultTierId={preselectedTier}
        onOpenChange={(v) => {
          if (!v) setPreselectedTier(null);
          setOpen(v);
        }}
      />
    </div>
  );
}
