/**
 * @ce/ui's ways to show many things at once (CR-206): charts, the board and
 * the timeline. Import them from `@ce/ui/views`, not from `@ce/ui`, so they
 * load with the screens that use them (see ../patterns/index.ts).
 */
export * from "../components/board.tsx";
export * from "../components/chart.tsx";
export * from "../components/timeline.tsx";
