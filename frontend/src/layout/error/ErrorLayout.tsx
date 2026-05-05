import { Link, useRouteError } from "react-router";

type RouteError = {
  status?: number;
  statusText?: string;
  message?: string;
};

export const ErrorLayout: React.FC = () => {
  const error = useRouteError() as RouteError;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold">Что-то пошло не так</h1>
      <p className="text-muted-foreground text-center">
        {error?.statusText ?? error?.message ?? "Неизвестная ошибка"}
      </p>
      <Link to="/" className="text-primary underline underline-offset-4">
        Вернуться на главную
      </Link>
    </main>
  );
};