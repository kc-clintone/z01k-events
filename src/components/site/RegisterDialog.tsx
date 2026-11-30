import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  fetchTierCounts,
  fetchTiers,
  isTierOnSale,
  parseCustomQuestions,
  tierSpotsLeft,
  type Event,
  type RegistrationStatus,
  type TicketTier,
} from "@/lib/events-api";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { registerForEvent, validatePromoCode } from "@/lib/submissions.functions";
import { AddToCalendar } from "./AddToCalendar";
import { CheckCircle2, Clock, ListOrdered, Ticket } from "lucide-react";

const baseSchema = z.object({
  full_name: z.string().trim().min(2, "Name is too short").max(100),
  email: z.string().trim().email("Invalid email").max(255),
  phone: z.string().trim().min(7, "Phone is too short").max(30),
});

interface DoneState {
  status: RegistrationStatus;
  ticketCode: string;
  waitlistPosition: number | null;
  emailSent: boolean;
  email: string;
}

export function RegisterDialog({
  event,
  open,
  onOpenChange,
  defaultTierId,
}: {
  event: Event | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Pre-select a tier (used by the event page ticket list). */
  defaultTierId?: string | null;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<DoneState | null>(null);
  const [tierId, setTierId] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState("");
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [unlockedTiers, setUnlockedTiers] = useState<TicketTier[]>([]);
  const [applyingPromo, setApplyingPromo] = useState(false);

  const submit = useServerFn(registerForEvent);
  const validatePromo = useServerFn(validatePromoCode);

  const { data: tiers = [] } = useQuery({
    queryKey: ["tiers", event?.id],
    queryFn: () => fetchTiers(event!.id),
    enabled: open && !!event,
  });
  const { data: tierCounts } = useQuery({
    queryKey: ["tier-counts", event?.id],
    queryFn: () => fetchTierCounts(event!.id),
    enabled: open && !!event,
  });

  const questions = event ? parseCustomQuestions(event.custom_questions) : [];
  const allTiers = [...tiers, ...unlockedTiers.filter((u) => !tiers.some((t) => t.id === u.id))];
  const selectedTier = allTiers.find((t) => t.id === tierId) ?? null;

  // Auto-select when there is exactly one tier; honour the pre-selection.
  useEffect(() => {
    if (!open) return;
    if (defaultTierId && allTiers.some((t) => t.id === defaultTierId)) {
      setTierId(defaultTierId);
    } else if (allTiers.length === 1) {
      setTierId(allTiers[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, event?.id, tiers.length, unlockedTiers.length]);

  function reset() {
    setDone(null);
    setTierId(null);
    setPromoInput("");
    setAppliedCode(null);
    setUnlockedTiers([]);
  }

  function handleOpen(v: boolean) {
    if (!v) reset();
    onOpenChange(v);
  }

  async function handleApplyPromo() {
    if (!event || !promoInput.trim()) return;
    setApplyingPromo(true);
    try {
      const result = await validatePromo({ data: { event_id: event.id, code: promoInput.trim() } });
      if (result.tiers.length === 0) {
        toast.error("This code doesn't unlock any tickets for this event.");
        return;
      }
      setAppliedCode(result.code);
      setUnlockedTiers((prev) => {
        const ids = new Set(prev.map((t) => t.id));
        return [...prev, ...result.tiers.filter((t) => !ids.has(t.id))];
      });
      setTierId(result.tiers[0].id);
      toast.success(
        `Code applied — ${result.tiers.length} ticket${result.tiers.length > 1 ? "s" : ""} unlocked.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid promo code.");
    } finally {
      setApplyingPromo(false);
    }
  }

  function tierState(tier: TicketTier): { disabled: boolean; note: string | null } {
    if (!isTierOnSale(tier)) {
      const upcoming = tier.sale_start && new Date(tier.sale_start) > new Date();
      return { disabled: true, note: upcoming ? "Sales start soon" : "Sales ended" };
    }
    const left = tierSpotsLeft(tier, tierCounts?.get(tier.id) ?? 0);
    if (left !== null && left <= 0) return { disabled: false, note: "Full — join waitlist" };
    if (left !== null) return { disabled: false, note: `${left} left` };
    return { disabled: false, note: null };
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!event) return;
    if (allTiers.length > 0 && !selectedTier) {
      toast.error("Please select a ticket tier.");
      return;
    }
    if (selectedTier && !isTierOnSale(selectedTier)) {
      toast.error("This ticket tier is not on sale right now.");
      return;
    }

    const fd = new FormData(e.currentTarget);
    const raw = {
      full_name: String(fd.get("full_name") ?? ""),
      email: String(fd.get("email") ?? ""),
      phone: String(fd.get("phone") ?? ""),
    };
    const parsed = baseSchema.safeParse(raw);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Invalid input");
      return;
    }

    const answers: Record<string, string> = {};
    for (const q of questions) {
      const value = String(fd.get(`answer_${q.id}`) ?? "").trim();
      if (q.required && !value) {
        toast.error(`"${q.label}" is required.`);
        return;
      }
      if (value) answers[q.id] = value;
    }

    setSubmitting(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const result = await submit({
        data: {
          event_id: event.id,
          tier_id: selectedTier?.id,
          promo_code: appliedCode ?? undefined,
          full_name: parsed.data.full_name,
          email: parsed.data.email,
          phone: parsed.data.phone,
          answers,
          access_token: session?.access_token,
        },
      });
      setDone({
        status: result.status,
        ticketCode: result.ticketCode,
        waitlistPosition: result.waitlistPosition,
        emailSent: result.emailSent,
        email: parsed.data.email,
      });
      toast.success(
        result.status === "confirmed"
          ? "You're registered!"
          : result.status === "pending"
            ? "Request sent for review."
            : "You're on the waitlist.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  }

  const submitLabel = !event
    ? "Register"
    : event.requires_approval
      ? "Request to join"
      : selectedTier && tierSpotsLeft(selectedTier, tierCounts?.get(selectedTier.id) ?? 0) === 0
        ? "Join waitlist"
        : "Confirm registration";

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        {done && event ? (
          <DoneScreen event={event} done={done} onClose={() => handleOpen(false)} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="font-display">
                {event?.requires_approval ? "Request to join" : "Register for"} {event?.title}
              </DialogTitle>
              <DialogDescription>
                {event?.requires_approval
                  ? "The organizers review every request."
                  : "Reserve your spot — it's free."}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              {allTiers.length > 0 && (
                <fieldset>
                  <Label>Ticket</Label>
                  <div className="mt-2 space-y-2">
                    {allTiers.map((tier) => {
                      const state = tierState(tier);
                      const checked = tierId === tier.id;
                      return (
                        <label
                          key={tier.id}
                          className={`flex items-start gap-3 rounded-xl border p-3 text-sm transition-colors ${
                            state.disabled
                              ? "opacity-50 cursor-not-allowed border-border"
                              : checked
                                ? "border-primary bg-primary/5 cursor-pointer"
                                : "border-border hover:border-primary/40 cursor-pointer"
                          }`}
                        >
                          <input
                            type="radio"
                            name="tier"
                            value={tier.id}
                            checked={checked}
                            disabled={state.disabled}
                            onChange={() => setTierId(tier.id)}
                            className="mt-1 accent-primary"
                          />
                          <span className="flex-1 min-w-0">
                            <span className="flex items-center justify-between gap-2">
                              <span className="font-semibold">{tier.name}</span>
                              {state.note && (
                                <span className="text-xs text-muted-foreground shrink-0">
                                  {state.note}
                                </span>
                              )}
                            </span>
                            {tier.description && (
                              <span className="block text-xs text-muted-foreground mt-0.5">
                                {tier.description}
                              </span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              <div>
                <Label htmlFor="promo">Promo code (optional)</Label>
                <div className="mt-2 flex gap-2">
                  <Input
                    id="promo"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="Enter code"
                    disabled={applyingPromo}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleApplyPromo}
                    disabled={applyingPromo || !promoInput.trim()}
                  >
                    {applyingPromo ? "Checking…" : "Apply"}
                  </Button>
                </div>
                {appliedCode && (
                  <p className="text-xs text-primary-glow mt-1">Code "{appliedCode}" applied.</p>
                )}
              </div>

              <div>
                <Label htmlFor="full_name">Full name</Label>
                <Input id="full_name" name="full_name" required maxLength={100} />
              </div>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" required maxLength={255} />
              </div>
              <div>
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" name="phone" required maxLength={30} placeholder="+254..." />
              </div>

              {questions.map((q) => (
                <div key={q.id}>
                  <Label htmlFor={`answer_${q.id}`}>
                    {q.label}
                    {q.required && <span className="text-destructive"> *</span>}
                  </Label>
                  {q.type === "textarea" ? (
                    <Textarea
                      id={`answer_${q.id}`}
                      name={`answer_${q.id}`}
                      required={q.required}
                      rows={3}
                      maxLength={2000}
                    />
                  ) : q.type === "select" ? (
                    <Select name={`answer_${q.id}`} required={q.required}>
                      <SelectTrigger id={`answer_${q.id}`}>
                        <SelectValue placeholder="Select…" />
                      </SelectTrigger>
                      <SelectContent>
                        {(q.options ?? []).map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id={`answer_${q.id}`}
                      name={`answer_${q.id}`}
                      required={q.required}
                      maxLength={2000}
                    />
                  )}
                </div>
              ))}

              <Button type="submit" variant="hero" className="w-full" disabled={submitting}>
                {submitting ? "Submitting…" : submitLabel}
              </Button>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DoneScreen({
  event,
  done,
  onClose,
}: {
  event: Event;
  done: DoneState;
  onClose: () => void;
}) {
  const Icon =
    done.status === "confirmed" ? CheckCircle2 : done.status === "pending" ? Clock : ListOrdered;
  const title =
    done.status === "confirmed"
      ? "You're in!"
      : done.status === "pending"
        ? "Request received!"
        : `You're #${done.waitlistPosition ?? "?"} on the waitlist`;
  const body =
    done.status === "confirmed"
      ? `Your spot for ${event.title} is reserved.`
      : done.status === "pending"
        ? "The organizers will review your request and email you the decision."
        : "We'll email you immediately if a spot opens up.";

  return (
    <div className="py-6 text-center">
      <Icon className="w-14 h-14 text-primary mx-auto mb-4" />
      <h3 className="font-display text-2xl font-bold">{title}</h3>
      <p className="text-muted-foreground mt-2 text-sm">{body}</p>
      {done.emailSent && (
        <p className="text-muted-foreground mt-1 text-sm">Confirmation sent to {done.email}.</p>
      )}
      <div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-border bg-card/60 px-4 py-2.5">
        <Ticket className="w-4 h-4 text-primary-glow" />
        <span className="font-mono text-sm font-semibold tracking-wider">{done.ticketCode}</span>
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {done.status === "confirmed" && <AddToCalendar event={event} size="sm" />}
        <Button variant="hero" size="sm" onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  );
}
