"use client";

import { ChangeEvent, useMemo, useState } from "react";
import { Download, FileSpreadsheet, ListPlus, UserPlus, Users } from "lucide-react";
import { api } from "@/lib/api";
import { useTournament } from "@/components/providers/TournamentProvider";
import { GlassCard } from "@/components/ui/GlassCard";
import { NeonButton } from "@/components/ui/NeonButton";
import type { Team } from "@/types/cricket";

type Mode = "single" | "paste" | "file";

type ParsedRow = {
  player_name: string;
  role: string;
  batting_style: string;
  bowling_style: string | null;
};

const ROLE_OPTIONS = ["Batter", "Bowler", "All-rounder", "Wicketkeeper"];
const BATTING_OPTIONS = ["Right-hand bat", "Left-hand bat"];
const BOWLING_OPTIONS = [
  "",
  "Right-arm fast",
  "Right-arm fast-medium",
  "Right-arm medium",
  "Left-arm fast",
  "Left-arm fast-medium",
  "Left-arm medium",
  "Right-arm offbreak",
  "Legbreak",
  "Slow left-arm orthodox",
  "Left-arm wrist-spin",
];

function parseBulkText(raw: string): ParsedRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const firstLower = lines[0].toLowerCase();
  const hasHeader =
    firstLower.includes("player_name") ||
    firstLower.startsWith("name,") ||
    firstLower.startsWith("player,") ||
    firstLower.startsWith("name\t");
  const dataLines = hasHeader ? lines.slice(1) : lines;

  return dataLines
    .map((line) => {
      const delimiter = line.includes("\t") ? "\t" : line.includes(",") ? "," : "|";
      const parts = line.includes(delimiter) ? line.split(delimiter).map((part) => part.trim()) : [line];
      const name = (parts[0] || "").replace(/^["']|["']$/g, "").trim();
      if (!name) return null;
      return {
        player_name: name,
        role: parts[1] || "All-rounder",
        batting_style: parts[2] || "Right-hand bat",
        bowling_style: parts[3] || null,
      };
    })
    .filter((item): item is ParsedRow => item !== null);
}

export function PlayerBulkForm({ teams, onSaved }: { teams: Team[]; onSaved?: () => void }) {
  const { activeTournament, activeTournamentId } = useTournament();
  const [mode, setMode] = useState<Mode>("paste");
  const [teamId, setTeamId] = useState("");
  const [single, setSingle] = useState({
    player_name: "",
    role: "Batter",
    batting_style: "Right-hand bat",
    bowling_style: "",
  });
  const [pasteText, setPasteText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const effectiveTeamId = teamId || teams[0]?.id || "";
  const parsedPreview = useMemo(() => parseBulkText(pasteText), [pasteText]);

  const downloadSampleCsv = () => {
    const sample = [
      "player_name,role,batting_style,bowling_style",
      "Riyan Parag,All-rounder,Right-hand bat,Legbreak",
      "Denish Das,Batter,Right-hand bat,",
      "Mukhtar Hussain,Bowler,Right-hand bat,Right-arm fast-medium",
      "Sumit Ghadigaonkar,Wicketkeeper,Right-hand bat,",
    ].join("\n");
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "squad-players-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSingleSubmit = async () => {
    if (!effectiveTeamId) {
      setError("Add a team first before adding players.");
      return;
    }
    if (!single.player_name.trim()) {
      setError("Player name is required.");
      return;
    }
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const result = await api.createPlayersBulk(
        {
          team_id: effectiveTeamId,
          players: [
            {
              player_name: single.player_name.trim(),
              role: single.role,
              batting_style: single.batting_style,
              bowling_style: single.bowling_style || null,
            },
          ],
        },
        activeTournamentId,
      );
      if (result.created_count === 0) {
        setError(`"${single.player_name.trim()}" is already on this team.`);
      } else {
        setMessage(`Added ${single.player_name.trim()} to squad.`);
        setSingle((current) => ({ ...current, player_name: "" }));
        onSaved?.();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save player.");
    } finally {
      setLoading(false);
    }
  };

  const handlePasteSubmit = async () => {
    if (!effectiveTeamId) {
      setError("Add a team first before adding players.");
      return;
    }
    if (parsedPreview.length === 0) {
      setError("Paste at least one player name (one per line).");
      return;
    }
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const result = await api.createPlayersBulk(
        { team_id: effectiveTeamId, players: parsedPreview },
        activeTournamentId,
      );
      setMessage(
        `Added ${result.created_count} player${result.created_count === 1 ? "" : "s"}${
          result.skipped_count > 0 ? ` (${result.skipped_count} duplicate${result.skipped_count === 1 ? "" : "s"} skipped)` : ""
        }.`,
      );
      setPasteText("");
      onSaved?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not add players.");
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setSelectedFile(event.target.files?.[0] || null);
    setError("");
    setMessage("");
  };

  const handleFileUpload = async () => {
    if (!effectiveTeamId) {
      setError("Add a team first before uploading a squad.");
      return;
    }
    if (!selectedFile) {
      setError("Choose a .csv, .txt, .tsv, or .xlsx Excel file first.");
      return;
    }
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const result = await api.importPlayersFile(effectiveTeamId, selectedFile, activeTournamentId);
      setMessage(
        `Imported ${result.created_count} player${result.created_count === 1 ? "" : "s"} from ${selectedFile.name}${
          result.skipped_count > 0 ? ` (${result.skipped_count} already on team skipped)` : ""
        }.`,
      );
      setSelectedFile(null);
      onSaved?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not import player file.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <GlassCard className="border-cyan-300/20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-cyan-200/70">Squad Builder</p>
          <h4 className="mt-1 flex items-center gap-2 text-base font-semibold text-white">
            <Users className="h-4 w-4 text-cyan-300" />
            Add Team Members (Players)
          </h4>
          <p className="mt-0.5 text-xs text-slate-400">
            Add players one-by-one, paste a squad list, or upload a CSV / TXT / Excel (.xlsx) file for any team.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeTournament && (
            <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
              {activeTournament.name}
            </span>
          )}
          <button
            type="button"
            onClick={downloadSampleCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-cyan-200 transition hover:border-cyan-300/40 hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" />
            Sample CSV
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <select
          value={effectiveTeamId}
          onChange={(event) => setTeamId(event.target.value)}
          className="min-w-[240px] flex-1 rounded-2xl border border-white/10 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/50"
        >
          {teams.length === 0 ? (
            <option value="">Create a team first in this tournament</option>
          ) : (
            teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.team_name} {team.short_name ? `(${team.short_name})` : ""}
              </option>
            ))
          )}
        </select>

        <div className="flex rounded-2xl border border-white/10 bg-slate-950/80 p-1 text-xs">
          {(
            [
              ["paste", "Paste List", ListPlus],
              ["file", "CSV / Excel / TXT", FileSpreadsheet],
              ["single", "Single Player", UserPlus],
            ] as const
          ).map(([tabId, label, Icon]) => (
            <button
              key={tabId}
              type="button"
              onClick={() => {
                setMode(tabId);
                setError("");
                setMessage("");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 font-medium transition ${
                mode === tabId ? "bg-cyan-400/20 text-cyan-100" : "text-slate-400 hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === "single" && (
        <div className="mt-4 space-y-3">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <input
              placeholder="Player full name"
              value={single.player_name}
              onChange={(event) => setSingle({ ...single, player_name: event.target.value })}
              className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none focus:border-cyan-300/50"
            />
            <select
              value={single.role}
              onChange={(event) => setSingle({ ...single, role: event.target.value })}
              className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none"
            >
              {ROLE_OPTIONS.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
            <select
              value={single.batting_style}
              onChange={(event) => setSingle({ ...single, batting_style: event.target.value })}
              className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none"
            >
              {BATTING_OPTIONS.map((style) => (
                <option key={style} value={style}>
                  {style}
                </option>
              ))}
            </select>
            <select
              value={single.bowling_style}
              onChange={(event) => setSingle({ ...single, bowling_style: event.target.value })}
              className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none"
            >
              {BOWLING_OPTIONS.map((style) => (
                <option key={style || "none"} value={style}>
                  {style || "No bowling style"}
                </option>
              ))}
            </select>
          </div>
          <NeonButton loading={loading} disabled={teams.length === 0} onClick={handleSingleSubmit}>
            <UserPlus className="h-4 w-4" />
            Add player
          </NeonButton>
        </div>
      )}

      {mode === "paste" && (
        <div className="mt-4 space-y-3">
          <textarea
            rows={6}
            value={pasteText}
            onChange={(event) => setPasteText(event.target.value)}
            placeholder={
              "Paste one player per line. Either names only:\nRiyan Parag\nDenish Das\n\nOr comma-separated (name, role, batting_style, bowling_style):\nRiyan Parag, All-rounder, Right-hand bat, Legbreak\nMukhtar Hussain, Bowler, Right-hand bat, Right-arm fast-medium"
            }
            className="w-full rounded-2xl border border-white/10 bg-slate-950/70 p-4 font-mono text-xs leading-6 text-white outline-none placeholder:text-slate-500 focus:border-cyan-300/50"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-400">
              {parsedPreview.length > 0
                ? `Parsed ${parsedPreview.length} player${parsedPreview.length === 1 ? "" : "s"} ready to add (duplicates are automatically skipped).`
                : "Accepts plain names (1 per line) or CSV/tab rows: player_name, role, batting_style, bowling_style."}
            </p>
            <NeonButton loading={loading} disabled={teams.length === 0 || parsedPreview.length === 0} onClick={handlePasteSubmit}>
              <ListPlus className="h-4 w-4" />
              Add {parsedPreview.length || ""} player{parsedPreview.length === 1 ? "" : "s"}
            </NeonButton>
          </div>
        </div>
      )}

      {mode === "file" && (
        <div className="mt-4 space-y-3">
          <div className="rounded-2xl border border-dashed border-cyan-300/30 bg-cyan-400/5 p-4 text-xs text-slate-300">
            <p className="font-semibold text-white">Supported formats: `.csv`, `.xlsx` (Excel), `.txt`, `.tsv`</p>
            <p className="mt-1 text-slate-400">
              Columns: <code className="font-mono text-cyan-200">player_name, role, batting_style, bowling_style</code> (only <code className="font-mono text-cyan-200">player_name</code> is required; plain one-name-per-line `.txt` also works).
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <input
                type="file"
                accept=".csv,.txt,.tsv,.xlsx"
                onChange={handleFileChange}
                className="text-xs text-slate-300 file:mr-3 file:rounded-xl file:border-0 file:bg-cyan-400/20 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-cyan-100 hover:file:bg-cyan-400/30"
              />
              <NeonButton loading={loading} disabled={teams.length === 0 || !selectedFile} onClick={handleFileUpload}>
                <FileSpreadsheet className="h-4 w-4" />
                Upload squad file
              </NeonButton>
            </div>
          </div>
        </div>
      )}

      {message && (
        <p className="mt-3 rounded-2xl border border-emerald-300/20 bg-emerald-400/10 px-4 py-2.5 text-xs text-emerald-200">
          {message}
        </p>
      )}
      {error && (
        <p className="mt-3 rounded-2xl border border-rose-300/20 bg-rose-400/10 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </p>
      )}
    </GlassCard>
  );
}
