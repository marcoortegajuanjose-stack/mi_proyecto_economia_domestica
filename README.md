# Mi Economía Doméstica

Aplicación web multiusuario para organizar gastos e ingresos domésticos, diseñada con un panel circular de categorías y gráfico de anillo conectado a **Supabase (PostgreSQL + Auth + RLS)**.

## 1. Probar en local ahora mismo (Modo Demo)

No necesitas instalar Node.js. Solo abre una terminal en la carpeta del proyecto y ejecuta:

```bash
python -m http.server 5500
```

Luego abre en tu navegador: `http://localhost:5500`

> Sin configurar Supabase, la app arranca en **Modo Demo local** (guardando datos de ejemplo en tu navegador) para que puedas probar todas las pantallas al instante.

---

## 2. Conectar con tu base de datos en Supabase

1. Crea un proyecto gratuito en [Supabase](https://supabase.com/).
2. Ve a **SQL Editor → New Query**, copia todo el contenido de `supabase_schema.sql` y ejecútalo **una sola vez**.
3. Ve a **Project Settings → API** y copia:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **anon public key** (nunca uses la `service_role` en el frontend).
4. Puedes conectar de dos formas:
   - **Para probar tú solo:** pulsa el botón **Conectar Supabase** (o el icono de ajustes arriba a la derecha) dentro de la app y pega URL + Anon Key.
   - **Para compartir con otros usuarios:** pega esos dos valores en el archivo `config.js`.

---

## 3. Subir a GitHub y compartir con otros usuarios (GitHub Pages)

1. Guarda tus cambios en Git y súbelos a GitHub:
   ```bash
   git add .
   git commit -m "feat: add web app UI connected to Supabase"
   git push
   ```
2. En tu repositorio de GitHub ve a **Settings → Pages**:
   - En **Source**, elige `Deploy from a branch`.
   - Selecciona la rama `main` y carpeta `/ (root)`, y pulsa **Save**.
3. Copia la URL pública que te da GitHub Pages (por ejemplo `https://tu-usuario.github.io/mi_proyecto_economia_domestica/`).
4. En **Supabase → Authentication → URL Configuration**, añade esa URL en **Site URL** y en **Redirect URLs**.

¡Listo! Cualquier persona a la que le envíes el enlace podrá registrarse con su propio correo y gestionar sus gastos de forma privada gracias a las políticas **Row Level Security (RLS)** de `supabase_schema.sql`.
