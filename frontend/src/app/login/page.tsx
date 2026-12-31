import { redirect } from "next/navigation";

export default async function LoginRedirectPage({
  searchParams,
}: {
  searchParams?: Promise<{ returnTo?: string }>;
}) {
  const resolved = searchParams ? await searchParams : undefined;
  const returnTo = resolved?.returnTo;
  if (typeof returnTo === "string" && returnTo.trim()) {
    redirect(`/auth?returnTo=${encodeURIComponent(returnTo)}`);
  }
  redirect("/auth");
}

