import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const updates = [
  {
    title: "Переход на новый стек фронтенда",
    description: "Роутинг на react-router, состояние на mobx, UI на shadcn.",
    type: "frontend",
  },
  {
    title: "Добавлены разделы Списки и Друзья",
    description: "База для интеграции с /lists/*, /profiles/* и /follows/*.",
    type: "product",
  },
  {
    title: "Поддержка тем",
    description: "Системная, светлая и тёмная тема с переключением из левой панели.",
    type: "ux",
  },
];

export function HomePage() {
  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold md:text-3xl">Главная</h1>
        <p className="text-muted-foreground">
          Здесь будут публиковаться обновления платформы и изменения функционала.
        </p>
      </div>

      <div className="grid gap-4">
        {updates.map((update) => (
          <Card key={update.title}>
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <CardTitle>{update.title}</CardTitle>
                <Badge variant="secondary">{update.type}</Badge>
              </div>
              <CardDescription>Обновление сайта</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-6">{update.description}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
