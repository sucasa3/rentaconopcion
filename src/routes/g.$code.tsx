import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { resolveGiftLink } from "@/lib/homeowner-claim.functions";

export const Route = createFileRoute("/g/$code")({
  head: () => ({
    meta: [
      { title: "Your SuCasa Home Profile" },
      { name: "description", content: "Open the free Home Profile someone sent you." },
      { property: "og:title", content: "Your SuCasa Home Profile" },
      { property: "og:description", content: "Open the free Home Profile someone sent you." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: GiftLinkRedirect,
});

function GiftLinkRedirect() {
  const { code } = Route.useParams();
  const navigate = useNavigate();
  const resolve = useServerFn(resolveGiftLink);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let alive = true;
    void resolve({ data: { code } })
      .then((r) => {
        if (!alive) return;
        if (r.ok) void navigate({ to: "/claim", search: { t: r.token }, replace: true });
        else setMissing(true);
      })
      .catch(() => { if (alive) setMissing(true); });
    return () => { alive = false; };
  }, [code, navigate, resolve]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-sm text-center">
        {missing ? (
          <>
            <h1 className="text-xl font-semibold text-foreground">This link isn't available</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              It may have expired or been replaced. Ask the person who sent it for a new one.
            </p>
          </>
        ) : (
          <>
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" aria-hidden="true" />
            <p className="mt-3 text-sm text-muted-foreground">Opening your Home Profile…</p>
          </>
        )}
      </div>
    </div>
  );
}
