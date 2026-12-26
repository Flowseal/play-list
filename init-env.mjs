import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const path = "backend/.env";
if (!existsSync(path)) {
  const local = readFileSync("backend/.env.example", "utf8")
    .replace(/^JWT_SECRET_KEY\s*=.*$/m, `JWT_SECRET_KEY=${randomBytes(32).toString("hex")}`)
    .replace(/^MONGO_ROOT_PASSWORD\s*=.*$/m, `MONGO_ROOT_PASSWORD=${randomBytes(24).toString("hex")}`);
  writeFileSync(path, local, { flag: "wx", mode: 0o600 });
  console.log("Создан backend/.env с локальными настройками.");
}
