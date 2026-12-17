"use client";

import type { ReactNode } from "react";
import { useState } from "react";

import { Tabs } from "@/components/ui/Tabs";

export type EmployeeProfileTab = {
  id: string;
  label: string;
  content: ReactNode;
};

export function EmployeeProfileTabs({
  tabs,
  ariaLabel,
  initialTabId,
}: {
  tabs: EmployeeProfileTab[];
  ariaLabel: string;
  initialTabId?: string;
}) {
  const [activeId, setActiveId] = useState(initialTabId ?? tabs[0]?.id ?? "");
  const active = tabs.find((tab) => tab.id === activeId) ?? tabs[0];
  if (!active) return null;

  return (
    <section className="employee-profile-workspace">
      <Tabs
        className="profile-section-navigation"
        ariaLabel={ariaLabel}
        value={active.id}
        onChange={setActiveId}
        items={tabs.map((tab) => ({
          value: tab.id,
          label: tab.label,
          id: `profile-tab-${tab.id}`,
          controls: `profile-panel-${tab.id}`,
        }))}
      />
      {tabs.map((tab) => (
        <div
          className="employee-profile-tab-content"
          id={`profile-panel-${tab.id}`}
          key={tab.id}
          role="tabpanel"
          aria-labelledby={`profile-tab-${tab.id}`}
          hidden={tab.id !== active.id}
        >
          {tab.content}
        </div>
      ))}
    </section>
  );
}
