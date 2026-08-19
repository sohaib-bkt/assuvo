"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Lead, LeadStatus } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const STATUS_OPTIONS: LeadStatus[] = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "REJECTED",
  "HUMAN_REVIEW",
];

function statusVariant(status: LeadStatus) {
  switch (status) {
    case "NEW":
      return "secondary" as const;
    case "CONTACTED":
      return "default" as const;
    case "QUALIFIED":
      return "default" as const;
    case "REJECTED":
      return "destructive" as const;
    default:
      return "outline" as const;
  }
}

export function LeadsTable() {
  const queryClient = useQueryClient();

  const { data: leads, isLoading } = useQuery({
    queryKey: ["leads"],
    queryFn: () => api.get<Lead[]>("/leads"),
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: LeadStatus }) =>
      api.patch<Lead>(`/leads/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["leads"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  }

  if (!leads || leads.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          No leads yet. Your inbound webhook will start filling this list.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">Leads</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Contact</th>
                <th className="py-2 pr-4 font-medium">Insurance</th>
                <th className="py-2 pr-4 font-medium">Source</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 font-medium">Created</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((lead) => (
                <tr key={lead.id} className="border-b last:border-0">
                  <td className="py-2 pr-4">
                    <div className="font-medium">
                      {[lead.firstName, lead.lastName].filter(Boolean).join(" ") || "—"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {lead.email ?? lead.phone ?? lead.id.slice(0, 8)}
                    </div>
                  </td>
                  <td className="py-2 pr-4">{lead.insuranceType ?? "—"}</td>
                  <td className="py-2 pr-4">{lead.source}</td>
                  <td className="py-2 pr-4">
                    <Badge variant={statusVariant(lead.status)}>{lead.status}</Badge>
                  </td>
                  <td className="py-2 pr-4 text-muted-foreground">
                    {new Date(lead.createdAt).toLocaleDateString()}
                  </td>
                  <td className="py-2">
                    <select
                      className="rounded-md border bg-transparent px-2 py-1 text-xs"
                      defaultValue={lead.status}
                      onChange={(event) =>
                        updateStatus.mutate({ id: lead.id, status: event.target.value as LeadStatus })
                      }
                    >
                      {STATUS_OPTIONS.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function DashboardStats({ leads }: { leads: Lead[] | undefined }) {
  const counts = {
    total: leads?.length ?? 0,
    qualified: leads?.filter((l) => l.status === "QUALIFIED").length ?? 0,
    new: leads?.filter((l) => l.status === "NEW").length ?? 0,
  };

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium text-muted-foreground">Leads</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-3xl font-semibold">{counts.total}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium text-muted-foreground">New</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-3xl font-semibold">{counts.new}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium text-muted-foreground">Qualified</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-3xl font-semibold">{counts.qualified}</p>
        </CardContent>
      </Card>
    </div>
  );
}