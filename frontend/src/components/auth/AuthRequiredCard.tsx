import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RoutePath } from "@/routes";
import { useNavigate } from "react-router";

type AuthRequiredCardProps = {
  title?: string;
  description?: string;
  buttonLabel?: string;
};

export function AuthRequiredCard({
  title = "Требуется авторизация",
  description = "Авторизуйтесь, чтобы получить доступ к этому разделу.",
  buttonLabel = "Перейти к авторизации",
}: AuthRequiredCardProps) {
  const navigate = useNavigate();

  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={() => navigate(RoutePath.Auth)}>{buttonLabel}</Button>
      </CardContent>
    </Card>
  );
}
