// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// SIC code → Damodaran industry (US "Betas by Sector"), for the industry beta of step 5
// (docs/decisions.md, "Step 5"). A code table, most specific rule first: a rule names one
// industry when the SIC fits it, or several candidates when the SIC spans industries
// (the desk shows "Needs choice" and the analyst picks one, journaled). A SIC with no rule
// is a choice too. Pure, unit-tested.

export type IndustryMapping =
  | { status: "mapped"; industry: string; rationale: string }
  | { status: "needs_choice"; candidates: string[]; rationale: string };

interface Rule {
  from: number;
  to: number;
  /** One industry: mapped. Several: the analyst chooses. */
  industries: string[];
  sic: string;
}

const r = (from: number, to: number, sic: string, ...industries: string[]): Rule => ({ from, to, sic, industries });

/** Checked in order: 4-digit rules before the ranges that contain them. */
export const SIC_RULES: Rule[] = [
  // Technology
  r(3674, 3674, "Semiconductors & related devices", "Semiconductor"),
  r(3559, 3559, "Special industry machinery (incl. semiconductor equipment)", "Semiconductor Equip", "Machinery"),
  r(3570, 3579, "Computer & office equipment", "Computers/Peripherals"),
  r(3661, 3669, "Telephone & communications equipment", "Telecom. Equipment"),
  r(3651, 3652, "Household audio & video equipment", "Electronics (Consumer & Office)"),
  r(3670, 3679, "Electronic components", "Electronics (General)", "Semiconductor"),
  r(3825, 3829, "Measuring & testing instruments", "Electronics (General)", "Healthcare Products"),
  r(7371, 7371, "Computer programming services", "Computer Services", "Software (System & Application)"),
  r(7372, 7372, "Prepackaged software", "Software (System & Application)"),
  r(7373, 7373, "Computer integrated systems design", "Computer Services"),
  r(7374, 7374, "Computer processing & data preparation", "Information Services", "Software (Internet)", "Computer Services"),
  r(7370, 7379, "Computer services (various)", "Computer Services", "Software (System & Application)", "Software (Internet)"),
  r(4813, 4813, "Telephone communications (no radiotelephone)", "Telecom. Services"),
  r(4812, 4812, "Radiotelephone communications", "Telecom (Wireless)"),
  r(4841, 4841, "Cable & other pay television", "Cable TV"),
  r(4830, 4839, "Radio & television broadcasting", "Broadcasting"),
  r(4899, 4899, "Communications services", "Telecom. Services"),
  // Health
  r(2834, 2834, "Pharmaceutical preparations", "Drugs (Pharmaceutical)"),
  r(2835, 2836, "Diagnostics & biological products", "Drugs (Biotechnology)"),
  r(2833, 2833, "Medicinal chemicals", "Drugs (Pharmaceutical)"),
  r(3841, 3851, "Medical instruments & supplies", "Healthcare Products"),
  r(8000, 8099, "Health services", "Hospitals/Healthcare Facilities", "Healthcare Support Services"),
  r(8731, 8731, "Commercial physical & biological research", "Drugs (Biotechnology)"),
  // Consumer
  r(5810, 5813, "Eating & drinking places", "Restaurant/Dining"),
  r(2080, 2080, "Beverages", "Beverage (Soft)", "Beverage (Alcoholic)"),
  r(2082, 2085, "Malt, wine & distilled beverages", "Beverage (Alcoholic)"),
  r(2086, 2087, "Soft drinks & flavourings", "Beverage (Soft)"),
  r(2000, 2079, "Food & kindred products", "Food Processing"),
  r(2090, 2099, "Miscellaneous food preparations", "Food Processing"),
  r(2100, 2199, "Tobacco products", "Tobacco"),
  r(2200, 2399, "Textiles & apparel", "Apparel"),
  r(3140, 3149, "Footwear", "Shoe"),
  r(2840, 2844, "Soap, detergents, perfumes & cosmetics", "Household Products"),
  r(2510, 2599, "Furniture & fixtures", "Furn/Home Furnishings"),
  r(3630, 3639, "Household appliances", "Electronics (Consumer & Office)", "Furn/Home Furnishings"),
  r(3940, 3949, "Toys & sporting goods", "Recreation"),
  r(7900, 7999, "Amusement & recreation services", "Recreation", "Entertainment"),
  r(7011, 7011, "Hotels & motels", "Hotel/Gaming"),
  r(7810, 7829, "Motion pictures", "Entertainment"),
  r(2710, 2799, "Printing & publishing", "Publishing & Newspapers"),
  r(8200, 8299, "Educational services", "Education"),
  // Retail & wholesale
  r(5961, 5961, "Catalog & mail-order houses", "Retail (General)", "Retail (Special Lines)"),
  r(5411, 5499, "Food stores", "Retail (Grocery and Food)"),
  r(5200, 5299, "Building materials & garden supply", "Retail (Building Supply)"),
  r(5500, 5599, "Auto dealers & gasoline stations", "Retail (Automotive)"),
  r(5300, 5399, "General merchandise stores", "Retail (General)"),
  r(5600, 5999, "Specialty retail", "Retail (Special Lines)"),
  r(5140, 5149, "Groceries wholesale", "Food Wholesalers"),
  r(5000, 5199, "Wholesale trade", "Retail (Distributors)"),
  // Industrial
  r(3711, 3711, "Motor vehicles & car bodies", "Auto & Truck"),
  r(3714, 3714, "Motor vehicle parts", "Auto Parts"),
  r(3713, 3716, "Trucks, buses & motor homes", "Auto & Truck"),
  r(3720, 3729, "Aircraft & parts", "Aerospace/Defense"),
  r(3760, 3769, "Guided missiles & space vehicles", "Aerospace/Defense"),
  r(3730, 3732, "Ship & boat building", "Shipbuilding & Marine"),
  r(3740, 3743, "Railroad equipment", "Machinery"),
  r(3500, 3569, "Industrial machinery", "Machinery"),
  r(3580, 3599, "Industrial machinery (other)", "Machinery"),
  r(3600, 3629, "Electrical equipment", "Electrical Equipment"),
  r(3640, 3649, "Lighting & wiring equipment", "Electrical Equipment"),
  r(3690, 3699, "Miscellaneous electrical equipment", "Electrical Equipment"),
  r(3810, 3824, "Navigation & control instruments", "Aerospace/Defense", "Electronics (General)"),
  r(3000, 3099, "Rubber & plastics products", "Rubber& Tires", "Chemical (Specialty)"),
  r(2800, 2829, "Industrial chemicals & plastics", "Chemical (Basic)", "Chemical (Diversified)"),
  r(2850, 2899, "Paints & other chemicals", "Chemical (Specialty)"),
  r(2600, 2699, "Paper & allied products", "Paper/Forest Products", "Packaging & Container"),
  r(2400, 2499, "Lumber & wood products", "Paper/Forest Products"),
  r(3410, 3412, "Metal cans & containers", "Packaging & Container"),
  r(3310, 3329, "Steel works & foundries", "Steel"),
  r(3330, 3399, "Non-ferrous metals", "Metals & Mining"),
  r(3200, 3299, "Stone, clay, glass & concrete", "Building Materials", "Construction Supplies"),
  r(1531, 1531, "Operative builders", "Homebuilding"),
  r(1500, 1799, "Construction", "Engineering/Construction", "Homebuilding"),
  // Energy, mining, utilities
  r(1311, 1311, "Crude petroleum & natural gas", "Oil/Gas (Production and Exploration)"),
  r(1381, 1389, "Oil & gas field services", "Oilfield Svcs/Equip."),
  r(2911, 2911, "Petroleum refining", "Oil/Gas (Integrated)"),
  r(1220, 1241, "Coal mining", "Coal & Related Energy"),
  r(1040, 1044, "Gold & silver ores", "Precious Metals"),
  r(1000, 1499, "Metal & mineral mining", "Metals & Mining"),
  r(4920, 4925, "Natural gas transmission & distribution", "Oil/Gas Distribution"),
  r(4911, 4911, "Electric services", "Power", "Utility (General)"),
  r(4930, 4939, "Combination utilities", "Utility (General)"),
  r(4940, 4949, "Water supply", "Utility (Water)"),
  r(4950, 4959, "Sanitary services", "Environmental & Waste Services"),
  // Transport
  r(4011, 4013, "Railroads", "Transportation (Railroads)"),
  r(4210, 4231, "Trucking & warehousing", "Trucking"),
  r(4512, 4522, "Air transportation", "Air Transport"),
  r(4400, 4499, "Water transportation", "Shipbuilding & Marine", "Transportation"),
  r(4700, 4799, "Transportation services", "Transportation"),
  // Services
  r(7310, 7319, "Advertising", "Advertising"),
  r(7320, 7389, "Business services", "Business & Consumer Services"),
  r(8700, 8799, "Engineering, accounting & management services", "Business & Consumer Services", "Engineering/Construction"),
  r(100, 999, "Agriculture, forestry & fishing", "Farming/Agriculture"),
  // Financial (Footnote shows its bank / insurer banner in every step)
  r(6020, 6029, "Commercial banks", "Banks (Regional)", "Bank (Money Center)"),
  r(6030, 6199, "Savings institutions & credit", "Banks (Regional)", "Financial Svcs. (Non-bank & Insurance)"),
  r(6200, 6299, "Security brokers & dealers", "Brokerage & Investment Banking", "Investments & Asset Management"),
  r(6311, 6311, "Life insurance", "Insurance (Life)"),
  r(6331, 6331, "Fire, marine & casualty insurance", "Insurance (Prop/Cas.)"),
  r(6300, 6499, "Insurance", "Insurance (General)", "Insurance (Life)", "Insurance (Prop/Cas.)"),
  r(6798, 6798, "Real estate investment trusts", "R.E.I.T."),
  r(6500, 6599, "Real estate", "Real Estate (Operations & Services)", "Real Estate (Development)", "Real Estate (General/Diversified)"),
];

/** The Damodaran industry for a SIC code, or the candidates to choose from. */
export function industryForSic(sic: string | number | null | undefined): IndustryMapping {
  const n = Number(sic);
  if (sic === null || sic === undefined || sic === "" || !Number.isInteger(n)) return { status: "needs_choice", candidates: [], rationale: "No SIC code in the SEC submissions: choose the industry." };
  const rule = SIC_RULES.find((x) => n >= x.from && n <= x.to);
  if (!rule) return { status: "needs_choice", candidates: [], rationale: `SIC ${n} has no entry in the code table: choose the industry.` };
  if (rule.industries.length === 1) return { status: "mapped", industry: rule.industries[0], rationale: `SIC ${n} (${rule.sic}) → ${rule.industries[0]}` };
  return { status: "needs_choice", candidates: rule.industries, rationale: `SIC ${n} (${rule.sic}) spans several Damodaran industries: choose one.` };
}
