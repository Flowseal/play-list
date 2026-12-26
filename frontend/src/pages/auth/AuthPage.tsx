import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { API_BASE_URL } from "@/lib/api";
import { useStoreValue } from "@/hooks/useStoreValue";
import { rootStore } from "@/stores/root-store";
import { useEffect } from "react";

const formatProviderName = (name: string): string =>
  name.length > 0 ? `${name[0].toUpperCase()}${name.slice(1)}` : name;

export function AuthPage() {
  const providers = useStoreValue(() => rootStore.sessionStore.providers);
  const isLoading = useStoreValue(() => rootStore.sessionStore.isProvidersLoading);
  const error = useStoreValue(() => rootStore.sessionStore.error);

  useEffect(() => {
    void rootStore.sessionStore.loadProviders();
  }, []);

  return (
    <section className="mx-auto max-w-xl space-y-6 text-center">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold md:text-3xl">Вход</h1>
      </div>

      {error ? <p className="text-destructive text-sm">{error}</p> : null}

      <div className="flex justify-center">
        <div className="grid w-fit gap-3">
          {isLoading && !providers.length ? (
            <>
              <Skeleton className="h-12 w-72" />
              <Skeleton className="h-12 w-72" />
            </>
          ) : !providers.length && !error ? (
            <p className="text-muted-foreground">Сейчас нет доступных способов входа.</p>
          ) : (
            providers.map((provider) => (
              <Button
                key={provider.name}
                variant="secondary"
                className="h-12 justify-center px-6 text-base"
                onClick={() => window.location.assign(`${API_BASE_URL}/auth/${provider.name}`)}
              >
                {provider.image_url ? (
                  <img src={provider.image_url} alt="" className="size-4 rounded-full" aria-hidden />
                ) : null}
                Войти через {formatProviderName(provider.name)}
              </Button>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
