import Link from "next/link";
import { ArrowLeft, CornerDownRight, HardHat } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

export function ModulePreview({
  title,
  phase,
  summary,
  planned,
  nextUp,
}: {
  title: string;
  phase: number;
  summary: string;
  planned: string[];
  nextUp?: string;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <Card>
        <CardHeader className="gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">
              <HardHat className="size-3" /> Dijadwalkan Tahap {phase}
            </Badge>
            <Badge variant="outline">Belum aktif</Badge>
          </div>
          <CardTitle className="mt-1 text-lg">{title}</CardTitle>
          <CardDescription className="leading-relaxed">{summary}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
              Yang akan dibangun pada tahap ini
            </p>
            <ul className="space-y-2">
              {planned.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[13px] text-navy-800">
                  <CornerDownRight className="mt-0.5 size-3.5 shrink-0 text-teal" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {nextUp ? (
            <div className="rounded-lg border border-line bg-canvas/70 p-3 text-[12px] leading-relaxed text-muted">
              <span className="font-medium text-navy-900">Tahap berikutnya: </span>
              {nextUp}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Link href="/dashboard" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <ArrowLeft /> Kembali ke dashboard
            </Link>
            <span className="self-center text-[11px] text-muted">
              Halaman ini sengaja tidak menampilkan data palsu.
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
