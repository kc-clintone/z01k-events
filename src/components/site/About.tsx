import { Code2, Users, Rocket, Calendar } from "lucide-react";
import { motion } from "framer-motion";

const items = [
  {
    icon: Code2,
    title: "Learn in public",
    body: "Short talks and live demos from people doing the work — then you try it yourself.",
  },
  {
    icon: Users,
    title: "People, not just talks",
    body: "Engineers, students and tech leads from across Kisumu. The hallway track is half the point.",
  },
  {
    icon: Calendar,
    title: "Monthly cadence",
    body: "One mini-conference a month, with workshops in between. Regular enough to plan around.",
  },
  { icon: Rocket, title: "Open to all", body: "Free to attend. If you're curious, you qualify." },
];

export function About() {
  return (
    <section id="about" className="py-24 md:py-32 border-t border-border/50">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-start">
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-primary-glow mb-4">About</div>
            <h2 className="font-display text-4xl sm:text-5xl md:text-6xl font-bold leading-[1.05]">
              Software people in Kisumu, <span className="text-gradient">learning out loud</span>.
            </h2>
            <p className="mt-6 text-lg text-muted-foreground leading-relaxed">
              Zone01 Kisumu is a peer-learning community for people who build software — engineers,
              designers, students and the curious. Every month we gather for a mini-conference;
              between editions we run smaller workshops and meetups.
            </p>
            <p className="mt-4 text-muted-foreground leading-relaxed">
              No gatekeeping. No paywalls. Just developers helping each other get sharper.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {items.map((it, i) => (
              <motion.div
                key={it.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08, duration: 0.5 }}
                className="rounded-2xl border border-border bg-card/50 backdrop-blur p-6 hover:border-primary/50 transition-colors"
              >
                <div className="w-10 h-10 rounded-lg bg-gradient-blue flex items-center justify-center mb-4 shadow-glow">
                  <it.icon className="w-5 h-5 text-primary-foreground" />
                </div>
                <h3 className="font-display font-semibold text-lg">{it.title}</h3>
                <p className="text-sm text-muted-foreground mt-2">{it.body}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
