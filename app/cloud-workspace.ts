"use client";

import { useEffect, useState } from "react";
import { emptyWorkspace, parseWorkspace } from "../lib/tracker";
import type { Workspace } from "../lib/tracker";

type Row = { revision: number; workspace: Workspace | null };

async function read(): Promise<Row> {
  const response = await fetch("/api/workspace", { cache: "no-store" });
  if (!response.ok) throw new Error("Workspace unavailable");
  const row = await response.json() as Row;
  const workspace = row.workspace && parseWorkspace(JSON.stringify(row.workspace));
  if (row.workspace && !workspace) throw new Error("Workspace could not be decoded");
  return { revision: row.revision, workspace };
}

export function useCloudWorkspace(connected: boolean) {
  const [row, setRow] = useState<Row | null>(null);
  const [error, setError] = useState(false);

  function receive(incoming: Row) {
    setRow(current => !current || incoming.revision >= current.revision ? incoming : current);
    setError(false);
  }

  useEffect(() => {
    if (!connected) return;
    let active = true;
    async function refresh() {
      try {
        const incoming = await read();
        if (active) receive(incoming);
      } catch {
        if (active) setError(true);
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [connected]);

  async function commit(update: (current: Workspace) => Workspace | null) {
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const current = await read();
        const workspace = update(current.workspace ?? emptyWorkspace());
        if (!workspace || !parseWorkspace(JSON.stringify(workspace))) return false;
        const response = await fetch("/api/workspace", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ revision: current.revision, workspace }),
        });
        if (response.status === 409) continue;
        if (!response.ok) return false;
        receive(await response.json());
        return true;
      }
    } catch {
      setError(true);
    }
    return false;
  }

  return { row, error, commit, read };
}
