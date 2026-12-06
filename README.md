# SpeedGear · Panel del negocio

App web para ver ventas, costos y rentabilidad de SpeedGear: panel con métricas, ventas de MercadoLibre y por fuera, planilla de productos y costos editable, calculadora de rentabilidad y carga de los Excel de MercadoLibre.

## Probar en tu computadora

```bash
npm install
npm run dev
```

Abrí http://localhost:3000. Sin configurar Supabase funciona en **modo local**: los datos quedan guardados en ese navegador.

## Publicar gratis (Vercel + Supabase)

1. **Supabase**: creá un proyecto, abrí *SQL Editor*, pegá `supabase/schema.sql` y tocá *Run*.
   En *Authentication → Users → Add user* creá tu usuario (email y contraseña).
   En *Authentication → Sign In / Providers* desactivá "Allow new users to sign up".
2. **Vercel**: importá este repositorio y cargá las variables de entorno:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   (están en Supabase → *Project Settings → API*).
3. Entrá al link de Vercel con tu usuario. La primera vez se cargan solos los productos, costos y gastos de tu Excel.

## Conectar MercadoLibre (ventas automáticas)

1. En [developers.mercadolibre.com.ar](https://developers.mercadolibre.com.ar/devcenter) → *Crear aplicación*.
   - **URI de redirect**: `https://speedgear-ox3r.vercel.app/api/ml/callback`
   - **Scopes**: lectura, `offline_access` (para que la conexión no venza) y los permisos de *Órdenes*, *Publicaciones* y *Métricas*.
   - PKCE: desactivado.
2. En Vercel → *Settings → Environment Variables* cargá:
   - `ML_CLIENT_ID` (el App ID) y `ML_CLIENT_SECRET` (la Secret Key; nunca la pegues en un chat)
   - `SUPABASE_SERVICE_ROLE_KEY` (Supabase → *Project Settings → API*, la clave `service_role`, secreta)
   - `CRON_SECRET`: cualquier texto largo inventado (protege la carga automática diaria)
   Después tocá *Redeploy*.
3. En Supabase volvé a correr `supabase/schema.sql` (agrega los permisos del servidor).
4. En la app: **Datos → Conectar con MercadoLibre**. Trae los últimos 60 días y después, todos los días a las 6 de la mañana, las ventas nuevas.

## Estructura

- `src/lib/calc.ts`: fórmulas (mismas que el Excel "SpeedGear Costos y margenes").
- `src/lib/seed.ts`: productos, gastos y parámetros iniciales del Excel.
- `src/lib/excel.ts`: lectura del reporte de Ventas de MercadoLibre y exportación a Excel.
- `src/lib/store.ts`: guardado en Supabase (o en el navegador, en modo local).
- `src/lib/ml-server.ts` y `src/app/api/ml/*`: conexión con la API de MercadoLibre (OAuth, ventas, carga diaria).
- `src/app/*`: pantallas (panel, ventas, productos, calculadora, datos).
