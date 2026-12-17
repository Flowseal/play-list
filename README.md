# play-list

Создание личного или shared списка Steam игр и сборок с Curseforge. Тонкая настройка прав у каждого вашего списка, уведомления, настраиваемые провайдеры для аунтентификации и ссылка для приглашения друзей.

<img width="1316" height="1142" alt="image" src="https://github.com/user-attachments/assets/59db44bd-1b1c-4577-aeaa-961fb9f99381" />

## Build

### Dev
```
docker-compose --env-file backend/.env -f docker-compose.yml -f docker-compose.dev.yml up --build
```

### Prod
```
docker compose --env-file backend/.env up --build -d
```

#### Nginx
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
