"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "Overzicht" },
  { href: "/teacher", label: "Docent" },
  { href: "/student", label: "Student" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="brand">
            <span className="brand-mark">Q</span>
            <span>
              <strong>Queue Studio</strong>
              <small>Docent en student in een strakke flow</small>
            </span>
          </Link>

          <nav className="nav-tabs" aria-label="Hoofdnavigatie">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`nav-tab ${pathname === link.href ? "active" : ""}`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <div className="app-frame">{children}</div>
    </>
  );
}
