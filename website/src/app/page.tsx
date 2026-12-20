/**
 * The only page: the ABC player with all tunes of the tunes folder.
 *
 * @module
 */
import type { ReactElement } from "react";
import { ScorePlayer } from "@/components/score-player";
import { loadTunes } from "@/lib/tune-files";

export default function HomePage(): ReactElement {
  return <ScorePlayer tunes={loadTunes()} />;
}
