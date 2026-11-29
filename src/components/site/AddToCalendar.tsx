import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Event } from "@/lib/events-api";
import { downloadIcs, googleCalendarUrl, outlookCalendarUrl } from "@/lib/calendar";

type CalendarEvent = Pick<
  Event,
  "id" | "title" | "description" | "location" | "date_time" | "ends_at" | "updated_at"
>;

export function AddToCalendar({
  event,
  eventUrl,
  size = "lg",
}: {
  event: CalendarEvent;
  /** Absolute URL of the event page, embedded in the ICS description. */
  eventUrl?: string;
  size?: "sm" | "lg";
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size={size}>
          <CalendarPlus className="w-4 h-4 mr-2" /> Add to Calendar
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem asChild>
          <a href={googleCalendarUrl(event)} target="_blank" rel="noreferrer">
            Google Calendar
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={outlookCalendarUrl(event)} target="_blank" rel="noreferrer">
            Outlook
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => downloadIcs(event, { eventUrl: eventUrl ?? window.location.href })}
        >
          Apple Calendar (.ics download)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
