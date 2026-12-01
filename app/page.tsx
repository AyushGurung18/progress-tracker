import { signedInUser } from "../lib/neon-auth";
import Tracker from "./tracker";

export const dynamic = "force-dynamic";

export default async function Home() {
  const cloudEnabled = Boolean(process.env.DATABASE_URL && process.env.NEON_AUTH_BASE_URL && process.env.NEON_AUTH_COOKIE_SECRET);
  const user = cloudEnabled ? await signedInUser().catch(() => null) : null;
  return <Tracker cloudEnabled={cloudEnabled} account={user ? { name: user.name, email: user.email } : null} />;
}
