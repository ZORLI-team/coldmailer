/** `?stage=`: only the people or companies at any of these stages (CR-204). */
import { z } from "@hono/zod-openapi";
import { or, placeIsAt, type SQL } from "@ce/db";
import { anyWhere } from "../../http/lists/index.ts";

export const atStage = <Stage extends string>(
  place: SQL<string>,
  stages: readonly Stage[],
  description: string,
) =>
  anyWhere(z.enum(stages), description, (given) =>
    or(...given.map((stage) => placeIsAt(place, stage))),
  );
