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
    title: "Сортировка и фильтр",
    description: "В списках появилась сортировка по дате добавления, количеству лайков и рейтингу. Добавлена возможность фильтровать по тегам (с режимами И и ИЛИ).",
    type: "13.05.2026",
  },
  {
    title: "Уведомления",
    description: "Добавлена система уведомлений. Авторизированные участники списка могут отправлять уведомления из коллекций для фолловеров и других участников списка (фолловерами считаются люди, отслеживающие создателя списка). Добавлен кружок с количеством непрочитанных уведомлений и новых элементов в списках.",
    type: "09.05.2026",
  },
  {
    title: "Региональные ограничения, оптимизации и стилизация",
    description: "Обход региональных ограничений и ускорение парсинга игр Steam. Добавлен фон для карточек игр (для уже добавленных картчоек он появится позднее).",
    type: "06.05.2026",
  },
  {
    title: "Релиз 🎉",
    description: "<Release />",
    type: "05.05.2026",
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
