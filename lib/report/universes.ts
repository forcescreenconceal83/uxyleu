// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// The ROIC universes of step 8's second criterion: dated snapshots written once by
// scripts/roic-quintiles.script.ts (SEC XBRL frames), one per calendar year.

import q2014 from "../../data/market/roic-quintiles-2014.json";
import q2015 from "../../data/market/roic-quintiles-2015.json";
import q2023 from "../../data/market/roic-quintiles-2023.json";
import q2024 from "../../data/market/roic-quintiles-2024.json";
import q2025 from "../../data/market/roic-quintiles-2025.json";
import type { QuintileFile } from "./quintiles";

export const QUINTILE_FILES = [q2014, q2015, q2023, q2024, q2025] as unknown as QuintileFile[];
