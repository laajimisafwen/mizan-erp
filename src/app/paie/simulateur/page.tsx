import { PageHeader } from "@/components/ui";
import { PayrollSimulator } from "@/components/payroll-simulator";
export const metadata = { title: "Simulateur de salaire" };
export default function Page() {
  return (<><PageHeader title="Simulateur brut ↔ net" subtitle="Calcul instantané selon la législation tunisienne en vigueur (IRPP LF 2025, CSS, CNSS)" /><PayrollSimulator /></>);
}
