import app from "./app";
import { getJwtSecret } from "./auth/jwt";

// Fail at startup instead of on the first login when the signing secret is missing or too short.
getJwtSecret();

const PORT = Number(process.env.PORT ?? 3000);

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
