"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  CalendarCheck2,
  ClockAlert,
  Dumbbell,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  ShieldCheck,
  UserCheck,
  Users,
  UserX,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ThemeSwitcher } from "@/components/theme-switcher";

export interface SidebarCounts {
  all: number;
  active: number;
  inactive: number;
  expired: number;
  pendingDecision: number;
}

interface SidebarNavProps {
  gymName: string;
  gymAddress?: string;
  userEmail: string;
  isOwner: boolean;
  counts: SidebarCounts;
  children: React.ReactNode;
}

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  ownerOnly?: boolean;
  badge?: number;
  badgeTone?: "green" | "orange" | "yellow" | "rose" | "neutral";
  exact?: boolean;
};

export function SidebarNav({
  gymName,
  gymAddress,
  userEmail,
  isOwner,
  counts,
  children,
}: SidebarNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const navItems: NavItem[] = [
    { href: "/protected", label: "Dashboard", icon: LayoutDashboard, exact: true },
    {
      href: "/protected/members",
      label: "All Members",
      icon: Users,
      badge: counts.all,
      badgeTone: "neutral",
      exact: true,
    },
    {
      href: "/protected/members/active",
      label: "Active Members",
      icon: UserCheck,
      badge: counts.active,
      badgeTone: "green",
    },
    {
      href: "/protected/members/inactive",
      label: "Inactive Members",
      icon: UserX,
      badge: counts.inactive,
      badgeTone: "neutral",
    },
    {
      href: "/protected/members/expired",
      label: "Expired & Grace",
      icon: ClockAlert,
      badge: counts.expired,
      badgeTone: counts.pendingDecision > 0 ? "rose" : "yellow",
    },
    {
      href: "/protected/attendance",
      label: "Attendance Register",
      icon: CalendarCheck2,
    },
    {
      href: "/protected/invoices",
      label: "Invoices",
      icon: FileText,
    },
    {
      href: "/protected/expenses",
      label: "Expenses",
      icon: Receipt,
      ownerOnly: true,
    },
    {
      href: "/protected/reports",
      label: "Reports & Profit",
      icon: BarChart3,
      ownerOnly: true,
    },
  ];

  const visibleItems = navItems.filter((item) => !item.ownerOnly || isOwner);

  const isRouteActive = (item: NavItem) => {
    if (item.exact) {
      if (item.href === "/protected/members") {
        const isCategorySub =
          pathname.startsWith("/protected/members/active") ||
          pathname.startsWith("/protected/members/inactive") ||
          pathname.startsWith("/protected/members/expired");
        return (
          pathname === item.href ||
          (pathname.startsWith("/protected/members/") && !isCategorySub)
        );
      }
      return pathname === item.href;
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const badgeColorClass = (tone: NavItem["badgeTone"]) => {
    if (tone === "green")
      return "bg-green-500/15 text-green-700 dark:text-green-400 border-green-500/35";
    if (tone === "orange")
      return "bg-[#ff6200]/15 text-[#c2410c] dark:text-[#ff7a26] border-[#ff6200]/35";
    if (tone === "yellow")
      return "bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border-yellow-500/35";
    if (tone === "rose")
      return "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30";
    return "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300 border-zinc-500/25";
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/auth/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const renderSidebarBody = (isMobile = false) => {
    const compact = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col">
        {/* Brand Header */}
        <div
          className={`flex items-center gap-3 border-b border-border bg-gradient-to-r from-[#ff6200]/10 via-transparent to-transparent p-4 ${
            compact ? "justify-center px-2" : "justify-between"
          }`}
        >
          <Link
            href="/protected"
            className="flex items-center gap-3 min-w-0"
            title={gymName}
          >
            <div className="h-11 w-11 shrink-0 rounded-xl bg-white border-2 border-[#ff6200]/80 shadow-[0_0_14px_rgba(255,98,0,0.28)] flex items-center justify-center p-0.5 overflow-hidden">
              {logoFailed ? (
                <Dumbbell className="h-6 w-6 text-[#ff6200]" />
              ) : (
                <img
                  src="/logo.png"
                  alt={gymName}
                  onError={() => setLogoFailed(true)}
                  className="h-full w-full object-contain"
                />
              )}
            </div>
            {!compact && (
              <div className="min-w-0">
                <div className="font-bold text-sm truncate text-foreground">
                  {gymName}
                </div>
                <div className="text-[11px] text-muted-foreground truncate">
                  {gymAddress || "Gym Management"}
                </div>
              </div>
            )}
          </Link>

          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="p-1.5 rounded-lg border hover:bg-muted text-muted-foreground"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={compact ? item.label : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#ff6200]/15 text-[#c2410c] dark:text-[#ff7a26] border border-[#ff6200]/45 shadow-[inset_3px_0_0_0_#ff6200]"
                    : "text-muted-foreground hover:text-foreground hover:bg-zinc-500/10 border border-transparent"
                } ${compact ? "justify-center px-2" : "justify-between"}`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  {!compact && <span className="truncate">{item.label}</span>}
                </span>
                {!compact && typeof item.badge === "number" && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-semibold rounded-full border ${badgeColorClass(
                      item.badgeTone
                    )}`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Footer: Role + Theme + Collapse + Logout */}
        <div className="border-t border-border p-3 space-y-2.5">
          {!compact && (
            <div className="px-2.5 py-2 rounded-lg bg-zinc-500/10 border border-border space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 text-[#ff6200]" />
                <span>{isOwner ? "Owner Account" : "Manager Account"}</span>
              </div>
              <div className="text-[11px] text-muted-foreground truncate">
                {userEmail}
              </div>
            </div>
          )}

          <div
            className={`flex items-center gap-2 ${
              compact ? "flex-col" : "justify-between"
            }`}
          >
            <ThemeSwitcher />
            {!isMobile && (
              <button
                type="button"
                onClick={() => setCollapsed((prev) => !prev)}
                className="p-2 rounded-lg border hover:bg-muted text-muted-foreground hover:text-foreground"
                title={compact ? "Expand sidebar" : "Collapse sidebar"}
                aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
              >
                {compact ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border text-muted-foreground hover:text-rose-500 hover:border-rose-500/30 hover:bg-rose-500/10 transition-colors ${
              compact ? "justify-center px-2" : ""
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!compact && (
              <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-background">
      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between border-b bg-white/95 dark:bg-[#0c0c0f]/95 backdrop-blur px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="p-2 rounded-lg border hover:bg-muted"
            aria-label="Open menu"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="font-bold text-sm truncate">{gymName}</span>
        </div>
        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-[#ff6200]/35 bg-[#ff6200]/10 text-[#c2410c] dark:text-[#ff7a26]">
          {isOwner ? "Owner" : "Manager"}
        </span>
      </header>

      {/* Mobile Slide-Out Sidebar */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-white dark:bg-[#0c0c0f] border-r border-border shadow-2xl">
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}

      {/* Desktop Fixed-Width Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-border bg-white dark:bg-[#0c0c0f] sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Main Page Area */}
      <main className="flex-1 min-w-0 w-full p-4 sm:p-6 dark:bg-[radial-gradient(ellipse_at_top_right,_rgba(255,98,0,0.06),_transparent_45%)]">
        <div className="w-full max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
  );
}
