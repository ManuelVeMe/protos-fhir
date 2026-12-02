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
  ReferenceLine,
} from "recharts";
import { Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "./shell";
import type { BpReading } from "@/lib/protos/scoring";
export function BpChart({
  values,
  fromDate,
  toDate,
}: {
  values: BpReading[];
  fromDate: string;
  toDate: string;
}) {
  const [table, setTable] = useState(false);
  const data = values
    .filter((v) => v.date >= fromDate && v.date <= toDate)
    .map((v) => ({ ...v, time: Date.parse(v.date + "T12:00:00Z") }))
    .sort((a, b) => a.time - b.time);
  const low = Math.min(60, ...data.map((v) => v.diastolic)) - 10;
  const high = Math.max(160, ...data.map((v) => v.systolic)) + 10;
  return (
    <section className="chart-block">
      <div className="chart-heading">
        <h3>Blood pressure</h3>
        <Button
          variant="ghost"
          size="icon"
          aria-label="View blood pressure values"
          title="View recorded values"
          onClick={() => setTable(true)}
        >
          <Table2 />
        </Button>
      </div>
      {data.length ? (
        <div className="chart-frame" style={{ height: 240 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data}
              margin={{ top: 10, right: 10, bottom: 0, left: -20 }}
              onClick={() => setTable(true)}
            >
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="time"
                type="number"
                domain={[Date.parse(fromDate), Date.parse(toDate)]}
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
              <YAxis domain={[low, high]} tickLine={false} axisLine={false} />
              <ReferenceArea y1={low} y2={140} fill="var(--group-five)" fillOpacity={0.06} />
              <ReferenceArea y1={low} y2={130} fill="var(--group-five)" fillOpacity={0.1} />
              <ReferenceLine y={90} stroke="var(--group-three)" strokeDasharray="4 4" />
              <ReferenceLine y={80} stroke="var(--group-three)" strokeDasharray="2 4" />
              <Tooltip
                labelFormatter={(v) => new Date(Number(v)).toLocaleDateString("en-GB")}
                contentStyle={{
                  background: "var(--card)",
                  borderColor: "var(--border)",
                  fontSize: 11,
                  borderRadius: 5,
                }}
              />
              <Line
                name="Systolic"
                dataKey="systolic"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={{ r: 3, fill: "var(--card)", strokeWidth: 2 }}
                activeDot={{ r: 5, onClick: () => setTable(true) }}
                isAnimationActive={false}
              />
              <Line
                name="Diastolic"
                dataKey="diastolic"
                stroke="var(--group-three)"
                strokeWidth={2}
                dot={{ r: 3 }}
                activeDot={{ r: 5, onClick: () => setTable(true) }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="py-14 text-center text-xs text-muted-foreground">
          No blood pressure in this period
        </p>
      )}
      <p className="mt-2 text-[10px] text-muted-foreground">
        Lowest systolic and lowest diastolic per day. Light band: &lt; 140/90 measure target ·
        darker band: &lt; 130/80 guideline goal (dashed lines: diastolic 90 and 80).
      </p>
      {table && (
        <Modal title="Blood pressure · Recorded values" onClose={() => setTable(false)}>
          <table className="patient-table mt-6">
            <thead>
              <tr>
                <th>Date</th>
                <th>Representative BP</th>
                <th>Readings</th>
              </tr>
            </thead>
            <tbody>
              {values.map((v) => (
                <tr key={v.date}>
                  <td>{v.date}</td>
                  <td>
                    {v.systolic} / {v.diastolic} mmHg
                  </td>
                  <td>{v.readings}</td>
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
