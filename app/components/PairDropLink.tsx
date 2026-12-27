/** PairDrop met deux appareils en relation directe, sans compte. */
export default function PairDropLink({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <a href="https://pairdrop.net/" target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}
