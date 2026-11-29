import { Link } from "@tanstack/react-router";
import { Calendar, MapPin, Radio, Share2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { categoryLabel, spotsLeft, type Event } from "@/lib/events-api";
import { EVENT_TIME_ZONE_LABEL, formatEventDate, formatEventTime } from "@/lib/event-datetime";
import { motion } from "framer-motion";
import { toast } from "sonner";

export function EventCard({
  event,
  onRegister,
  registeredCount = 0,
}: {
  event: Event;
  onRegister: (e: Event) => void;
  /** Best-effort public count; 0 when unknown. */
  registeredCount?: number;
}) {
  const isLive = event.status === "live";
  const isCompleted = event.status === "completed";
  const isCancelled = event.status === "cancelled";
  const isPostponed = event.status === "postponed";

  const remaining = spotsLeft(event, registeredCount);
  const soldOut = remaining !== null && remaining <= 0 && !isLive;
  const canRegister = !isCompleted && !isCancelled && !soldOut;
  const registerLabel = isLive
    ? "Join Now"
    : isPostponed
      ? "Register (Postponed)"
      : event.requires_approval
        ? "Request to join"
        : "Register";

  const attendance = soldOut
    ? "Sold out"
    : remaining !== null
      ? `${remaining} of ${event.capacity} spots left`
      : registeredCount > 0
        ? `${registeredCount} going`
        : null;

  async function handleShare() {
    const url = `${window.location.origin}/events/${event.id}`;
    const shareData = { title: event.title, text: event.description, url };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(url);
        toast.success("Event link copied to clipboard");
      }
    } catch {
      /* user cancelled */
    }
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5 }}
      className={`group relative rounded-2xl overflow-hidden border bg-card/60 backdrop-blur shadow-card transition-all hover:-translate-y-1 ${
        isLive ? "border-primary shadow-glow" : "border-border hover:border-primary/40"
      }`}
    >
      {isLive && (
        <div className="absolute inset-0 rounded-2xl pointer-events-none border border-primary/60 animate-pulse" />
      )}
      <Link to="/events/$id" params={{ id: event.id }} aria-label={event.title}>
        {event.image_url ? (
          <div className="aspect-[16/9] overflow-hidden bg-secondary">
            <img
              src={event.image_url}
              alt={event.title}
              loading="lazy"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
          </div>
        ) : (
          <div className="aspect-[16/9] bg-gradient-hero opacity-60" />
        )}
      </Link>
      <div className="p-6">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">
            {categoryLabel[event.category]}
          </Badge>
          {isLive && (
            <Badge className="bg-primary text-primary-foreground text-[10px] uppercase tracking-wider flex items-center gap-1">
              <Radio className="w-3 h-3" /> Live
            </Badge>
          )}
          {isCompleted && (
            <Badge variant="outline" className="text-[10px] uppercase tracking-wider">
              Completed
            </Badge>
          )}
          {event.status === "upcoming" && (
            <Badge
              variant="outline"
              className="text-[10px] uppercase tracking-wider border-primary/40 text-primary-glow"
            >
              Upcoming
            </Badge>
          )}
          {isPostponed && (
            <Badge
              variant="outline"
              className="text-[10px] uppercase tracking-wider border-yellow-500/50 text-yellow-400"
            >
              Postponed
            </Badge>
          )}
          {isCancelled && (
            <Badge
              variant="outline"
              className="text-[10px] uppercase tracking-wider border-destructive/60 text-destructive"
            >
              Cancelled
            </Badge>
          )}
          {soldOut && (
            <Badge
              variant="outline"
              className="text-[10px] uppercase tracking-wider border-destructive/60 text-destructive"
            >
              Sold out
            </Badge>
          )}
        </div>
        <Link
          to="/events/$id"
          params={{ id: event.id }}
          className="hover:text-primary-glow transition-colors"
        >
          <h3 className="font-display text-xl font-bold leading-tight">{event.title}</h3>
        </Link>
        <p className="text-sm text-muted-foreground mt-2 line-clamp-3">{event.description}</p>

        <div className="mt-4 space-y-1.5 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-primary-glow shrink-0" />
            {formatEventDate(event.date_time)} · {formatEventTime(event.date_time)}{" "}
            {EVENT_TIME_ZONE_LABEL}
          </div>
          {event.location && (
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-primary-glow shrink-0" />
              <span className="truncate">{event.location}</span>
            </div>
          )}
          {attendance && (
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-primary-glow shrink-0" />
              {attendance}
            </div>
          )}
        </div>

        <div className="mt-5 flex gap-2">
          {canRegister ? (
            event.registration_url ? (
              <Button variant={isLive ? "hero" : "outline"} className="flex-1" asChild>
                <a href={event.registration_url} target="_blank" rel="noreferrer">
                  {registerLabel}
                </a>
              </Button>
            ) : (
              <Button
                onClick={() => onRegister(event)}
                variant={isLive ? "hero" : "outline"}
                className="flex-1"
              >
                {registerLabel}
              </Button>
            )
          ) : (
            <Button variant="outline" className="flex-1" asChild>
              <Link to="/events/$id" params={{ id: event.id }}>
                View details
              </Link>
            </Button>
          )}
          <Button onClick={handleShare} variant="outline" size="icon" aria-label="Share event">
            <Share2 className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </motion.article>
  );
}
