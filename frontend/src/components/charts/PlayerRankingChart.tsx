"use client";

import { ResponsiveContainer, BarChart, Bar, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { GlassCard } from "@/components/ui/GlassCard";

type Props = {
  data?: Array<{ name: string; value: number }>;
  title: string;
  fill?: string;
};

export function PlayerRankingChart({ data = [], title, fill = "#38BDF8" }: Props) {
  return (
    <GlassCard>
      <h3 className="mb-4 text-lg font-semibold text-white">{title}</h3>
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          {data.length > 0 ? (
            <BarChart data={data} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
              <XAxis type="number" tick={{ fill: "#CBD5E1", fontSize: 12 }} />
              <YAxis type="category" dataKey="name" tick={{ fill: "#CBD5E1", fontSize: 12 }} width={140} />
              <Tooltip contentStyle={{ background: "#020617", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 16 }} />
              <Bar dataKey="value" fill={fill} radius={[0, 12, 12, 0]} />
            </BarChart>
          ) : (
            <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-white/10 text-sm text-slate-400">
              No ranking data available yet.
            </div>
          )}
        </ResponsiveContainer>
      </div>
    </GlassCard>
  );
}
