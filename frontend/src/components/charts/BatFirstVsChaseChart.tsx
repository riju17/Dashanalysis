"use client";

import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend } from "recharts";
import { GlassCard } from "@/components/ui/GlassCard";

type Props = {
  batFirst?: number;
  chase?: number;
};

const colors = ["#60A5FA", "#1D4ED8"];

export function BatFirstVsChaseChart({ batFirst = 0, chase = 0 }: Props) {
  const data = [
    { name: "Bat first", value: batFirst },
    { name: "Chase", value: chase },
  ];
  return (
    <GlassCard>
      <h3 className="mb-4 text-lg font-semibold text-white">Bat First vs Chase</h3>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          {data.some((entry) => entry.value > 0) ? (
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" innerRadius={60} outerRadius={95} paddingAngle={3}>
                {data.map((entry, index) => (
                  <Cell key={`cell-${entry.name}`} fill={colors[index % colors.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ background: "#020617", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 16 }} />
              <Legend />
            </PieChart>
          ) : (
            <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-white/10 text-sm text-slate-400">
              No bat-first or chase data available yet.
            </div>
          )}
        </ResponsiveContainer>
      </div>
    </GlassCard>
  );
}
