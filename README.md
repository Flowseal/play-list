#

### Dev
```
docker-compose --env-file backend/.env -f docker-compose.yml -f docker-compose.dev.yml up --build
```

### Prod
```
docker compose --env-file backend/.env up --build -d
```