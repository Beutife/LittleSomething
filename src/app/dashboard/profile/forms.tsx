"use client";

import { useActionState, useTransition, useState } from "react";
import { saveCelebration, saveProfile, setPublished, type ActionState } from "../actions";
import { Field, Button, Alert } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-status";
import { ImageUpload } from "@/components/image-upload";
import { CELEBRATION_LABELS, CELEBRATION_TYPES, THEMES } from "@/lib/validation";
import { THEME_STYLES } from "@/lib/themes";

type Profile = { username: string | null; display_name: string; avatar_url: string | null; bio: string | null; social_links: Record<string, string> | null };
type Celebration = { type: string; title: string; description: string | null; celebration_date: string | null; theme: string; is_published: boolean; is_suspended: boolean } | null;

export function ProfileForm({ profile, userId }: { profile: Profile; userId: string }) {
  const [state, action] = useActionState<ActionState, FormData>(saveProfile, {});
  const e = state.errors ?? {};
  const s = profile.social_links ?? {};
  return (
    <form action={action} className="card space-y-5" noValidate>
      <h2 className="text-lg font-bold text-plum">About you</h2>
      <ImageUpload name="avatar_url" userId={userId} initialUrl={profile.avatar_url} label="Profile photo" />
      {e.avatar_url && <p role="alert" className="text-sm text-red-700">{e.avatar_url}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Username" name="username" error={e.username} hint="Your link: /u/username">
          <div className="flex items-center rounded-xl bg-cream-100 pl-3 text-sm text-ink-muted">
            /u/<input id="username" name="username" className="input ml-1" defaultValue={profile.username ?? ""} required pattern="[a-z0-9_]{3,30}" autoCapitalize="none" autoCorrect="off" />
          </div>
        </Field>
        <Field label="Display name" name="display_name" error={e.display_name}>
          <input id="display_name" name="display_name" className="input" defaultValue={profile.display_name} maxLength={60} required />
        </Field>
      </div>
      <Field label="Short bio" name="bio" error={e.bio} hint="Up to 280 characters">
        <textarea id="bio" name="bio" className="input min-h-20" maxLength={280} defaultValue={profile.bio ?? ""} />
      </Field>
      <details className="rounded-xl bg-cream-100 p-4">
        <summary className="cursor-pointer text-sm font-semibold text-plum">Social links (optional)</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Instagram handle" name="instagram" error={e.instagram}><input id="instagram" name="instagram" className="input" defaultValue={s.instagram ?? ""} maxLength={40} /></Field>
          <Field label="X handle" name="x" error={e.x}><input id="x" name="x" className="input" defaultValue={s.x ?? ""} maxLength={40} /></Field>
          <Field label="TikTok handle" name="tiktok" error={e.tiktok}><input id="tiktok" name="tiktok" className="input" defaultValue={s.tiktok ?? ""} maxLength={40} /></Field>
          <Field label="LinkedIn URL" name="linkedin" error={e.linkedin}><input id="linkedin" name="linkedin" className="input" defaultValue={s.linkedin ?? ""} placeholder="https://linkedin.com/in/…" /></Field>
        </div>
      </details>
      <FormMessage state={state} />
      <SubmitButton>Save profile</SubmitButton>
    </form>
  );
}

export function CelebrationForm({ celebration }: { celebration: Celebration }) {
  const [state, action] = useActionState<ActionState, FormData>(saveCelebration, {});
  const e = state.errors ?? {};
  return (
    <form action={action} className="card space-y-5" noValidate>
      <h2 className="text-lg font-bold text-plum">Your celebration</h2>
      <Field label="What are you celebrating?" name="type" error={e.type}>
        <select id="type" name="type" className="input" defaultValue={celebration?.type ?? "birthday"}>
          {CELEBRATION_TYPES.map((t) => <option key={t} value={t}>{CELEBRATION_LABELS[t]}</option>)}
        </select>
      </Field>
      <Field label="Title" name="title" error={e.title} hint="e.g. Beulah's 22nd Birthday 🎂">
        <input id="title" name="title" className="input" defaultValue={celebration?.title ?? ""} maxLength={100} required />
      </Field>
      <Field label="Message to your visitors" name="description" error={e.description}>
        <textarea id="description" name="description" className="input min-h-28" maxLength={1000} defaultValue={celebration?.description ?? ""}
          placeholder="Thank you for being part of my journey…" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date (optional)" name="celebration_date" error={e.celebration_date}>
          <input id="celebration_date" name="celebration_date" type="date" className="input" defaultValue={celebration?.celebration_date ?? ""} />
        </Field>
        <Field label="Page theme" name="theme" error={e.theme}>
          <select id="theme" name="theme" className="input" defaultValue={celebration?.theme ?? "sunrise"}>
            {THEMES.map((t) => <option key={t} value={t}>{THEME_STYLES[t]?.label ?? t}</option>)}
          </select>
        </Field>
      </div>
      <FormMessage state={state} />
      <SubmitButton>Save celebration</SubmitButton>
    </form>
  );
}

export function PublishPanel({ celebration, username }: { celebration: Celebration; username: string | null }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<ActionState>({});
  if (!celebration) return <Alert tone="info">Save your celebration details first, then you can preview and publish.</Alert>;
  return (
    <div className="card flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-bold text-plum">{celebration.is_published ? "Your page is live 🎉" : "Your page is a draft"}</p>
        <p className="text-sm text-ink-muted">
          {celebration.is_suspended ? "This page has been suspended by our moderators." :
            celebration.is_published ? "Anyone with your link can see it." : "Only you can see it until you publish."}
        </p>
        {msg.message && <p role="status" className={`mt-1 text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.message}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {username && <a href={`/dashboard/profile/preview`} className="inline-flex min-h-11 items-center rounded-full px-5 text-sm font-semibold text-plum ring-1 ring-plum-100 hover:bg-plum-100">Preview</a>}
        <Button variant={celebration.is_published ? "ghost" : "primary"} disabled={pending || !username}
          onClick={() => start(async () => setMsg(await setPublished(!celebration.is_published)))}>
          {pending ? "Updating…" : celebration.is_published ? "Unpublish" : "Publish my page"}
        </Button>
      </div>
    </div>
  );
}
