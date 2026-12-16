import { getDashboardContext } from "../data";
import { CelebrationForm, ProfileForm, PublishPanel } from "./forms";

export default async function ProfilePage() {
  const { profile, celebration, user } = await getDashboardContext();
  if (!profile) return null;
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold text-plum">Page &amp; profile</h1>
      <PublishPanel celebration={celebration} username={profile.username} />
      <ProfileForm profile={profile as never} userId={user.id} />
      <CelebrationForm celebration={celebration} />
    </div>
  );
}
