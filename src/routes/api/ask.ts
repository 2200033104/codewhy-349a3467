import { createFileRoute } from "@tanstack/react-router";
import { handleAsk } from "@/lib/chat.server";

export const Route = createFileRoute("/api/ask")({
  server: {
    handlers: {
      POST: ({ request }) => handleAsk(request),
    },
  },
});
