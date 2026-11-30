import { Link, useNavigate } from "@tanstack/react-router";
import { LogOut, Menu, Ticket, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/use-auth";
import { supabase } from "@/integrations/supabase/client";

const links = [
  { href: "/#about", label: "About" },
  { href: "/#gallery", label: "Gallery" },
  { href: "/#faq", label: "Community" },
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();

  async function handleSignOut() {
    await supabase.auth.signOut();
    setOpen(false);
    navigate({ to: "/", replace: true });
  }

  return (
    <header className="fixed top-0 inset-x-0 z-50 backdrop-blur-xl bg-background/60 border-b border-border/50">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 group">
          <div className="w-8 h-8 rounded-lg bg-gradient-blue shadow-glow flex items-center justify-center font-bold text-primary-foreground">
            Z
          </div>
          <span className="font-display font-bold tracking-tight text-foreground">
            Zone01 <span className="text-primary-glow">Events</span>
          </span>
        </Link>
        <nav className="hidden md:flex items-center gap-8">
          <Link
            to="/events"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Discover
          </Link>
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              {l.label}
            </a>
          ))}
          {user && (
            <Link
              to="/tickets"
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              My tickets
            </Link>
          )}
          {isAdmin && (
            <Link
              to="/admin"
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Admin
            </Link>
          )}
        </nav>
        <div className="hidden md:flex items-center gap-2">
          {user ? (
            <Button variant="ghost" size="sm" onClick={handleSignOut}>
              <LogOut className="w-4 h-4 mr-1" /> Sign out
            </Button>
          ) : (
            <Button asChild variant="ghost" size="sm">
              <Link to="/auth">Sign in</Link>
            </Button>
          )}
          <Button asChild variant="hero" size="sm">
            <Link to="/events">View Events</Link>
          </Button>
        </div>
        <button
          className="md:hidden text-foreground"
          onClick={() => setOpen(!open)}
          aria-label="Menu"
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
      {open && (
        <div className="md:hidden border-t border-border/50 bg-background/95 px-5 py-4 space-y-3">
          <Link
            to="/events"
            onClick={() => setOpen(false)}
            className="block text-sm text-muted-foreground"
          >
            Discover
          </Link>
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="block text-sm text-muted-foreground"
            >
              {l.label}
            </a>
          ))}
          {user && (
            <Link
              to="/tickets"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Ticket className="w-4 h-4" /> My tickets
            </Link>
          )}
          {isAdmin && (
            <Link
              to="/admin"
              onClick={() => setOpen(false)}
              className="block text-sm text-muted-foreground"
            >
              Admin
            </Link>
          )}
          {user ? (
            <button
              onClick={handleSignOut}
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <LogOut className="w-4 h-4" /> Sign out
            </button>
          ) : (
            <Link
              to="/auth"
              onClick={() => setOpen(false)}
              className="block text-sm text-muted-foreground"
            >
              Sign in
            </Link>
          )}
          <Button asChild variant="hero" size="sm" className="w-full">
            <Link to="/events" onClick={() => setOpen(false)}>
              View Events
            </Link>
          </Button>
        </div>
      )}
    </header>
  );
}
