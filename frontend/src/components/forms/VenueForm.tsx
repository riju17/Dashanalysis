"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { useTournament } from "@/components/providers/TournamentProvider";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";

export function VenueForm({ onSaved }: { onSaved?: () => void }) {
  const { activeTournament, activeTournamentId } = useTournament();
  const [form, setForm] = useState({ venue_name: "", city: "", country: "" });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const submit = async () => {
    setLoading(true);
    setMessage("");
    setError("");
    try {
      await api.createVenue(form, activeTournamentId);
      setMessage(`Venue saved to ${activeTournament?.name || "active tournament"}.`);
      onSaved?.();
      setForm({ venue_name: "", city: "", country: "" });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save venue.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <GlassCard>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-white">Add Venue</h4>
        {activeTournament && (
          <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
            Saving to: {activeTournament.name}
          </span>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {["venue_name", "city", "country"].map((field) => (
          <input
            key={field}
            value={(form as Record<string, string>)[field]}
            onChange={(e) => setForm((current) => ({ ...current, [field]: e.target.value }))}
            placeholder={field.replaceAll("_", " ")}
            className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-cyan-300/50"
          />
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <NeonButton loading={loading} onClick={submit}>Save venue</NeonButton>
        {message && <p className="text-sm text-emerald-300">{message}</p>}
        {error && <p className="text-sm text-rose-300">{error}</p>}
      </div>
    </GlassCard>
  );
}
