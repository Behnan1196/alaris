import { redirect } from "next/navigation";

/** Program oluşturucu menüsü kaldırıldı; programlar danışanın takviminden yönetilir. */
export default function Page() {
  redirect("/panel/danisanlar");
}
