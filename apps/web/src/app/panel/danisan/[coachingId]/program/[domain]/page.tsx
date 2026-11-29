import { redirect } from "next/navigation";

/** Program oluşturucu danışan takvimine taşındı (29 Kasım 2026). */
export default async function Page({ params }: PageProps<"/panel/danisan/[coachingId]/program/[domain]">) {
  const { coachingId } = await params;
  redirect(`/panel/danisan/${coachingId}`);
}
