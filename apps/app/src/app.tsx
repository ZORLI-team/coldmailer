/** The app's providers, outermost first: React Query, the theme, then start-up. */
import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Bootstrap } from "./components/app/bootstrap.tsx";
import { StartBoundary } from "./components/app/start-boundary.tsx";
import { createQueryClient } from "./lib/query-client.ts";
import { ThemeProvider } from "./lib/theme.tsx";

export function App() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <StartBoundary>
          <Bootstrap />
        </StartBoundary>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
