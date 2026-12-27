"use client";
import DebtorPanel from "@/components/DebtorPanel";
import { updateDebtorAction } from "../actions";

type Props = Omit<React.ComponentProps<typeof DebtorPanel>, "onSave"> & { debtorId: string };

export default function DebtorTools({ debtorId, ...panel }: Props) {
  return <DebtorPanel {...panel} onSave={(details) => updateDebtorAction(debtorId, details)} />;
}
