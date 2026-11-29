import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navbar } from "@/components/site/Navbar";
import { Footer } from "@/components/site/Footer";
import { EventCard } from "@/components/site/EventCard";
import { RegisterDialog } from "@/components/site/RegisterDialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { fetchEvents, fetchRegistrationCounts, type Event } from "@/lib/events-api";
import { CalendarX, Search } from "lucide-react";

export const Route = createFileRoute("/events/")({
  head: () => ({
    meta: [
      { title: "Browse Events — Zone01 Kisumu" },
      {
        name: "description",
        content: "Browse upcoming tech mini-conferences, workshops and meetups in Kisumu.",
      },
    ],
  }),
  component: EventsPage,
});

type TimeFilter = "upcoming" | "past";

function EventsPage() {
  const { data: events = [], isLoading } = useQuery({
    queryKey: ["events"],
    queryFn: fetchEvents,
  });
  const { data: counts } = useQuery({
    queryKey: ["registration-counts"],
    queryFn: fetchRegistrationCounts,
    staleTime: 60_000,
  });

  const [selected, setSelected] = useState<Event | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [tab, setTab] = useState<TimeFilter>("upcoming");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = events.filter((e) => {
      const isPast = e.status === "completed" || e.status === "cancelled";
      if (tab === "upcoming" && isPast) return false;
      if (tab === "past" && !isPast) return false;
      if (category !== "all" && e.category !== category) return false;
      if (q && !`${e.title} ${e.description} ${e.location ?? ""}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    // Upcoming: soonest first. Past: most recent first.
    list.sort((a, b) =>
      tab === "upcoming"
        ? a.date_time.localeCompare(b.date_time)
        : b.date_time.localeCompare(a.date_time),
    );
    return list;
  }, [events, tab, category, query]);

  const upcomingCount = events.filter(
    (e) => e.status !== "completed" && e.status !== "cancelled",
  ).length;
  const pastCount = events.length - upcomingCount;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="pt-28 pb-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="text-xs uppercase tracking-[0.2em] text-primary-glow mb-3">Discover</div>
          <h1 className="font-display text-4xl sm:text-5xl font-bold leading-tight">
            All <span className="text-gradient">events</span>
          </h1>
          <p className="text-muted-foreground mt-3 max-w-2xl">
            Mini-conferences, workshops and meetups from Zone01 Kisumu's tech community.
          </p>

          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by title, topic or venue…"
                className="pl-9 bg-card/60"
                aria-label="Search events"
              />
            </div>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger
                className="w-full sm:w-56 bg-card/60 border-border"
                aria-label="Filter by category"
              >
                <SelectValue placeholder="All categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                <SelectItem value="mini_conference">Mini Conferences</SelectItem>
                <SelectItem value="workshop">Workshops</SelectItem>
                <SelectItem value="meetup">Meetups</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Tabs value={tab} onValueChange={(v) => setTab(v as TimeFilter)} className="mt-6">
            <TabsList className="bg-card/60 border border-border">
              <TabsTrigger value="upcoming">Upcoming ({upcomingCount})</TabsTrigger>
              <TabsTrigger value="past">Past ({pastCount})</TabsTrigger>
            </TabsList>

            <TabsContent value={tab} className="mt-8">
              {isLoading ? (
                <div className="text-muted-foreground text-sm">Loading events…</div>
              ) : filtered.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground">
                  <CalendarX className="w-8 h-8 mx-auto mb-3 opacity-60" />
                  {query || category !== "all"
                    ? "No events match your filters."
                    : tab === "upcoming"
                      ? "No upcoming events yet — check back soon."
                      : "Past events will appear here."}
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filtered.map((e) => (
                    <EventCard
                      key={e.id}
                      event={e}
                      registeredCount={counts?.get(e.id) ?? 0}
                      onRegister={(ev) => {
                        setSelected(ev);
                        setOpen(true);
                      }}
                    />
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </main>
      <Footer />
      <RegisterDialog event={selected} open={open} onOpenChange={setOpen} />
    </div>
  );
}
