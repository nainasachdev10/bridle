import { VAULTS } from "@/lib/chain";
import { VaultView } from "@/components/VaultView";

export function generateStaticParams() {
  return VAULTS.map((v) => ({ address: v.address }));
}

export default async function VaultPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const vault = VAULTS.find((v) => v.address.toLowerCase() === address.toLowerCase());
  if (!vault) return <div className="wrap"><p className="empty" style={{ marginTop: "var(--s8)" }}>No Bridle vault at this address. <a href="/#vaults">See all vaults</a>.</p></div>;
  return <VaultView address={vault.address} />;
}
