import { requirePageAccount } from "../../lib/auth/account";
import Workspace from "./workspace";

export default async function TranscriptionPage() {
  const account = await requirePageAccount();
  return <Workspace isAdmin={account.role === "admin"} />;
}
