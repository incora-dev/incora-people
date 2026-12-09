"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useI18n } from "@/components/LocaleProvider";

/** Every day of `month` (YYYY-MM) with its tracked hours; days without time are 0. */
export function dailyHours(
  month: string,
  daily: { day: string; minutes: number }[],
) {
  const [year, value] = month.split("-").map(Number);
  const length = new Date(Date.UTC(year, value, 0)).getUTCDate();
  const byDay = new Map(daily.map((row) => [row.day, row.minutes]));
  return Array.from({ length }, (_, index) => {
    const day = `${month}-${String(index + 1).padStart(2, "0")}`;
    return { day, hours: Number(((byDay.get(day) ?? 0) / 60).toFixed(1)) };
  });
}

export function ProjectHoursChart({
  month,
  monthLabel,
  daily,
}: {
  month: string;
  monthLabel: string;
  daily: { day: string; minutes: number }[];
}) {
  const { t, locale } = useI18n();
  const dateFormat = new Intl.DateTimeFormat(
    locale === "uk" ? "uk-UA" : "en-GB",
    { day: "numeric", month: "long", timeZone: "UTC" },
  );
  return (
    <section className="panel flex min-w-0 flex-col gap-3 p-5">
      <p className="flex flex-wrap justify-between gap-x-2 font-medium">
        {t("Tracked hours by day")}
        <span className="capitalize text-(--muted)">{monthLabel}</span>
      </p>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={dailyHours(month, daily)}
            margin={{ top: 8, right: 8, bottom: 0, left: -24 }}
          >
            <CartesianGrid vertical={false} stroke="var(--neutral-bg)" />
            <XAxis
              dataKey="day"
              tick={false}
              tickLine={false}
              axisLine={{ stroke: "var(--neutral-bg)" }}
              label={{ value: monthLabel, position: "insideBottom" }}
              height={28}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              fontSize={12}
            />
            <Tooltip
              separator=": "
              labelFormatter={(day) =>
                dateFormat.format(new Date(`${day}T00:00:00Z`))
              }
              formatter={(value) => [`${value} ${t("h")}`, t("Tracked time")]}
            />
            <Area
              type="linear"
              dataKey="hours"
              stroke="var(--incora-yellow)"
              strokeWidth={2}
              fill="var(--incora-yellow)"
              fillOpacity={0.2}
              dot={{ r: 3, fill: "var(--incora-yellow)", strokeWidth: 0 }}
              activeDot={{ r: 5 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
