/** Mounts the router once, then keeps its context (API, deployment, session) current. */
import { RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import { createAppRouter, type RouterContext } from "../../lib/router.ts";

export function AppRouter({ context }: { context: RouterContext }) {
  const [router] = useState(() => createAppRouter(context));
  return <RouterProvider router={router} context={context} />;
}
