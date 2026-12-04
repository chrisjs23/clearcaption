import { requirePageAccount } from "../../lib/auth/account";
import Workspace from "./workspace";

export default async function TranscriptionPage() {
  const account = await requirePageAccount();
  const profile = await account.client.from("profiles")
    .select("caption_size,high_contrast,auto_scroll").eq("id", account.id).single();
  return <Workspace isAdmin={account.role === "admin"} initialPreferences={profile.data} />;
}
