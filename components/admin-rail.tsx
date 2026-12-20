"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

const navItems = [
  { href: "/admin", label: "Paper Upload", icon: "upload_file" },
  { href: "/admin/papers", label: "Papers", icon: "dataset" },
  { href: "/admin/queue", label: "Queue", icon: "queue" },
  { href: "/admin/gold-scoring", label: "Gold Scoring", icon: "fact_check" },
];

const COLLAPSED_STORAGE_KEY = "soales.adminRail.collapsed";
const COLLAPSED_EVENT = "soales-rail-collapsed";

const subscribeCollapsed = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(COLLAPSED_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(COLLAPSED_EVENT, onChange);
  };
};
const readCollapsed = () => window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === "1";

const isActivePath = (pathname: string, href: string) => {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
};

export function AdminRail({ statusSlot }: { statusSlot: React.ReactNode }) {
  const pathname = usePathname();
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);

  // The layout's main area reads this attribute to match the rail's width.
  useEffect(() => {
    document.documentElement.dataset.railCollapsed = collapsed ? "true" : "false";
  }, [collapsed]);

  const toggle = () => {
    window.localStorage.setItem(COLLAPSED_STORAGE_KEY, collapsed ? "0" : "1");
    window.dispatchEvent(new Event(COLLAPSED_EVENT));
  };

  return (
    <aside className={`soales-rail group ${collapsed ? "" : "soales-rail-pinned"}`}>
      <div className="mb-4 mt-2 flex min-w-[10.75rem] items-center gap-3 px-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1f2937]">
          <span className="material-symbols-outlined text-[#93c5fd]">
            admin_panel_settings
          </span>
        </div>
        <div className="soales-rail-label flex flex-col whitespace-nowrap">
          <span className="soales-subheading text-[18px] leading-tight text-[#e5e7eb]">
            Admin Panel
          </span>
          <span className="soales-mono text-[10px] text-[#ccc3d8]">Admin</span>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-2">
        {navItems.map((item) => {
          const active = isActivePath(pathname, item.href);

          return (
            <Link
              key={`${item.href}-${item.label}`}
              href={item.href}
              className={`soales-rail-link ${
                active ? "soales-rail-link-active" : ""
              }`}
            >
              <span
                className="material-symbols-outlined shrink-0"
                style={
                  active ? { fontVariationSettings: "'FILL' 1" } : undefined
                }
              >
                {item.icon}
              </span>
              <span className="soales-rail-label soales-mono">
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto flex flex-col gap-4">
        {/* Fades out with the labels when collapsed, back on hover. */}
        <div className="soales-rail-label">{statusSlot}</div>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="soales-rail-link mx-2 w-[10.75rem] border-0 bg-transparent text-left"
        >
          <span className="material-symbols-outlined shrink-0">
            {collapsed ? "left_panel_open" : "left_panel_close"}
          </span>
          <span className="soales-rail-label soales-mono">
            {collapsed ? "Expand" : "Collapse"}
          </span>
        </button>
        <form action="/api/auth/logout" method="post" className="mx-2">
          <button
            type="submit"
            className="soales-rail-link w-[10.75rem] border-0 bg-transparent text-left"
          >
            <span className="material-symbols-outlined shrink-0">logout</span>
            <span className="soales-rail-label soales-mono">Logout</span>
          </button>
        </form>
      </div>
    </aside>
  );
}
