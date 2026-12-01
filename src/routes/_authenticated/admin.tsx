import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { Fragment, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { adminSetRegistrationStatus } from "@/lib/submissions.functions";
import {
  Pencil,
  Trash2,
  Plus,
  LogOut,
  Calendar,
  Users,
  Image as ImageIcon,
  Upload,
  Share2,
  X,
  Ticket,
  Check,
  ChevronDown,
} from "lucide-react";
import {
  fetchEvents,
  fetchGallery,
  newQuestionId,
  parseAgenda,
  parseCustomQuestions,
  parseSpeakers,
  registrationStatusLabel,
  type AgendaItem,
  type CustomQuestion,
  type Event,
  type GalleryImage,
  type PromoCode,
  type Registration,
  type Speaker,
  type TicketTier,
} from "@/lib/events-api";

const STATUS_OPTIONS: Array<{ value: Event["status"]; label: string }> = [
  { value: "upcoming", label: "Upcoming" },
  { value: "live", label: "Live" },
  { value: "completed", label: "Completed" },
  { value: "postponed", label: "Postponed" },
  { value: "cancelled", label: "Cancelled" },
];

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [{ title: "Admin | Zone01 Kisumu Events" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminPage,
});

function AdminPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, isAdmin, loading } = useAuth();
  const { data: events = [] } = useQuery({ queryKey: ["events"], queryFn: fetchEvents });
  const { data: galleryImages = [] } = useQuery({ queryKey: ["gallery"], queryFn: fetchGallery });
  const [editing, setEditing] = useState<Event | null>(null);
  const [open, setOpen] = useState(false);
  const [editingGallery, setEditingGallery] = useState<GalleryImage | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const {
    data: adminDebug,
    isLoading: adminDebugLoading,
    error: adminDebugError,
    refetch: refetchAdminDebug,
  } = useQuery({
    queryKey: ["admin-debug", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const [roleRes, eventsRes, galleryRes, registrationsRes] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", user!.id).maybeSingle(),
        supabase.from("events").select("id", { head: true, count: "exact" }),
        supabase.from("gallery_images").select("id", { head: true, count: "exact" }),
        supabase.from("registrations").select("id", { head: true, count: "exact" }),
      ]);

      return {
        userId: user!.id,
        email: user!.email ?? null,
        role: roleRes.data?.role ?? null,
        roleError: roleRes.error?.message ?? null,
        checks: {
          events: eventsRes.error
            ? `error: ${eventsRes.error.message}`
            : `ok (${eventsRes.count ?? 0})`,
          gallery: galleryRes.error
            ? `error: ${galleryRes.error.message}`
            : `ok (${galleryRes.count ?? 0})`,
          registrations: registrationsRes.error
            ? `error: ${registrationsRes.error.message}`
            : `ok (${registrationsRes.count ?? 0})`,
        },
      };
    },
  });

  useEffect(() => {
    if (!loading && user && !isAdmin) {
      toast.error("You don't have admin access.");
    }
  }, [loading, user, isAdmin]);

  async function handleSignOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this event?")) return;
    const { error } = await supabase.from("events").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    qc.invalidateQueries({ queryKey: ["events"] });
  }

  async function setEventStatus(ev: Event, next: Event["status"]) {
    if (next === ev.status) return;
    const { error } = await supabase.from("events").update({ status: next }).eq("id", ev.id);
    if (error) return toast.error(error.message);
    toast.success(`Status set to ${next}`);
    qc.invalidateQueries({ queryKey: ["events"] });
  }

  async function shareEvent(ev: Event) {
    const url = `${window.location.origin}/events/${ev.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: ev.title, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      }
    } catch { /* cancelled */ }
  }

  async function handleDeleteGalleryImage(id: string) {
    if (!confirm("Delete this gallery image?")) return;
    const { error } = await supabase.from("gallery_images").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Gallery image deleted");
    qc.invalidateQueries({ queryKey: ["gallery"] });
  }

  if (loading)
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Loading…
      </div>
    );

  if (!isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center px-5">
        <Card className="p-8 text-center max-w-md">
          <h1 className="font-display text-2xl font-bold">No admin access</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Your account does not have admin permissions.
          </p>
          <Button className="mt-6" variant="hero" onClick={handleSignOut}>
            Sign out
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/40 backdrop-blur sticky top-0 z-40">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="w-8 h-8 rounded-lg bg-gradient-blue flex items-center justify-center font-bold text-primary-foreground"
            >
              Z
            </Link>
            <span className="font-display font-bold">Admin Dashboard</span>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/admin/check-in" className="text-sm text-muted-foreground hover:text-foreground">
              Check-in
            </Link>
            <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">
              View site
            </Link>
            <Button variant="ghost" size="sm" onClick={handleSignOut}>
              <LogOut className="w-4 h-4" /> Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 sm:px-8 py-10">
        <AdminDiagnosticsPanel
          isAdmin={isAdmin}
          loading={adminDebugLoading}
          errorMessage={adminDebugError instanceof Error ? adminDebugError.message : null}
          debug={adminDebug}
          onRefresh={() => refetchAdminDebug()}
        />

        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold">Events</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Create, edit and manage event listings.
            </p>
          </div>
          <Button
            variant="hero"
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus className="w-4 h-4" /> New Event
          </Button>
        </div>

        <div className="grid gap-3">
          {events.length === 0 && (
            <Card className="p-10 text-center text-muted-foreground">
              <Calendar className="w-8 h-8 mx-auto mb-3 opacity-60" />
              No events yet. Click "New Event" to create your first one.
            </Card>
          )}
          {events.map((e) => (
            <Card
              key={e.id}
              className="p-5 flex flex-col sm:flex-row sm:items-center gap-4 hover:border-primary/40 transition-colors"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display font-semibold">{e.title}</h3>
                  <Badge
                    variant={e.status === "live" ? "default" : "outline"}
                    className={e.status === "live" ? "bg-primary text-primary-foreground" : ""}
                  >
                    {e.status}
                  </Badge>
                  <Badge variant="secondary" className="text-[10px]">
                    {e.category}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {new Date(e.date_time).toLocaleString()} {e.location && `· ${e.location}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Select value={e.status} onValueChange={(v) => setEventStatus(e, v as Event["status"])}>
                  <SelectTrigger className="h-9 w-[140px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {STATUS_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button size="sm" variant="ghost" onClick={() => shareEvent(e)} aria-label="Share">
                  <Share2 className="w-4 h-4" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditing(e);
                    setOpen(true);
                  }}
                >
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => handleDelete(e.id)}>
                  <Trash2 className="w-4 h-4 text-destructive" />
                </Button>
              </div>
            </Card>
          ))}
        </div>

        <section className="mt-16">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold flex items-center gap-2">
                <ImageIcon className="w-6 h-6" /> Gallery
              </h2>
              <p className="text-muted-foreground text-sm mt-1">
                Add and update photos shown on the website gallery section.
              </p>
            </div>
            <Button
              variant="hero"
              onClick={() => {
                setEditingGallery(null);
                setGalleryOpen(true);
              }}
            >
              <Plus className="w-4 h-4" /> New Photo
            </Button>
          </div>

          <div className="grid gap-3">
            {galleryImages.length === 0 && (
              <Card className="p-8 text-center text-muted-foreground">
                No gallery images yet. Click "New Photo" to add your first image.
              </Card>
            )}

            {galleryImages.map((img) => (
              <Card key={img.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                <img
                  src={img.image_url}
                  alt={img.caption ?? "Gallery image"}
                  className="w-full sm:w-28 h-28 object-cover rounded-lg border border-border"
                />
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{img.caption?.trim() || "Untitled image"}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {img.event_date
                      ? `Event date: ${new Date(img.event_date).toLocaleDateString()}`
                      : "No event date"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1 truncate">{img.image_url}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingGallery(img);
                      setGalleryOpen(true);
                    }}
                  >
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDeleteGalleryImage(img.id)}
                  >
                    <Trash2 className="w-4 h-4 text-destructive" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <TicketingSection events={events} />
        <RegistrationsPanel events={events} />
      </main>

      <EventDialog
        open={open}
        onOpenChange={setOpen}
        event={editing}
        onSaved={() => qc.invalidateQueries({ queryKey: ["events"] })}
      />
      <GalleryDialog
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        image={editingGallery}
        onSaved={() => qc.invalidateQueries({ queryKey: ["gallery"] })}
      />
    </div>
  );
}

function AdminDiagnosticsPanel({
  isAdmin,
  loading,
  errorMessage,
  debug,
  onRefresh,
}: {
  isAdmin: boolean;
  loading: boolean;
  errorMessage: string | null;
  debug:
    | {
        userId: string;
        email: string | null;
        role: string | null;
        roleError: string | null;
        checks: {
          events: string;
          gallery: string;
          registrations: string;
        };
      }
    | undefined;
  onRefresh: () => void;
}) {
  return (
    <Card className="p-5 mb-8 border-dashed">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold">Admin diagnostics</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Use this panel to confirm your account role and table access checks.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={onRefresh}>
          Refresh checks
        </Button>
      </div>

      {loading && <p className="text-sm text-muted-foreground mt-4">Checking permissions...</p>}

      {errorMessage && <p className="text-sm text-destructive mt-4">{errorMessage}</p>}

      {!loading && !errorMessage && debug && (
        <div className="mt-4 grid gap-2 text-sm">
          <p>
            <span className="text-muted-foreground">Email:</span> {debug.email ?? "-"}
          </p>
          <p>
            <span className="text-muted-foreground">User ID:</span> {debug.userId}
          </p>
          <p>
            <span className="text-muted-foreground">isAdmin (client):</span> {String(isAdmin)}
          </p>
          <p>
            <span className="text-muted-foreground">Role row:</span> {debug.role ?? "none"}
          </p>
          {debug.roleError && (
            <p className="text-destructive">
              <span className="text-muted-foreground">Role query error:</span> {debug.roleError}
            </p>
          )}
          <p>
            <span className="text-muted-foreground">Events access:</span> {debug.checks.events}
          </p>
          <p>
            <span className="text-muted-foreground">Gallery access:</span> {debug.checks.gallery}
          </p>
          <p>
            <span className="text-muted-foreground">Registrations access:</span>{" "}
            {debug.checks.registrations}
          </p>
        </div>
      )}
    </Card>
  );
}

function EventDialog({
  open,
  onOpenChange,
  event,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  event: Event | null;
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [imageUrl, setImageUrl] = useState<string>(event?.image_url ?? "");
  const [agenda, setAgenda] = useState<AgendaItem[]>(() => parseAgenda(event?.agenda));
  const [speakers, setSpeakers] = useState<Speaker[]>(() => parseSpeakers(event?.speakers));
  const [requiresApproval, setRequiresApproval] = useState(event?.requires_approval ?? false);
  const [questions, setQuestions] = useState<CustomQuestion[]>(() =>
    parseCustomQuestions(event?.custom_questions),
  );

  // Reset controlled fields when opening for a different event
  useEffect(() => {
    setImageUrl(event?.image_url ?? "");
    setAgenda(parseAgenda(event?.agenda));
    setSpeakers(parseSpeakers(event?.speakers));
    setRequiresApproval(event?.requires_approval ?? false);
    setQuestions(parseCustomQuestions(event?.custom_questions));
  }, [event, open]);

  async function handleFileUpload(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be under 5 MB");
      return;
    }
    setUploading(true);
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from("event-images")
      .upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
    if (upErr) {
      setUploading(false);
      toast.error(upErr.message);
      return;
    }
    // Private bucket: create a very long-lived signed URL (~10 years)
    const { data: signed, error: sErr } = await supabase.storage
      .from("event-images")
      .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
    setUploading(false);
    if (sErr || !signed?.signedUrl) {
      toast.error(sErr?.message ?? "Could not get image URL");
      return;
    }
    setImageUrl(signed.signedUrl);
    toast.success("Image uploaded");
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const capacityRaw = String(fd.get("capacity") || "").trim();
    const capacity = capacityRaw === "" ? null : Number(capacityRaw);
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 0)) {
      toast.error("Capacity must be a whole number of 0 or more (or empty for unlimited).");
      return;
    }
    const payload = {
      title: String(fd.get("title")).trim(),
      description: String(fd.get("description")).trim(),
      date_time: new Date(String(fd.get("date_time"))).toISOString(),
      ends_at: fd.get("ends_at") ? new Date(String(fd.get("ends_at"))).toISOString() : null,
      location: String(fd.get("location") || "").trim() || null,
      map_url: String(fd.get("map_url") || "").trim() || null,
      capacity,
      category: String(fd.get("category")) as "workshop" | "mini_conference" | "meetup",
      status: String(fd.get("status")) as Event["status"],
      image_url: imageUrl.trim() || null,
      registration_url: String(fd.get("registration_url") || "").trim() || null,
      agenda: agenda.filter((item) => item.time.trim() || item.title.trim()),
      speakers: speakers.filter((speaker) => speaker.name.trim()),
      requires_approval: requiresApproval,
      custom_questions: questions
        .filter((q) => q.label.trim())
        .map((q) => ({
          id: q.id || newQuestionId(),
          label: q.label.trim(),
          type: q.type,
          required: q.required,
          ...(q.type === "select"
            ? { options: (q.options ?? []).map((o) => o.trim()).filter(Boolean) }
            : {}),
        })),
    };
    if (!payload.title || !payload.description) {
      toast.error("Title and description are required");
      return;
    }
    setSaving(true);
    const { error } = event
      ? await supabase.from("events").update(payload).eq("id", event.id)
      : await supabase.from("events").insert(payload);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(event ? "Updated" : "Created");
    onSaved();
    onOpenChange(false);
  }

  const defaultDt = event ? new Date(event.date_time).toISOString().slice(0, 16) : "";
  const defaultEnds = event?.ends_at ? new Date(event.ends_at).toISOString().slice(0, 16) : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">{event ? "Edit event" : "New event"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div>
            <Label htmlFor="title">Title</Label>
            <Input id="title" name="title" defaultValue={event?.title} required maxLength={200} />
          </div>
          <div>
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              name="description"
              defaultValue={event?.description}
              required
              rows={4}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="date_time">Date & time</Label>
              <Input
                id="date_time"
                name="date_time"
                type="datetime-local"
                defaultValue={defaultDt}
                required
              />
            </div>
            <div>
              <Label htmlFor="ends_at">Ends at (optional)</Label>
              <Input
                id="ends_at"
                name="ends_at"
                type="datetime-local"
                defaultValue={defaultEnds}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="location">Location</Label>
            <Input id="location" name="location" defaultValue={event?.location ?? ""} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="capacity">Capacity (optional)</Label>
              <Input
                id="capacity"
                name="capacity"
                type="number"
                min={0}
                step={1}
                placeholder="Unlimited"
                defaultValue={event?.capacity ?? ""}
              />
              <p className="text-[10px] text-muted-foreground mt-1">
                Empty means unlimited. Registration closes when full.
              </p>
            </div>
            <div>
              <Label htmlFor="map_url">Map URL (optional)</Label>
              <Input
                id="map_url"
                name="map_url"
                defaultValue={event?.map_url ?? ""}
                placeholder="https://maps.google.com/..."
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="category">Category</Label>
              <Select name="category" defaultValue={event?.category ?? "meetup"}>
                <SelectTrigger id="category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="meetup">Meetup</SelectItem>
                  <SelectItem value="workshop">Workshop</SelectItem>
                  <SelectItem value="mini_conference">Mini Conference</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="status">Status</Label>
              <Select name="status" defaultValue={event?.status ?? "upcoming"}>
                <SelectTrigger id="status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground mt-1">
                Status auto-updates from time. Set Postponed / Cancelled manually.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-lg border border-border p-3">
            <Checkbox
              id="requires_approval"
              checked={requiresApproval}
              onCheckedChange={(v) => setRequiresApproval(v === true)}
            />
            <div>
              <Label htmlFor="requires_approval">Require approval for this event</Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                Registrations arrive as "Pending review" and you approve or reject each one.
              </p>
            </div>
          </div>
          <div>
            <Label>Event image / poster</Label>
            <div className="mt-2 flex items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-2 border border-border rounded-md cursor-pointer hover:border-primary/40 text-sm">
                <Upload className="w-4 h-4" />
                {uploading ? "Uploading..." : "Upload image"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f);
                    e.target.value = "";
                  }}
                />
              </label>
              {imageUrl && (
                <>
                  <img src={imageUrl} alt="Preview" className="h-14 w-24 object-cover rounded border border-border" />
                  <Button type="button" size="sm" variant="ghost" onClick={() => setImageUrl("")}>
                    Remove
                  </Button>
                </>
              )}
            </div>
            <Input
              className="mt-2"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="Or paste image URL"
            />
          </div>
          <div>
            <Label htmlFor="registration_url">External registration URL (optional)</Label>
            <Input
              id="registration_url"
              name="registration_url"
              defaultValue={event?.registration_url ?? ""}
              placeholder="https://..."
            />
            <p className="text-[10px] text-muted-foreground mt-1">
              When set, the Register button links here instead of the built-in form.
            </p>
          </div>
          <div>
            <Label>Agenda</Label>
            <div className="mt-2 space-y-2">
              {agenda.map((item, i) => (
                <div key={i} className="flex gap-2 items-start rounded-lg border border-border p-2">
                  <Input
                    value={item.time}
                    onChange={(e) =>
                      setAgenda((prev) =>
                        prev.map((it, j) => (j === i ? { ...it, time: e.target.value } : it)),
                      )
                    }
                    placeholder="2:00 PM"
                    className="w-28 shrink-0"
                    aria-label={`Agenda item ${i + 1} time`}
                  />
                  <div className="flex-1 space-y-2 min-w-0">
                    <Input
                      value={item.title}
                      onChange={(e) =>
                        setAgenda((prev) =>
                          prev.map((it, j) => (j === i ? { ...it, title: e.target.value } : it)),
                        )
                      }
                      placeholder="Session title"
                      aria-label={`Agenda item ${i + 1} title`}
                    />
                    <Input
                      value={item.description ?? ""}
                      onChange={(e) =>
                        setAgenda((prev) =>
                          prev.map((it, j) =>
                            j === i ? { ...it, description: e.target.value } : it,
                          ),
                        )
                      }
                      placeholder="Details (optional)"
                      aria-label={`Agenda item ${i + 1} details`}
                    />
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => setAgenda((prev) => prev.filter((_, j) => j !== i))}
                    aria-label={`Remove agenda item ${i + 1}`}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAgenda((prev) => [...prev, { time: "", title: "" }])}
              >
                <Plus className="w-4 h-4 mr-1" /> Add agenda item
              </Button>
            </div>
          </div>
          <div>
            <Label>Speakers</Label>
            <div className="mt-2 space-y-2">
              {speakers.map((speaker, i) => (
                <div key={i} className="flex gap-2 items-start rounded-lg border border-border p-2">
                  <div className="flex-1 space-y-2 min-w-0">
                    <Input
                      value={speaker.name}
                      onChange={(e) =>
                        setSpeakers((prev) =>
                          prev.map((s, j) => (j === i ? { ...s, name: e.target.value } : s)),
                        )
                      }
                      placeholder="Name"
                      aria-label={`Speaker ${i + 1} name`}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        value={speaker.role ?? ""}
                        onChange={(e) =>
                          setSpeakers((prev) =>
                            prev.map((s, j) => (j === i ? { ...s, role: e.target.value } : s)),
                          )
                        }
                        placeholder="Role / title"
                        aria-label={`Speaker ${i + 1} role`}
                      />
                      <Input
                        value={speaker.avatar_url ?? ""}
                        onChange={(e) =>
                          setSpeakers((prev) =>
                            prev.map((s, j) =>
                              j === i ? { ...s, avatar_url: e.target.value } : s,
                            ),
                          )
                        }
                        placeholder="Photo URL"
                        aria-label={`Speaker ${i + 1} photo URL`}
                      />
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => setSpeakers((prev) => prev.filter((_, j) => j !== i))}
                    aria-label={`Remove speaker ${i + 1}`}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSpeakers((prev) => [...prev, { name: "" }])}
              >
                <Plus className="w-4 h-4 mr-1" /> Add speaker
              </Button>
            </div>
          </div>
          <div>
            <Label>Registration questions</Label>
            <p className="text-[10px] text-muted-foreground mt-1">
              Extra fields on the registration form (name, email and phone are always asked).
            </p>
            <div className="mt-2 space-y-2">
              {questions.map((q, i) => (
                <div key={q.id || i} className="rounded-lg border border-border p-2 space-y-2">
                  <div className="flex gap-2 items-start">
                    <Input
                      value={q.label}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((it, j) => (j === i ? { ...it, label: e.target.value } : it)),
                        )
                      }
                      placeholder="Question, e.g. GitHub profile"
                      aria-label={`Question ${i + 1} label`}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => setQuestions((prev) => prev.filter((_, j) => j !== i))}
                      aria-label={`Remove question ${i + 1}`}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                  <div className="flex gap-2 items-center">
                    <Select
                      value={q.type}
                      onValueChange={(v) =>
                        setQuestions((prev) =>
                          prev.map((it, j) =>
                            j === i ? { ...it, type: v as CustomQuestion["type"] } : it,
                          ),
                        )
                      }
                    >
                      <SelectTrigger className="w-36" aria-label={`Question ${i + 1} type`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="text">Short text</SelectItem>
                        <SelectItem value="textarea">Long text</SelectItem>
                        <SelectItem value="select">Dropdown</SelectItem>
                      </SelectContent>
                    </Select>
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Checkbox
                        checked={q.required}
                        onCheckedChange={(v) =>
                          setQuestions((prev) =>
                            prev.map((it, j) => (j === i ? { ...it, required: v === true } : it)),
                          )
                        }
                        aria-label={`Question ${i + 1} required`}
                      />
                      Required
                    </label>
                  </div>
                  {q.type === "select" && (
                    <Input
                      value={(q.options ?? []).join(", ")}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((it, j) =>
                            j === i ? { ...it, options: e.target.value.split(",") } : it,
                          ),
                        )
                      }
                      placeholder="Options, separated by commas"
                      aria-label={`Question ${i + 1} options`}
                    />
                  )}
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setQuestions((prev) => [
                    ...prev,
                    { id: newQuestionId(), label: "", type: "text", required: false },
                  ])
                }
              >
                <Plus className="w-4 h-4 mr-1" /> Add question
              </Button>
            </div>
          </div>
          <Button type="submit" variant="hero" className="w-full" disabled={saving}>
            {saving ? "Saving..." : event ? "Save changes" : "Create event"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GalleryDialog({
  open,
  onOpenChange,
  image,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  image: GalleryImage | null;
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const imageUrl = String(fd.get("image_url") || "").trim();
    const caption = String(fd.get("caption") || "").trim() || null;
    const eventDate = String(fd.get("event_date") || "").trim() || null;

    if (!imageUrl) {
      toast.error("Image URL is required");
      return;
    }

    setSaving(true);
    const { error } = image
      ? await supabase
          .from("gallery_images")
          .update({ image_url: imageUrl, caption, event_date: eventDate })
          .eq("id", image.id)
      : await supabase
          .from("gallery_images")
          .insert({ image_url: imageUrl, caption, event_date: eventDate });
    setSaving(false);

    if (error) return toast.error(error.message);
    toast.success(image ? "Gallery image updated" : "Gallery image added");
    onSaved();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display">
            {image ? "Edit gallery image" : "Add gallery image"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div>
            <Label htmlFor="gallery_image_url">Image URL</Label>
            <Input
              id="gallery_image_url"
              name="image_url"
              defaultValue={image?.image_url ?? ""}
              placeholder="https://..."
              required
            />
          </div>
          <div>
            <Label htmlFor="gallery_caption">Caption</Label>
            <Input
              id="gallery_caption"
              name="caption"
              defaultValue={image?.caption ?? ""}
              placeholder="Optional caption"
            />
          </div>
          <div>
            <Label htmlFor="gallery_event_date">Event date</Label>
            <Input
              id="gallery_event_date"
              name="event_date"
              type="date"
              defaultValue={image?.event_date ?? ""}
            />
          </div>

          <Button type="submit" variant="hero" className="w-full" disabled={saving}>
            {saving ? "Saving..." : image ? "Save changes" : "Add image"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function toLocalInput(iso: string | null): string {
  return iso ? new Date(iso).toISOString().slice(0, 16) : "";
}

function saleWindowText(tier: TicketTier): string {
  const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "…");
  return `${fmt(tier.sale_start)} → ${fmt(tier.sale_end)}`;
}

function TicketingSection({ events }: { events: Event[] }) {
  const qc = useQueryClient();
  const [eventId, setEventId] = useState("");
  const effectiveId = eventId || events[0]?.id || "";

  const { data: tiers = [] } = useQuery({
    queryKey: ["admin-tiers", effectiveId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ticket_tiers")
        .select("*")
        .eq("event_id", effectiveId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!effectiveId,
  });
  const { data: promos = [] } = useQuery({
    queryKey: ["admin-promos", effectiveId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("promo_codes")
        .select("*")
        .eq("event_id", effectiveId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!effectiveId,
  });

  const [tierOpen, setTierOpen] = useState(false);
  const [editingTier, setEditingTier] = useState<TicketTier | null>(null);
  const [promoOpen, setPromoOpen] = useState(false);
  const [editingPromo, setEditingPromo] = useState<PromoCode | null>(null);

  async function handleDeleteTier(id: string) {
    if (!confirm("Delete this ticket tier? Existing registrations keep their records.")) return;
    const { error } = await supabase.from("ticket_tiers").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Tier deleted");
    qc.invalidateQueries({ queryKey: ["admin-tiers", effectiveId] });
  }

  async function handleDeletePromo(id: string) {
    if (!confirm("Delete this promo code? Tiers locked by it become public.")) return;
    const { error } = await supabase.from("promo_codes").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Promo code deleted");
    qc.invalidateQueries({ queryKey: ["admin-promos", effectiveId] });
    qc.invalidateQueries({ queryKey: ["admin-tiers", effectiveId] });
  }

  return (
    <section className="mt-16">
      <h2 className="font-display text-2xl font-bold flex items-center gap-2">
        <Ticket className="w-5 h-5" /> Tickets & promo codes
      </h2>
      <p className="text-muted-foreground text-sm mt-1 max-w-2xl">
        When an event has tiers, attendees must pick one. Tier quantities govern availability (event
        capacity still applies as an overall cap when set). Tiers linked to a promo code stay hidden
        until the code is entered.
      </p>

      {events.length === 0 ? (
        <Card className="mt-4 p-8 text-center text-muted-foreground">
          Create an event first, then add ticket tiers here.
        </Card>
      ) : (
        <>
          <div className="mt-4 max-w-md">
            <Label>Event</Label>
            <Select value={effectiveId} onValueChange={setEventId}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {events.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="mt-6 flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold">Ticket tiers</h3>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingTier(null);
                setTierOpen(true);
              }}
            >
              <Plus className="w-4 h-4 mr-1" /> New tier
            </Button>
          </div>
          <div className="mt-3 grid gap-3">
            {tiers.length === 0 && (
              <Card className="p-6 text-center text-sm text-muted-foreground">
                No tiers. Registrations use the event capacity directly.
              </Card>
            )}
            {tiers.map((tier) => {
              const promo = promos.find((p) => p.id === tier.promo_code_id);
              return (
                <Card key={tier.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold">{tier.name}</span>
                      <Badge variant="secondary" className="text-[10px]">
                        {tier.quantity == null ? "Unlimited" : `${tier.quantity} max`}
                      </Badge>
                      {promo && (
                        <Badge variant="outline" className="text-[10px]">
                          Code: {promo.code}
                        </Badge>
                      )}
                    </div>
                    {tier.description && (
                      <p className="text-xs text-muted-foreground mt-1">{tier.description}</p>
                    )}
                    {(tier.sale_start || tier.sale_end) && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Sale window: {saleWindowText(tier)}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingTier(tier);
                        setTierOpen(true);
                      }}
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleDeleteTier(tier.id)}>
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          <div className="mt-8 flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold">Promo codes</h3>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingPromo(null);
                setPromoOpen(true);
              }}
            >
              <Plus className="w-4 h-4 mr-1" /> New code
            </Button>
          </div>
          <div className="mt-3 grid gap-3">
            {promos.length === 0 && (
              <Card className="p-6 text-center text-sm text-muted-foreground">
                No promo codes yet.
              </Card>
            )}
            {promos.map((promo) => (
              <Card key={promo.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <span className="font-mono font-semibold">{promo.code}</span>
                  <span className="text-xs text-muted-foreground ml-3">
                    {promo.used_count} used{promo.max_uses != null && ` / ${promo.max_uses} max`}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingPromo(promo);
                      setPromoOpen(true);
                    }}
                  >
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => handleDeletePromo(promo.id)}>
                    <Trash2 className="w-4 h-4 text-destructive" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      <TierDialog
        open={tierOpen}
        onOpenChange={setTierOpen}
        eventId={effectiveId}
        tier={editingTier}
        promos={promos}
        onSaved={() => qc.invalidateQueries({ queryKey: ["admin-tiers", effectiveId] })}
      />
      <PromoDialog
        open={promoOpen}
        onOpenChange={setPromoOpen}
        eventId={effectiveId}
        promo={editingPromo}
        onSaved={() => qc.invalidateQueries({ queryKey: ["admin-promos", effectiveId] })}
      />
    </section>
  );
}

function TierDialog({
  open,
  onOpenChange,
  eventId,
  tier,
  promos,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  eventId: string;
  tier: TicketTier | null;
  promos: PromoCode[];
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") || "").trim();
    if (!name) {
      toast.error("Tier name is required");
      return;
    }
    const quantityRaw = String(fd.get("quantity") || "").trim();
    const quantity = quantityRaw === "" ? null : Number(quantityRaw);
    if (quantity !== null && (!Number.isInteger(quantity) || quantity < 0)) {
      toast.error("Quantity must be a whole number of 0 or more (or empty for unlimited).");
      return;
    }
    const sortRaw = String(fd.get("sort_order") || "").trim();
    const sortOrder = sortRaw === "" ? 0 : Number(sortRaw);
    if (!Number.isInteger(sortOrder)) {
      toast.error("Sort order must be a whole number.");
      return;
    }
    const saleStartRaw = String(fd.get("sale_start") || "");
    const saleEndRaw = String(fd.get("sale_end") || "");
    const promoRaw = String(fd.get("promo_code_id") || "none");
    const payload = {
      event_id: eventId,
      name,
      description: String(fd.get("description") || "").trim() || null,
      quantity,
      sale_start: saleStartRaw ? new Date(saleStartRaw).toISOString() : null,
      sale_end: saleEndRaw ? new Date(saleEndRaw).toISOString() : null,
      promo_code_id: promoRaw === "none" ? null : promoRaw,
      sort_order: sortOrder,
    };
    setSaving(true);
    const { error } = tier
      ? await supabase.from("ticket_tiers").update(payload).eq("id", tier.id)
      : await supabase.from("ticket_tiers").insert(payload);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(tier ? "Tier updated" : "Tier created");
    onSaved();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">{tier ? "Edit tier" : "New tier"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div>
            <Label htmlFor="tier_name">Name</Label>
            <Input
              id="tier_name"
              name="name"
              defaultValue={tier?.name ?? ""}
              required
              maxLength={100}
            />
          </div>
          <div>
            <Label htmlFor="tier_description">Description (optional)</Label>
            <Textarea
              id="tier_description"
              name="description"
              defaultValue={tier?.description ?? ""}
              rows={2}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="tier_quantity">Quantity (optional)</Label>
              <Input
                id="tier_quantity"
                name="quantity"
                type="number"
                min={0}
                step={1}
                placeholder="Unlimited"
                defaultValue={tier?.quantity ?? ""}
              />
            </div>
            <div>
              <Label htmlFor="tier_sort">Sort order</Label>
              <Input
                id="tier_sort"
                name="sort_order"
                type="number"
                step={1}
                defaultValue={tier?.sort_order ?? 0}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="tier_sale_start">Sale starts (optional)</Label>
              <Input
                id="tier_sale_start"
                name="sale_start"
                type="datetime-local"
                defaultValue={toLocalInput(tier?.sale_start ?? null)}
              />
            </div>
            <div>
              <Label htmlFor="tier_sale_end">Sale ends (optional)</Label>
              <Input
                id="tier_sale_end"
                name="sale_end"
                type="datetime-local"
                defaultValue={toLocalInput(tier?.sale_end ?? null)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="tier_promo">Required promo code (optional)</Label>
            <Select name="promo_code_id" defaultValue={tier?.promo_code_id ?? "none"}>
              <SelectTrigger id="tier_promo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None (public tier)</SelectItem>
                {promos.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[10px] text-muted-foreground mt-1">
              Linked tiers stay hidden until the code is entered at registration.
            </p>
          </div>
          <Button type="submit" variant="hero" className="w-full" disabled={saving}>
            {saving ? "Saving..." : tier ? "Save changes" : "Create tier"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PromoDialog({
  open,
  onOpenChange,
  eventId,
  promo,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  eventId: string;
  promo: PromoCode | null;
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const code = String(fd.get("code") || "").trim();
    const normalizedCode = code.toUpperCase();
    if (!code) {
      toast.error("Code is required");
      return;
    }
    const maxRaw = String(fd.get("max_uses") || "").trim();
    const maxUses = maxRaw === "" ? null : Number(maxRaw);
    if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses <= 0)) {
      toast.error("Max uses must be a whole number above 0 (or empty for unlimited).");
      return;
    }
    setSaving(true);
    const { error } = promo
      ? await supabase
          .from("promo_codes")
          .update({ code: normalizedCode, max_uses: maxUses })
          .eq("id", promo.id)
      : await supabase
          .from("promo_codes")
          .insert({ event_id: eventId, code: normalizedCode, max_uses: maxUses });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(promo ? "Promo code updated" : "Promo code created");
    onSaved();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">
            {promo ? "Edit promo code" : "New promo code"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div>
            <Label htmlFor="promo_code">Code</Label>
            <Input
              id="promo_code"
              name="code"
              defaultValue={promo?.code ?? ""}
              required
              maxLength={64}
              className="font-mono uppercase"
              placeholder="VIP2026"
            />
          </div>
          <div>
            <Label htmlFor="promo_max">Max uses (optional)</Label>
            <Input
              id="promo_max"
              name="max_uses"
              type="number"
              min={1}
              step={1}
              placeholder="Unlimited"
              defaultValue={promo?.max_uses ?? ""}
            />
            {promo && (
              <p className="text-[10px] text-muted-foreground mt-1">
                Used {promo.used_count} time{promo.used_count === 1 ? "" : "s"} so far.
              </p>
            )}
          </div>
          <Button type="submit" variant="hero" className="w-full" disabled={saving}>
            {saving ? "Saving..." : promo ? "Save changes" : "Create code"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type RegRow = Registration & {
  events: { title: string } | null;
  ticket_tiers: { name: string } | null;
};

function RegistrationsPanel({ events }: { events: Event[] }) {
  const qc = useQueryClient();
  const setStatus = useServerFn(adminSetRegistrationStatus);
  const [eventFilter, setEventFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  const {
    data: regs = [],
    isError,
    error,
  } = useQuery({
    queryKey: ["registrations"],
    queryFn: async (): Promise<RegRow[]> => {
      const { data, error } = await supabase
        .from("registrations")
        .select(
          "id, full_name, email, phone, created_at, event_id, status, ticket_code, tier_id, answers, events(title), ticket_tiers(name)",
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as RegRow[];
    },
  });

  const questionLabels = new Map(
    events.map((e) => [e.id, parseCustomQuestions(e.custom_questions)]),
  );

  const eventScoped = eventFilter === "all" ? regs : regs.filter((r) => r.event_id === eventFilter);
  const filtered =
    statusFilter === "all" ? eventScoped : eventScoped.filter((r) => r.status === statusFilter);
  const pendingCount = eventScoped.filter((r) => r.status === "pending").length;
  const waitlistedCount = eventScoped.filter((r) => r.status === "waitlisted").length;

  async function handleAction(id: string, action: "approve" | "promote" | "cancel") {
    if (
      action === "cancel" &&
      !confirm("Cancel this registration? The attendee will be emailed.")
    ) {
      return;
    }
    setActingId(id);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        toast.error("Session expired. Please sign in again.");
        return;
      }
      const result = await setStatus({
        data: { registration_id: id, action, access_token: session.access_token },
      });
      toast.success(
        action === "cancel"
          ? "Registration cancelled"
          : result.status === "waitlisted"
            ? "Approved into the waitlist (event is full)"
            : "Registration confirmed",
      );
      qc.invalidateQueries({ queryKey: ["registrations"] });
      qc.invalidateQueries({ queryKey: ["registration-counts"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setActingId(null);
    }
  }

  function statusBadge(status: Registration["status"]) {
    switch (status) {
      case "confirmed":
        return <Badge className="bg-primary text-primary-foreground text-[10px]">Confirmed</Badge>;
      case "pending":
        return (
          <Badge variant="outline" className="text-[10px] border-yellow-500/50 text-yellow-400">
            Pending review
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

  if (isError) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return (
      <section className="mt-16">
        <h2 className="font-display text-2xl font-bold flex items-center gap-2">
          <Users className="w-5 h-5" /> Registrations
        </h2>
        <Card className="mt-4 p-5 text-sm text-destructive">
          Unable to load registrations: {message}
        </Card>
      </section>
    );
  }

  return (
    <section className="mt-16">
      <h2 className="font-display text-2xl font-bold flex items-center gap-2">
        <Users className="w-5 h-5" /> Registrations
      </h2>
      {(pendingCount > 0 || waitlistedCount > 0) && (
        <p className="text-sm text-yellow-400 mt-2">
          {pendingCount > 0 && `${pendingCount} awaiting review`}
          {pendingCount > 0 && waitlistedCount > 0 && " · "}
          {waitlistedCount > 0 && `${waitlistedCount} on waitlist`}
        </p>
      )}

      <div className="mt-4 flex flex-col sm:flex-row gap-3">
        <Select value={eventFilter} onValueChange={setEventFilter}>
          <SelectTrigger className="w-full sm:w-64" aria-label="Filter by event">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All events</SelectItem>
            {events.map((e) => (
              <SelectItem key={e.id} value={e.id}>
                {e.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-48" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">{registrationStatusLabel.pending}</SelectItem>
            <SelectItem value="confirmed">{registrationStatusLabel.confirmed}</SelectItem>
            <SelectItem value="waitlisted">{registrationStatusLabel.waitlisted}</SelectItem>
            <SelectItem value="cancelled">{registrationStatusLabel.cancelled}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="mt-4 rounded-2xl border border-border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-card/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3 hidden lg:table-cell">Ticket</th>
              <th className="px-4 py-3 hidden md:table-cell">Event</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 hidden md:table-cell">When</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No registrations match.
                </td>
              </tr>
            )}
            {filtered.map((r) => {
              const expanded = expandedId === r.id;
              const answers =
                r.answers && typeof r.answers === "object" && !Array.isArray(r.answers)
                  ? (r.answers as Record<string, string>)
                  : {};
              const labels = new Map(
                (questionLabels.get(r.event_id) ?? []).map((q) => [q.id, q.label]),
              );
              const answerEntries = Object.entries(answers);
              return (
                <Fragment key={r.id}>
                  <tr className="border-t border-border">
                    <td className="px-4 py-3">
                      <div className="font-medium">{r.full_name}</div>
                      <div className="text-xs text-muted-foreground">{r.email}</div>
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell font-mono text-xs">
                      {r.ticket_code}
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell text-muted-foreground">
                      <div>{r.events?.title ?? "Unknown event"}</div>
                      {r.ticket_tiers?.name && (
                        <div className="text-xs">Tier: {r.ticket_tiers.name}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">{statusBadge(r.status)}</td>
                    <td className="px-4 py-3 hidden md:table-cell text-muted-foreground text-xs">
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {answerEntries.length > 0 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setExpandedId(expanded ? null : r.id)}
                            aria-label={expanded ? "Hide answers" : "Show answers"}
                          >
                            <ChevronDown
                              className={`w-4 h-4 transition-transform ${expanded ? "rotate-180" : ""}`}
                            />
                          </Button>
                        )}
                        {r.status === "pending" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={actingId === r.id}
                            onClick={() => handleAction(r.id, "approve")}
                            aria-label={`Approve ${r.full_name}`}
                          >
                            <Check className="w-4 h-4 text-primary-glow" />
                          </Button>
                        )}
                        {r.status === "waitlisted" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={actingId === r.id}
                            onClick={() => handleAction(r.id, "promote")}
                            aria-label={`Promote ${r.full_name}`}
                          >
                            <Check className="w-4 h-4 text-primary-glow" />
                          </Button>
                        )}
                        {r.status !== "cancelled" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={actingId === r.id}
                            onClick={() => handleAction(r.id, "cancel")}
                            aria-label={`Cancel ${r.full_name}`}
                          >
                            <X className="w-4 h-4 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="border-t border-border bg-card/40">
                      <td colSpan={6} className="px-4 py-3 text-xs">
                        <div className="grid gap-1.5">
                          <div className="text-muted-foreground">Phone: {r.phone}</div>
                          {answerEntries.map(([qid, value]) => (
                            <div key={qid}>
                              <span className="text-muted-foreground">
                                {labels.get(qid) ?? qid}:
                              </span>{" "}
                              {value}
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
