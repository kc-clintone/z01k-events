import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import type { ReactNode } from "react";

const faqs: { q: string; a: ReactNode }[] = [
  {
    q: "Who can come?",
    a: "Anyone interested in tech — students, self-taught builders, working engineers, designers. If you want to learn and you're happy to share what you know, you'll fit in.",
  },
  {
    q: "Do I need to know how to code?",
    a: "No. Some sessions assume nothing; the deeper ones say so upfront on the event page. Pick what matches where you are.",
  },
  {
    q: "Is it really free?",
    a: "Yes — meetups and mini-conferences are free, always. If a special workshop ever has a cost (venue, materials), it'll say so on the event page before you register.",
  },
  {
    q: "How often do you meet?",
    a: "A mini-conference every month, with smaller workshops and meetups in between. The events list above always has the dates.",
  },
  {
    q: "Can I speak or volunteer?",
    a: "Please do — most of our speakers gave their first talk here. Talk to any organizer at an event about your topic and we'll help you shape it into a session.",
  },
];

export function FAQ() {
  return (
    <section id="faq" className="py-24 md:py-32 border-t border-border/50">
      <div className="mx-auto max-w-4xl px-5 sm:px-8">
        <div className="text-xs uppercase tracking-[0.2em] text-primary-glow mb-3 text-center">
          Community
        </div>
        <h2 className="font-display text-4xl sm:text-5xl md:text-6xl font-bold leading-[1.05] text-center">
          First time <span className="text-gradient">here?</span>
        </h2>
        <p className="mt-4 text-muted-foreground text-center">
          Everything people usually ask before their first event.
        </p>
        <Accordion type="single" collapsible className="mt-12">
          {faqs.map((f) => (
            <AccordionItem key={f.q} value={f.q} className="border-border">
              <AccordionTrigger className="text-left font-display text-lg hover:no-underline hover:text-primary-glow">
                {f.q}
              </AccordionTrigger>
              <AccordionContent className="text-muted-foreground leading-relaxed">
                {f.a}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
