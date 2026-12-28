import {
  Banknote,
  Building2,
  Coins,
  CreditCard,
  Smartphone,
  Wallet as WalletIcon,
} from "lucide-react";

export function WalletTypeIcon({
  type,
  className = "w-3.5 h-3.5 stroke-[1.4]",
}: {
  type: string;
  className?: string;
}) {
  switch (type) {
    case "cash":
      return <Banknote className={className} />;
    case "ewallet":
      return <Smartphone className={className} />;
    case "bank":
      return <Building2 className={className} />;
    case "card":
      return <CreditCard className={className} />;
    case "crypto":
      return <Coins className={className} />;
    default:
      return <WalletIcon className={className} />;
  }
}
