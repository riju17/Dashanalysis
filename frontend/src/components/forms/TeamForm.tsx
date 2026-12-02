"use client";

import { ChangeEvent, useEffect, useState } from "react";
import { ImagePlus, Palette, Sparkles, X } from "lucide-react";
import { api } from "@/lib/api";
import { useTournament } from "@/components/providers/TournamentProvider";
import { extractLogoPalette } from "@/lib/logoColorExtractor";
import { buildTeamTheme } from "@/config/teamThemes";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import type { Team } from "@/types/cricket";

type TeamFormProps = {
  onSaved?: () => void;
  editingTeam?: Team | null;
  onCancelEdit?: () => void;
};

const emptyForm = {
  team_name: "",
  short_name: "",
  primary_color: "#38BDF8",
  secondary_color: "#1E3A8A",
  accent_color: "#93C5FD",
  logo_url: "",
};

export function TeamForm({ onSaved, editingTeam, onCancelEdit }: TeamFormProps) {
  const { activeTournament, activeTournamentId } = useTournament();
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (editingTeam) {
      setForm({
        team_name: editingTeam.team_name || "",
        short_name: editingTeam.short_name || "",
        primary_color: editingTeam.primary_color || "#38BDF8",
        secondary_color: editingTeam.secondary_color || "#1E3A8A",
        accent_color: editingTeam.accent_color || "#93C5FD",
        logo_url: editingTeam.logo_url || "",
      });
      setMessage("");
      setError("");
    } else {
      setForm(emptyForm);
    }
  }, [editingTeam]);

  const handleLogoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setExtracting(true);
    setError("");
    setMessage("");
    try {
      const palette = await extractLogoPalette(file);
      setForm((current) => ({
        ...current,
        primary_color: palette.primary,
        secondary_color: palette.secondary,
        accent_color: palette.accent,
        logo_url: palette.logoDataUrl,
      }));
      setMessage(`Extracted colors from logo: ${palette.primary}, ${palette.secondary}, ${palette.accent}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not extract colors from logo.");
    } finally {
      setExtracting(false);
      event.target.value = "";
    }
  };

  const submit = async () => {
    if (!form.team_name.trim()) {
      setError("Team name is required.");
      return;
    }
    setLoading(true);
    setMessage("");
    setError("");
    try {
      const payload = {
        ...form,
        team_name: form.team_name.trim(),
        short_name:
          form.short_name.trim() ||
          form.team_name
            .trim()
            .split(/\s+/)
            .slice(0, 3)
            .map((part) => part[0])
            .join("")
            .toUpperCase(),
        logo_url: form.logo_url.trim() || null,
      };
      if (editingTeam) {
        await api.updateTeam(editingTeam.id, payload);
        setMessage(`Updated ${payload.team_name} and applied its dashboard colors.`);
        onCancelEdit?.();
      } else {
        await api.createTeam(payload, activeTournamentId);
        setMessage(`Team saved to ${activeTournament?.name || "active tournament"}.`);
        setForm(emptyForm);
      }
      onSaved?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save team.");
    } finally {
      setLoading(false);
    }
  };

  const previewTheme = buildTeamTheme(
    form.team_name || "Team Preview",
    form.primary_color,
    form.secondary_color,
    form.accent_color,
  );

  return (
    <GlassCard>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            {editingTeam ? `Edit Team: ${editingTeam.team_name}` : "Add Team & Brand Logo"}
          </h4>
          <p className="mt-0.5 text-xs text-slate-400">
            Upload a team logo to automatically capture Primary, Secondary, and Accent colors for dashboard themes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {activeTournament && !editingTeam && (
            <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
              Saving to: {activeTournament.name}
            </span>
          )}
          {editingTeam && onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <input
          value={form.team_name}
          onChange={(e) => setForm((current) => ({ ...current, team_name: e.target.value }))}
          placeholder="Team name (e.g. Guwahati Strikers)"
          className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-cyan-300/50"
        />
        <input
          value={form.short_name}
          onChange={(e) => setForm((current) => ({ ...current, short_name: e.target.value }))}
          placeholder="Short code (e.g. GWS)"
          className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-cyan-300/50"
        />
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-[1.2fr_1fr]">
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-dashed border-cyan-300/35 bg-cyan-400/5 px-4 py-3 text-xs text-slate-200 transition hover:border-cyan-300/60 hover:bg-cyan-400/10">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl border border-white/15 bg-slate-900">
              {form.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={form.logo_url} alt="Team logo preview" className="h-8 w-8 rounded-lg object-contain" />
              ) : (
                <ImagePlus className="h-5 w-5 text-cyan-300" />
              )}
            </div>
            <div>
              <p className="font-semibold text-white">
                {extracting ? "Extracting palette..." : "Upload team logo (PNG / JPG / WebP / SVG)"}
              </p>
              <p className="text-[11px] text-slate-400">Auto-extracts primary, secondary &amp; accent colors</p>
            </div>
          </div>
          <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
        </label>

        <input
          value={form.logo_url}
          onChange={(e) => setForm((current) => ({ ...current, logo_url: e.target.value }))}
          placeholder="Or paste logo image URL"
          className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-xs text-white outline-none placeholder:text-slate-500 focus:border-cyan-300/50"
        />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {(
          [
            ["primary_color", "Primary color"],
            ["secondary_color", "Secondary color"],
            ["accent_color", "Accent color"],
          ] as const
        ).map(([field, label]) => (
          <div key={field} className="rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
              <Palette className="h-3 w-3 text-cyan-300" />
              {label}
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                type="color"
                aria-label={label}
                value={/^#[0-9a-fA-F]{6}$/.test(form[field]) ? form[field] : "#38BDF8"}
                onChange={(e) => setForm((current) => ({ ...current, [field]: e.target.value.toUpperCase() }))}
                className="h-8 w-10 cursor-pointer rounded-lg border border-white/15 bg-transparent"
              />
              <input
                value={form[field]}
                onChange={(e) => setForm((current) => ({ ...current, [field]: e.target.value.toUpperCase() }))}
                placeholder="#38BDF8"
                className="w-full bg-transparent font-mono text-xs text-white outline-none"
              />
            </div>
          </div>
        ))}
      </div>

      <div
        className="mt-4 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3"
        style={{
          background: previewTheme.gradient,
          borderColor: previewTheme.border,
          boxShadow: `0 8px 24px ${previewTheme.glow}`,
        }}
      >
        <div className="flex items-center gap-3">
          {form.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={form.logo_url} alt="Logo" className="h-9 w-9 rounded-xl bg-slate-950/50 object-contain p-1" />
          ) : (
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-slate-950/40 text-xs font-bold text-white">
              {form.short_name || "TM"}
            </div>
          )}
          <div>
            <p className="text-sm font-semibold text-white">{form.team_name || "Dashboard Theme Preview"}</p>
            <p className="text-[11px] text-white/80">
              {form.primary_color} • {form.secondary_color} • {form.accent_color}
            </p>
          </div>
        </div>
        <Sparkles className="h-4 w-4 text-white/80" />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <NeonButton loading={loading} onClick={submit}>
          {editingTeam ? "Update team & colors" : "Save team"}
        </NeonButton>
        {message && <p className="text-xs text-emerald-300">{message}</p>}
        {error && <p className="text-xs text-rose-300">{error}</p>}
      </div>
    </GlassCard>
  );
}
