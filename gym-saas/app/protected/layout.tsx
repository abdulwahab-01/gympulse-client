import { Suspense } from "react";
import Link from "next/link";
import { AuthButton } from "@/components/auth-button";

export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="min-h-screen flex flex-col items-center gym-bg">
      <div className="flex-1 w-full flex flex-col items-center">
        <nav className="w-full sticky top-0 z-30 flex justify-center border-b border-foreground/10 bg-background/80 backdrop-blur-md h-16">
          <div className="w-full max-w-6xl flex justify-between items-center p-3 px-5 text-sm">
            <div className="flex gap-3 items-center">
              <Link href="/protected" className="flex items-center gap-2.5">
                <img
                  src="/logo.png"
                  alt="Gym Logo"
                  className="h-10 w-auto max-w-[140px] object-contain rounded-md"
                />
              </Link>
              <span className="hidden sm:inline-block text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/25">
                Owner Portal
              </span>
            </div>
            <Suspense>
              <AuthButton />
            </Suspense>
          </div>
        </nav>
        <div className="w-full flex-1 flex flex-col p-5">
          {children}
        </div>
      </div>
    </main>
  );
}
