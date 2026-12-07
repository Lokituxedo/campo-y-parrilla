import dotenv from 'dotenv';

// `dotenv/config` solo carga `.env`, pero el proyecto documenta `.env.local`.
// Se carga primero `.env.local` (precedencia) y luego `.env` como respaldo.
// Las variables inyectadas por la plataforma no se sobrescriben.
dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });
