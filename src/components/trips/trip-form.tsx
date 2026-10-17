"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export function CreateTripForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    const form = new FormData(event.currentTarget);
    try {
      const description = String(form.get("description") ?? "").trim();
      const response = await fetch("/api/v1/trips", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          destination: form.get("destination"),
          startDate: form.get("startDate"),
          endDate: form.get("endDate"),
          description: description || null,
          currency: form.get("currency"),
        }),
      });
      const payload = (await response.json()) as { id?: string; error?: { message?: string } };
      if (!response.ok || !payload.id)
        throw new Error(payload.error?.message ?? "Could not create this trip. Please try again.");
      router.push(`/trips/${payload.id}`);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not create this trip. Please try again.",
      );
      setPending(false);
    }
  }

  const fieldClass = "grid gap-2 text-sm font-semibold";
  return (
    <Card className="mx-auto max-w-2xl" padding="lg">
      <form className="grid gap-5" onSubmit={onSubmit}>
        <label className={fieldClass}>
          Trip name
          <Input name="name" required placeholder="For example: A weekend in Da Lat" />
        </label>
        <label className={fieldClass}>
          Destination
          <Input name="destination" required placeholder="For example: Da Lat" />
        </label>
        <div className="grid gap-5 sm:grid-cols-2">
          <label className={fieldClass}>
            Start date
            <Input name="startDate" type="date" required />
          </label>
          <label className={fieldClass}>
            End date
            <Input name="endDate" type="date" required />
          </label>
        </div>
        <label className={fieldClass}>
          Description <span className="font-normal text-muted-foreground">(optional)</span>
          <textarea
            name="description"
            rows={4}
            className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm outline-none hover:border-primary/35 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/25"
          />
        </label>
        <label className={fieldClass}>
          Currency
          <select
            name="currency"
            defaultValue="VND"
            className="h-10 rounded-control border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
          >
            <option value="VND">VND</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="JPY">JPY</option>
            <option value="KRW">KRW</option>
          </select>
        </label>
        {error ? (
          <p
            role="alert"
            className="rounded-control border border-coral/40 bg-coral-soft px-3 py-2 text-sm"
          >
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={() => router.push("/trips")}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Creating…" : "Create trip"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
