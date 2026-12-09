import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/current-user";
import { signOut } from "@/app/(auth)/actions";

export default async function RiderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // ── Auth guard (defense in depth; middleware only checks for a session) ───
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/rider");
  if (user.role !== "RIDER") redirect("/");

  return (
    <div className="min-h-screen flex flex-col bg-white">
      {/* ── Rider header strip ───────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 border-b bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          {/* Wordmark */}
          <Link href="/rider" className="text-xl font-extrabold tracking-tight">
            <span className="bg-gradient-to-r from-rose-500 to-amber-500 bg-clip-text text-transparent">
              Draply
            </span>{" "}
            <span className="text-zinc-700">Rider</span>
          </Link>

          {/* Right side: phone + badge + sign-out */}
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden text-sm text-zinc-500 md:inline">
              {user.phone}
            </span>
            <Badge className="border border-blue-200 bg-blue-100 text-blue-800 hover:bg-blue-100">
              RIDER
            </Badge>
            <form action={signOut}>
              <Button variant="ghost" size="sm" type="submit">
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>

      {/* ── Page content ─────────────────────────────────────────────────── */}
      <main className="mx-auto w-full max-w-5xl px-4 py-6">{children}</main>
    </div>
  );
}
