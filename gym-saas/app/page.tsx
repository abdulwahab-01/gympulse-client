import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export default async function HomePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // If already logged in, send straight to the gym dashboard
  if (user) {
    redirect("/protected");
  }

  return (
    <main className="min-h-screen flex flex-col justify-between">
      <header className="w-full border-b border-b-foreground/10">
        <div className="max-w-5xl mx-auto flex justify-between items-center p-4">
          <span className="font-bold text-lg">GymPulse</span>
          <div className="flex gap-3">
            <Link href="/auth/login" className="px-4 py-2 text-sm border rounded hover:bg-muted">
              Owner Login
            </Link>
            <Link href="/auth/sign-up" className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded font-medium">
              Start Free
            </Link>
          </div>
        </div>
      </header>

      <section className="max-w-3xl mx-auto text-center px-6 py-20 space-y-6">
        <span className="px-3 py-1 text-xs font-medium border rounded-full">
          Built for Modern Gyms & Fitness Studios
        </span>
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight">
          Stop Losing Gym Revenue to Missed Fee Renewals
        </h1>
        <p className="text-muted-foreground text-base md:text-lg max-w-xl mx-auto">
          Track active members, collect monthly fees, log daily attendance, and send one-click WhatsApp renewal reminders—all from one simple dashboard.
        </p>
        <div className="flex justify-center gap-4 pt-2">
          <Link href="/auth/sign-up" className="px-6 py-3 bg-primary text-primary-foreground rounded-md font-medium">
            Create Your Gym Account
          </Link>
          <Link href="/auth/login" className="px-6 py-3 border rounded-md font-medium hover:bg-muted">
            Sign In
          </Link>
        </div>
      </section>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        GymPulse Management System • All Rights Reserved
      </footer>
    </main>
  );
}