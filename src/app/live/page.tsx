
import { Dashboard } from '@/components/dashboard';

export default function LivePage() {
  // L'editionId pourrait venir de l'URL ou d'une config serveur
  const editionId = "1";

  return (
    <main className="flex min-h-screen flex-col items-center justify-start p-4 md:p-8">
      <div className="w-full max-w-7xl">
        <Dashboard editionId={editionId} />
      </div>
    </main>
  );
}
