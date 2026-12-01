import { useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
} from "recharts";
import { Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "./shell";
export type TrendValue = { date: string; value: number; secondary?: number };
export function TrendChart({
  label,
  values,
  unit = "",
  goal,
  secondaryGoal,
  overdue = 0,
  context = "",
  fromDate,
  toDate,
}: {
  label: string;
  values: TrendValue[];
  unit?: string;
  goal?: number;
  secondaryGoal?: number;
  overdue?: number;
  context?: string;
  fromDate?: string;
  toDate?: string;
}) {
  const [table, setTable] = useState(false);
  const latest = values[0];
  const ordered = [...values]
    .filter(
      (v) =>
        (!fromDate || Date.parse(v.date) >= Date.parse(fromDate)) &&
        (!toDate || Date.parse(v.date) <= Date.parse(toDate) + 86400000),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((v) => ({ ...v, time: Date.parse(v.date) }));
  const off =
    latest &&
    goal !== undefined &&
    (latest.value >= goal ||
      (secondaryGoal !== undefined && (latest.secondary ?? 0) >= secondaryGoal));
  return (
    <section className="chart-block">
      <div className="chart-heading">
        <h3>{label}</h3>
        <div className="flex items-center gap-2">
          {latest && goal !== undefined && (
            <span
              className={`group-chip ${context ? "bg-muted text-muted-foreground" : overdue ? "group-2" : off ? "group-1" : "group-4"}`}
            >
              {overdue ? "Overdue" : context ? "Context" : off ? "Off target" : "On target"}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label={`View ${label} values`}
            title="View recorded values"
            onClick={() => setTable(true)}
          >
            <Table2 />
          </Button>
        </div>
      </div>
      {latest ? (
        <>
          <div className="flex items-baseline gap-2">
            <span className="chart-values">
              {latest.value}
              {latest.secondary !== undefined ? `/${latest.secondary}` : ""}
            </span>
            <span className="text-xs text-muted-foreground">{unit}</span>
            <span className="ml-auto text-[10px] text-muted-foreground">
              {latest.date.slice(0, 10)}
            </span>
          </div>
          <div className="chart-frame">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={ordered}
                margin={{ top: 10, right: 10, bottom: 0, left: -20 }}
                onClick={() => setTable(true)}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="time"
                  type="number"
                  domain={[
                    fromDate ? Date.parse(fromDate) : "dataMin",
                    toDate ? Date.parse(toDate) : "dataMax",
                  ]}
                  allowDataOverflow
                  tickFormatter={(v) =>
                    new Date(v).toLocaleDateString("en-GB", {
                      month: "short",
                      year: "2-digit",
                      timeZone: "UTC",
                    })
                  }
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  domain={[
                    goal !== undefined
                      ? Math.min(
                          goal * 0.8,
                          ...ordered.flatMap((v) => [v.value, v.secondary ?? v.value]),
                        ) * 0.9
                      : "auto",
                    "auto",
                  ]}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  labelFormatter={(v) => new Date(Number(v)).toLocaleDateString("en-GB")}
                  contentStyle={{
                    background: "var(--card)",
                    borderColor: "var(--border)",
                    fontSize: 11,
                    borderRadius: 5,
                  }}
                />
                {goal !== undefined && (
                  <ReferenceArea y1={goal * 0.8} y2={goal} className="chart-target" />
                )}
                <Line
                  name={label}
                  dataKey="value"
                  type="linear"
                  stroke="var(--primary)"
                  strokeWidth={2}
                  dot={{ r: 3, fill: "var(--card)", strokeWidth: 2 }}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
                {ordered.some((v) => v.secondary !== undefined) && (
                  <Line
                    name="Diastolic"
                    dataKey="secondary"
                    stroke="var(--group-three)"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
          {goal !== undefined && (
            <p className="mt-2 text-[10px] text-muted-foreground">
              Goal &lt; {goal}
              {secondaryGoal ? `/${secondaryGoal}` : ""} {unit}
              {label === "HbA1c" ? " · Prediabetes 5.7–6.4%" : ""}
            </p>
          )}
        </>
      ) : (
        <p className="py-14 text-center text-xs text-muted-foreground">No recorded value</p>
      )}
      {table && (
        <Modal title={`${label} · Recorded values`} onClose={() => setTable(false)}>
          <table className="patient-table mt-6">
            <thead>
              <tr>
                <th>Date</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              {values.map((v, i) => (
                <tr key={i}>
                  <td>{v.date.slice(0, 10)}</td>
                  <td>
                    {v.value}
                    {v.secondary !== undefined ? ` / ${v.secondary}` : ""} {unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!values.length && <p className="empty-state">No recorded value</p>}
        </Modal>
      )}
    </section>
  );
}
