/**
 * `/dev/gallery`: every @ce/ui component in both themes (T-017 step 6), in
 * development builds only. A production build leaves the gallery out and
 * answers this path as not found.
 */
import { createFileRoute, notFound } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { LoadingScreen } from "../../components/app/loading-screen.tsx";

const Gallery = import.meta.env.DEV
  ? lazy(() => import("@ce/ui/gallery").then((module) => ({ default: module.Gallery })))
  : null;

export const Route = createFileRoute("/dev/gallery")({
  beforeLoad: () => {
    if (Gallery === null) notFound({ throw: true });
  },
  component: GalleryRoute,
});

function GalleryRoute() {
  if (Gallery === null) return null;
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Gallery />
    </Suspense>
  );
}
