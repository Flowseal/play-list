# play-list

Личные и совместные списки игр Steam и сборок Minecraft с CurseForge. Можно настроить доступ, пригласить друзей по ссылке и получать уведомления.

## Запуск

**Pre-Requisites**: `Docker Compose`, `npm`  
Устанавливать зависимости через `npm install` не нужно

- `npm run dev` локальный dev запуск: Frontend http://localhost:5173, API  http://localhost:8000.
- `npm start` собирает и запускает продакшен в фоне. По умолчанию http://localhost:8080.
- `npm stop` останавливает контейнеры с сохранением данных MongoDB.

При первом запуске `npm run dev` или `npm start` создаёт `backend/.env` со случайными ключом JWT и паролем MongoDB. Оба режима по умолчанию используют один том MongoDB.

## Конфигурация

Для загрузки сборок укажите `CURSEFORGE_API_KEY` в `backend/.env`.  
Для входа подключите Discord или Twitch через этот же файл либо настройте провайдера в MongoDB.  
Redirect для OAuth2: `https://DOMAIN/api/auth/callback` (для локального запуска `http://localhost:8000/auth/callback`)

Перед первым запуском продакшена подготовьте `backend/.env` по примеру `backend/.env.example`. Задайте уникальные `JWT_SECRET_KEY` и `MONGO_ROOT_PASSWORD`, домен `DOMAIN` и публичный URL API `VITE_BACKEND_URL` без завершающего слеша.

## Пример Nginx

```nginx
server {
    server_name example.com;
    listen 80;

    location /api/ {
        proxy_pass http://192.168.0.166:8000/;
        proxy_connect_timeout 300;
        proxy_set_header Connection "upgrade";
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header X-Forwarded-for $remote_addr;
    }

    location / {
        proxy_pass http://192.168.0.166:8080;
        proxy_connect_timeout 300;
        proxy_set_header Connection "upgrade";
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header X-Forwarded-for $remote_addr;
    }
}
```
