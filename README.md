# Rey de Cancha · Gestión de torneos amateur

Plataforma web para organizar ligas y torneos de **fútbol, fútbol sala, baloncesto y voleibol**:
fixture automático, resultados, tablas de posiciones, anotadores, tarjetas y suspensiones,
con cuentas y permisos por rol, y una vista pública que no necesita cuenta.

- 100 % estática (HTML + JavaScript sin compilación): se publica tal cual en **GitHub Pages**.
- Base de datos y login con **Supabase** (plan gratuito).
- Trae un **modo demo** con datos de ejemplo guardados en el navegador, para probar sin configurar nada.

---

## 1. Probarlo en tu equipo (modo demo)

Los módulos JavaScript no funcionan abriendo `index.html` con doble clic; necesitan un servidor local:

```powershell
cd torneos-app
python -m http.server 5173
```

Abre <http://localhost:5173>. En **Ingresar** aparecen 6 cuentas de prueba, una por cada tipo de rol.
El botón **Restablecer demo** (franja amarilla) vuelve a los datos de ejemplo.

## 2. Conectar Supabase

1. Crea una cuenta y un proyecto en <https://supabase.com>.
2. En el proyecto: **SQL Editor → New query**, pega todo `supabase/schema.sql` y pulsa **Run**.
   Crea las tablas, los permisos (RLS), los disparadores y activa el **tiempo real** de los partidos.
   Se puede volver a ejecutar sin perder datos: si ya lo habías ejecutado con una versión anterior,
   vuelve a ejecutarlo para añadir lo nuevo (partidos en vivo, reloj, ligas, fases, equipos reutilizables e imágenes).
   También crea el espacio público `media` para escudos y portadas.
3. Copia la dirección del proyecto (`https://ID-DEL-PROYECTO.supabase.co`) y, en **Project Settings → API Keys**, la clave **publishable**.
4. Pégalas en `js/config.js`:

   ```js
   supabaseUrl: 'https://TU-PROYECTO.supabase.co',
   supabaseAnonKey: 'sb_publishable_...',
   ```

   La clave *publishable* es pública por diseño: la seguridad la ponen las políticas RLS.
   **Nunca** pongas la clave `secret` ni la `service_role` en el frontend.
5. En **Authentication → URL Configuration** pon como *Site URL* la dirección de tu sitio
   (p. ej. `https://TU-USUARIO.github.io/torneos-app/`) y agrégala también en *Redirect URLs*.
   Esto hace que funcionen los correos de confirmación.
6. Regístrate en la app y conviértete en administrador desde el SQL Editor:

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'tu-correo@ejemplo.com');
   ```

**Login con Google (opcional):** actívalo en *Authentication → Providers → Google* y pon `googleLogin: true` en `js/config.js`.

## 3. Publicar en GitHub Pages

1. Crea un repositorio en GitHub y sube el contenido de esta carpeta (`index.html` debe quedar en la raíz).
2. En el repositorio: **Settings → Pages → Source: Deploy from a branch**, rama `main`, carpeta `/ (root)`.
3. En uno o dos minutos el sitio queda en `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/`.

El enrutado usa `#/` en la URL, así que no hace falta configurar nada más en GitHub Pages.

---

## Tipos de cuenta y permisos

| Acción | Visitante | Usuario | Organizador | Dueño del torneo | Colaborador | Anotador | Delegado | Admin |
|---|---|---|---|---|---|---|---|---|
| Ver torneos públicos | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Crear torneos, ligas y equipos reutilizables | | | ✅ | | | | | ✅ |
| Editar una liga y su registro de deportistas | | | su liga | | | | | ✅ |
| Editar torneo, equipos, fases y fixture | | | | ✅ | ✅ | | | ✅ |
| Gestionar jugadores | | | | ✅ | ✅ | | su equipo | ✅ |
| Registrar resultados y eventos (mesa en vivo) | | | | ✅ | ✅ | ✅ | | ✅ |
| Seguir partidos en vivo | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Invitar staff / eliminar torneo | | | | ✅ | | | | ✅ |
| Cambiar roles de cuentas | | | | | | | | ✅ |

- **Tipo de cuenta** (global): Administrador, Organizador (por defecto al registrarse) o Usuario.
  Para que las cuentas nuevas no puedan crear torneos, cambia `'organizer'` por `'user'` en la función `handle_new_user` de `schema.sql`.
- **Rol en un torneo**: el creador es el *dueño*; invita por correo a *colaboradores* y *anotadores*,
  y asigna un *delegado* a cada equipo.
- Las reglas viven en `supabase/schema.sql` (servidor) y en `js/core/permissions.js` (interfaz).
  Aunque alguien manipule el JavaScript, la base de datos rechaza lo que su rol no permite.
- **Datos privados de deportistas** (documento, nacimiento, teléfono, dirección): están en una tabla aparte que solo
  lee el dueño de la liga y los administradores. Para guardarlos hay que confirmar la autorización de la persona.
- Privacidad: las lecturas públicas no exponen correos ni teléfonos. El correo solo se usa para
  buscar a quién invitar (devuelve nombre e id) y en el listado de administradores.

## Funciones

- **Ligas y ediciones:** una liga reúne sus torneos, tiene dirección propia (`#/l/mi-liga`), logo y portada.
  Una edición nueva puede copiar reglas, fases, equipos y jugadores de otra.
- **Fases libres:** liga, grupos y eliminatorias en cualquier cantidad y orden (por ejemplo, copa de oro y copa de plata).
  Cada fase tiene sus participantes, elegidos a mano o traídos de los clasificados de otra, y su propia tabla.
- **Fechas:** se renombran, intercambian, agregan y borran si están vacías. Hay partidos interzonales entre grupos.
- **Mis equipos:** equipos guardados una vez, con escudo, que se inscriben en varios torneos con su plantilla.
- **Deportistas de la liga:** registro único por persona, con historial; impide inscribir a alguien en dos equipos del mismo torneo.
- **Fixture automático** con fechas, horas y sede; edición manual de cada partido.
- **Resultados** con penales en eliminatoria y eventos por jugador (goles, puntos, tarjetas).
- **Tablas** con criterios de desempate por deporte, racha de los últimos 5 y ajustes manuales de puntos.
- **Anotadores** y **disciplina** con suspensiones automáticas (acumulación de amarillas y expulsiones).
- **Página pública** por torneo con enlace para compartir.
- **Partidos en vivo:**
  - **Mesa de control** (`#/panel/partido/<id>`) para el teléfono del árbitro o del anotador:
    reloj del partido, goles, puntos y tarjetas con un toque, cronología y opción de deshacer.
    La pantalla no se apaga mientras está abierta. Se abre desde *Gestionar → Resultados → Mesa en vivo*.
  - **Página pública del partido** (`#/partido/<id>`), al estilo del marcador de un buscador:
    minuto en vivo, marcador, cronología, estadísticas y plantillas. Se actualiza sola, sin recargar.
  - Sección **"En vivo ahora"** en la portada y en la página de cada torneo.
  - Reloj según el deporte: ascendente con tiempo añadido en fútbol y futsal (`45+2'`),
    cuenta regresiva por cuarto en baloncesto y puntos por set en voleibol. Incluye prórroga y penales.
  - Todos ven el mismo minuto porque el reloj usa la hora del servidor, no la del teléfono.

### Reloj del partido: cómo garantiza la precisión

- **No cuenta con temporizadores.** Guarda cuánto se había jugado y desde qué instante corre;
  cada pantalla calcula `jugado + (ahora − inicio)`. No acumula errores aunque el teléfono se
  bloquee, la pestaña se duerma o alguien recargue.
- **Hora del servidor.** Se toman 5 mediciones y se usa la más precisa (la mesa muestra el
  margen, p. ej. «±40 ms»). Se resincroniza cada 5 minutos, al volver a la pestaña y al recuperar la conexión.
- **El instante es el del toque.** Pausar, terminar un periodo, finalizar o registrar un evento
  usan el momento en que se tocó el botón, no el de la confirmación ni el de la red.
- **Ningún toque se pierde.** Las acciones del reloj se ponen en cola si hay otra guardándose.
- **Dos dispositivos no se pisan.** Cada cambio del reloj lleva una versión; si otro dispositivo
  se adelantó, se avisa en vez de sobrescribir. El marcador se suma en el servidor de forma atómica.
- **Respaldo.** Si se corta el tiempo real, la página del partido se revisa sola cada 20 s.
- Pruebas automáticas del reloj: `node tests/clock.test.mjs` (71 casos: pausas, añadido,
  prórrogas, cuenta regresiva, ajustes, penales…).

### Funciones de la mesa de control

| Función | Detalle |
|---|---|
| Iniciar | Periodos, minutos, duración de la prórroga y reloj ascendente o regresivo, configurables antes de empezar. |
| Pausar / reanudar | Botón grande o barra espaciadora (con teclado). |
| Corregir | −1 min, −10 s, −1 s, +1 s, +10 s, +1 min, o ajuste exacto con décimas. |
| Tiempo añadido | Se anuncia (+1 a +15) y el público lo ve. Los minutos de añadido se muestran como `45+2'`, también en los eventos. |
| Fin de periodo | Entretiempo, siguiente periodo y prórrogas (fútbol: 2; baloncesto: las necesarias). Se puede deshacer si se tocó por error. |
| Aviso | Vibración y pitido al cumplirse el tiempo. En cuenta regresiva el reloj se detiene solo en 0,0. |
| Tiempo muerto | Baloncesto y voleibol: se registra y detiene el reloj. |
| Penales | Tanda tiro a tiro (gol / falla), con deshacer; el resultado pasa al partido al finalizar. |
| Suspender | Detiene el partido sin que cuente en la tabla; se puede reanudar. |
| Registro de tiempos | Hora real de inicio y fin de cada periodo, tiempo jugado y añadido real. |

> Al publicar una nueva versión en GitHub Pages, el navegador puede tardar hasta 10 minutos en
> dejar de usar los archivos viejos. Para verla al instante, recarga con **Ctrl + F5**.
  - La duración de cada periodo se define en el torneo (*Minutos por periodo*) y se puede cambiar antes de empezar el partido.
  - En el modo demo, el tiempo real funciona entre pestañas del mismo navegador: abre la mesa en una
    y la página del partido en otra.
- **Diseño adaptable** (responsive): se usa desde teléfonos de 320 px hasta pantallas de escritorio.

---

## Arquitectura modular

```
index.html
css/                 estilos (tokens y componentes compartidos)
js/
  app.js             arranque: carga cada módulo por separado
  config.js          ÚNICO archivo a editar para conectar Supabase
  core/              router, bus de eventos, sesión, permisos, UI (no conoce los módulos)
  data/              adaptadores (supabase / demo) y repo.js, la API de datos
  sports/            un archivo por deporte
  lib/               lógica pura: fixture, tablas, estadísticas, reloj de partido
  components/        vistas compartidas (tablas, partidos, formularios)
  modules/           una carpeta por sección
    home/  public-tournament/  auth/  dashboard/  tournament-editor/
    league-public/     página pública de la liga
    league-admin/tabs/ (ediciones, deportistas y datos de la liga)
    clubs/             «Mis equipos»
    tournament-admin/tabs/   (cada pestaña en su archivo)
    team-delegate/  admin-users/  help/
    live-console/      mesa de control en vivo (árbitros y anotadores)
    live-match/        página pública del partido en vivo
supabase/schema.sql  tablas, permisos RLS y funciones
tests/               pruebas del reloj, las fases y el esquema
```

**Reglas que evitan que un cambio rompa otra sección:**

1. Un módulo **nunca importa otro módulo**. Solo usa `core/`, `data/repo.js`, `lib/`, `sports/` y `components/`.
   Se comunican por rutas y por el bus de eventos (`core/events.js`).
2. Cada módulo se carga por separado. Si uno falla al cargar, la app arranca sin él.
3. Cada vista y cada pestaña se pintan dentro de un **límite de error**: si fallan, solo esa sección muestra el error con un botón *Reintentar*.
4. Las pestañas del panel de torneo se cargan bajo demanda: un error, incluso de sintaxis, en `tabs/staff.js` no afecta a `tabs/equipos.js`.
5. Toda la lectura y escritura pasa por `data/repo.js`. Cambiar de base de datos solo exige otro adaptador.

### Pruebas

- `node tests/clock.test.mjs` y `node tests/phases.test.mjs`: no necesitan nada más que Node.
- `node tests/schema.test.mjs RUTA`: ejecuta `schema.sql` y sus permisos en un Postgres local (PGlite).
  `RUTA` es la dirección `file:///…/@electric-sql/pglite/dist/index.js` de donde lo hayas instalado con npm.

### Agregar un deporte

1. Copia `js/sports/futbol.js` como `js/sports/<nuevo>.js` y ajusta puntos, eventos y desempates.
2. Impórtalo y súmalo a la lista `SPORTS` de `js/sports/index.js`.

Tablas, formularios, fixture y estadísticas lo toman solos.

### Agregar una sección

1. Crea `js/modules/<nombre>/index.js` que exporte `{ id, routes, nav }` (mira `modules/help/index.js`).
2. Añade `'<nombre>'` a la lista `MODULES` de `js/app.js`.
