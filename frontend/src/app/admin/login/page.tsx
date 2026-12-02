"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AdminLoginRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/login?next=%2Fadmin");
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center px-4 text-sm text-slate-400">
      Redirecting to sign in...
    </main>
  );
}
