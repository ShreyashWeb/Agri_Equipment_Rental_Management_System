"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { ROLE_META } from "@/lib/format";
import { SplashLoader } from "@/components/SplashLoader";

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const timer = setTimeout(() => {
      if (!user) {
        router.replace("/login");
      } else {
        router.replace(ROLE_META[user.role].homePath);
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [user, loading, router]);

  return <SplashLoader fullScreen label="Grow Smarter • Indore" />;
}
