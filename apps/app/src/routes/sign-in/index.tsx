/**
 * `/sign-in` (AC-F015-3): where a signed-out visitor is sent, with the page
 * they asked for in `redirect`, and where BuildBase's hosted page sends them
 * back with a one-time code that the provider swaps through the API.
 */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { SignInCard } from "./components/sign-in-card.tsx";

const searchSchema = z.object({ redirect: z.string().optional().catch(undefined) });

export const Route = createFileRoute("/sign-in/")({
  validateSearch: searchSchema,
  component: SignInScreen,
});

function SignInScreen() {
  const { redirect } = Route.useSearch();
  return <SignInCard redirect={redirect} />;
}
